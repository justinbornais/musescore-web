import { describe, expect, it } from 'vitest';
import { isCapabilities, isNote, isSnapshot, resultGuards } from '../src/domain/dto';

const capabilities = Object.fromEntries(
  [
    'setPitch',
    'shiftPitch',
    'dragPitch',
    'transposeScore',
    'setArticulation',
    'setSlur',
    'setDuration',
    'replaceRest',
    'addChordTone',
    'removeNote',
    'setHarmony',
    'setLyric',
    'insertMeasures',
    'deleteMeasures',
    'exportMscz',
    'exportMscx',
  ].map((kind) => [kind, { allowed: true }]),
);
const score = {
  title: 'Exercise',
  parts: [{ id: 'part:0', name: 'Piano', staffIds: ['staff:0'] }],
  staves: [
    {
      id: 'staff:0',
      partId: 'part:0',
      name: 'Piano',
      kind: 'pitched',
      transposition: { chromatic: 0, diatonic: 0 },
    },
  ],
  measureIds: ['0:1'],
};
const snapshot = {
  score,
  selection: null,
  canUndo: false,
  canRedo: false,
  contentToken: 'initial',
  capabilities,
};
describe('worker result contracts', () => {
  it('requires a complete capability map and actionable denial metadata', () => {
    expect(isCapabilities(capabilities)).toBe(true);
    expect(isCapabilities({})).toBe(false);
    expect(isCapabilities({ ...capabilities, setPitch: { allowed: false } })).toBe(false);
    expect(
      isCapabilities({
        ...capabilities,
        setPitch: {
          allowed: false,
          reasonCode: 'TIED_NOTE_PROTECTED',
          explanation: 'This note is tied.',
        },
      }),
    ).toBe(true);
  });
  it('checks bounded score summaries, tokens and native history flags', () => {
    expect(isSnapshot(snapshot)).toBe(true);
    expect(isSnapshot({ ...snapshot, canUndo: 'false' })).toBe(false);
    expect(isSnapshot({ ...snapshot, contentToken: '' })).toBe(false);
    expect(isSnapshot({ ...snapshot, score: { ...score, measureIds: [] } })).toBe(false);
    expect(isSnapshot({ ...snapshot, score: { ...score, styleSignature: 'invalid' } })).toBe(false);
    expect(
      isSnapshot({ ...snapshot, score: { ...score, linkedPartSignatures: ['invalid'] } }),
    ).toBe(false);
  });
  it('rejects out-of-range pitch and nonfinite native page geometry', () => {
    const note = {
      id: '0:2',
      soundingMidi: 60,
      writtenPitch: { step: 'C', alter: 0, octave: 4 },
      bounds: { page: 0, x: 12, y: 24, width: 8, height: 10 },
      capabilities,
    };
    expect(isNote(note)).toBe(true);
    expect(isNote({ ...note, soundingMidi: 128 })).toBe(false);
    expect(isNote({ ...note, bounds: { ...note.bounds, x: NaN } })).toBe(false);
    expect(isNote({ ...note, writtenPitch: { ...note.writtenPitch, step: 'H' } })).toBe(false);
  });
  it('checks current layout and binary download metadata', () => {
    expect(
      resultGuards.layout({
        contentRevision: 0,
        layoutRevision: 1,
        unit: 'enginePage',
        pages: [{ index: 0, width: 100, height: 200 }],
      }),
    ).toBe(true);
    expect(
      resultGuards.layout({ contentRevision: 0, layoutRevision: 1, unit: 'pixels', pages: [] }),
    ).toBe(false);
    expect(
      resultGuards.renderPage({
        contentRevision: 0,
        layoutRevision: 1,
        page: 0,
        bounds: { page: 0, x: 0, y: 0, width: 100, height: 200 },
        svg: '<svg></svg>',
      }),
    ).toBe(true);
    expect(
      resultGuards.export({
        bytes: new ArrayBuffer(0),
        filename: 'score.mscz',
        mime: 'application/octet-stream',
        contentToken: 'initial',
        warnings: [],
      }),
    ).toBe(false);
  });
});
