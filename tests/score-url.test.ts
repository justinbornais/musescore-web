import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadScoreUrl, parseScoreUrl } from '../src/files/ScoreUrl';
import { INPUT_LIMITS } from '../src/domain/contracts';

const remote = {
  kind: 'remote' as const,
  url: 'https://scores.example/Exercise.mscz?x=1&y=2',
  filename: 'Exercise.mscz',
};
const signal = () => new AbortController().signal;
afterEach(() => vi.useRealTimers());
describe('score URL admission', () => {
  it('preserves an encoded web URL and decodes only its basename', () => {
    const source = 'https://scores.example/An%20%C3%A9tude.MSCZ?x=1&y=two%20words#ignored';
    expect(parseScoreUrl(`?${new URLSearchParams({ url: source })}`)).toEqual({
      kind: 'remote',
      url: source.split('#')[0],
      filename: 'An étude.MSCZ',
    });
    expect(parseScoreUrl('')).toBeNull();
    expect(parseScoreUrl('?other=value')).toBeNull();
  });
  it('identifies local files without trying to read the filesystem', async () => {
    const source = parseScoreUrl(
      `?${new URLSearchParams({ url: 'file:///C:/Scores/Local%20exercise.mscz' })}`,
    );
    expect(source).toMatchObject({ kind: 'local', filename: 'Local exercise.mscz' });
    const fetcher = vi.fn();
    await expect(
      downloadScoreUrl(
        { kind: 'local', url: 'file:///C:/Scores/exercise.mscz', filename: 'exercise.mscz' },
        signal(),
        { fetch: fetcher },
      ),
    ).rejects.toThrow('Choose the local file');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([
    '?url=',
    '?url=https://a.example/a.mscz&url=https://b.example/b.mscz',
    '?url=javascript:alert(1)',
    '?url=data:application/octet-stream,notes',
    '?url=/relative.mscz',
    '?url=https://user:secret@a.example/a.mscz',
    '?url=https://a.example/a.pdf',
    '?url=' + encodeURIComponent('https://a.example/a%2Fb.mscz'),
    '?url=https://a.example/%00.mscz',
    '?url=' + 'x'.repeat(8193),
  ])('rejects invalid source case %#', (query) => {
    expect(parseScoreUrl(query)).toMatchObject({ kind: 'invalid' });
  });
});
describe('bounded score download', () => {
  it('uses a credential-free referrer-free CORS GET and retains the URL query', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(new Uint8Array([1, 2, 3])));
    const file = await downloadScoreUrl(remote, signal(), { fetch: fetcher });
    expect(file.name).toBe('Exercise.mscz');
    expect(file.size).toBe(3);
    expect(fetcher).toHaveBeenCalledWith(
      remote.url,
      expect.objectContaining({
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        redirect: 'follow',
        signal: expect.any(AbortSignal),
      }),
    );
  });
  it('rejects HTTP errors and redacts network error URLs', async () => {
    await expect(
      downloadScoreUrl(remote, signal(), {
        fetch: vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
      }),
    ).rejects.toThrow('HTTP 404');
    const failed = downloadScoreUrl(remote, signal(), {
      fetch: vi.fn().mockRejectedValue(new TypeError('https://secret.example/token=private')),
    });
    await expect(failed).rejects.toThrow('CORS');
    await expect(failed).rejects.not.toThrow('private');
  });
  it('rejects declared oversize without reading the body', async () => {
    const response = new Response('small', {
      headers: { 'Content-Length': String(INPUT_LIMITS.maxFileBytes + 1) },
    });
    await expect(
      downloadScoreUrl(remote, signal(), { fetch: vi.fn().mockResolvedValue(response) }),
    ).rejects.toThrow('20 MiB');
    expect(response.bodyUsed).toBe(false);
  });
  it.each([undefined, '1'])('bounds actual streamed bytes with length case %#', async (headers) => {
    let canceled = false;
    const response = new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(INPUT_LIMITS.maxFileBytes));
          controller.enqueue(new Uint8Array([1]));
        },
        cancel() {
          canceled = true;
        },
      }),
      { headers: headers === undefined ? undefined : { 'Content-Length': headers } },
    );
    await expect(
      downloadScoreUrl(remote, signal(), { fetch: vi.fn().mockResolvedValue(response) }),
    ).rejects.toThrow('20 MiB');
    expect(canceled).toBe(true);
  });
  it('rejects empty responses', async () => {
    await expect(
      downloadScoreUrl(remote, signal(), { fetch: vi.fn().mockResolvedValue(new Response(null)) }),
    ).rejects.toThrow('empty');
    await expect(
      downloadScoreUrl(remote, signal(), { fetch: vi.fn().mockResolvedValue(new Response('')) }),
    ).rejects.toThrow('empty');
  });
  it('supports cancellation before and during fetching', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetcher = vi.fn();
    await expect(
      downloadScoreUrl(remote, controller.signal, { fetch: fetcher }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).not.toHaveBeenCalled();
    const live = new AbortController();
    const pending = downloadScoreUrl(remote, live.signal, {
      fetch: vi.fn(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) =>
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Canceled', 'AbortError')),
            ),
          ),
      ),
    });
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    live.abort();
    await assertion;
  });
  it('times out pending fetches', async () => {
    vi.useFakeTimers();
    const pending = downloadScoreUrl(remote, signal(), {
      timeoutMs: 10,
      fetch: vi.fn(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) =>
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Timeout', 'AbortError')),
            ),
          ),
      ),
    });
    const assertion = expect(pending).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(10);
    await assertion;
  });
});
