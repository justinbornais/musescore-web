# Editing semantics

This document owns command behavior; [API](../API.md) owns wire fields. Supported behavior is deliberately bounded so a simple editor cannot silently corrupt complex scores. Stronger reasoning review is mandatory for native rhythm, pitch spelling, transposition, linked parts and structural reference repair.

## Baseline and capabilities

Read ordinary pitched notation, staves, voices, rests, simultaneous chord tones, harmony annotations, lyrics and styles through the native engine. Multi-staff/piano and multiple voices remain visible; select one event/voice at a time. No instrument/staff creation, meter/key/clef changes, score creation wizard, free placement, playback or full style editor in initial scope.

An object's native capability report enables commands only if every affected relation is understood and tested. Explicitly detect ties, tuplets, grace notes, tremolos, cross-staff notation, tablature, percussion, microtones, linked parts, melismas, rich text and spanners. Display these if safely loadable; do not flatten or delete them. A constraint on one note need not disable unrelated text edits elsewhere. Structural edits use score-wide boundary checks. API rejects bypass attempts as UNSAFE_EDIT.

## Pitch and chord tones

Inspector sets **written** step, accidental and octave. Engine derives sounding MIDI and tonal pitch classes using instrument transposition. Restrict first release pitch edits to ordinary pitched staves with supported standard transposition; instrument changes, ottava-dependent ambiguity, cross-staff and microtonal notes block pitch edits unless certified in E03. Never change MIDI alone and leave tonal spelling stale.

Up/down shortcuts shift one semitone; Shift+Up/Down one octave. Use native spelling rules keyed by current key signature and interval direction. Inspector supports explicit enharmonic spelling. Out-of-range pitches fail without clamping. Accidentals, key signature context and display state are recalculated by engine. Chord-tone insertion rejects an already existing sounding pitch rather than creating duplicate unisons. Removing a selected tone preserves other tones; removing the last makes an equal-duration rest. New notes replace an existing rest or join a selected chord; arbitrary insertion between rhythmic events is deferred.

First release blocks editing tied notes and notes with unsafe relations rather than breaking ties. Deletion/replacement also blocks if attached annotations cannot remain safely anchored. Every change is one undo unit.

## Exact rhythm and duration changes

Duration changes affect a whole chord/rest event, never one tone independently. Values: whole through 64th, zero to two dots. Denominator is notation value; actual timing is an exact fraction of a whole note:

```text
duration(denominator, dots) = (2^(dots+1) - 1) / (denominator * 2^dots)
```

Baseline editing applies to ordinary events outside tuplets, ties, grace groups, tremolos and irregular/pickup measures. Display irregular measures accurately but disable their duration/structural operations until certified. Full-measure rest can be subdivided only through the native measure-aware operation, never treating its displayed whole-rest glyph as fixed four-quarter timing.

No automatic ripple, cross-bar split, tie generation or overwrite of other sounding notes. Other voices/staves do not move.

```text
oldEnd = onset + oldActualDuration
newEnd = onset + requestedDuration
if newEnd > actualMeasureEnd: RHYTHM_CONFLICT
if shortening:
  replace freed interval [newEnd, oldEnd) with native beat-aware rests
if lengthening:
  inspect [oldEnd, newEnd) in SAME staff and voice
  require complete coverage by ordinary rests with no lyrics/harmony,
    unsafe relations, staff-state changes or other anchored objects
  consume covered rests; split final rest exactly if needed
native-rewrite affected rest span -> recompute beams/spacing
assert event onset unchanged and all other sounding onsets unchanged
assert voice timing valid -> commit, otherwise rollback
```

Use native rest spelling, including beat boundaries. No floating point tick arithmetic. For implicit voice gaps, command is blocked until the native adapter can prove an equivalent explicit-rest span. Other voices can remain implicit if engine accepts them; do not fill entire score with synthetic rests on import.

## Harmony/chord symbols

Select chord/rest anchor in a staff/voice and edit in inspector or Enter on an existing harmony. Ordinary spelling examples such as `Cmaj7`, `F#m7`, `Bb7/D` illustrate text parsing only; no sequence or song is implied. Use native harmony parser for parsed chord semantics. Unknown syntax may be stored as native literal harmony text only if desktop round-trip proves it is preserved; show “Literal chord symbol.” Otherwise return INVALID_TEXT. Empty input removes the selected harmony. Do not transpose symbols when editing a note. Multiple existing harmonies at the same anchor must be explicitly selected; Add is disabled when it would create an ambiguous duplicate. Rich formatting is preserved but not overwritten by plain-text editing in the baseline.

## Lyrics

Anchor a lyric syllable to a chord event (not individual tone), with verses 1..8. Edit Unicode text and syllabic state explicitly. Empty text removes that verse item. Space commits and moves to the next ordinary chord in the same staff/voice; Shift+Space moves backward. Hyphen button commits with begin/middle/end syllabic choice; it never rewrites neighboring syllables silently. Plain text can include punctuation; entering a hyphen in the field is literal unless the button is used. Enter commits without advancing, Escape restores the original field value. At the last chord, commit and stay. Rest events cannot receive lyrics.

Imported melismas, native lyric span relations, multiple conflicting lyric records or rich-text syllables remain protected; show reason and preserve them. Do not split words automatically, translate lyrics or infer missing lyrics.

## Measures

Measure operations apply across **all staves and voices** in the master score. Inspector selection of a range is separate from note multi-selection. Insertion accepts 1..32 blank measures before selected measure, or append after final measure. Native engine creates full-measure rests in primary voice for every staff, retains instrument/staff identity and inherits the effective meter/key/clef at that boundary. Existing explicit signature changes remain anchored to their original measure; new measures inherit the preceding effective state (at score start use initial state). Native engine renumbers measures and shifts downstream anchors without changing musical relationships.

Deletion removes a contiguous inclusive range and its contained events/annotations from all staves. Require confirmation giving count/range; reject deleting the last remaining measure. Undo restores entire range in one transaction. Never renumber staff IDs or conflate display measure number with array index.

Baseline structural capability is conservative: block operations affecting pickups/irregular measures, local meter changes, repeats/voltas/jumps, frames or layout breaks at the boundary, multi-measure rest relationships, cross-boundary ties/spanners, linked staves/excerpts unless propagation has passed certification, or unknown timed references. “Affecting” means insertion boundary inside an interval or deletion intersecting it; when dependency extent cannot be determined, block structural edits for that document. Do not detach spanners or delete part data to make insertion succeed. Later support adds certified native operations and tests rather than relaxing checks globally.

## Invariants and transactions

After each operation verify: valid score ownership; no dangling references; aligned master measure sequence for all staves; supported exact voice timing; no duplicate identities; harmony/lyrics still anchored; unaffected sounding notes unchanged; native styles/resources still present. Commands report affected measures, fresh selection, token and capabilities. Rejected commands leave semantic snapshot, history and revision unchanged. Undo/redo must restore all changed relations and metadata, not just visible glyphs.

If validation requires loading an exported snapshot to detect corruption, perform it in tests and release gates; use cheap native invariants for interactive commands. Never run a full desktop-equivalence test on every keystroke.
