# Native editing bridge implementation tasks

Read [FINISHING_PLAN](FINISHING_PLAN.md). These tasks expand EB03–EB10; the existing [BRIDGE](BRIDGE.md) and [COMMANDS](COMMANDS.md) own ABI/musical algorithms. Native score objects remain authoritative. The C++ paths below are new project files unless identified as upstream. No listed `mw_*` function currently exists.

## Source and module map

| Project code to create               | Responsibility / upstream code to inspect                                                                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine/bridge/abi.h`, `abi.cpp`     | C exports, bounded dispatch, stable errors; `web/wasmres.*`, C export block in `web/main.cpp`                                                             |
| `context.h`, `context.cpp`           | Shared NotationProject owner, session/revisions/tokens, private handle registry; `web/main.cpp::s_projects/projectOf/makeCurrent/_load`                   |
| `ids.h`, `ids.cpp`                   | Typed ID registry, revision invalidation and selection locators; master graph ownership                                                                   |
| `projection.cpp`                     | Summary/measure/selection DTOs, exact fractions and written/sounding pitch; `src/engraving/dom`                                                           |
| `capabilities.cpp`                   | Native dependency closures and operation restrictions; links, spanners, repeats, text ownership                                                           |
| `geometry.cpp`                       | Native page coordinates, element bounds and deterministic candidate ordering; layout data and `web/importexport/positionjsonwriter.*` as a reference only |
| `transaction.cpp`                    | One macro, rollback, undo/redo, history tokens and eviction; `src/engraving/editing/cmd.cpp`, `undo.*`                                                    |
| `commands/pitch.cpp`, `tones.cpp`    | Native spelling and pitch/tone/rest replacement; `editing/edit.cpp`, `cmd.cpp`, native pitch/TPC helpers                                                  |
| `commands/duration.cpp`              | Exact edit plan and beat-aware explicit-rest rewrite; `cmd.cpp::changeCRlen`                                                                              |
| `commands/harmony.cpp`, `lyrics.cpp` | Parsed/literal harmony and lyric text/property undo; native Harmony/Lyrics/TextBase implementations                                                       |
| `commands/measures.cpp`              | Whole-score structural edits; `editing/edit.cpp::insertMeasure/deleteMeasures` and linked excerpt support                                                 |
| `serialization.cpp`                  | Pure frozen native serialization and resource access; `web/main.cpp::_saveMsc`, native writer/project code                                                |

Add these sources through a checked upstream CMake integration patch (`target_sources(webmscore ...)` and required include paths). Do not copy the entire upstream tree into the repository. `main.cpp` currently hides ownership helpers as file-static symbols: add a small explicitly declared internal ownership service or call bridge hooks from that translation unit. A separate `.cpp` cannot link to file-static functions by guessing `extern` declarations. Keep upstream ownership registries and bridge Context references synchronized; avoid a second independently owning score graph.

## NE01 — ABI, adapter and owning document context

- **Objective:** Implement the safe project boundary before exposing score operations.
- **Dependencies:** RT04, APP01. RT05 captures every resulting patch/build identity.
- **References:** BRIDGE ownership/ABI/memory; API validation and errors; DATABASE document identity.
- **Affected components:** ABI/context modules above; upstream ownership/CMake patches; `src/engine/NativeAbi.ts`, `EngineAdapter.ts`; ABI tests.
- **Implementation instructions:**
  1. Add the exact BRIDGE exports: mw_info, mw_open, mw_dispatch, mw_export, mw_close. Use C linkage and verified KEEPALIVE/export settings. Add a smoke that inspects actual instantiated exports, not just source declarations.
  2. Implement nonzero monotonic private handles and Context ownership. Only register after load succeeds; on failure remove temporary resources and all owning references. Fix the native current-project context before each applicable operation. Never expose a pointer or native handle in application DTOs.
  3. Preserve WasmRes header/payload ownership. The adapter allocates UTF-8/binary inputs, calls native synchronously, checks the result pointer/range/status/length, copies output before any allocation can grow memory, validates it, and frees each input/result exactly once in finally. Allocation failure/invalid ABI terminates the worker if native state is uncertain.
  4. Implement native request validation independently of TS. JSON input is bounded by BRIDGE, strict UTF-8 and exact field schemas. Reject duplicate JSON keys before QJson materializes object maps. Implement a bounded grammar-aware token pass or an already present duplicate-aware parser; a regex over JSON strings is not sufficient. Reject unknown discriminants and unsafe integer ranges before dereferencing IDs.
  5. Define project native error transport codes after inspecting upstream Ret values; record a noncolliding range in abi.h and adapter tests. Ordinary domain errors carry sanitized AppError data; unknown transport codes are faults. Never accidentally return an error JSON payload as downloaded score bytes.
  6. Implement close idempotence at the adapter, resource cleanup and final worker termination. Shared project ownership is released through the observed upstream path exactly once. Record initialization services that are module-lifetime rather than document-lifetime.
- **Testing requirements:** Unknown/stale handle and foreign session; invalid lengths/JSON/UTF-8/duplicate keys; malformed result header; injected malloc/parse/native failure; close twice; open after failed candidate; allocation/free accounting and repeated disposal.
- **Acceptance criteria:** Typed adapter methods cross the actual WASM ABI, every success/failure has correct ownership, and failure never leaves an apparently usable partially constructed document.

## NE02 — Graph projections, capability index and page geometry

- **Objective:** Give UI/tests accurate read-only identities and safe operation availability.
- **Dependencies:** NE01.
- **References:** COMMANDS graph/capability sections; BRIDGE IDs; DATABASE DTO schemas; UI overlap selection.
- **Affected components:** ids/projection/capabilities/geometry modules; snapshot/queryMeasure/select/layout/renderPage/hitTest handlers; EF01–EF15 expected inventories.
- **Implementation instructions:**
  1. Walk the owning master graph, excluding frames and excerpt copies from master measure counts. Verify track-to-staff/voice conversion. Project exact native fractions as reduced safe-integer rationals; never silently round.
  2. Create current-revision IDs for measures/events/notes/annotations. Check session/revision/type/owner before pointer access. Registry ordinals do not reset within a session. After mutation, invalidate every public element ID and regenerate projections.
  3. Project title, source/writer schemas, parts/staves, timing, notation duration, pitch/spelling, harmony records, lyric verses and native relation flags using DATABASE definitions. Query one selected measure on demand. Do not serialize the entire graph on every selection.
  4. Build a native dependency index for ties, tuplets, grace, tremolo, ottava, cross-staff, linked parts, repeat/spanner ranges, local state, rich text/melisma, irregular measures and unknown native element classes. Recompute/invalidate after changes. Unknown unsafe dependencies fail closed for affected edits while preserving content.
  5. Implement layout generation separately from content revision. Geometry is valid only for the current completed content/layout pair. Project native page units and page-relative bounds for noteheads, rests, chords, harmony, lyrics and measure boundaries. Existing measure/segment position JSON is insufficient for individual notehead selection.
  6. Hit-test with BRIDGE/INTEGRATION coordinate conventions; return all relevant overlap candidates in deterministic order with labels and current IDs. Do not resolve overlapping voices by choosing a random bounding box. Return STALE_LAYOUT for an obsolete generation.
  7. Do not pretend layout is read-only if upstream applies native content changes: investigate and keep those effects outside user history only when verified as derived layout data.
- **Testing requirements:** Independent inventories of piano/multiple voices/transposing instrument/verses/excerpt fixtures; offset/fraction bounds; stale ID/type/owner failure; overlapping noteheads; several pages and native coordinate origins; protected capability reasons.
- **Acceptance criteria:** Projected IDs identify the expected native objects, geometry agrees with rendered pages, and capability information never authorizes an operation the native executor would permit only unsafely.

## NE03 — Atomic commands, undo/redo and content tokens

- **Objective:** Make every user edit one recoverable native transaction.
- **Dependencies:** NE02.
- **References:** BRIDGE transaction pseudocode; API ordering; DATABASE history cap/token semantics; TESTING oracle.
- **Affected components:** transaction module, history handlers, command dispatcher, selected-object restoration; fixture oracle support.
- **Implementation instructions:**
  1. Inspect actual startCmd/endCmd/undoRedo and EditData requirements in upstream editing/cmd.cpp. Write transaction ownership notes for each candidate primitive, including whether it starts nested macros or changes current selection/input state.
  2. Implement validate → capability/plan/no-op → start one macro → undo-aware changes → invariant checks → end/commit → revision/token update → fresh projections. Do not increment revision or push an undo entry on no-op/rejection.
  3. Roll back through the native supported path if application/invariant validation fails before commit. Compare graph/history to the before inventory. If rollback fails, terminate the worker; do not publish a normal rejected response with a corrupted live score.
  4. Map native history positions/branch generations to opaque content tokens. Undo/redo increments monotonic revision but restores the earlier token. Branching discards redo mappings. Enforce DATABASE's native history cap using a proven eviction/accounting mechanism, not by truncating a JS token array.
  5. Capture selection as a validated native-supported locator/structural hint before mutation; resolve after commit or history operations. Never dereference a pre-undo pointer. Projection failure after successful commit has uncertain presentation but a committed revision; treat it as a refresh/crash path, never automatically retry the edit.
  6. Build the independent inventory comparison helper now. For every following command use the required before/after/undo/redo/rejected snapshots and a fixture-defined permitted delta.
- **Testing requirements:** No-op; injected failure after first native change; failed rollback; projection failure after commit; undo to clean token; redo; branching; cap eviction; selection deletion; stale ID/revision; duplicate transport delivery once APP04 exists.
- **Acceptance criteria:** Each action is exactly one native undo unit, history tokens reflect true states, and rejected edits leave graph/history/revision/token unchanged or explicitly crash safely.

## NE04 — Pitch, chord tones and rest replacement

- **Objective:** Implement setPitch, shiftPitch, replaceRest, addChordTone and removeNote.
- **Dependencies:** NE03.
- **References:** COMMANDS pitch/tone recipes; EDITING pitch; API enum bounds; EF01–EF04/EF08/EF13.
- **Affected components:** pitch.cpp, tones.cpp, pitch helper adapters and capability tests; native symbol ledger.
- **Implementation instructions:**
  1. Trace the native helper path from written step/alter/octave plus instrument/key context to sounding pitch and both tonal pitch classes. Record exact functions/signatures. Observed undoChangePitch is an application primitive, not the complete conversion algorithm.
  2. Use native spelling for semitone shifts; keep letter/accidental semantics for octave shifts as documented. Reject out-of-range sounding MIDI and duplicate chord tones. An enharmonic respelling is not a no-op merely because MIDI is unchanged.
  3. Create new Note objects through native factory/parent conventions and transfer ownership with native undo insertion. Initialize unattached objects safely; never use direct live-object setters to bypass history. Preserve chord/rest onset, track and exact duration.
  4. For final-tone removal use a proven native equal-duration rest replacement, not time deletion. Preserve supported annotations or reject when safe transfer cannot be proved. For replaceRest, explicitly supply the imported rest's duration rather than the input state's default note value.
  5. Apply native accidental/layout updates and certified link propagation; protect unproven ties, microtones, tab/percussion/cross-staff/ottava contexts. Do not silently strip unsupported relations.
- **Testing requirements:** Every command has success/no-op/rejection/undo/redo/export-reopen; boundary pitch, enharmonic/transposing context, multitone/final tone, annotated rest, unsafe relation and linked-part behavior. Compare unaffected events/styles.
- **Acceptance criteria:** All five commands work on the simple certified subset with accurate written/sounding spelling, unchanged timing and no ownership leaks or annotation loss.

## NE05 — Exact duration and dot editing

- **Objective:** Implement setDuration without overwriting other sounding events.
- **Dependencies:** NE04.
- **References:** COMMANDS duration recipe; EDITING exact rhythm rules; EF05–EF08.
- **Affected components:** duration.cpp, affected-interval planner, native rest-spelling adapter, invariant tests.
- **Implementation instructions:**
  1. Compute desired native Fraction from denominator/dots and compare onset/end to actual measure boundaries. Separate notation value from full-measure rest duration. Reject unsupported irregular/tuplet/tie/grace contexts before mutation.
  2. Construct a side-effect-free interval plan containing affected event, safe explicit rests consumed, exact remainder spans, preserved anchors and expected unchanged sounding onsets. Implicit missing voice space is not editable rest cover.
  3. Shortening fills the freed span with native beat-aware rests. Lengthening consumes only complete adjacent safe explicit rest cover and splits the last remainder if needed. Reject a note, annotated rest, state boundary or unknown dependency in that interval.
  4. Trace both changeCRlen overloads and all rewrite/input-state effects. Select an overload only after it satisfies the plan; otherwise implement focused undo commands reusing native spelling primitives. Do not ask a general desktop command to ripple time and hope the output matches.
  5. Validate exact gap/overlap/measure-duration invariants and unaffected voice/staff sounding onsets inside the transaction. Use the certified native rollback path on mismatch.
- **Testing requirements:** Every supported value/dot combination that fits; simple/compound meter; shorten/fill; lengthen across/split multiple rests; exact bar edge/one-over; implicit gaps; annotated rests; another voice unaffected; failure rollback and native reopen.
- **Acceptance criteria:** The documented conservative algorithm works for supported explicit-rest spans; unsafe spans reject unchanged; at least the mandatory simple duration cases pass, rather than disabling the whole family.

## NE06 — Harmony and lyric annotation editing

- **Objective:** Implement setHarmony and setLyric with full native undo and anchoring.
- **Dependencies:** NE03 and NE02; can proceed independently of duration after transaction proof.
- **References:** COMMANDS harmony/lyric recipes; API text rules; EDITING; EF09/EF10/EF13.
- **Affected components:** harmony.cpp, lyrics.cpp, native text/property undo adapters; matching DTOs/capability tests.
- **Implementation instructions:**
  1. Resolve explicit Harmony IDs for editing/removal; an event ID is add-only when no conflicting existing symbol exists. Query exposes multiple symbols rather than choosing the first one. Validate bounded Unicode text, controls and lone surrogates at TS and native boundaries.
  2. Trace Harmony parsing and undo property handling for root/bass/description/literal text/style flags. New unattached objects may be initialized before undoAddElement; existing live objects need an undo-aware path covering every changed field. Demonstrate parse success and either a native preserved literal fallback or explicit INVALID_TEXT.
  3. Resolve lyric by chord plus native verse; convert UI 1..8 to verified native index. Implement insert/edit/remove and syllabic state in one transaction. Rich text, melisma and ambiguous verse collisions remain protected unless independently certified.
  4. Escape plain text through native supported interfaces. Do not HTML-decode, silently normalize Unicode, flatten rich native XML or attach lyrics to rests. Empty text removes only the selected object/verse. Pitch edits must not transpose harmony automatically.
  5. Certify links independently for harmony and lyrics. Preserve the user's draft on domain rejection through APP07.
- **Testing requirements:** Parsed/slash/literal/duplicate harmony; empty removal; emoji/combining characters and limits; CRLF/TAB/control behavior; verses 1/8; rich/melisma protection; failed parse; undo/redo and desktop persistence of text/anchor/semantic fields.
- **Acceptance criteria:** Both annotation families work on ordinary content with native semantic/text fidelity and no arbitrary same-anchor targeting.

## NE07 — Score-wide measure operations and excerpt safety

- **Objective:** Implement insertMeasures/deleteMeasures across all staves and qualify linked behavior per command family.
- **Dependencies:** NE04, NE05, NE06.
- **References:** COMMANDS structural/link rules; EDITING boundaries; EF11–EF13.
- **Affected components:** measures.cpp, boundary/dependency planners, per-family linked excerpt capability table and tests.
- **Implementation instructions:**
  1. Trace insertMeasure overloads/options and deleteMeasures endpoint conventions. Record inclusive/exclusive behavior and transaction ownership from actual native calls. Convert the API's inclusive range deliberately; do not infer semantics from method names.
  2. Plan insertion before current measure ID or append on null; validate count and post-insertion limits. Insert native ordinary measures, inherited state and appropriate full-measure rests across master staves. Plan deletion with at least one surviving master measure.
  3. Analyze intersecting ties/spanners/repeats/voltas/jumps, local signatures, frames/layout breaks, irregular measures and excerpt mappings. Apply the documented conservative boundary policy; reject before starting the transaction when references are unproven.
  4. For every command family, test whether native operations update existing linked custom excerpts. Record allow/protect decisions independently. Never regenerate/delete a customized excerpt or merge stale original part XML after a master edit. A score with a linked excerpt can still load even when some edits are protected.
  5. Verify post-edit master ordering, shared measure boundaries, inherited signatures, relevant anchor relocation, link consistency and complete one-step undo.
- **Testing requirements:** Start/middle/end/appended insert; one/multiple measures; beginning/middle/end deletion; final-measure rejection; multistaff alignment; signature inheritance; protected boundaries; linked master/part semantic and style preservation through undo/export/reopen.
- **Acceptance criteria:** Safe structural cases and every required edit family are demonstrated; custom parts survive or affected operations are explicitly protected without silent loss.

## NE08 — Pure native serialization and preservation contract

- **Objective:** Turn the proven native writer into safe edited/native exports.
- **Dependencies:** NE04–NE07 and APP02. RT04 provides preliminary writer evidence only.
- **References:** NATIVE_FILES; INTEGRATION package-role/frozen-export sections; DATABASE dirty tokens; TESTING independent oracle.
- **Affected components:** serialization.cpp, FileGateway/PackageRoles/ExportValidator; resource retention patch if needed; certified package-role table; export tests.
- **Implementation instructions:**
  1. Serialize the master at the requested current revision through the same exclusive queue. Capture revision/token and inspect live graph/history before/after. Treat writer-induced metadata/style/selection/history changes as a bug or explicitly reviewed native serialization behavior, not an edit to hide from undo.
  2. For unchanged same-format documents return an independent copy of exact original bytes, after admission and compatibility checks. Different-format export still requires native serialization and resource eligibility checks. This fast path does not replace edited-export proof.
  3. Classify native writer-owned root/style/part/settings entries, opaque resources, caches and forbidden content by certified schema. Preserve classified opaque bytes only; do not append every original ZIP entry. Collisions/unknown roles that prevent safe preservation block edited export.
  4. Retain required virtual image/style resources until document close. Verify part XML and resource references in the newly written package. Native-generated part/style records are authoritative; never overlay stale originals onto them.
  5. Emit MSCX only when all required resources can be represented safely by the approved standalone-file contract; otherwise explain why MSCZ is required. The inspected `_saveMsc(..., compressed=false)` merely extracts root XML and cannot by itself prove resource-safe MSCX.
  6. Reopen edited output in an isolated validator worker, re-run admission, compare intended semantic inventory/resources and enforce measured peak-memory strategy. On failure keep the live document dirty and unchanged; do not offer corrupt bytes or set the clean token.
  7. Record source/writer schema and upgrade warning. Do not advertise blanket MuseScore 4 compatibility from a version ceiling. Writer upgrade must be shown before download is offered.
- **Testing requirements:** No-op byte equality; edited bytes actual native/desktop reopen; style/excerpt/resource checksums; unknown collision; MSCX resource refusal; writer/reopen failure; stale export request; native purity; memory under two-module validation; original hash unchanged.
- **Acceptance criteria:** Edited exports carry the independently expected changes and preserved unrelated content, or fail with a clear safe restriction. The live graph/history/token never changes merely because serialization ran.
