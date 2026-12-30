import { afterEach, describe, expect, it, vi } from 'vitest';
import { EngineClient, type WorkerPort } from '../src/engine/EngineClient';
import type { EngineRequest } from '../src/domain/contracts';

class Port implements WorkerPort {
  sent: EngineRequest[] = [];
  transfers: Transferable[][] = [];
  terminated = 0;
  failPost = false;
  listeners = new Map<string, Set<(event: Event) => void>>();
  postMessage(request: EngineRequest, transfer: Transferable[]) {
    if (this.failPost) throw new Error('private transport diagnostic');
    this.sent.push(request);
    this.transfers.push(transfer);
  }
  addEventListener(type: string, listener: (event: Event) => void) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: (event: Event) => void) {
    this.listeners.get(type)?.delete(listener);
  }
  terminate() {
    this.terminated++;
  }
  emit(data: unknown) {
    for (const listener of [...(this.listeners.get('message') ?? [])])
      listener(new MessageEvent('message', { data }));
  }
  reply(index: number, result: unknown = { value: 42 }, revision = 0) {
    const request = this.sent[index];
    if (!request) throw new Error('Request has not been dispatched');
    this.emit({
      protocol: 1,
      requestId: request.requestId,
      sessionId: request.sessionId,
      ok: true,
      revision,
      result,
    });
  }
}

const valid = (value: unknown): value is { value: number } =>
  value !== null && typeof value === 'object' && 'value' in value && value.value === 42;
const clients: EngineClient[] = [];
function fixture() {
  const port = new Port();
  const client = new EngineClient(port);
  clients.push(client);
  return { port, client };
}
afterEach(() => {
  for (const client of clients.splice(0)) client.dispose();
  vi.useRealTimers();
});

describe('engine request client', () => {
  it('serializes reads and mutations and validates results before resolving', async () => {
    const { client, port } = fixture();
    const first = client.request('snapshot', {}, valid, {});
    const second = client.request('undo', {}, valid, { expectedRevision: 0 });
    expect(port.sent).toHaveLength(1);
    port.reply(0);
    await expect(first).resolves.toEqual({ revision: 0, result: { value: 42 } });
    expect(port.sent).toHaveLength(2);
    expect(port.sent[1]?.expectedRevision).toBe(0);
    port.reply(1, { value: 42 }, 1);
    await expect(second).resolves.toMatchObject({ revision: 1 });
  });

  it('copies queued arguments and normalizes text without mutating caller drafts', async () => {
    const { client, port } = fixture();
    const draft = {
      command: {
        kind: 'setLyric' as const,
        chordId: 'c1',
        verse: 1,
        text: 'one\r\ntwo',
        syllabic: 'begin' as const,
      },
    };
    const promise = client.request('execute', draft, valid, { expectedRevision: 0 });
    draft.command.text = 'changed';
    expect(port.sent[0]?.params).toMatchObject({ command: { text: 'one\ntwo' } });
    port.reply(0, { value: 42 }, 1);
    await promise;
  });

  it('rejects invalid requests before posting and never transfers the caller original', async () => {
    const { client, port } = fixture();
    await expect(client.request('undo', {}, valid, { expectedRevision: -1 })).rejects.toMatchObject(
      { code: 'INVALID_REQUEST' },
    );
    expect(port.sent).toHaveLength(0);
    const bytes = new ArrayBuffer(4);
    const pending = client.request(
      'open',
      { name: 'score.mscz', format: 'mscz', bytes },
      valid,
      {},
    );
    const sent = port.sent[0]?.params as { bytes: ArrayBuffer };
    expect(sent.bytes).not.toBe(bytes);
    expect(bytes.byteLength).toBe(4);
    expect(port.transfers[0]).toEqual([sent.bytes]);
    port.reply(0);
    await pending;
  });

  it('ignores foreign sessions and already completed replies', async () => {
    const { client, port } = fixture();
    const first = client.request('snapshot', {}, valid, {});
    port.emit({ ...port.sent[0], sessionId: 'previous-session' });
    expect(port.terminated).toBe(0);
    port.reply(0);
    await first;
    const second = client.request('snapshot', {}, valid, {});
    port.reply(0, { private: 'old data' });
    expect(port.terminated).toBe(0);
    port.reply(1);
    await second;
  });

  it('terminates and rejects active and queued work on malformed method output', async () => {
    const { client, port } = fixture();
    const first = client.request('snapshot', {}, valid, {});
    const second = client.request('layout', {}, valid, {});
    const results = Promise.allSettled([first, second]);
    port.reply(0, { unexpected: true });
    expect(await results).toMatchObject([
      { status: 'rejected', reason: { code: 'ENGINE_CRASH' } },
      { status: 'rejected', reason: { code: 'ENGINE_CRASH' } },
    ]);
    expect(port.terminated).toBe(1);
    expect(port.sent).toHaveLength(1);
    await expect(client.request('snapshot', {}, valid, {})).rejects.toMatchObject({
      code: 'ENGINE_CRASH',
    });
  });

  it('starts each watchdog at dispatch, terminates on timeout and never retries a mutation', async () => {
    vi.useFakeTimers();
    const { client, port } = fixture();
    const open = client.request('initialize', {}, valid, {});
    const undo = client.request('undo', {}, valid, { expectedRevision: 0 });
    const results = Promise.allSettled([open, undo]);
    vi.advanceTimersByTime(29_999);
    expect(port.sent).toHaveLength(1);
    port.reply(0);
    vi.advanceTimersByTime(14_999);
    expect(port.terminated).toBe(0);
    vi.advanceTimersByTime(1);
    expect(await results).toMatchObject([
      { status: 'fulfilled' },
      { status: 'rejected', reason: { code: 'ENGINE_TIMEOUT' } },
    ]);
    expect(port.sent).toHaveLength(2);
    expect(port.terminated).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('settles all work on worker errors and detaches listeners on repeated dispose', async () => {
    const { client, port } = fixture();
    const pending = client.request('snapshot', {}, valid, {});
    const result = expect(pending).rejects.toMatchObject({ code: 'ENGINE_CRASH' });
    for (const listener of port.listeners.get('error') ?? []) listener(new Event('error'));
    await result;
    client.dispose();
    client.dispose();
    expect(port.terminated).toBe(1);
    expect([...port.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true);
  });

  it('handles post failures and cancels pending work without leaking worker diagnostics', async () => {
    const { client, port } = fixture();
    port.failPost = true;
    await expect(client.request('snapshot', {}, valid, {})).rejects.toMatchObject({
      code: 'ENGINE_CRASH',
      message: 'The engine request could not be delivered.',
    });
    expect(port.terminated).toBe(1);
    const other = fixture();
    const pending = other.client.request('snapshot', {}, valid, {});
    other.client.dispose();
    await expect(pending).rejects.toMatchObject({ code: 'ENGINE_UNAVAILABLE' });
    expect(other.client.sessionId).not.toBe(client.sessionId);
  });

  it('bounds the queue before copying more score data', async () => {
    const { client } = fixture();
    const pending = Array.from({ length: 8 }, () => client.request('snapshot', {}, valid, {}));
    const results = Promise.allSettled(pending);
    await expect(client.request('snapshot', {}, valid, {})).rejects.toMatchObject({
      code: 'DOCUMENT_LIMIT',
    });
    client.dispose();
    expect((await results).every((result) => result.status === 'rejected')).toBe(true);
  });

  it('rejects unexpected execute fields instead of discarding them during normalization', async () => {
    const { client, port } = fixture();
    const params = { command: { kind: 'removeNote' as const, noteId: 'n1' }, extra: true };
    await expect(
      client.request('execute', params, valid, { expectedRevision: 0 }),
    ).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    expect(port.sent).toHaveLength(0);
  });

  it('caps total pending file bytes independently of the request count', async () => {
    const { client, port } = fixture();
    const params = {
      name: 'score.mscz',
      format: 'mscz' as const,
      bytes: new ArrayBuffer(20 * 1024 * 1024),
    };
    const first = client.request('open', params, valid, {});
    const second = client.request('open', params, valid, {});
    const settled = Promise.allSettled([first, second]);
    await expect(client.request('open', params, valid, {})).rejects.toMatchObject({
      code: 'DOCUMENT_LIMIT',
    });
    expect(port.sent).toHaveLength(1);
    client.dispose();
    await settled;
  });

  it('rejects impossible future revisions on reads and stale replies after a mutation', async () => {
    const future = fixture();
    const read = future.client.request('snapshot', {}, valid, {});
    future.port.reply(0, { value: 42 }, 1);
    await expect(read).rejects.toMatchObject({ code: 'ENGINE_CRASH' });
    const { client, port } = fixture();
    const edit = client.request('undo', {}, valid, { expectedRevision: 0 });
    port.reply(0, { value: 42 }, 1);
    await edit;
    const next = client.request('snapshot', {}, valid, {});
    port.reply(1, { value: 42 }, 0);
    await expect(next).rejects.toMatchObject({ code: 'ENGINE_CRASH' });
  });

  it('terminates on fatal error envelopes and rejects every queued operation', async () => {
    const { client, port } = fixture();
    const first = client.request('snapshot', {}, valid, {});
    const second = client.request('layout', {}, valid, {});
    const settled = Promise.allSettled([first, second]);
    port.emit({
      protocol: 1,
      requestId: port.sent[0]?.requestId,
      sessionId: client.sessionId,
      ok: false,
      revision: 0,
      error: { code: 'ENGINE_CRASH', message: 'private diagnostic', retryable: false },
    });
    expect(await settled).toMatchObject([
      { status: 'rejected', reason: { code: 'ENGINE_CRASH' } },
      { status: 'rejected', reason: { code: 'ENGINE_CRASH' } },
    ]);
    expect(port.terminated).toBe(1);
    expect(port.sent).toHaveLength(1);
  });

  it('releases the worker after a successful close without dispatching queued requests', async () => {
    const { client, port } = fixture();
    const close = client.request('close', {}, valid, {});
    const queued = client.request('snapshot', {}, valid, {});
    const rejected = expect(queued).rejects.toMatchObject({ code: 'ENGINE_UNAVAILABLE' });
    port.reply(0);
    await close;
    await rejected;
    expect(port.terminated).toBe(1);
    expect(port.sent).toHaveLength(1);
  });

  it('registers pending work before posting even with an immediate transport reply', async () => {
    const { client, port } = fixture();
    const send = port.postMessage.bind(port);
    port.postMessage = (message, transfers) => {
      send(message, transfers);
      port.reply(port.sent.length - 1);
    };
    await expect(client.request('snapshot', {}, valid, {})).resolves.toMatchObject({
      result: { value: 42 },
    });
    expect(port.terminated).toBe(0);
  });

  it('allows recoverable domain rejection to release the queue but faults on invalid envelopes', async () => {
    const { client, port } = fixture();
    const first = client.request('undo', {}, valid, { expectedRevision: 0 });
    const second = client.request('snapshot', {}, valid, {});
    const results = Promise.allSettled([first, second]);
    port.emit({
      protocol: 1,
      requestId: port.sent[0]?.requestId,
      sessionId: client.sessionId,
      ok: false,
      revision: 0,
      error: { code: 'NO_HISTORY', message: 'no history', retryable: false },
    });
    expect(port.sent).toHaveLength(2);
    port.emit({
      protocol: 1,
      requestId: port.sent[1]?.requestId,
      sessionId: client.sessionId,
      ok: true,
      revision: 0,
      result: { value: 42 },
      extra: 'invalid',
    });
    expect(await results).toMatchObject([
      { status: 'rejected', reason: { code: 'NO_HISTORY' } },
      { status: 'rejected', reason: { code: 'ENGINE_CRASH' } },
    ]);
  });
});
