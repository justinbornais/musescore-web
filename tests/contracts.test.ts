import { describe, expect, it } from 'vitest';
import {
  addRational,
  compareRational,
  isEngineRequest,
  normalizeCommandText,
  reduceRational,
  subtractRational,
  validMethodParams,
} from '../src/domain/contracts';

describe('engine protocol validation', () => {
  it('accepts a valid typed envelope with revision zero', () => {
    expect(
      isEngineRequest({
        protocol: 1,
        requestId: 'client_1:1',
        sessionId: 's1',
        expectedRevision: 0,
        method: 'snapshot',
        params: {},
      }),
    ).toBe(true);
  });

  it('rejects an unknown protocol, method, field, or unsafe revision', () => {
    const base = {
      protocol: 1,
      requestId: 'client_1:1',
      sessionId: 's1',
      method: 'snapshot',
      params: {},
    };
    expect(isEngineRequest({ ...base, protocol: 2 })).toBe(false);
    expect(isEngineRequest({ ...base, method: 'runNativeCode' })).toBe(false);
    expect(isEngineRequest({ ...base, surprise: true })).toBe(false);
    expect(isEngineRequest({ ...base, expectedRevision: -1 })).toBe(false);
    expect(isEngineRequest({ ...base, expectedRevision: Number.MAX_SAFE_INTEGER + 1 })).toBe(false);
  });

  it('reduces exact rational values and rejects invalid or unsafe inputs', () => {
    expect(reduceRational({ numerator: 12, denominator: 16 })).toEqual({
      numerator: 3,
      denominator: 4,
    });
    expect(reduceRational({ numerator: 0, denominator: 5 })).toEqual({
      numerator: 0,
      denominator: 1,
    });
    expect(() => reduceRational({ numerator: 1, denominator: 0 })).toThrow(RangeError);
    expect(() =>
      reduceRational({ numerator: Number.MAX_SAFE_INTEGER + 1, denominator: 2 }),
    ).toThrow(RangeError);
  });

  it('performs exact rational arithmetic with checked safe-integer results', () => {
    expect(addRational({ numerator: 1, denominator: 3 }, { numerator: 1, denominator: 6 })).toEqual(
      {
        numerator: 1,
        denominator: 2,
      },
    );
    expect(
      subtractRational({ numerator: 1, denominator: 3 }, { numerator: 1, denominator: 2 }),
    ).toEqual({
      numerator: -1,
      denominator: 6,
    });
    expect(
      compareRational({ numerator: 1, denominator: 2 }, { numerator: 2, denominator: 4 }),
    ).toBe(0);
    expect(() =>
      addRational(
        { numerator: Number.MAX_SAFE_INTEGER, denominator: 1 },
        { numerator: 1, denominator: 1 },
      ),
    ).toThrow(RangeError);
  });

  it('normalizes line endings once and rejects invalid Unicode/control text', () => {
    expect(
      normalizeCommandText({
        kind: 'setLyric',
        chordId: 'c1',
        verse: 1,
        text: 'one\r\ntwo',
        syllabic: 'begin',
      }),
    ).toMatchObject({ text: 'one\ntwo' });
    expect(
      normalizeCommandText({
        kind: 'setHarmony',
        anchorId: 'e1',
        text: 'C\rmaj7',
      }),
    ).toBeNull();
    expect(
      normalizeCommandText({
        kind: 'setLyric',
        chordId: 'c1',
        verse: 1,
        text: '\ud800',
        syllabic: 'single',
      }),
    ).toBeNull();
    expect(
      normalizeCommandText({
        kind: 'setLyric',
        chordId: 'c1',
        verse: 1,
        text: 'bad\u0000text',
        syllabic: 'single',
      }),
    ).toBeNull();
  });

  it('requires revision tokens on edits, history changes, and exports', () => {
    const base = { protocol: 1, requestId: 'client_1:1', sessionId: 's1' };
    for (const method of ['execute', 'undo', 'redo', 'export'] as const) {
      expect(
        isEngineRequest({
          ...base,
          method,
          params:
            method === 'execute'
              ? { command: { kind: 'removeNote', noteId: 'n1' } }
              : method === 'export'
                ? { format: 'mscz' }
                : {},
        }),
      ).toBe(false);
      expect(
        isEngineRequest({
          ...base,
          expectedRevision: 0,
          method,
          params:
            method === 'execute'
              ? { command: { kind: 'removeNote', noteId: 'n1' } }
              : method === 'export'
                ? { format: 'mscz' }
                : {},
        }),
      ).toBe(true);
    }
  });

  it('validates exact method payload shapes and rejects coercible values', () => {
    expect(
      validMethodParams('open', { name: 'score.mscx', format: 'mscx', bytes: new ArrayBuffer(1) }),
    ).toBe(true);
    expect(
      validMethodParams('open', { name: 'score.mscx', format: 'mscx', bytes: new Uint8Array() }),
    ).toBe(false);
    expect(
      validMethodParams('open', {
        name: '../score.mscx',
        format: 'mscx',
        bytes: new ArrayBuffer(1),
      }),
    ).toBe(false);
    expect(
      validMethodParams('open', { name: 'score.mscz', format: 'mscx', bytes: new ArrayBuffer(1) }),
    ).toBe(false);
    expect(
      validMethodParams('execute', {
        command: { kind: 'setPitch', noteId: 'n1', step: 'C', alter: 0, octave: 4 },
      }),
    ).toBe(true);
    expect(
      validMethodParams('execute', {
        command: { kind: 'setPitch', noteId: 'n1', step: 'C', alter: '0', octave: 4 },
      }),
    ).toBe(false);
    expect(
      validMethodParams('execute', {
        command: { kind: 'setPitch', noteId: 'n1', step: 'C', alter: 0, octave: 4, extra: true },
      }),
    ).toBe(false);
    expect(validMethodParams('hitTest', { page: 0, x: 1.5, y: 2, layoutRevision: 4 })).toBe(true);
    expect(validMethodParams('hitTest', { page: -1, x: 1.5, y: 2, layoutRevision: 4 })).toBe(false);
  });

  it('only accepts the 15 standard signed key signatures for score transposition', () => {
    for (const fifths of [-7, -3, 0, 7]) {
      expect(validMethodParams('execute', { command: { kind: 'transposeScore', fifths } })).toBe(
        true,
      );
    }
    for (const fifths of [-8, 8, 0.5, '-3', null]) {
      expect(validMethodParams('execute', { command: { kind: 'transposeScore', fifths } })).toBe(
        false,
      );
    }
    expect(
      validMethodParams('execute', { command: { kind: 'transposeScore', fifths: -3, step: 'D#' } }),
    ).toBe(false);
  });
});
