import { describe, expect, it } from 'vitest';
import { NativeAbi, NativeAbiFault, type NativeModule } from '../src/engine/NativeAbi';
import { DuplicateRequest, ReplayGuard } from '../src/engine/ReplayGuard';
import type { EngineRequest, EngineResponse } from '../src/domain/contracts';

function nativeFixture() {
  const freed: number[] = [];
  let offset = 32;
  const module: NativeModule = {
    HEAPU8: new Uint8Array(4096),
    _malloc: (size) => {
      const result = offset;
      offset += size;
      return result;
    },
    _free: (pointer) => {
      freed.push(pointer);
    },
    ccall: () => 1024,
  };
  const write = (bytes: Uint8Array, code = 0) => {
    const header = new DataView(module.HEAPU8.buffer, 1024, 8);
    header.setInt32(0, code, true);
    header.setUint32(4, bytes.length, true);
    module.HEAPU8.set(bytes, 1032);
  };
  return { module, write, freed };
}

describe('native memory transport', () => {
  it('copies output before freeing result and caller-owned UTF-8 input', () => {
    const { module, write, freed } = nativeFixture();
    write(new TextEncoder().encode('{"ok":true}'));
    const abi = new NativeAbi(module);
    const result = abi.json(
      'mw_dispatch',
      [1],
      [new TextEncoder().encode('é')],
      (value): value is { ok: true } =>
        typeof value === 'object' && value !== null && 'ok' in value && value.ok === true,
    );
    expect(result).toEqual({ ok: true });
    expect(freed).toEqual([1024, 32]);
    expect(Array.from(module.HEAPU8.slice(32, 34))).toEqual([195, 169]);
  });

  it('reads the current heap after native memory growth', () => {
    const { module } = nativeFixture();
    const original = module.HEAPU8;
    Object.assign(module, {
      ccall: () => {
        const grown = new Uint8Array(8192);
        grown.set(original);
        Object.assign(module, { HEAPU8: grown });
        new DataView(grown.buffer).setUint32(1028, 1, true);
        grown[1032] = 42;
        return 1024;
      },
    });
    const bytes = new NativeAbi(module).call('mw_info', []);
    expect(bytes).toEqual(new Uint8Array([42]));
    module.HEAPU8[1032] = 0;
    expect(bytes[0]).toBe(42);
  });

  it('poisons malformed pointer/header modules without calling free on suspect memory', () => {
    const { module, freed } = nativeFixture();
    new DataView(module.HEAPU8.buffer).setUint32(1028, 0xffffffff, true);
    const abi = new NativeAbi(module);
    expect(() => abi.call('mw_info', [])).toThrow(NativeAbiFault);
    expect(freed).toEqual([]);
    expect(() => abi.call('mw_info', [])).toThrow(NativeAbiFault);
  });

  it('frees valid buffers on invalid UTF-8 or rejected schemas and then poisons the module', () => {
    for (const payload of [new Uint8Array([0xff]), new TextEncoder().encode('{"unexpected":1}')]) {
      const { module, write, freed } = nativeFixture();
      write(payload);
      const abi = new NativeAbi(module);
      expect(() =>
        abi.json('mw_info', [], [], (value): value is never => value === undefined),
      ).toThrow(NativeAbiFault);
      expect(freed).toEqual([1024]);
      expect(() => abi.call('mw_info', [])).toThrow(NativeAbiFault);
    }
  });

  it('handles unknown transport errors and traps without returning error data as file bytes', () => {
    const { module, write, freed } = nativeFixture();
    write(new Uint8Array([1]), 99);
    expect(() => new NativeAbi(module).call('mw_export', [1])).toThrow(NativeAbiFault);
    expect(freed).toEqual([1024]);
    const trapped = nativeFixture();
    trapped.module.ccall = () => {
      throw new Error('private native diagnostic');
    };
    expect(() => new NativeAbi(trapped.module).call('mw_open', [], [new Uint8Array([1])])).toThrow(
      NativeAbiFault,
    );
    expect(trapped.freed).toEqual([]);
  });
});

const request = (sequence: number): EngineRequest => ({
  protocol: 1,
  requestId: `client:${sequence}`,
  sessionId: 'session',
  expectedRevision: 0,
  method: 'execute',
  params: { command: { kind: 'removeNote', noteId: 'note' } },
});
const response = (sequence: number): EngineResponse => ({
  protocol: 1,
  requestId: `client:${sequence}`,
  sessionId: 'session',
  ok: true,
  revision: 1,
  result: { changed: true },
});

describe('worker replay guard', () => {
  it('returns a defensive cached response for the same validated payload despite key order', () => {
    const guard = new ReplayGuard('session');
    guard.begin(request(1));
    guard.complete(response(1));
    const reordered = {
      ...request(1),
      params: { command: { noteId: 'note', kind: 'removeNote' } },
    };
    const cached = guard.begin(reordered);
    expect(cached).toEqual(response(1));
    if (cached?.ok) cached.revision = 999;
    expect(guard.begin(request(1))).toEqual(response(1));
    expect(() => guard.begin({ ...request(1), expectedRevision: 1 })).toThrow(DuplicateRequest);
  });

  it('never executes an in-flight duplicate or reused sequence after cache eviction', () => {
    const guard = new ReplayGuard('session');
    guard.begin(request(1));
    expect(() => guard.begin(request(1))).toThrow(DuplicateRequest);
    guard.complete(response(1));
    for (let sequence = 2; sequence <= 129; sequence++) {
      guard.begin(request(sequence));
      guard.complete(response(sequence));
    }
    expect(() => guard.begin(request(1))).toThrow(DuplicateRequest);
    expect(guard.begin(request(129))).toEqual(response(129));
    expect(() => guard.begin({ ...request(130), requestId: 'other:130' })).toThrow(
      DuplicateRequest,
    );
    expect(() => guard.begin({ ...request(130), sessionId: 'foreign' })).toThrow(TypeError);
  });
});
