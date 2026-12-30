# Native ownership, ABI and worker protocol

Read [BUILD](BUILD.md), [API](../../API.md) and [DATABASE](../../DATABASE.md). Every `mw_*` name below is a proposed project export. Implement this boundary rather than making React depend on upstream `Module.ccall` or raw native pointers.

## Ownership model

**Observed:** `web/main.cpp` maintains `s_projects`, mapping MasterScore pointers to shared NotationProject instances. Loading creates a NotationProject, runs setupProject, attaches its engraving MasterScore to MasterNotation and installs the current global project. The project owns the graph. Destroy removes owning references. Multiple independently created WASM workers have independent globals; two documents inside one module would share globals and are not the baseline.

**Required:** one module instance and one owning project per document worker. Do not construct an orphan MasterScore as an editing shortcut. Register a Context after successful load only. Native registry maps a nonzero monotonically allocated uint32 handle to a Context, not directly to a pointer. JS adapter holds that handle privately; the main thread knows only random `sessionId`. Allocate handles without reuse during worker lifetime; overflow fails initialization. A handle from another worker/session must never resolve.

Context owns:

```text
project shared ownership; master score access
session ID; content revision; layout revision; next ID ordinal
current/clean history state tokens; native history position map
ID registry for the current revision; selected object locator
file/resource manifest references; capability index
page geometry cache; pending native transaction flag
```

Do not duplicate project ownership in two independent smart pointer systems or call delete on a project-owned score. On close: reject new work, clear selection/geometry/ID maps, release bridge references, restore/clear current-project global if it belongs to this document, invoke the proven upstream destruction path exactly once, remove virtual/temp files and release resource buffers. Close is idempotent at the JS adapter; no second call with a freed handle. End worker after close so module-wide caches/heap can be reclaimed. Repeated open/close tests inspect heap trends, not just JS object reachability.

## Proposed C ABI v1

All scalar values are 32-bit integers in this build. The source pointers are WASM memory addresses valid only for the duration of the call. Export declarations must use C linkage and the target's keepalive/export convention. Exact C++ aliases can match upstream; wire behavior below is fixed.

```text
mw_info() -> WasmResBytes(JSON)
mw_open(metadataPtr,metadataBytes,dataPtr,dataBytes) -> WasmResBytes(JSON)
mw_dispatch(handle,requestPtr,requestBytes) -> WasmResBytes(JSON)
mw_export(handle,requestPtr,requestBytes) -> WasmResBytes(binary native file)
mw_close(handle) -> WasmResBytes(JSON)
```

`mw_open` metadata is exactly `{sessionId,name,format}`, with a validated session ID and format exactly `mscx` or `mscz`. It returns `{handle,summary,snapshot,compatibility}` inside its success JSON. Name is a display basename, never a filesystem destination. Byte arrays carry explicit lengths; no base64 or JSON score bytes. Context construction follows the native loading/project ownership path. Original manifest/resource data remain owned by FileGateway in worker JS unless native loading requires copies. Native project paths use a controlled virtual directory, not the original host path.

`mw_dispatch` accepts the validated project API request without binary `open.params.bytes`. Allowed document methods: snapshot/queryMeasure/hitTest/select/execute/undo/redo/layout/renderPage. `open`, `initialize`, `export`, `close` are handled through dedicated adapter calls. Reject all other methods. On success JSON contains the normal method result plus revision; on ordinary domain failure it contains `{ok:false,error,revision}`. `mw_export` receives a complete validated export request including session and expectedRevision, so native checks export freezing too. Binary output metadata is assembled by adapter using snapshot plus validated format/schema/filename. It runs only in the same exclusive queue; this avoids a revision race between binary bytes and metadata. No large binary embedded in JSON.

**Observed upstream response layout:** `web/wasmres.*` and `web-public/src/helper.js` use 4-byte return code at offset 0, 4-byte payload length at offset 4, then bytes at offset 8. The returned buffer is separately allocated and the JS wrapper frees it. New exports must preserve that memory transport or introduce an explicitly versioned replacement; do not reinterpret it as a null-terminated result pointer.

Memory rules:

1. Validate lengths and upper bounds in JS before allocating; native validates them again before parsing/copying. Native JSON request cap: 64 KiB; document bytes use NATIVE_FILES limits; rendered SVG/DTO result cap: 32 MiB per response. Too-large page output fails DOCUMENT_LIMIT; no unbounded JSON recursion.
2. `_malloc` each input, verify nonzero allocation (except allowed empty buffer), copy exact bytes into current HEAPU8. Convert strings with TextEncoder UTF-8. Never use JS string length as byte length.
3. Call native synchronously in worker. Copy returned payload into independent JS memory **before** any later allocation/native call that could grow memory. Re-read current memory view after growth; never retain DataView/TypedArray pointing at old memory.
4. Validate result pointer/range/header/payload size against heap length before decoding. Use fatal UTF-8 decoding for JSON/SVG text and schema validation on every DTO. Unexpected ABI or malformed result is fatal ENGINE_CRASH, not an editable partial result.
5. `finally` frees every input and result exactly once, including JSON parse failure and non-OK native return. Native does not retain caller input pointers. Native result allocation remains valid until explicitly freed. Tests instrument allocation/free balance on failure paths.

Nonzero transport Ret codes use a documented allowlist lookup, with bounded generic UI messages. Expected dispatch rejections belong to AppError JSON. For binary export only, defined project error Ret values may carry an AppError JSON payload; reserve and test a noncolliding native code range before implementing this extension, and record it in the ABI header and adapter lookup together. Unknown codes are native faults; never interpret arbitrary error payload as file bytes. Preserve no native exception text/score snippets in public errors. Trap/OOM/abort cannot be made safe by a JS catch alone: terminate worker and offer reopen/recovery. Catch native C++ exceptions only where the compiled runtime supports them; ordinary domain failure uses result/Ret values, not exception-dependent control flow.

## Native dispatch validation

Use the already available Qt JSON facilities with explicit byte lengths or the pinned native JSON facility; do not add another parser without need. Reject duplicate keys before materializing maps (otherwise later duplicates can bypass meaning checks), nonobject messages, missing/unknown fields, wrong discriminants, NaN/infinity, fractional integer fields, excessive strings and controls. Treat JSON integer values outside JS safe range as invalid. No pointer/address property, arbitrary score property setter or executable command string is accepted.

The existing `isEngineRequest` now validates envelope, method payload shapes, command fields, request ID syntax and required mutation/export revisions. It still does not provide complete DTO/result validation, session sequence/replay state, text normalization/lone-surrogate checks or native context validation. Finish [APP01](EDITOR_IMPLEMENTATION.md) before treating this as the complete boundary. Revalidate natively for all commands even if TS succeeded. IDs: nonempty ASCII opaque strings <=128 bytes. Request/session IDs <=128 bytes. Names/path limits and text Unicode scalar limits use their owning specifications. Normalize CRLF to LF once before validating text; never silently trim user text or NFC-normalize it. Reject unsupported lone surrogate strings at the main boundary. Protocol v1 only; schema changes must be coordinated across manifest/adapter/types/tests.

| Method                                     | Additional checks beyond API fields                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| initialize/snapshot/layout/undo/redo/close | Params exact empty object; no extra fields                                                                   |
| open                                       | Name/extension/bytes agree with validated container; original copied before transferable detachment          |
| queryMeasure/select                        | ID exists in current context/revision and has required kind; null only where specified                       |
| hitTest/renderPage                         | Page integer in range, finite coordinates, current layoutRevision, valid completed layout                    |
| execute                                    | Exact command discriminant/field keys, numeric enum/range/text validation, current revision and capabilities |
| export                                     | Explicit allowed format, safe writer/schema/resources, serialized current committed state                    |

An initial document has revision 0 and layout revision 0; first completed layout advances layoutRevision. Selection changes neither content revision nor dirty token. Require expectedRevision for execute/undo/redo and export as a new refinement to API v1; read queries obtain current revision in responses and UI discards mismatches. Export freezing otherwise risks silently downloading a newer revision than requested. Parameters with no work, such as setting the same pitch/text/duration, return unchanged revision/token/history after capability validation.

## IDs and projection safety

Use `kind:revision:ordinal` or equivalent opaque token. Registry entry contains expected native type, pointer, owner score and revision; pointer never travels over RPC. Registry lookup must check revision **before** any dereference. Mutation invalidates registry and all outstanding DTOs; all future IDs come from a rebuilt registry. Lifetime counter never resets inside the context. New session resets safely because sessionId differs.

Before committing an edit, capture selection as a native-supported undo locator or structural descriptor `{staff,voice,measure-position,event-offset,kind,note-index}`. After successful mutation/history operation, resolve it against the new graph; use command-produced surviving object if safe, otherwise nearest surviving event then measure, otherwise null. Never dereference a pre-undo pointer after undo. Descriptor is a restoration hint, not a durable public identity. Excerpts are outside the active editing view: always project master score, not MainScore with arbitrary excerptId.

## Transactions and response ordering

```text
handleRequest(request):
  validate session/envelope/method params
  reject wrong revision or duplicate request reuse
  resolve IDs, build dependency closure and capability result
  compute edit plan without native mutation
  if semantic no-op: return current state
  native startCmd(action label)
  apply only undo-aware operations
  check affected invariants
  native endCmd(commit + required linked layout)
  advance revision and content token exactly once
  invalidate layout + old IDs
  project new selection/snapshot; respond
on domain failure while transaction live:
  endCmd(rollback), verify previous semantic state and history restored
  respond original revision/token and typed error
on unverified rollback/trap:
  terminate worker; retain last valid checkpoint/original in main
```

`Score::startCmd/endCmd/undoRedo` exist; exact EditData/current-project setup and native notifications need proof before enabling commands. Do not nest macros because a called primitive starts another macro: inspect implementation and document one transaction owner. Native layout must not create an extra content undo entry. Failure after commit but during projection is not reported as a rejection with unchanged revision: publish an explicit recoverable refresh state or crash session. Client never retries ambiguous mutations.

Revision orders state transitions monotonically; contentToken identifies a native history state and returns to prior token on undo. Assign tokens to native macro positions including a branch generation. New edit after undo discards redo mapping and creates new token. History cap/eviction must use native supported facilities; shifting the token list alone does not free native history. Write a proof for accounting and eviction without corrupting graph ownership. Snapshot after recovery has empty undo/redo and cleanToken null; TS DocumentState now permits null and the projection reducer has basic recovery coverage, but APP01 still must integrate race-safe session/operation guards.

## Worker/Main lifecycle

Expose one typed EngineClient, one module worker and a serial request queue. Initialize loader once per worker; no nested upstream RPC worker. Candidate-open worker stays separate from live worker until first valid layout/page. Transfer only disposable copies: main retains immutable original/recovery bytes. Gate peak two-worker memory per ENGINE; if not viable use the documented checkpoint/unload/reopen strategy only after proof.

Queue read/layout/export operations as well as mutations because native global/current context is shared. Cancel during extraction/open terminates candidate worker. For watchdog deadlines use API initial limits. Cache last 128 completed mutation request IDs with response and request fingerprint; exact duplicate returns cached response; changed payload using the same ID returns DUPLICATE_REQUEST. Evicted ID must still never be replayed: require strictly increasing request sequence suffix per session and reject old sequence numbers. Document this refinement in API; memory for seen high-water mark is constant. Request IDs remain strings such as `<clientNonce>:<sequence>`.

Close cancels queued work, rejects pending promises and disposes URLs/worker listeners. Worker restart creates fresh session/client nonce. Ignore old responses, not just by request ID but also session, content and layout revisions. Native initialization failure leaves Open disabled with a useful Retry control. No mutation can be dispatched while stale images are interactive.

## Wire examples

This is an isolated pitch-edit contract example, not a musical passage. IDs are illustrative and must be obtained from the current projection:

```json
{
  "protocol": 1,
  "requestId": "clientA:7",
  "sessionId": "sessionA",
  "expectedRevision": 3,
  "method": "execute",
  "params": {
    "command": {
      "kind": "setPitch",
      "noteId": "note:3:21",
      "step": "C",
      "alter": 0,
      "octave": 4
    }
  }
}
```

When a protected relation blocks it, result must carry unchanged revision and no new history state:

```json
{
  "protocol": 1,
  "requestId": "clientA:7",
  "sessionId": "sessionA",
  "ok": false,
  "revision": 3,
  "error": {
    "code": "UNSAFE_EDIT",
    "message": "Pitch editing is unavailable for this tied note.",
    "retryable": false,
    "details": { "capability": "TIED_NOTE_PROTECTED" }
  }
}
```

A successful content change responds with revision 4, a new contentToken, changed measure IDs, fresh selection IDs, history availability and recomputed capabilities as required by API. The old `note:3:21` becomes invalid. A later identical requestId returns the cached result, never a second pitch edit; a new requestId with old expectedRevision returns STALE_REVISION. Test this sequence in both JS worker integration and native bridge tests.
