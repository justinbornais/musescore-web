import { useEffect, useState } from 'react';
import type { Command } from '../domain/contracts';
import type { MeasureView, Capabilities } from '../domain/dto';
import { chordRoot, durationChoice } from './interactions';

interface Props {
  measure: MeasureView;
  selected: string | null;
  busy: boolean;
  editable: boolean;
  execute: (command: Command) => Promise<void>;
  measureIds: string[];
  onDirtyChange: (dirty: boolean) => void;
  capabilities: Capabilities;
}
export function Inspector({
  measure,
  selected,
  busy,
  editable,
  execute,
  measureIds,
  onDirtyChange,
  capabilities,
}: Props) {
  const event = measure.events.find(
    (event) =>
      event.id === selected ||
      event.notes.some((note) => note.id === selected) ||
      event.harmonies.some((item) => item.id === selected) ||
      event.lyrics.some((item) => item.id === selected),
  );
  const note = event?.notes.find((note) => note.id === selected),
    harmony = event?.harmonies.find((item) => item.id === selected),
    lyric = event?.lyrics.find((item) => item.id === selected);
  const root = harmony?.root;
  const initialDuration = durationChoice(
    event?.duration.numerator ?? 1,
    event?.duration.denominator ?? 4,
  );
  const [step, setStep] = useState<'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'>(
      note?.writtenPitch.step ?? root?.step ?? 'C',
    ),
    [alter, setAlter] = useState(note?.writtenPitch.alter ?? root?.alter ?? 0),
    [octave, setOctave] = useState(note?.writtenPitch.octave ?? 4);
  const [denominator, setDenominator] = useState<number>(initialDuration.denominator),
    [dots, setDots] = useState<number>(initialDuration.dots),
    [text, setText] = useState(harmony?.plainText ?? lyric?.plainText ?? ''),
    [verse, setVerse] = useState(lyric?.verse ?? 1),
    [syllabic, setSyllabic] = useState<'single' | 'begin' | 'middle' | 'end'>(
      (['single', 'begin', 'end', 'middle'] as const)[lyric?.syllabic ?? 0] ?? 'single',
    );
  const [count, setCount] = useState(1);
  const [lastMeasure, setLastMeasure] = useState(measure.id);
  useEffect(() => {
    onDirtyChange(false);
  }, [onDirtyChange]);
  const pitch = { step, alter: alter as -2 | -1 | 0 | 1 | 2, octave };
  const detectedRoot = chordRoot(text);
  const disabled = busy || !editable;
  return (
    <section
      className="inspector"
      aria-label="Score inspector"
      onChangeCapture={() => onDirtyChange(true)}
    >
      <h2>Inspector</h2>
      {!editable && <p>This score is restricted to preview and original download.</p>}
      {!event && <p>Select a note, rest, chord symbol or lyric from the score or event list.</p>}
      {event && !event.capabilities.setPitch.allowed && (
        <p>{event.capabilities.setPitch.explanation}</p>
      )}
      {event && (
        <>
          <p>
            {event.kind === 'chord' ? 'Chord' : 'Rest'} · Voice {event.voice + 1}
          </p>
          <fieldset disabled={disabled || !event.capabilities.setPitch.allowed}>
            <legend>Pitch</legend>
            <label>
              Step
              <select value={step} onChange={(e) => setStep(e.target.value as typeof step)}>
                {['C', 'D', 'E', 'F', 'G', 'A', 'B'].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              Accidental
              <select value={alter} onChange={(e) => setAlter(Number(e.target.value))}>
                {[-2, -1, 0, 1, 2].map((value) => (
                  <option key={value} value={value}>
                    {['Double flat', 'Flat', 'Natural', 'Sharp', 'Double sharp'][value + 2]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Octave
              <input
                type="number"
                min={-1}
                max={9}
                value={octave}
                onChange={(e) => setOctave(Number(e.target.value))}
              />
            </label>
            {note && (
              <>
                <button
                  onClick={() => void execute({ kind: 'setPitch', noteId: note.id, ...pitch })}
                >
                  Apply pitch
                </button>
                <div className="button-row">
                  {[-12, -1, 1, 12].map((delta) => (
                    <button
                      key={delta}
                      aria-label={`Shift pitch ${delta}`}
                      onClick={() =>
                        void execute({
                          kind: 'shiftPitch',
                          noteId: note.id,
                          semitones: delta as -12 | -1 | 1 | 12,
                        })
                      }
                    >
                      {delta > 0 ? '+' : ''}
                      {delta}
                    </button>
                  ))}
                </div>
                <button onClick={() => void execute({ kind: 'removeNote', noteId: note.id })}>
                  Remove note
                </button>
              </>
            )}
            {event.kind === 'chord' && (
              <button
                onClick={() => void execute({ kind: 'addChordTone', chordId: event.id, ...pitch })}
              >
                Add chord tone
              </button>
            )}
            {event.kind === 'rest' && (
              <button
                onClick={() => void execute({ kind: 'replaceRest', restId: event.id, ...pitch })}
              >
                Replace rest with note
              </button>
            )}
          </fieldset>
          <fieldset disabled={disabled || !event.capabilities.setDuration.allowed}>
            <legend>Duration</legend>
            <label>
              Value
              <select value={denominator} onChange={(e) => setDenominator(Number(e.target.value))}>
                {[0.5, 1, 2, 4, 8, 16, 32, 64].map((value) => (
                  <option key={value} value={value}>
                    {value === 0.5 ? 'Breve (2/1)' : `1/${value}`}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Dots
              <select value={dots} onChange={(e) => setDots(Number(e.target.value))}>
                {[0, 1, 2].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <button
              onClick={() =>
                void execute({
                  kind: 'setDuration',
                  eventId: event.id,
                  denominator: denominator as 0.5 | 1 | 2 | 4 | 8 | 16 | 32 | 64,
                  dots: dots as 0 | 1 | 2,
                })
              }
            >
              Apply duration
            </button>
          </fieldset>
          {event.kind === 'chord' && (
            <fieldset disabled={disabled}>
              <legend>Articulations and slur</legend>
              {(['accent', 'staccato', 'tenuto', 'marcato'] as const).map((articulation, index) => (
                <button
                  key={articulation}
                  disabled={!event.capabilities.setArticulation.allowed}
                  onClick={() =>
                    void execute({ kind: 'setArticulation', chordId: event.id, articulation })
                  }
                >
                  Toggle {articulation} (Shift+{['V', 'S', 'N', 'O'][index]})
                </button>
              ))}
              <p aria-label="Current articulations">
                {event.articulations?.join(', ') || 'No articulations'}
              </p>
              <button
                disabled={!event.capabilities.setSlur.allowed}
                onClick={() => void execute({ kind: 'setSlur', chordId: event.id, enabled: true })}
              >
                Add slur (S)
              </button>
              <button
                disabled={!event.capabilities.setSlur.allowed || !event.slurs?.length}
                onClick={() => void execute({ kind: 'setSlur', chordId: event.id, enabled: false })}
              >
                Remove slur
              </button>
              <p>
                {event.slurs?.length ? `${event.slurs.length} starting slur` : 'No starting slur'}
              </p>
            </fieldset>
          )}
          <fieldset disabled={disabled}>
            <legend>Chord symbol / lyric</legend>
            <label>
              Text
              <input
                value={text}
                maxLength={1024}
                onChange={(e) => {
                  setText(e.target.value);
                  const parsed = chordRoot(e.target.value);
                  if (parsed && !lyric) {
                    setStep(parsed.step);
                    setAlter(parsed.alter);
                  }
                }}
              />
            </label>
            {!lyric && detectedRoot && (
              <p aria-label="Chord root">
                Chord root: {detectedRoot.step} ·{' '}
                {
                  ['Double flat', 'Flat', 'Natural', 'Sharp', 'Double sharp'][
                    detectedRoot.alter + 2
                  ]
                }
              </p>
            )}
            <button
              disabled={!event.capabilities.setHarmony.allowed}
              onClick={() =>
                void execute({ kind: 'setHarmony', anchorId: harmony?.id ?? event.id, text })
              }
            >
              Apply chord symbol
            </button>
            <label>
              Verse
              <input
                type="number"
                min={1}
                max={8}
                value={verse}
                onChange={(e) => setVerse(Number(e.target.value))}
              />
            </label>
            <label>
              Syllabic
              <select
                value={syllabic}
                onChange={(e) => setSyllabic(e.target.value as typeof syllabic)}
              >
                {['single', 'begin', 'middle', 'end'].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <button
              disabled={event.kind !== 'chord' || !event.capabilities.setLyric.allowed}
              onClick={() =>
                void execute({ kind: 'setLyric', chordId: event.id, verse, text, syllabic })
              }
            >
              Apply lyric
            </button>
            <small>Empty text removes the selected symbol or lyric verse.</small>
          </fieldset>
        </>
      )}
      <fieldset disabled={disabled}>
        <legend>Measures</legend>
        {!capabilities.insertMeasures.allowed && <p>{capabilities.insertMeasures.explanation}</p>}
        <label>
          Delete through measure
          <select value={lastMeasure} onChange={(event) => setLastMeasure(event.target.value)}>
            {measureIds.slice(measureIds.indexOf(measure.id)).map((id, index) => (
              <option key={id} value={id}>
                {measureIds.indexOf(measure.id) + index + 1}
              </option>
            ))}
          </select>
        </label>
        <label>
          Number to insert
          <input
            type="number"
            value={count}
            min={1}
            max={32}
            onChange={(e) => setCount(Number(e.target.value))}
          />
        </label>
        <button
          disabled={!capabilities.insertMeasures.allowed}
          onClick={() =>
            void execute({ kind: 'insertMeasures', beforeMeasureId: measure.id, count })
          }
        >
          Insert before measure
        </button>
        <button
          disabled={!capabilities.insertMeasures.allowed}
          onClick={() => void execute({ kind: 'insertMeasures', beforeMeasureId: null, count })}
        >
          Append measures
        </button>
        <button
          disabled={!capabilities.deleteMeasures.allowed}
          onClick={() => {
            if (window.confirm('Delete this measure across all staves?'))
              void execute({
                kind: 'deleteMeasures',
                firstMeasureId: measure.id,
                lastMeasureId: lastMeasure,
              });
          }}
        >
          Delete measure
        </button>
      </fieldset>
    </section>
  );
}
