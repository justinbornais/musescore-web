# Internal API and contracts

U06 adds the revision-checked `execute` command `{ kind: 'transposeScore', fifths: number }` for a whole score. `fifths` is a signed integer from −7 to +7. Native MuseScore chooses the closest chromatic and diatonic interval to that concert signature, then changes notes, key signatures and harmony roots and slash basses in one undoable transaction. A viewer preview uses a candidate loaded from the original bytes and commits only after the transformed page renders successfully.

U04 adds `dragPitch(noteId, steps)`, `setArticulation(chordId, articulation)` (native toggle) and `setSlur(chordId, enabled)` commands. Duration denominator 0.5 denotes a breve; duration DTOs are reduced exact fractions, but meter numerator/denominator retain their spelling. Native selection is projected after mutations. Note projections include native staff half-space `dragStep`; events include articulation symbols and starting slur destinations; harmony includes parsed root step/alter; summary `notationSignature` verifies notes, timing, articulations, slurs and harmony roots on export. See [INTERACTIONS](features/INTERACTIONS.md).

**Implementation update, 2026-12-30:** this API is now backed by the real native worker. Executable contracts live in `src/domain/contracts.ts`, `src/domain/dto.ts`, `src/engine/engine.worker.ts` and `engine/bridge/project_bridge.inc`. Summaries additionally include native style and linked-part signatures, measures include time signatures, hit candidates include their owning measure ID and exports identify writer schema. These derived fields support independent export verification and cross-measure selection. See [RELEASE_REPORT](RELEASE_REPORT.md); missing-component descriptions below are historical design context.

No HTTP application API is planned. Static assets use normal HTTPS GETs. This file specifies a **new project-owned interface**, not an existing webmscore API. See [ENGINE](features/ENGINE.md) for binding work and [DATABASE](DATABASE.md) for DTOs.

Current implementation checklist: [API_COMPLETION](features/engine/API_COMPLETION.md) specifies every missing method/result, all ten native command paths, transport validation and state/replay repairs. Its typed result composition refines the result descriptions below. [RELEASE_COMPLETION](RELEASE_COMPLETION.md) connects these API tasks to runtime, UI and publishing gates. None of the methods below is connected to a production worker yet.

Implementation detail packet: [native bridge/ABI](features/engine/BRIDGE.md), [command algorithms](features/engine/COMMANDS.md) and [worker/UI integration](features/engine/INTEGRATION.md). Current TypeScript request validation covers envelope and method/command shape, but complete response DTO validation, text normalization and replay/session state remain unfinished. [APP01 and APP04](features/engine/EDITOR_IMPLEMENTATION.md) specify the remaining code steps.

## Worker protocol v1

One module worker owns one live document. All messages are structured-cloneable discriminated unions. Transfer ArrayBuffers deliberately; retain a separate original file copy before transferring. Never send native pointers or native objects to React.

```ts
type Request = {
  protocol: 1;
  requestId: string;
  sessionId: string;
  expectedRevision?: number;
  method: Method;
  params: unknown;
};
type Response = {
  protocol: 1;
  requestId: string;
  sessionId: string;
} & (
  { ok: true; revision: number; result: unknown } | { ok: false; revision: number; error: AppError }
);
type AppError = {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  details?: { field?: string; capability?: string; limit?: number };
};
```

Validate the envelope and each method's params in both EngineClient and worker. `unknown` is resolved into explicit unions in implementation, never passed unvalidated to native calls. Unknown methods/fields and wrong protocol fail INVALID_REQUEST. Native errors become bounded, sanitized AppErrors. No score text, file bytes or native stack traces in UI error details or remote logs.

| Method       | Params                                                 | Result and contract                                                                                         |
| ------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| initialize   | `{}`                                                   | EngineInfo: build ID, protocol, supported native schemas, font IDs, capabilities; no document               |
| open         | `{name, format: 'mscx' \| 'mscz', bytes: ArrayBuffer}` | DocumentSummary, compatibility report and first snapshot; revision 0; validate candidate before replacement |
| snapshot     | `{}`                                                   | ScoreSummary, SelectionInfo, history availability, contentToken, capabilities; no full native graph         |
| queryMeasure | `{measureId}`                                          | Ordered events, notes, harmonies, lyric verses and staff metadata for inspector and keyboard navigation     |
| hitTest      | `{page, x, y, layoutRevision}`                         | Ordered candidates `{id,kind,label,bounds}`; coordinates in engine page units                               |
| select       | `{id: string \| null}`                                 | SelectionInfo; selection does not alter content revision                                                    |
| execute      | `{command: Command}`                                   | CommandResult: new contentToken, changedMeasureIds, selection, capability updates, history availability     |
| undo / redo  | `{}`                                                   | Same as CommandResult; no available history returns NO_HISTORY                                              |
| layout       | `{}`                                                   | LayoutSummary with page sizes, layoutRevision and content revision                                          |
| renderPage   | `{page, layoutRevision}`                               | SVG string and page bounds; stale layout fails STALE_LAYOUT                                                 |
| export       | `{format: 'mscz' \| 'mscx'}`                           | `{bytes, filename, mime, contentToken, warnings}` for frozen revision; no mutation                          |
| close        | `{}`                                                   | Releases document, history, virtual files, native allocations; idempotent                                   |

All method payload names are normative; map the binding implementation to them rather than exposing upstream internals.

## Command union

Every mutation, including undo/redo, and every export requires `expectedRevision` matching the live revision. Export validates the same frozen revision natively before serialization. Increment revision once per successful content change, never on rejected/no-op commands. `contentToken` identifies a history state independently of monotonic revision; undo may return to a previously exported token. IDs are opaque, scoped to session and current revision. A command result supplies fresh selection IDs; after any edit the UI discards all cached element DTOs.

| Command kind   | Required fields                                                                  | Validation                                                                                                                                                        |
| -------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| setPitch       | `noteId, step: 'A'..'G', alter: -2..2, octave: -1..9`                            | Derived sounding MIDI 0..127; ordinary pitched note and safe relations only                                                                                       |
| shiftPitch     | `noteId, semitones: -12 \| -1 \| 1 \| 12`                                        | Native spelling policy; no out-of-range result                                                                                                                    |
| setDuration    | `eventId, denominator: 1 \| 2 \| 4 \| 8 \| 16 \| 32 \| 64, dots: 0 \| 1 \| 2`    | Measure capacity and safe rest-span rules in EDITING                                                                                                              |
| replaceRest    | `restId, step, alter, octave`                                                    | Same duration; only ordinary explicit rest                                                                                                                        |
| addChordTone   | `chordId, step, alter, octave`                                                   | No duplicate pitch/spelling conflict; same event duration                                                                                                         |
| removeNote     | `noteId`                                                                         | Last tone becomes equal-duration rest                                                                                                                             |
| setHarmony     | `anchorId, text`                                                                 | Explicit harmony ID edits that item; chord/rest event ID adds only when unambiguous; plain text <=256 Unicode scalar values; empty removes selected existing item |
| setLyric       | `chordId, verse: 1..8, text, syllabic: 'single' \| 'begin' \| 'middle' \| 'end'` | Plain text <=1024 Unicode scalars; ordinary chord; empty removes verse item                                                                                       |
| insertMeasures | `beforeMeasureId: string \| null, count: 1..32`                                  | Null appends; score-wide; safe boundary and total size limits                                                                                                     |
| deleteMeasures | `firstMeasureId, lastMeasureId`                                                  | Inclusive contiguous score-wide range; at least one measure remains                                                                                               |

Pitch, duration, harmony, lyric and measure semantics belong exclusively to [EDITING](features/EDITING.md). Text CRLF becomes LF; reject NUL and controls except LF/TAB for lyrics; chord symbols cannot contain line breaks. Do not HTML-decode plain text. Normalize neither spelling nor Unicode content silently. Rich native text is protected until a safe text-preserving editing path is verified.

## Ordering, timeout and failure

Only one mutating/export operation is in flight. UI disables conflicting commands; worker serializes all requests. Selection and geometry queries must also use revision-aware data. No automatic retries of execute/undo/redo. Request IDs have `<clientNonce>:<sequence>` form with strictly increasing safe-integer sequence per session. Keep last 128 completed mutation responses and fingerprints: exact cached repeat returns its result, changed payload reuse or any evicted old sequence returns DUPLICATE_REQUEST and is never executed again. Maintain sequence high-water mark even after cache eviction. Client never resubmits a mutation after worker restart. See BRIDGE for native/JS validation and memory bounds.

Open and layout have a 30-second initial watchdog; simple mutation/export 15 seconds. These are initial bounded limits to measure in E01, not measured performance claims. A timeout terminates the worker because synchronous WASM cannot reliably be interrupted by an abort message. Enter crashed state, preserve original/recovery bytes and offer reopen; never claim the timed-out operation succeeded. Cancel during open uses candidate-worker termination. Every late response with a superseded session/request/layout revision is ignored.

Atomic command flow:

```text
validate envelope -> validate revision and IDs -> evaluate capability
  -> native undo transaction -> apply edit -> validate invariants
  -> commit transaction -> increment revision/content token -> invalidate layout
failure before commit -> rollback -> unchanged token and history
unrecoverable native error -> terminate session -> offer last recovery
```

## Error codes

| Code                                                         | Meaning / user recovery                                        |
| ------------------------------------------------------------ | -------------------------------------------------------------- |
| INVALID_REQUEST / INVALID_FILE / INVALID_XML                 | Correct input or choose another file                           |
| UNSUPPORTED_VERSION / UNSUPPORTED_FEATURE                    | Explain exact schema/feature and available restricted mode     |
| ARCHIVE_LIMIT / DOCUMENT_LIMIT                               | Show exceeded limit; original untouched                        |
| AMBIGUOUS_ROOT / MISSING_RESOURCE                            | Cannot safely load/export; no guessed root or discarded assets |
| UNSAFE_EDIT / INVALID_PITCH / RHYTHM_CONFLICT / INVALID_TEXT | Keep selection and explain blocked edit                        |
| STALE_REVISION / STALE_LAYOUT / INVALID_ELEMENT              | Refresh selection/layout; do not replay mutation               |
| NO_HISTORY / DUPLICATE_REQUEST                               | No content change                                              |
| ENGINE_UNAVAILABLE / ENGINE_TIMEOUT / ENGINE_CRASH           | Retry initialization or reopen recovery                        |
| EXPORT_FAILED / STORAGE_UNAVAILABLE / QUOTA_EXCEEDED         | Keep dirty state and offer retry/download                      |

## Adapter boundaries

`FileGateway` validates container, owns immutable original/resources and packages exports. `EngineAdapter` owns native load, commands, layout, geometry and serialization. `EngineClient` owns RPC, state transitions and watchdogs. `RecoveryRepository` exposes `readLatest`, `writeCheckpoint`, `clear` and `setEnabled`; each returns typed success/error. `DownloadService.offer` receives frozen bytes and reports only that download was offered, never that the browser saved them to disk.

No plugins, arbitrary native commands, arbitrary filesystem paths, XML setter APIs or runtime code evaluation are exposed.
