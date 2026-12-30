# API implementation still required

**Status update, 2026-12-30:** the worker, native ABI, all ten command families and production UI are now implemented. This is the historical completion specification; see [RELEASE_REPORT](../../RELEASE_REPORT.md) for executable files and current verification.

Status inspected 2026-12-30 against commit `24dc51a`. This is an implementation specification, not evidence that these interfaces exist. Start with [RELEASE_COMPLETION](../../RELEASE_COMPLETION.md) for the complete route to publication. [API](../../API.md), [DATABASE](../../DATABASE.md), [BRIDGE](BRIDGE.md) and [EDITING](../EDITING.md) remain authoritative for behavior. This page resolves the implementation inventory and missing result/lifecycle contracts; update the executable types to match before connecting controls.

## What the existing API actually does

In the current working tree, `src/domain/contracts.ts` contains a ten-command union, thirteen method names, an envelope validator, method/command shape checks, input limits, safe file-basename checks, text normalization and checked rational helpers. `src/domain/state.ts` guards candidate/operation completions with operation IDs and frozen export tokens. `src/engine/NativeAbi.ts` implements checked memory transport; `ReplayGuard.ts` implements session-local sequence/replay protection; `EngineClient.ts` implements serialized main-thread RPC, response envelope/error checks, mandatory per-request result guards, deadlines and disposal. These are not connected to a real runtime worker. The worker dispatcher, full EngineAdapter, project `mw_*` exports and complete shared result DTOs/guards remain missing. `src/main.tsx` does not use the reducer. These are tested boundary slices, not APP01/NE01/APP04 completion.

The upstream loader exposes C functions such as `init`, `load`, `npages`, `saveSvg`, `saveMsc` and `destroy`; Emscripten presents them as `_init`, `_load`, etc. `ccall` takes the C name without the underscore. The symbol strings recorded in the lock are an inventory, not C++ declarations for a new implementation. Inspect `engine/.upstream/web/main.cpp` and `wasmres.*` for the actual signatures and ownership. Other upstream conversion/audio exports do not supply the required editing API. `savePositions` supplies measure/segment positions, not individual editable notehead identities.

## Boundary files to implement

| File or group                                                                   | Responsibility                                                                                     | Existing detailed task |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------- |
| `src/domain/contracts.ts`, `dto.ts`, `validation.ts`, `rational.ts`, `state.ts` | One source for request/result/error types, strict validators, exact arithmetic and race-safe state | APP01                  |
| `engine/bridge/abi.h`, `abi.cpp`, `context.*`                                   | New C exports, private document handles, ownership and native validation                           | NE01                   |
| `engine/bridge/ids.*`, `projection.*`, `capabilities.*`, `geometry.*`           | Current-revision identities, bounded read projections, restrictions, real page bounds              | NE02                   |
| `engine/bridge/transaction.*`, `history.*`, command modules                     | Atomic native commands and content tokens                                                          | NE03–NE07              |
| `src/engine/NativeAbi.ts`, `EngineAdapter.ts`                                   | Checked memory transport and typed native operations inside worker                                 | NE01, APP04            |
| `src/engine/engine.worker.ts`, `EngineClient.ts`                                | Message dispatch, session queue, replay handling, watchdogs, termination                           | APP04                  |
| `src/files/FileGateway.ts`, package helpers                                     | Admission and verified native export packaging; immutable originals                                | APP02, NE08            |

Use the native file/module layout in NATIVE_IMPLEMENTATION if a listed helper already has a chosen name. These are responsibilities, not permission to maintain duplicate implementations of validators or score models.

## Typed response contract to finish

Replace downstream `unknown` with a method-indexed map; keep `unknown` only at untrusted entry points. Implement `RequestFor<M>`, `ResultFor<M>` and a discriminated validated response. Store the request method in the client's pending-request record because response envelopes do not contain a method. A response is validated against the originating request's method, session and request ID before resolving its promise.

The following result composition fixes names for the missing implementation. DTO members referenced by name use DATABASE; the envelope supplies `revision`, so compare it to every nested revision rather than accepting contradictions.

```text
initialize -> EngineInfo
open -> {summary: DocumentSummary, snapshot: Snapshot,
         compatibility: CompatibilityReport}
snapshot -> Snapshot
queryMeasure -> MeasureView
hitTest -> {layoutRevision, candidates: HitCandidate[]}
select -> SelectionInfo | null
execute / undo / redo -> CommandResult
layout -> LayoutSummary
renderPage -> {contentRevision, layoutRevision, page, bounds: PageBounds, svg}
export -> {bytes: ArrayBuffer, filename, mime, contentToken, warnings: string[]}
close -> {}

Snapshot = {score: ScoreSummary, selection: SelectionInfo | null,
            canUndo: boolean, canRedo: boolean, contentToken,
            capabilities: DocumentCapabilities}
CommandResult = {changed: boolean, contentToken, changedMeasureIds: string[],
                 selection: SelectionInfo | null, canUndo, canRedo,
                 capabilities: DocumentCapabilities}
CompatibilityReport = {sourceSchema, writerSchema, engineBuildId,
                       mode, warnings: string[], capabilities: DocumentCapabilities}
HitCandidate = {id, kind, label, bounds: Bounds}
PageBounds = {page, x, y, width, height}
```

`mode` is exactly `'certifiedEditable' | 'restrictedPreview'`, matching the two accepted file compatibility classes. Rejected input returns an error, never a ready document. `DocumentCapabilities` combines a map keyed by all ten Command kinds with explicit `exportMscz` and `exportMscx` capabilities. Selection/event/note capabilities are command maps for that target. Each capability is `{allowed:boolean, reasonCode?:string, explanation?:string}`; denial requires a known reason and bounded plain-language explanation. Global permission and target permission must both allow the operation. History availability is separate from edit capabilities.

Define the allowed selection kinds explicitly from native projection: measure, chord, rest, note, harmony and lyric. A measure range belongs to UI selection state as ordered current-revision endpoint IDs; it must not masquerade as a single native pointer. SelectionInfo's inspector fields must be a discriminated union by kind, never an arbitrary property bag or native object. `select` changes only the selection and returns null when cleared. The UI can refresh snapshot/queryMeasure for the inspector without serializing all measures.

`changedMeasureIds` contains surviving current-revision IDs. After structural changes, obtain the full ordered measure ID list from a new snapshot; deleted IDs are not resolvable objects. Every content-changing result invalidates all prior object projections and geometry. A no-op returns `changed:false`, unchanged revision/token/history, no changed measure IDs, and current selection. Undo/redo without history returns NO_HISTORY; it does not manufacture a no-op success.

EngineInfo must advertise protocol 1, a nonempty immutable build ID, native base version, exact certified schema strings, loaded font IDs and implemented capabilities. The current empty `supportedSchemas` list cannot authorize opening a production score. Populate it from tested fixtures and writer evidence, never from the engine version constant.

## Method-by-method implementation checklist

Every row requires strict request validation, typed success/error validation, native integration and tests. Existing shape validation alone satisfies none of these endpoints.

| Method       | Required implementation and sequence                                                                                                                                                                                     | Required negative and outcome checks                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| initialize   | Load same-origin manifest/assets; verify build/protocol; construct actual Qt worker runtime; call `mw_info`; return certified EngineInfo only when usable                                                                | Missing/wrong asset, wrong build, font failure, timeout, malformed info; no advertised edit capability from stubs                                   |
| open         | Worker admission first; invoke `mw_open`; register one owned project only after successful load; project master score, compatibility and revision-0 snapshot; complete first layout/render before UI candidate promotion | Empty/oversize/ambiguous/unsupported score; native failure cleans candidate; active worker survives failed replacement                              |
| snapshot     | Read current native summary, selected object, command restrictions, history flags and content token                                                                                                                      | Foreign session, no active document, malformed or contradictory counts/token                                                                        |
| queryMeasure | Resolve current ID/type/owner; traverse master measure in staff/voice/tick order; return notes, explicit rests, harmony and lyrics with exact fractions                                                                  | Stale/deleted ID, wrong kind, implicit voice gaps, linked excerpt not counted as master                                                             |
| hitTest      | Require completed current layout; compare finite page coordinates with native page-relative geometry; return ordered overlapping candidates                                                                              | Stale layout, out-of-page point, overlapping voices, page origin, empty space; never choose an arbitrary note                                       |
| select       | Resolve current object or clear with null; derive capability-aware inspector values and accessible label                                                                                                                 | Deleted/wrong owner ID; no content/history/token change                                                                                             |
| execute      | Validate revision and command; resolve IDs; recheck native capability; plan; apply one undo transaction; validate; commit; regenerate IDs and result                                                                     | Each command family, no-op, protected relation, injected failure, rollback; see command table below                                                 |
| undo         | Execute one native undo macro; restore mapped history token; advance monotonic revision; regenerate IDs/selection                                                                                                        | Empty history, evicted boundary, stale revision, old selection pointers, return to clean token                                                      |
| redo         | Execute one native redo macro under the same token/ID rules                                                                                                                                                              | Empty redo, branch after undo, stale revision, linked part consistency                                                                              |
| layout       | Complete native layout; advance layout generation; return page sizes, units and current content revision                                                                                                                 | Canceled/obsolete layout, multi-page bounds, no extra content undo entry                                                                            |
| renderPage   | Verify current layout/page; invoke native SVG renderer for the master; bound output; return matching revisions and page bounds                                                                                           | Oversized SVG, missing font, stale render, malformed output; sanitizer and main-thread image rendering tested separately                            |
| export       | Validate frozen revision; original-byte fast path for unchanged same-format score; otherwise writer, certified resource merge, re-admission and reopen/oracle validation; return frozen token and bytes                  | Unsupported MSCX resource conversion, stale revision, output failure, forbidden package collision; live score and dirty baseline unchanged on error |
| close        | Serialize shutdown; reject further work; release project, maps, buffers and temporary files exactly once; resolve `{}`; terminate worker                                                                                 | Close twice, partially initialized candidate, close with timers, late responses, no callbacks into freed state                                      |

For query/select, request envelopes may retain optional expectedRevision under protocol 1. The worker serializes reads and resolves current-revision IDs; the client rejects responses inconsistent with its current revision. Reads must not resurrect old state. If supplied, expectedRevision must match; content operations and export always require it. Layout/render/hit results must additionally match layout generation.

## New native exports and transport

Implement the five exports in [BRIDGE](BRIDGE.md): `mw_info`, `mw_open`, `mw_dispatch`, `mw_export`, `mw_close`. They do not exist in the compiled upstream target. `mw_dispatch` handles only the documented document methods; initialization, binary open, binary export and close use dedicated adapter paths.

`mw_open` returns an internal private handle with native summary/snapshot/compatibility. Strip the handle before forming the worker open result; ScoreSummary is inside the snapshot. Never expose pointer/handle values to React. Master score ownership remains in the owning project; the registry wraps it rather than creating a second score.

Preserve the WasmRes 8-byte header (return code, payload length), explicit byte counts, caller-owned result buffer and `_free` convention. Validate pointer bounds and overflow before copying; reacquire HEAP views after growth. Copy before decoding/freeing, free all caller allocations in finally, and use fatal UTF-8 for JSON. Production must not copy the smoke test's permissive result reader: it lacks complete range/length/schema validation and is deliberately a trusted diagnostic.

Native JSON input is capped at 64 KiB and DTO/SVG results at 32 MiB per response per BRIDGE; binary file bounds follow NATIVE_FILES. Reject duplicate JSON keys, wrong types/unknown fields, nonfinite or unsafe integers, unsupported UTF-8 and invalid IDs before dereference. Reserve native error codes only after checking pinned upstream Ret definitions. Keep the numeric mapping in `abi.h` and adapter tests together. Do not invent an unverified numeric error range in frontend code.

Expected domain failures return AppError with unchanged state; unknown transport codes, malformed output, traps and uncertain rollback invalidate the worker. A JavaScript catch cannot establish native graph safety. A failure projecting a committed edit cannot be reported as an ordinary rejected mutation: terminate the session or use an explicitly implemented refresh path that preserves the committed revision and forbids retry.

## All ten native command paths to implement

Algorithms and upstream candidate symbols are in [COMMANDS](COMMANDS.md), [NATIVE_IMPLEMENTATION](NATIVE_IMPLEMENTATION.md) and [EDITING](../EDITING.md). Inspect each candidate call's actual transaction ownership and input-state side effects before binding it. No raw pitch/XML setter is an acceptable substitute.

| Command        | Mandatory successful path                                                                                        | Mandatory restriction and preservation proof                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| setPitch       | Written step/alter/octave through native transposition/TPC, update linked safe equivalents                       | MIDI 0–127, accidental spelling and transposing staff; reject unsupported tied/ottava/cross-staff dependencies |
| shiftPitch     | Native spelled semitone or octave shift with same timing                                                         | Boundary pitches and linked pitch state; no MIDI-only change                                                   |
| setDuration    | Exact interval plan; shorten with beat-aware explicit rests or lengthen into contiguous safe explicit rest cover | No sounding onset moves; reject implicit gaps, occupied/annotated rests, tuplets/ties and cross-bar overflow   |
| replaceRest    | Equal-duration ordinary pitched chord at explicit rest onset                                                     | Preserve voice/staff and unrelated events; protect unsupported annotations/relations                           |
| addChordTone   | Same onset/duration, native spelling, one additional note                                                        | Duplicate/conflicting pitch rejection, linked equivalents and chord relations                                  |
| removeNote     | Remove one tone; last tone becomes same-duration explicit rest                                                   | Preserve timing; prevent orphaned lyrics/relations or reject affected construct                                |
| setHarmony     | Explicit harmony ID edits/removes existing item; event ID creates only at unambiguous anchor                     | Native parsed/literal behavior, plain text, styles and linked items; rich text remains protected               |
| setLyric       | Create/update/remove requested 1–8 verse; native zero-based conversion and syllabic enum                         | Preserve other verses/styles; rich text and unsupported melisma chains protected                               |
| insertMeasures | Before target or append; insert aligned measures across all staves with inherited native meter/key/clef          | 1–32 count, total <=2,000 measures; safe global ranges and linked parts, not staff-only XML insertion          |
| deleteMeasures | Inclusive current master range, native score-wide removal                                                        | At least one remains; preserve boundary state, ties/spanners/repeats/parts or reject safely                    |

Each successful path needs edit → semantic comparison → one undo → original semantics → redo → edited semantics → export → native and desktop reopen. Each restriction needs a pre/post semantic digest, unchanged history/token and actionable error. A command that always rejects does not meet the successful-path acceptance criterion. Protected-content support is per operation and affected dependency closure.

## Queue, replay and workspace repairs

Current client usage is `client.request(method, params, resultTypeGuard, options)`. Mutation/export options require `expectedRevision` at compile time and runtime. Nonmutating options can be `{}`. A resolved value is `{revision, result}`; failures reject with `EngineClientError`. Supply a dedicated owning WorkerPort at construction; replacement/cancellation calls `dispose()` and creates a new client/worker. The client queues at most eight active-plus-waiting requests and 40 MiB of pending open bytes, copies payloads before enqueueing and transfers only that copy at dispatch. The current shared DTO guards are still absent, so this transport API must not be wired to production controls with permissive placeholder validators. ReplayGuard belongs inside the future worker queue, not inside EngineClient.

Implement a single per-worker queue. Reserve a request sequence before native execution. Validate the client nonce and monotonically increasing safe integer; retain mutation fingerprints/responses for the last 128 completions and a high-water mark after eviction. A same-ID/same-payload cached mutation returns the original result without executing it. Reuse with different payload, an evicted old request or an in-flight duplicate cannot execute again. A fingerprint includes method, session, expectedRevision and canonical validated command payload; use stable typed serialization, not caller property order. Client never automatically retries a mutation or carries pending requests into a restarted worker.

Keep the API watchdogs: open/layout 30 seconds; simple mutation/export 15 seconds initially, then measure per release matrix. Start execution watchdog at dispatch, bound queued work, reject all pending promises on termination. Native synchronous execution cannot honor an ordinary cancel message while blocked; cancel candidate work by terminating that candidate worker. Ignore replies from a superseded worker generation even if request strings collide.

Repair reducer actions before UI integration:

1. Add operationId, candidate generation and worker/session identity to asynchronous actions; stale `openCommitted`, failures, finish and crash actions must return the current state unchanged.
2. Keep active document visible while candidate admission/layout occurs. Commit candidate only if it is still newest; destroy old worker after promotion; dirty replacement confirmation precedes disposal.
3. Advance revision for validated newer history responses independently of token equality. Tokens can recur through undo; revisions never go backward. Invalid equal-revision changed-token response is a protocol fault, not a valid edit.
4. `exportOffered` must carry the frozen exported contentToken, session and operation identity. The current reducer enforces an export lock, exact live revision and token match before acknowledgment. Keep those checks in the worker/client queue and UI; set cleanToken only to the captured offered token. Cancellation/validation/offer failure keeps baseline unchanged.
5. Recovery restore starts dirty, with empty native history. Late checkpoints/downloads cannot label a new session clean or current. Register navigation warnings only while dirty.

## Boundary acceptance tests and completion rule

Implement meaningful unit tests for unknown/missing/extra fields, all methods/commands, lone surrogates, CRLF normalization before validation, prohibited controls, UTF-8 lengths, rational overflow, finite geometry, bounded arrays, malformed error/success DTOs and schema/build mismatch. Open must reject empty/detached/oversize ArrayBuffers before native allocation; max filename length counts Unicode scalars, not UTF-16 units. Centralize all NATIVE_FILES limits, including currently absent ratio/path/image limits.

Add worker transport tests for reordered results, superseded candidates, duplicate sequence/cache eviction, malformed ABI, timeout after ambiguous mutation, resource cleanup and frozen export tokens. Add actual browser worker/native integration tests; a fake worker can validate client races but cannot validate Qt or editing. Full completion requires every method and command row above passing with actual native evidence, plus the release criteria in RELEASE_COMPLETION. No new HTTP/backend API is needed for the approved browser-only architecture.
