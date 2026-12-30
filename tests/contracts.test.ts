import { describe, expect, it } from 'vitest';
import { isEngineRequest, reduceRational } from '../src/domain/contracts';

describe('engine protocol validation', () => {
  it('accepts a valid typed envelope with revision zero', () => {
    expect(isEngineRequest({ protocol: 1, requestId: 'r1', sessionId: 's1', expectedRevision: 0, method: 'snapshot', params: {} })).toBe(true);
  });

  it('rejects an unknown protocol, method, field, or unsafe revision', () => {
    const base = { protocol: 1, requestId: 'r1', sessionId: 's1', method: 'snapshot', params: {} };
    expect(isEngineRequest({ ...base, protocol: 2 })).toBe(false);
    expect(isEngineRequest({ ...base, method: 'runNativeCode' })).toBe(false);
    expect(isEngineRequest({ ...base, surprise: true })).toBe(false);
    expect(isEngineRequest({ ...base, expectedRevision: -1 })).toBe(false);
    expect(isEngineRequest({ ...base, expectedRevision: Number.MAX_SAFE_INTEGER + 1 })).toBe(false);
  });

  it('reduces exact rational values and rejects invalid or unsafe inputs', () => {
    expect(reduceRational({ numerator: 12, denominator: 16 })).toEqual({ numerator: 3, denominator: 4 });
    expect(reduceRational({ numerator: 0, denominator: 5 })).toEqual({ numerator: 0, denominator: 1 });
    expect(() => reduceRational({ numerator: 1, denominator: 0 })).toThrow(RangeError);
    expect(() => reduceRational({ numerator: Number.MAX_SAFE_INTEGER + 1, denominator: 2 })).toThrow(RangeError);
  });
});
