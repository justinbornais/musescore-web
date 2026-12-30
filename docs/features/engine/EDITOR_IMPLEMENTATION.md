# Contracts, safe files and the working editor

Read [FINISHING_PLAN](FINISHING_PLAN.md). Existing [API](../../API.md), [DATABASE](../../DATABASE.md), [UI](../../UI.md), [NATIVE_FILES](../NATIVE_FILES.md), [EDITING](../EDITING.md) and [INTEGRATION](INTEGRATION.md) remain the behavior contracts. These tasks identify the missing code and order; they do not authorize new product features.

## APP01 — Complete executable contracts and race-safe workspace state

- **Objective:** Finish I02 so worker/native/UI boundaries have enforceable types.
- **Dependencies:** I01; independent of engine compilation. Required before NE01 dispatch and production lifecycle work.
- **References:** API method/command tables and ordering; DATABASE DTO/token sections; BRIDGE validation.
- **Affected components:** Existing `src/domain/contracts.ts`, `state.ts`, tests; new `dto.ts`, `validation.ts`, `rational.ts` as needed, with compatibility re-exports rather than duplicate types.
- **Implementation instructions:**
  1. Define all method-specific request/result mappings and DATABASE DTO fields, capability/reason types, layout bounds, command results, export metadata and compatibility reports. Keep binary results as ArrayBuffer. A typed discriminated envelope may accept unknown at the untrusted entry point; downstream code must receive a validated concrete union.
  2. Finish request validation: request ID syntax already exists, but sequence ordering/replay state does not. Validate basename/format/size on open; reject detached/empty or over-limit bytes at admission; reject unpaired Unicode surrogates; normalize CRLF once before text validation; allow only LF/TAB among lyric controls. The current lyric validator also permits CR, and no normalizer is integrated. Preserve non-normalized Unicode spelling otherwise.
  3. Add method-specific result/error/manifest validation: safe finite numbers, bounded arrays/strings, exact discriminants/known error codes, safe fractions, valid bounds, expected build/session/revision and resource paths. Treat malformed native/worker responses as faults, not partially populated objects. Native context-dependent pitch/timing/ID checks remain native responsibilities.
  4. Add checked rational arithmetic needed in projections/tests: comparison/add/subtract/reduce through safe integer or BigInt intermediate calculations, with checked conversion back to wire-safe integers. Never use unchecked cross multiplication or floats for exact timing.
  5. Extend workspace actions with operation/candidate identifiers and session identity. `beginOpen` currently keeps only the candidate name; `openCommitted`, `failOperation`, `finishOperation` and `engineCrashed` are not all guarded against stale operations. Track the one active candidate generation and reject every obsolete completion. Preserve the live document during candidate work and on its failure/cancellation.
  6. Keep monotonic revision ordering independent of contentToken equality. The current contentChanged guard rejects a newer response if its token equals the current token; replace it with validated revision/history semantics and explicit no-op behavior. Dirty is `cleanToken === null || contentToken !== cleanToken`; undo can return to a clean token while revision increases.
  7. Make download acknowledgment carry the validated frozen export token/revision and originating session/operation. The current exportOffered action has only expectedRevision and marks the live token clean. Set the clean baseline to bytes actually offered, never whichever token happens to be live later. If edits are locked through offer, enforce and test that lock; still guard stale-session download completions. Recovered documents begin with null clean token and empty history.
  8. Treat these states as UI projections, not a second score graph. Keep reducer in domain or move it once into `src/app`; do not maintain parallel reducers with diverging token rules.
- **Testing requirements:** Every method/command/result shape and unknown field/type; boundary text/surrogates/line endings; safe-integer fractions; late candidate success/failure; stale crash; undo/redo/clean/recovery; export offered after newer edit and after document replacement.
- **Acceptance criteria:** No unchecked request/result crosses the boundary, and adversarial async ordering cannot replace or mark the wrong document clean. I02 is marked complete only after its remaining DTO/state coverage passes.

## APP02 — Bounded file admission and resource classification

- **Objective:** Make arbitrary local files safe inputs to the native loader.
- **Dependencies:** APP01 and RT04 baseline read/save evidence; production uses it before every mw_open, including recovery/export validation.
- **References:** NATIVE_FILES complete admission/limits; INTEGRATION package roles; API errors; TESTING EF14–EF16.
- **Affected components:** New `src/files/FileGateway.ts`, `ZipInspector.ts`, `XmlScanner.ts`, `PackageRoles.ts`, `ResourceValidator.ts`, immutable admitted-document types and adversarial tests.
- **Implementation instructions:**
  1. Read exactly one candidate File under centralized input limits. Validate display basename, extension and ZIP/XML signature agreement. Retain immutable original bytes separately from disposable transferable/native input buffers.
  2. Inspect ZIP central directory before extraction: entry count, offsets/ranges, flags, method, encryption/ZIP64 policy, name normalization, duplicate/path traversal/absolute/drive/UNC paths and declared limits. Reject unsupported ZIP64 deterministically. Check overlapping/inconsistent entry ranges and local-header/central-directory disagreements; do not use declared lengths alone as decompression protection.
  3. Use fflate through a bounded extraction adapter. Stop on real per-entry/total expanded bytes, check actual output sizes/CRC, and honor cancellation between chunks. Do not inflate everything first and inspect size afterward. Test a compression bomb and false size/CRC metadata. fflate's presence does not implement these controls automatically.
  4. Implement/select a worker-compatible XML scanner with strict UTF-8 and grammar-aware depth/node counting. Correctly handle comments, CDATA, quoted attributes and processing instructions; reject DOCTYPE/entities/external inclusion and unsupported encodings before native parse. A browser DOMParser must not be assumed available in the worker. Any added parser is pinned, justified and tested against the same adversarial corpus.
  5. Resolve the unique master score from observed container rules. A rootfile may be a style or part, so do not pick the first rootfile/first MSCX. Distinguish top-level master from excerpt scores, validate referenced files and reject ambiguity. Count master measures/staves from correct score scope, not every Staff/Measure XML occurrence.
  6. Apply schema eligibility separately from structural parsing. Proof harnesses use an explicit test-only schema allowlist; production uses only APP03's certified matrix. Unknown/newer schemas never reach force/ignore-version load.
  7. Classify every package entry by certified role; check required image/style/part references and decoded image dimensions. Reject active SVG/image external references independently of ZIP validity. Keep safe resource checksums and opaque bytes for NE08 preservation.
  8. Return a typed immutable admission result with original format/schema, master path, entry/resource/role manifests and warnings. No partially admitted document enters the active UI. Do not expose filesystem destinations from untrusted ZIP names.
- **Testing requirements:** All NATIVE_FILES limits at exact bound/one-over, CRC/size/header inconsistencies, bombs, duplicate/traversal names, roots with style first/excerpts, malformed XML/depth/nodes/UTF-8/entities, schema mismatch, image dimensions/active URLs, missing resources and cancellation.
- **Acceptance criteria:** Valid candidates produce an explicit safe manifest; invalid files fail before unsafe native load, bounded work can be cancelled, and original bytes remain unchanged.

## APP03 — Sign off all required engine capabilities

- **Objective:** Pass E03 before enabling production editing.
- **Dependencies:** RT05, NE01–NE08, APP01–APP02.
- **References:** ENGINE feasibility/budgets; TESTING EF01–EF18 and independent oracle; REQUIREMENTS all R/N criteria; EB11.
- **Affected components:** Harness real-engine tests, `engine/reports/qualification.md` and machine-readable result inventory, certified manifest/schema/capability tables, PROGRESS.
- **Implementation instructions:**
  1. Implement real test runners (`test:engine` and harness browser commands are future scripts). Run every required command through the same WASM ABI/adapter used by production, not a TypeScript mock or desktop subprocess substitute.
  2. For each command family demonstrate a supported simple case, no-op, unsafe/protected case, stale identity/revision, rollback, undo, redo and edited native desktop reopen. Compare independently expected permitted deltas and resource/style preservation.
  3. Run debug/release and Chromium/Firefox/WebKit matrices. A final Safari smoke remains a separate desktop qualification requirement. Record exact browser/desktop/build/fixture versions, output counts, times, memory and failures.
  4. Test the user's existing private local score using a private test path supplied at runtime, excluded from repository and CI artifacts. Verify master counts, linked custom excerpt preservation and supported/protected operations. Never force unsupported commands merely to make that score's test green.
  5. Measure ENGINE budgets, including candidate/live/validator worker peaks and repeated disposal. If the two-module strategy is not viable, present measured checkpoint/unload/reopen alternatives for review; do not silently discard the active score on failed replacement.
  6. Fill exact certified reader/writer schema and per-feature matrix only from successful evidence. A protected case can pass its rejection criterion, but protection of every baseline example of a mandatory family cannot satisfy that family's requirement.
- **Testing requirements:** Complete real-engine/native-desktop/browser corpus and failure injection; private score locally; resource provenance, memory/latency and output integrity.
- **Acceptance criteria:** Written E03 PASS references actual outputs for every mandatory primitive and required safety contract. Otherwise mark the affected gate BLOCKED with smallest reproduction and explicit unresolved proof; dependent production work stays disabled.

## APP04 — Production worker client, queue and runtime failures

- **Objective:** Turn the harness adapter into reliable document RPC.
- **Dependencies:** APP03; reuse NE01 adapter and APP01 contracts.
- **References:** API queue/dedup/watchdogs; BRIDGE worker lifecycle; ARCHITECTURE candidate swap; INTEGRATION.
- **Affected components:** `src/services/EngineClient.ts`, `src/worker/score.worker.ts`, `RequestQueue.ts`, `ReplayGuard.ts`, typed engine adapter; integration tests.
- **Implementation instructions:**
  1. One module worker owns one native document and one exclusive queue for reads, layouts, edits, history and exports. Initialize without creating an upstream nested worker. Public client methods return promises of method-specific validated results.
  2. Assign random client/session identities and increasing safe-integer request sequences. ReplayGuard keeps high-water sequence plus the last 128 completed mutation fingerprints/responses. Fingerprints derive from a deterministic validated request encoding, not object insertion order. Exact cached repeat returns the same response; changed payload or evicted sequence returns DUPLICATE_REQUEST. Cache semantic no-op/domain-error outcomes too so delivery retry cannot execute a formerly rejected operation later. Session-bound read requests participate in ordering; document which method outcomes are cached.
  3. Enforce expectedRevision before native mutation/export and revalidate natively. Dedup must run before stale-revision validation on an exact completed replay, otherwise the cached successful mutation becomes a misleading STALE_REVISION error. Never replay a mutation after restart or ambiguous timeout.
  4. Install pending-response handlers before posting; validate requestId/session/method/result and reject stale responses. Main-thread watchdogs use API deadlines because synchronous WASM cannot process an abort message while busy. Timeout/trap/abort/OOM terminates that worker and rejects its pending/queued requests exactly once.
  5. Implement candidate open cancellation by terminating only the candidate worker. Close rejects pending operations, detaches listeners, clears caches and revokes Blob URLs. Retain main-owned immutable original/recovery bytes for a crashed worker.
  6. Avoid response-caching large exports or open byte buffers without explicit bounded policy. Never place score bytes in error messages, network logs or console dumps.
- **Testing requirements:** Real worker routing plus controlled transport tests for duplicates/reordered replies, changed payload/evicted request IDs, stale revisions, queued reads, timeout during synchronous native work, worker death, cancellation, close twice and restart identity.
- **Acceptance criteria:** No double mutation or stale-session state change; all promises settle once and current document isolation/cleanup matches the architecture.

## APP05 — Real open/replace lifecycle and editor shell

- **Objective:** Replace the disabled landing shell with an honest ready/error/editing experience.
- **Dependencies:** APP04 and NE08 preservation contract.
- **References:** UI layout/state/dialogs; REQUIREMENTS R01/R14/R15; INTEGRATION load sequence.
- **Affected components:** `src/app/App.tsx`/workspace controller, existing main/entry mounting, `FileOpen`, `CompatibilityDialog`, `ErrorBanner`, toolbar/panes; App tests.
- **Implementation instructions:**
  1. Keep the entry mount lightweight and import no WASM directly into React components. Wire the APP01 reducer/controller to EngineClient. Replace the disabled-only smoke with state-specific assertions while preserving engine-unavailable coverage.
  2. Show initializing/ready/error and a working Retry action. Enable file selection only when compatible verified artifacts initialize; show exact supported schemas/restrictions. Open the picker with a user gesture; both picker and drop use exactly the same candidate controller/admission path.
  3. For replacement, resolve dirty confirmation before consuming the new file. Preserve active document, selection and bytes during admission/open/layout. A candidate becomes active only after valid summary, compatibility, first layout and sanitized first page are ready. Then dispose the old session.
  4. Bound candidates to one. A second Open supersedes/disposes the earlier candidate; cancellation leaves the current document intact. Candidate failures never switch App to an empty document or report failure against a newer successful candidate.
  5. Implement close/replace/download warnings, focus return, keyboard scope, responsive sidebar behavior and nonblocking recoverable errors according to UI. Register beforeunload only while dirty and remove it when clean/closed; do not claim browsers always show it. Use accessible semantic controls and restrained MuseScore-like styling; no unrelated palettes or playback UI.
- **Testing requirements:** Both open paths, picker cancellation, invalid file, missing engine asset/retry, dirty cancel/confirm, double-open race, candidate timeout, close crash, keyboard/dialog focus and responsive layouts.
- **Acceptance criteria:** A user can load a certified local document safely, see compatibility and recover from opening failures; the active score is swapped atomically.

## APP06 — Native pages, selection and accessible event navigation

- **Objective:** Display real native notation and select the intended edit target.
- **Dependencies:** APP05 and NE02.
- **References:** UI viewport/event list; INTEGRATION SVG/cache/geometry; API layout/hitTest.
- **Affected components:** `ScoreViewport`, `ScorePage`, `SelectionOverlay`, `EventList`, `OverlapChooser`, `SvgSanitizer`, bounded page cache and URL lifecycle.
- **Implementation instructions:**
  1. Sanitize SVG on the main thread with a pinned maintained sanitizer (DOMPurify, the existing architecture candidate) configured to INTEGRATION's strict generated-SVG allowlist. The worker does not assume DOMParser exists. Test every required element/attribute against real native output; block scripts/event attributes/foreignObject/external references and unsupported active constructs. Render only validated SVG as Blob-backed images, not markup innerHTML. User text in labels remains textContent/React text. Bound SVG bytes before transferring/parsing so sanitization cannot become an unbounded main-thread workload.
  2. Track page metadata/content revision/layout revision together; request visible pages plus bounded overscan and release distant cache URLs using the documented budget. Revocation happens on eviction, replacement and close, not while a displayed image still references the URL.
  3. Transform pointer coordinates from the actual page image rectangle into engine units:

     ```text
     x = (clientX - imageRect.left) * nativePageWidth / imageRect.width
     y = (clientY - imageRect.top)  * nativePageHeight / imageRect.height
     ```

     Use the image content rectangle, accounting for letterboxing/borders if present. Do not multiply CSS coordinates by devicePixelRatio a second time. Send page/layoutRevision and finite coordinates; honor overlapping hit candidates through chooser/list.

  4. Keep old page images visibly noninteractive while content/layout refresh is pending. Request fresh layout, bounds and element IDs after edits/history; a stale render response cannot overwrite the current page generation.
  5. Implement per-measure DOM event list, staff/voice selection, note/annotation accessible labels and keyboard navigation from native projection order. Measure-range selection uses current master ordering and IDs. Do not infer score time from SVG element order.
- **Testing requirements:** Real images/native hit IDs; zoom/scroll/browser zoom/DPR; overlap and multiple pages; note versus chord/lyric/harmony selection; stale layout/render replies; active SVG fetch attempts; cache memory/URL disposal; keyboard/screen-reader core flow.
- **Acceptance criteria:** Notation is readable and selection corresponds to native objects across supported scales; stale geometry and untrusted SVG cannot become interactive.

## APP07 — All edit controls, drafts and native history

- **Objective:** Connect the proven commands to a usable minimal editor.
- **Dependencies:** APP06; NE04–NE07 already qualified at APP03.
- **References:** UI inspector/keyboard behavior; EDITING semantics; API command union; DATABASE tokens/history.
- **Affected components:** `Inspector`, pitch/duration/chord-tone/harmony/lyric/measure controls, `useInspectorDraft`, toolbar history/actions, workspace integration and E2E flows.
- **Implementation instructions:**
  1. Add a control-to-command mapping for every union member: explicit pitch/semitone/octave, duration/dots, rest replacement, add/remove tone, existing/new harmony, lyric verse/syllabic, insert/appended measures and inclusive measure-range deletion. Pass only freshly projected IDs/revision; never edit the DOM/XML score directly.
  2. Apply native capability reasons to both enabled state and explanations. Native execution still rechecks. Keep unrelated safe operations available when a selected object's other commands are protected.
  3. Use draft text/numeric state keyed by session/selected object/revision. Explicit Apply submits one transaction. Handle selection change, dirty draft, IME composition and Enter/Escape according to UI. Domain error preserves the draft; native result updates projection and validation messages. Do not let stale drafts target a new object.
  4. Serialize conflicting actions and show pending state. Successful edit/history result invalidates old DTOs/layout/IDs and restores selected native object from the new result. No-op neither marks dirty nor adds undo. Crash after ambiguous commit offers recovery/reopen, not automatic retry.
  5. Route score undo/redo shortcuts only outside text/composition controls; text editing uses browser text undo. Bind history buttons to native canUndo/canRedo, not an invented UI snapshot stack. Compare content tokens for dirty and navigation/download warnings.
- **Testing requirements:** Every control completes actual native edit → one-step undo → redo → download/reopen; protected/error states; draft selection races; IME/text undo; keyboard action scoping; expected unaffected notes/styles/parts.
- **Acceptance criteria:** Every mandatory family is accessible through working controls, draft loss is prevented and UI/native history and dirty state agree.

## APP08 — Downloads, opt-in local recovery and restore

- **Objective:** Deliver reliable native save and documented crash recovery.
- **Dependencies:** APP07 and NE08.
- **References:** DATABASE local persistence; NATIVE_FILES output; INTEGRATION export; UI dialogs/download language.
- **Affected components:** `DownloadService`, export controls, `storage/RecoveryRepository.ts`, `RecoveryScheduler.ts`, recovery panel, workspace export/recovery actions and tests.
- **Implementation instructions:**
  1. Capture session/revision/token/format at export submission. Serialize through the engine queue, enforce native frozen revision and validate bytes before offering download. Confirm writer-upgrade/resource-format warnings first. Use a sanitized basename, correct extension/MIME and safe Blob URL lifecycle. Report “Download offered”; browser disk completion is unobservable.
  2. Set the clean baseline only for the successfully offered validated bytes/token. Export/domain failure or cancelled warning leaves dirty state unchanged. Never mark dirty content clean after downloading only the original file or an unrelated recovered session.
  3. Default recovery off. Implement DATABASE's exact IndexedDB stores/schema, per-tab ownership, expiry/session/byte quotas and opt-in preferences. Never store scores in localStorage, remote requests or telemetry.
  4. Debounce committed content checkpoints using DATABASE timings; export via the same queue, then atomically replace the old checkpoint only when complete bytes exist. Recheck live session/token before labeling a checkpoint current. Enforce quotas/eviction without deleting another tab's active work; handle browser-private/quota/storage denial as nonfatal.
  5. Offer explicit Restore/Delete and raw recovery download. Treat stored bytes as untrusted and run current admission/schema checks in a fresh session. Restore starts dirty with empty undo history. Failed migration/engine incompatibility preserves recovery bytes for download/deletion.
  6. Implement confirmed recovery clearing/disabling, expiration and multitab ownership. Revoke download URLs when safe and ensure repeated saves do not leak arrays/workers.
- **Testing requirements:** Actual downloaded bytes reopen with intended changes; clean/undo tokens; stale export completion, cancelled/failed export; source hash unchanged; quota/storage denial, checkpoint races, reload/restore, incompatible stored bytes, multiple tabs, deletion and expiry.
- **Acceptance criteria:** Manual native download works independently of browser storage, recovery is explicitly enabled and privacy-preserving, and neither path mislabels unsaved content.

## APP09 — Qualify and publish the static editor

- **Objective:** Meet all approved release requirements on actual hosting.
- **Dependencies:** APP08; RT05 reproducible artifacts and corresponding source/notices.
- **References:** TESTING full release matrix; REQUIREMENTS R01–R18/N01–N07; BUILD manifest; UI Help/support claims; EB14.
- **Affected components:** Real engine/browser/native oracle test scripts; browser test dependency/config; engine artifact CI/release verification; existing Checks/Pages workflows; Help, README, PROGRESS, qualification report.
- **Implementation instructions:**
  1. Add executable real-engine and E2E scripts with pinned compatible browser automation. Fast npm checks remain, but cannot be the only CI gate. Use safe authored fixtures for public CI; private EF18 remains local and never appears in uploaded artifacts/screenshots.
  2. Extend CI to obtain an immutable qualified engine artifact or build it in a defined job; verify manifest/source/patch/hash/license compatibility before copying into the production bundle. Do not rely on ignored local `public/engine` files existing on a fresh runner. Keep browser and deployment builds linked to the same artifact identity.
  3. Test the production static origin, worker module URLs, WASM/data MIME and missing-asset errors, base path/custom CNAME, HTTPS/cache changes and no runtime CDN. Determine actual GitHub Pages header controls; apply only deployable security policy and test WASM/CSP behavior. Do not promise configurable headers that Pages cannot serve.
  4. Verify zero score-bearing network traffic during open/edit/export/recovery; malicious XML/SVG/images do not fetch external resources. Enforce actual memory/time/expanded-file bounds and test crash/timeouts without UI freezing.
  5. Run full compatibility/style/excerpt/export/native desktop comparisons, accessible keyboard/screen-reader spot checks, responsiveness at TESTING widths and browser zoom, plus ENGINE latency/memory budgets on the reference workload. Record actual results with versions/hardware, not estimates.
  6. Update Help/README to exact certified schemas, supported operations and protected constructs. Provide source/build/notices links for the shipped binary, preserve public/CNAME and static Pages deployment behavior. Replace the placeholder editing-unavailable message only when the qualified editor is actually available.
  7. Complete a traceability table for every requirement and all RT/NE/APP tasks with PASS/FAIL/PROTECTED/NOT RUN, evidence paths, limitations and approved deviations. Commit each completed feature/milestone separately; push/deploy within the owner's current authorization.
- **Testing requirements:** Clean install/build/artifact fetch, complete real-engine and E2E suites, production Pages smoke, native desktop reopen, privacy/security/adversarial corpus, accessibility and measured performance.
- **Acceptance criteria:** A fresh deployment provides the approved open/edit/undo/download workflow with trustworthy native files and disclosed restrictions; every mandatory requirement has evidence and no unresolved corruption/unsafe-edit blocker remains.
