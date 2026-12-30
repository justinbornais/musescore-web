import type { Command } from '../domain/contracts';

export const durationKeys = {
  '1': 64,
  '2': 32,
  '3': 16,
  '4': 8,
  '5': 4,
  '6': 2,
  '7': 1,
  '8': 0.5,
} as const;
export const articulationKeys: Record<
  string,
  Extract<Command, { kind: 'setArticulation' }>['articulation']
> = { v: 'accent', s: 'staccato', n: 'tenuto', o: 'marcato' };
export function editingText(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    Boolean(
      target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])'),
    )
  );
}
export function dragSteps(deltaY: number, staffStep: number): number {
  return Number.isFinite(deltaY) && Number.isFinite(staffStep) && staffStep > 0
    ? Math.max(-28, Math.min(28, Math.round(-deltaY / staffStep)))
    : 0;
}
export function durationChoice(
  numerator: number,
  denominator: number,
): { denominator: (typeof durationKeys)[keyof typeof durationKeys]; dots: 0 | 1 | 2 } {
  for (const value of Object.values(durationKeys))
    for (const dots of [0, 1, 2] as const)
      if (numerator * value * (1 << dots) === denominator * ((1 << (dots + 1)) - 1))
        return { denominator: value, dots };
  return { denominator: 4, dots: 0 };
}
export function chordRoot(
  text: string,
): { step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'; alter: -2 | -1 | 0 | 1 | 2 } | null {
  const root = /^([A-G])((?:bb|##|♭♭|♯♯|b|#|♭|♯)?)/i.exec(text.trim());
  if (!root?.[1]) return null;
  const accidental = root[2] ?? '';
  return {
    step: root[1].toUpperCase() as 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B',
    alter:
      accidental.includes('b') || accidental.includes('♭')
        ? (-accidental.length as -2 | -1)
        : (accidental.length as 0 | 1 | 2),
  };
}
