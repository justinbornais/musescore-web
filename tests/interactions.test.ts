import { describe, it, expect } from 'vitest';
import {
  articulationKeys,
  chordRoot,
  dragSteps,
  durationChoice,
  durationKeys,
  editingText,
} from '../src/app/interactions';
import { validMethodParams } from '../src/domain/contracts';

describe('score interaction contracts', () => {
  it('maps MuseScore duration and articulation keys', () => {
    expect(Object.values(durationKeys)).toEqual([64, 32, 16, 8, 4, 2, 1, 0.5]);
    expect(articulationKeys).toEqual({ v: 'accent', s: 'staccato', n: 'tenuto', o: 'marcato' });
    expect(durationChoice(3, 8)).toEqual({ denominator: 4, dots: 1 });
    expect(durationChoice(2, 1)).toEqual({ denominator: 0.5, dots: 0 });
  });
  it('snaps bounded pitch drags using native half-space geometry', () => {
    expect(dragSteps(-40, 40)).toBe(1);
    expect(dragSteps(80, 40)).toBe(-2);
    expect(dragSteps(-4000, 40)).toBe(28);
    expect(dragSteps(0, 0)).toBe(0);
  });
  it.each(['Eb', 'E♭', 'Eb7/Gb', ' ebm7 '])(
    'detects an E-flat root in %s without treating b as a note',
    (text) => {
      expect(chordRoot(text)).toEqual({ step: 'E', alter: -1 });
    },
  );
  it('recognizes double accidentals and rejects unrelated text', () => {
    expect(chordRoot('F##')).toEqual({ step: 'F', alter: 2 });
    expect(chordRoot('Bbb')).toEqual({ step: 'B', alter: -2 });
    expect(chordRoot('hello')).toBeNull();
  });
  it('does not hijack text and form controls', () => {
    for (const tag of ['input', 'textarea', 'select'])
      expect(editingText(document.createElement(tag))).toBe(true);
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const span = document.createElement('span');
    editable.append(span);
    expect(editingText(span)).toBe(true);
    expect(editingText(document.createElement('button'))).toBe(false);
  });
  it('validates new native commands and breve without relaxing arbitrary payloads', () => {
    for (const command of [
      { kind: 'dragPitch', noteId: 'n:1', steps: 2 },
      { kind: 'setArticulation', chordId: 'c:1', articulation: 'accent' },
      { kind: 'setSlur', chordId: 'c:1', enabled: true },
      { kind: 'setDuration', eventId: 'c:1', denominator: 0.5, dots: 0 },
    ])
      expect(validMethodParams('execute', { command })).toBe(true);
    expect(
      validMethodParams('execute', { command: { kind: 'dragPitch', noteId: 'n:1', steps: 29 } }),
    ).toBe(false);
    expect(
      validMethodParams('execute', {
        command: { kind: 'setSlur', chordId: 'c:1', enabled: 'yes' },
      }),
    ).toBe(false);
  });
});
