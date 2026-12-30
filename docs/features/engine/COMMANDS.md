# Score projection and native editing algorithms

Prerequisites: [BRIDGE](BRIDGE.md), [EDITING](../EDITING.md), [DATABASE](../../DATABASE.md). EDITING owns user-visible behavior; this document specifies native planning, dependency checks and executable proof obligations. Do not treat the pseudocode as upstream API calls.

## Native graph projection

Obtain the master through the owning NotationProject. Iterate master Parts and ordered Staves, then the master measure sequence, excluding frames/nonmeasure MeasureBase objects from score-wide measure count. Display measure numbers are labels; IDs/order indices are separate. Every master measure has one actual exact duration and staff/voice-local contents. Never count global `<Staff>` tags, embedded part measures or staff-measure XML records as master measures.

For each measure walk native chord/rest segments by exact tick. For each visible staff, examine its four voice tracks. Native track convention must be source-verified (expected staff*4+voice); centralize conversion and test it on piano and multi-voice fixtures. Ignore absent elements as implicit voice space, not full-measure rests. Segment includes other staff-state/annotation objects; project them separately rather than counting every segment as a chord/rest event.

Event fields:

```text
offset = native event absolute tick - native measure start tick
duration = native actual duration, in whole notes as reduced rational
notationDuration = denominator/dots/fullMeasureRest marker
owner staff ID, voice index, measure ID
kind = chord/rest (protected events may have extra diagnostic flags)
chord -> ordered notes with written pitch + sounding MIDI + native relation flags
lyrics -> anchor chord ID, verse, syllabic state, plain/rich/melisma flags
harmonies -> explicit annotation IDs at anchor, native parse/literal state
```

Ticks use native Fraction conversion, not a fixed assumption that every tick unit is one quarter. Project exact numerator/denominator into safe JS integers. Reject overflow rather than rounding. Keep notation and actual durations distinct: whole-rest glyph != four-quarter measure duration, tuplets != nominal duration. Tests compare all onsets/durations to desktop/native inventories.

Native lyric verse uses zero-based indices where confirmed by implementation; TS/UI verse is 1..8. Bridge converts `nativeVerse = requestedVerse - 1` and projects +1, with tests on first/eighth verse. Unknown/out-of-range imported verses remain preserved and read-only, not silently remapped. PlainText is native text extraction for display only; do not round-trip rich text through plainText.

Projection returns selected-measure event detail on demand, not the entire score graph on every change. Summary contains master counts, staff/instrument metadata, title, schema and compatibility. Full dependency scans may be native internal indices. Update capabilities/selection and regenerate IDs after every edit/undo/redo. DTOs never expose mutable native handles.

## Capability analysis

Build a dependency index at load and invalidate/rebuild after content changes. Capture: tie chains, tuplets, grace/tremolo groups, cross-staff relations, ottavas/transposition contexts, repeat/volta/jump intervals, staff-local signatures, excerpts/linked elements, lyric melisma intervals, annotation/rich-text ownership, irregular measures, layout breaks/frames and unknown timed native types. Preserve imported data whether or not UI edits it.

Return per-operation `{allowed,reasonCode,explanation}` for selected object/boundary. Native execution recomputes against live graph even if UI already has the report. A global unsafe serialization feature disables all mutation/edited export. Otherwise use the edit's dependency closure:

| Operation                   | Required closure                                                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Pitch                       | Note, chord owner, spelling/transposition context, linked note equivalents, tie/cross-staff/ottava relations           |
| Duration / rest replacement | Whole event, contiguous affected voice interval, annotations, beams and all intersecting rhythmic/spanner dependencies |
| Add/remove chord tone       | Chord plus note relation and linkage set; annotations if last note becomes rest                                        |
| Harmony                     | Selected annotation/anchor, linked annotations and text style metadata                                                 |
| Lyric                       | Selected verse item/chord, syllabic/melisma links, linked lyrics and text styles                                       |
| Insert/delete measures      | All staves, boundary state, intersecting/global timed references, excerpt master-to-part mappings                      |

Reasons should identify actionable feature, e.g. `TIED_NOTE_PROTECTED`, `REST_SPAN_OCCUPIED`, `LINKED_PART_UPDATE_UNPROVEN`, `IRREGULAR_MEASURE`, `RICH_TEXT_PROTECTED`, `UNKNOWN_TIMED_REFERENCE`; these are detail reason codes under API UNSAFE_EDIT/RHYTHM_CONFLICT/UNSUPPORTED_FEATURE, not new top-level errors. UI displays reason without XML/object dumps.

## Command implementation recipes

For every recipe: validate exact parameter keys/ranges; resolve fresh expected-kind IDs; confirm capabilities; compute no-op; plan changes; perform one native undo transaction; verify permitted delta/invariants; publish fresh token/selection/invalidated layout. A direct setter on a live item is not sufficient merely because it renders correctly.

### Explicit pitch and semitone/octave shifts

1. Resolve Note, master owner, track and Chord. Reject microtonal/tab/percussion/cross-staff/tied/unsafe ottava contexts and unverified link propagation.
2. For explicit pitch, validate step A–G, alter -2..2, octave -1..9. Convert written pitch and key/instrument context through native spelling/transposition helpers. Obtain sounding pitch, TPC1 and TPC2 together. `Score::undoChangePitch(note,pitch,tpc1,tpc2)` is observed; the helper path deriving these three values must be traced from existing native input/transpose code and recorded/tested. Never hardcode guessed TPC enumeration or mix written/concert spelling.
3. For semitone shift, use native selection plus pitch command path only if it affects exactly the selected note and preserves our semantics; otherwise use native pitch utility + explicit undoChangePitch. Octave shift preserves letter/accidental and moves written octave, respecting instrument context. Verify effective key spelling decisions by fixture.
4. Reject resulting sounding MIDI outside 0..127 and duplicate sounding tone within that chord. Imported duplicates are preserved but not created. Explicit enharmonic change with unchanged sounding MIDI is a real spelling edit, not a no-op.
5. Apply native undo-aware change, recalculate accidentals/beams/layout through native services, update links where certified. Assert selected written/sounding pitch changed as intended, event onset/duration and other notes unchanged, styles preserved. Undo restores all spelling fields.

### Duration and dots

1. Resolve ChordRest. Chord-level operation changes all tones' shared duration. Reject tied/tuplet/grace/tremolo/irregular measure and unsafe link context. For full-measure rest use actual meter-aware duration.
2. Compute new actual Fraction from denominator/dots using EDITING formula. Determine `[onset,oldEnd)`, `newEnd`, measure end. Do not infer available space from visual spacing or lack of rendered noteheads.
3. Shortening frees `[newEnd,oldEnd)`. Lengthening requires a complete explicit-rest cover `[oldEnd,newEnd)` in the same staff+voice. Reject sounding events, implicit gaps, annotated rests, intersecting unknown references, or boundary state changes. At final covered rest, retain remainder as exact rest. A harmony/lyric attached to a rest makes consuming it unsafe.
4. Construct a native edit plan listing old event duration, rest spans consumed, remainder spans, preserved anchors and expected sounding-onset inventory. `changeCRlen` overloads exist, but may rewrite more than requested: trace/test implementation before selection. Prefer a proven native operation that realizes the plan; otherwise add focused native undo commands that reuse upstream rest spelling routines. Do not create arbitrary XML rest durations or imitate a native writer in TS.
5. Commit the plan in one macro. Use native beat-aware rest splitting and beaming. Verify voice timing sums and exact gap/overlap invariants in the affected interval, all other sounding onsets unchanged, no event spills into the next bar. Reject before mutation if plan cannot be proved; rollback on invariant mismatch.

Required duration fixture grid: each value/dot combination that fits; simple/compound meter; shorten multiple tones; consuming/splitting multiple rests; end exactly at bar; fail one unit beyond bar; another voice untouched; annotations preserved; pickup/full-measure rest distinction. Test absence of explicit rests separately (the user's supplied score has no explicit rests in inspected master XML).

### Replace rest / add chord tone / remove note

- Replace rest: retain event onset/actual+notation duration, track and supported annotations; use native `setNoteRest` or a proved equivalent. Configure all NoteVal/spelling fields through native pitch conversion. Do not make a quarter note because the input state default duration was a quarter. Reject if replacement would detach protected material.
- Add chord tone: create a native Note with the same owning Chord/track and derived pitch/TPC. Initialize not-yet-inserted object using factory/default style conventions, then transfer ownership through native undoAddElement path. On failure before insertion, release object using the correct factory ownership convention. No unattached leaked Note pointer. Duration belongs to existing chord.
- Remove note: for multi-tone chord, native undoRemoveElement on selected note only, with safe relation closure. For final note, replace event with equal-duration ordinary rest via native command, preserving only certified compatible annotations. If lyric/harmony ownership cannot transfer without loss, block. Deleting a note is not deleting measure time.

After each: compare expected chord tone count, pitch inventory, onset/duration, annotation anchoring and native link relationships. Undo must restore the exact original chord/rest category and properties.

### Harmony annotations

1. Resolve selected existing harmony or event anchor. API `setHarmony` uses anchorId; refine anchorId to accept an explicit harmony ID **or** a chord/rest event ID. Existing harmony ID selects exactly that record; event ID means add only if no conflicting harmony already exists. Query exposes both choices. Do not update the first annotation found arbitrarily.
2. Validate <=256 Unicode scalars, no linebreak/NUL/controls. Empty removes selected existing harmony; empty on an empty event anchor is no-op. Rich text or complex subtype is protected unless its complete editing path is certified.
3. Trace `Harmony::setHarmony`, native Harmony property handling and native text-edit undo path. New object can be initialized before undoAddElement. Existing live harmony must use the appropriate undo command/property change covering parsed root, bass, description ID, text and style flags. Calling setHarmony alone might change several internal fields without undo; prove full rollback/redo.
4. Native parse success returns normalized display and semantic state. Parsing must not change user's entered spelling silently beyond documented native formatting. Unparsed symbol can be literal only through native writer-proven fallback. If unsupported return INVALID_TEXT with draft intact.
5. Verify anchor tick/track, parsed root/bass or literal text, linked annotation semantics and styles after desktop reopen. Note pitch changes do not transpose harmonies.

### Lyrics

1. Resolve Chord and requested verse; select exactly one native lyric item. Multiple native items in same verse is ambiguity/protected state. Reject rest, melisma/rich-text or unproven linked item.
2. Validate <=1024 scalars and syllabic enum; map verse 1..8 to native indexing as verified. Native setVerse/setSyllabic/setPlainText exist, but setters on existing objects are not undo commands.
3. New Lyrics object: create through native factory, set parent Chord and correct track, initialize verse/text/syllabic while unattached, then insert through undoAddElement. Existing object: use native text/property undo path covering text, verse and syllabic state together. Empty removes only selected verse via native undo removal.
4. Encode plain text through native plainToXmlText/text property path; never set raw XML from user text. Imported style remains unchanged. Rich text is preserved/read-only rather than flattened.
5. Native command returns fresh lyric/chord selection. UI Space navigation occurs after committed command via ordered same-staff/voice next chord, never by appending a literal space during IME composition. Syllabic controls affect only explicitly selected item; do not silently “repair” neighboring words.

### Insert measures

1. Resolve master boundary: before ID or append. Check 1..32 count and resulting master measure limit. Derive preceding effective meter/key/clef/part mapping at every staff. At start inherit initial state. Existing signature changes stay on their original measures.
2. Dependency scan includes every staff, linked part, crossing interval and staff-local meter context. Baseline blocks complex boundaries per EDITING. Do not reinterpret display measure numbers as index.
3. Trace `Score::insertMeasure` arguments/defaults and its command ownership. Insert native measure type with actual/nominal lengths, full-measure primary-voice rests, all staves aligned. Do not assume repeated calls preserve insertion order/anchors: plan final order then verify returned measure sequence.
4. One undo macro for whole requested count. Native renumber and downstream reference shift, then verify inherited state, original note/annotation order and all surviving relation endpoints.

### Delete measures

1. Resolve first/last IDs on ordered master sequence, contiguous inclusive range, nonempty remaining score. API range is inclusive; native deleteMeasures must be tested for its exact endpoints. Reject inverted range and protected cross-boundary references before mutation.
2. Native deletion removes contained events/annotations while preserving unrelated regions. Do not rely on `preserveTies` default to meet project safety: crossing ties are blocked until specifically certified. Inspect first-surviving measure state; avoid leaking/deleting signature/clef context from removed measures incorrectly. Baseline blocks unsafe state-boundary cases.
3. Undo restores measures, linked relationships, layout-affecting properties and all contained content as one action. Select first surviving adjacent measure; IDs are regenerated.

## Linked excerpts and global invariants

User-supplied sample has a packaged lead-sheet excerpt. “Master editable” is insufficient if part files become stale. Initially block each mutation family whose native propagation/writer handling has not passed a linked-excerpt fixture. Enable independently only when source and tests show mapping, changed linked pitches/text/rhythm and undo are correct. Structural editing may remain blocked even when pitch/text works. Never regenerate arbitrary excerpts from visible parts as a workaround; native generation may replace custom layout/content.

Invariant checklist for all commands: owner/parent/track valid; master measure order shared by staves; exact supported timing; valid native ties/spanners/links; annotation anchors; spelling fields consistent; unknown/preserved content unchanged; no unintended style rewrite. Cheap native assertions run interactively, independent semantic inventories run in tests. Debug builds assert more deeply; release rejects invalid plans safely. Native update/layout failures are not hidden behind a successful response.
