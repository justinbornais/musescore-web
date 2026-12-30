# Remaining work to enable and publish the editor

**Status update, 2026-12-30:** the implementation route below has produced a working native browser editor. This page retains historical task definitions and acceptance criteria. Use [RELEASE_REPORT](RELEASE_REPORT.md) and [PROGRESS](PROGRESS.md) for current evidence, deployment state and compatibility limits.

Inspected 2026-12-30 at commit `24dc51a`. This is the current execution checklist. It supplements [IMPLEMENTATION](IMPLEMENTATION.md) and the [RT/NE/APP task packet](features/engine/FINISHING_PLAN.md); it does not reduce the approved feature list. [API_COMPLETION](features/engine/API_COMPLETION.md) gives the missing API contracts and code steps. No application changes are part of this documentation update.

## Current evidence and actual gap

The site on Pages is a React landing screen with a permanently disabled Choose file button. A full local WASM engine now compiles on the installed Windows toolchain. The Node diagnostic loaded the supplied CBW score, laid out one page, rendered SVG, exported MSCZ and reopened it; original input bytes were unchanged. The module has 29 embedded fonts. That proves a useful read/render/write baseline, not safe native editing or browser worker operation.

| Area            | Exists now                                                                                      | Still required                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Toolchain/build | Emscripten 4.0.7, Qt 6.10.2, offscreen plugin, pinned upstream, exercised Windows build scripts | Real browser worker Qt timer/disposal repair; reproducible patched release build and source/notices                                     |
| Native API      | Upstream conversions and layout, Node smoke                                                     | Project `mw_*` exports; master graph projections, stable-within-revision IDs, geometry, restrictions, all edit families, atomic history |
| TypeScript API  | Partial request shapes, command union, reducer, rational reduce                                 | Complete typed responses, normalization/limits, replay state, ABI adapter, worker/client and races                                      |
| Files           | Developer desktop-export diagnostic; fflate dependency                                          | Production bounded ZIP/XML admission, root/resource classification and preservation/export validator                                    |
| UI              | Disabled welcome screen and CSS                                                                 | Local picker/drop, viewport, selection, inspector, edit controls, history, native download, errors and dirty/recovery flows             |
| Qualification   | 13 existing foundation tests and native Node diagnostic recorded passing                        | Actual edit and preservation oracle, target-browser workers, adversarial files, accessibility, measured memory/performance              |
| Delivery        | Main-push checks/Vite/Pages workflow and `public/CNAME`                                         | Audited engine release input acquisition/copy/verification, qualified editor build and actual-origin smoke                              |

`engine/upstream.lock.json` has local artifact hashes with `notForDeployment:true` and an empty `supportedSchemas`. Keep that distinction: the checked-in lock records local evidence but does not certify or ship an editor. No backend, Docker, WSL or additional product decisions are currently prerequisites. If an actual Qt build check needs another Windows tool, document the failed check and smallest remedy before adding it.

## Dependencies and exact completion order

```mermaid
flowchart TD
  Build[Existing local native build] --> Runtime[Runtime and release asset proof]
  Contracts[Complete typed API and state] --> Native[Native ownership and projections]
  Runtime --> Native
  Native --> Transactions[Transactions and all ten commands]
  Contracts --> Files[Bounded file admission]
  Transactions --> Fidelity[Preservation and export oracle]
  Files --> Fidelity
  Fidelity --> Gate[Written native feasibility sign-off]
  Gate --> Client[Production worker and lifecycle]
  Client --> UI[Open render select edit save recovery]
  UI --> Qualification[Browser accessibility security performance]
  Qualification --> Enable[Enable tested editor build]
  Enable --> Publish[Pages deployment and origin smoke]
```

Contracts, admission preparation and runtime/native work may progress independently where the existing task dependencies permit. Do not wait for a native edit to write protocol validation. Production enablement still requires the combined gate. The task records below name the deliverable and link the detailed implementation algorithms rather than repeating them.

## Completion tasks

### RC01 — Qualify Qt inside a real module worker

- **Objective:** Make the initialized engine safe in the actual execution environment.
- **Dependencies:** Existing RT01 local build.
- **References:** [RUNTIME_PORT RT02–RT03](features/engine/RUNTIME_PORT.md), [WINDOWS_SETUP](features/engine/WINDOWS_SETUP.md).
- **Affected components:** `engine/probes/qt-worker`, versioned Qt source patch, rebuild driver, ignored separate Qt source/build/install prefix, browser harness.
- **Instructions:** Reproduce the QCoreApplication/timer teardown failure. Audit the reached `QWasmTimer` calls to `val::global("window")`; prepare a narrow source patch using the worker global. Rebuild the affected Qt libraries with the proven matching features/ABI and offscreen plugin; editing installed source without rebuilding the archive changes nothing. Run actual QGuiApplication initialization, timer fire/cancel and close cycles in a dedicated module worker. Keep the original kit for comparison and record recipe/provenance.
- **Tests:** Chromium, Firefox and WebKit worker timer lifecycle; pending timer on dispose; repeated creation/termination; no DOM aliases, unhandled exceptions or late callbacks. Record unavailable platforms honestly; final Safari validation is a release requirement.
- **Acceptance:** Exercised patched Qt build and true worker lifecycle evidence exist. The Node `window` shim remains a developer diagnostic only.

### RC02 — Finish executable protocol and state contracts

- **Objective:** Give every boundary concrete validated data and correct asynchronous state behavior.
- **Dependencies:** I01, independent of RC01.
- **References:** [API_COMPLETION](features/engine/API_COMPLETION.md), [APP01](features/engine/EDITOR_IMPLEMENTATION.md), [DATABASE](DATABASE.md).
- **Affected components:** `src/domain` and contract/reducer tests.
- **Instructions:** Implement all method/result mappings, DTO unions and capability reasons; normalize text before validation, reject surrogates, centralize missing limits and checked rational arithmetic. Add session/operation/candidate guards to reducer actions. Fix captured export-token handling and monotonic revision versus history-token behavior. Keep compatibility exports if splitting the existing contracts file.
- **Tests:** Every method/command/error shape; numeric/text/size boundaries; invalid DTOs; stale open/crash/download/checkpoint events; undo returning to clean token.
- **Acceptance:** No unvalidated `unknown` reaches native/UI downstream handlers, and obsolete responses cannot replace or mark current work clean.

### RC03 — Implement native ownership, projections and geometry

- **Objective:** Expose real engine objects through a safe project API.
- **Dependencies:** RC01, RC02; RT04 baseline proof.
- **References:** [BRIDGE](features/engine/BRIDGE.md), [NE01–NE02](features/engine/NATIVE_IMPLEMENTATION.md), [API_COMPLETION](features/engine/API_COMPLETION.md).
- **Affected components:** `engine/bridge`, upstream target integration/patch, `NativeAbi.ts`, native harness.
- **Instructions:** Implement all five `mw_*` exports and private monotonic Context handles; retain the owning NotationProject. Validate native JSON and memory transport independently. Traverse master parts/staves/measures/events with exact fractions and per-revision opaque IDs. Build dependency/capability indices, native page-relative note/rest/annotation geometry and deterministic overlap candidates. Implement snapshot/query/select/layout/render paths before edits. Do not use excerpt XML counts or segment positions as notehead geometry.
- **Tests:** Header/length/heap-growth/allocation failure; wrong handle/session/type/revision; multi-voice/transposing score inventory; linked excerpt master counts; overlap and page coordinate checks; repeated cleanup.
- **Acceptance:** Actual native read endpoints return bounded validated DTOs and correct hit identities, with zero pointers in application messages and safe disposal.

### RC04 — Implement native transactions and history

- **Objective:** Every successful user edit is one atomic undoable operation.
- **Dependencies:** RC03.
- **References:** [NE03](features/engine/NATIVE_IMPLEMENTATION.md), BRIDGE transaction section, DATABASE history policy.
- **Affected components:** Native transaction/history modules, command dispatcher, selection restoration.
- **Instructions:** Inspect real startCmd/endCmd/undoRedo and EditData requirements. Establish one macro owner; implement preflight/no-op/apply/invariant/commit and verified rollback. Map native history states to contentTokens while revision increases. Rebuild IDs after edit/history; restore selection through safe locators. Enforce the documented 100-transaction/64 MiB history policy with actual native accounting/eviction or obtain a documented measured architecture resolution.
- **Tests:** Mid-operation injected failure; undo/redo; branch after undo; eviction; no-op; linked state; failure after commit; stale selection after history.
- **Acceptance:** Rejection preserves semantic state/history/token; commit advances once; undo/redo match original/edited native semantics and safe current IDs.

### RC05 — Implement every required edit family

- **Objective:** Support all ten Command variants on the certified simple subset.
- **Dependencies:** RC04.
- **References:** [API_COMPLETION command table](features/engine/API_COMPLETION.md), [COMMANDS](features/engine/COMMANDS.md), [NE04–NE07](features/engine/NATIVE_IMPLEMENTATION.md), [EDITING](features/EDITING.md).
- **Affected components:** Native pitch/chord-tone/rhythm/harmony/lyric/measure command modules, capability rules and fixture oracle.
- **Instructions:** Implement setPitch, shiftPitch, replaceRest, addChordTone, removeNote, setDuration, setHarmony, setLyric, insertMeasures and deleteMeasures using inspected undo-aware primitives. Use written/sounding pitch and TPC correctly. Plan rhythm intervals with exact fractions and explicit-rest coverage; never overwrite a sounding event. Handle parsed/literal harmony and 1-based verse conversion. Apply structural edits across all staves, with boundary state and linked-part handling. Preserve unsupported relations and restrict only unsafe operations.
- **Tests:** EF01–EF17 cases from TESTING; a successful path for every command, domain-error/no-op cases, one-step undo/redo, export/reopen and unchanged unrelated semantics. Use additional basic authored exercises where a fixture does not cover a branch.
- **Acceptance:** Every command has positive native proof. Blanket read-only capability, TODO handlers, arbitrary XML setters and all-rejection implementations fail this milestone.

### RC06 — Implement bounded admission and immutable package ownership

- **Objective:** Validate every candidate before native parsing and preserve original resources.
- **Dependencies:** RC02 and baseline native read/save evidence.
- **References:** [APP02](features/engine/EDITOR_IMPLEMENTATION.md), [NATIVE_FILES](features/NATIVE_FILES.md).
- **Affected components:** `src/files`, bounded archive/XML helpers, shared limits, negative fixtures.
- **Instructions:** Validate extension/signature, filenames and byte size; enumerate ZIP metadata; enforce paths/duplicates/methods/ratios/actual expanded bytes/CRC and cancellation. Resolve exactly one master root using the observed container rules, separating excerpt scores. Use secure bounded UTF-8/XML parsing; forbid external entities/active resources and validate image dimensions/budgets. Confirm fflate covers the required metadata/extraction controls; implement missing bounded checks or record a justified parser choice. Retain immutable original bytes and role-classified resources in worker-owned FileGateway. Apply identical admission to recovery and serialized output.
- **Tests:** Each limit at and above boundary; malicious ZIP/XML/resource corpus; renamed archives, styles before root, ambiguous roots, excerpts, case collisions, invalid UTF-8, future schema, cancellation.
- **Acceptance:** Invalid candidates never reach native loading or replace the active document; admitted candidates carry complete root/schema/resource identity without unbounded expansion.

### RC07 — Prove preservation, export and schema support

- **Objective:** Make edited downloads dependable and establish the native feasibility gate.
- **Dependencies:** RC01–RC06 plus recorded source/toolchain/patch identity for the tested candidate.
- **References:** [NE08](features/engine/NATIVE_IMPLEMENTATION.md), [APP03](features/engine/EDITOR_IMPLEMENTATION.md), NATIVE_FILES output/fidelity, [TESTING](TESTING.md).
- **Affected components:** Export pipeline, role table, native/desktop oracle, compatibility report, engine manifest and PROGRESS sign-off.
- **Instructions:** Implement immutable-original fast path; freeze revision for edited writer export; merge only certified opaque resource roles; validate and reopen output before offer. Block MSCX when embedded resources cannot survive. Verify unrelated notes/styles/voices/annotations/linked parts and resource payloads against independent expected inventories. Determine exact readable and writable schemas; certify each supported schema with fixtures. Measure duplicate validation-worker peak memory and implement the proven fallback if required. Record actual restrictions and missing-font behavior. Inspect native reader calls that ignore version errors: production admission must reject uncertified newer schemas before those calls.
- **Tests:** All command families through export and desktop reopen; native writer purity; unknown roles/collisions; unsupported style/part data; no-op byte equality; malformed serialized output; private CBW case locally with original hash unchanged.
- **Acceptance:** Written E03/APP03 sign-off references reproducible native/browser/desktop evidence; `supportedSchemas` is populated only for proven versions; unresolved mandatory edit/preservation failure blocks enablement.

### RC08 — Build the production worker and client lifecycle

- **Objective:** Connect validated browser requests to the qualified native engine.
- **Dependencies:** RC02, RC07 for production activation; isolated harness can precede sign-off.
- **References:** [APP04](features/engine/EDITOR_IMPLEMENTATION.md), API_COMPLETION queue/lifecycle, [INTEGRATION](features/engine/INTEGRATION.md).
- **Affected components:** `engine.worker.ts`, EngineAdapter/EngineClient, pending-request map, workspace orchestration.
- **Instructions:** Load immutable same-origin build assets, enforce manifest/build/protocol match, route all thirteen methods, serialize queue work, implement sequence replay protection and bounded completed-response cache. Track worker generations and per-method watchdogs; terminate on timeout/trap and reject pending work. Retain main-thread original/recovery bytes before transfer detaches a buffer. Use separate active/candidate workers; promote only newest fully ready candidate. Close/dispose old worker after promotion.
- **Tests:** Real worker dispatch, malformed responses, cached/evicted duplicates, stale generation and candidate races, watchdog/cancel, unavailable engine retry, crash after ambiguous mutation, failed replacement retains current score.
- **Acceptance:** Typed requests/results work against real WASM; cancellation/timeout cannot leave apparently editable corrupt state; score bytes never leave the browser.

### RC09 — Implement the actual open/render/select UI

- **Objective:** Replace the placeholder screen with the minimal MuseScore-like workspace.
- **Dependencies:** RC08.
- **References:** [APP05–APP06](features/engine/EDITOR_IMPLEMENTATION.md), [UI](UI.md), INTEGRATION.
- **Affected components:** `src/main.tsx`, workspace provider/hooks, FileOpenPanel, ScoreViewport/ScorePage, SelectionOverlay, EventList, inspector shell/dialogs and CSS.
- **Instructions:** Wire one-file picker and drag/drop through the same admission path. Provide initializing/opening/error/retry/cancel states, compatibility report and dirty replacement/close confirmation. Render bounded sanitized native SVG through Blob-backed images; add the pinned sanitizer and explicit tested allowlist. Implement bounded visible-page caching and URL revocation. Transform pointer coordinates to engine page units, resolve overlaps, and offer keyboard/staff/voice/event/measure selection. Old images must not remain interactive while geometry is stale. Preserve focus and readable responsive layout.
- **Tests:** Picker/drop parity, picker cancel/same file reopen, invalid input, multi-page zoom/scroll/DPR, overlapping notes, stale layout results, SVG external-content attacks, focus/screen reader/keyboard flow.
- **Acceptance:** A user can safely open a certified local file, see actual notation and reliably select a native object; failed candidates preserve current work.

### RC10 — Wire edit controls, download and local recovery

- **Objective:** Complete the user editing workflow and protect unsaved work.
- **Dependencies:** RC09 and native commands/export already proven in RC05/RC07.
- **References:** [APP07–APP08](features/engine/EDITOR_IMPLEMENTATION.md), UI, DATABASE persistence, API_COMPLETION state repairs.
- **Affected components:** Inspector controls/drafts, toolbar/shortcuts, DownloadService, RecoveryRepository, restore/delete dialogs and dirty warnings.
- **Instructions:** Map all ten commands to Apply actions with fresh IDs/revision and native denial reasons. Keep drafts on errors and prevent selection changes from silently losing them; respect IME/text undo. Wire native undo/redo and Ctrl/Cmd+S outside text/composition conflicts. Offer only validated frozen bytes, sanitize filenames, warn on schema upgrades, and acknowledge captured content token only after offer. Implement opt-in IndexedDB recovery, debounced committed checkpoints, quotas/eviction/multiple-tab ownership, explicit restore/delete and no sensitive localStorage. Re-admit restored bytes; start dirty with empty history.
- **Tests:** Every UI control → real edit → undo/redo → download/reopen; stale drafts/tokens, failed export, edited during old download acknowledgment, denied/quota storage, corrupt/old checkpoint, multiple tabs, deletion and URL cleanup.
- **Acceptance:** Required score edits are usable through controls and keyboard; downloads retain intended native semantics; recovery/dirty state never claims unwritten work saved.

### RC11 — Produce a deployable immutable engine package

- **Objective:** Make a fresh checkout/CI able to assemble the same qualified runtime.
- **Dependencies:** RC01, RC03–RC07; package may be assembled while UI work proceeds.
- **References:** [RT05](features/engine/RUNTIME_PORT.md), [BUILD](features/engine/BUILD.md), [INTEGRATION delivery](features/engine/INTEGRATION.md).
- **Affected components:** Engine artifact manifest/lock, packaging/verifier script, corresponding source and notices, `public/engine/<buildId>/` or generated equivalent, build workflow.
- **Instructions:** Source-pin all upstream/Qt/project patches, toolchain and fonts; reproduce metadata alias handling. Export loader, WASM and preload data as one immutable build, retaining matching filenames. Record SHA-256, byte sizes, protocol/native/Qt versions, exact schemas and font/license IDs using BUILD's manifest. Derive build identity from source/patch/toolchain inputs; a local timestamp is insufficient. Rebuild from clean generated state and verify artifact/function equivalence; explain any nondeterministic byte hashes. Publish a public source/notices package matching distributed GPL/Qt/font assets. The current local `notForDeployment` artifacts cannot simply be copied and called qualified.
- **Tests:** Fresh build/acquisition, missing/wrong hash/file failure, version mismatch, generated preload dependencies refreshed, correct locateFile URLs at root/subpath, no source maps/private fixtures in public output.
- **Acceptance:** Documented clean-checkout commands reproduce/acquire a qualified package; every distributed runtime asset has provenance/notices; artifact input is available to a fresh CI runner.

### RC12 — Qualify, enable and publish

- **Objective:** Ship the working browser editor at the configured Pages domain.
- **Dependencies:** RC01–RC11.
- **References:** [APP09](features/engine/EDITOR_IMPLEMENTATION.md), [TESTING](TESTING.md), UI release criteria and the enablement contract below.
- **Affected components:** Real browser tests, CI scripts, `.github/workflows/deploy.yml`, `src/main.tsx`/application boot, README, PROGRESS and release compatibility matrix.
- **Instructions:** Run the complete authored corpus plus local private CBW integration; test supported Chromium/Edge/Firefox/WebKit and actual Safari where required, keyboard accessibility and responsive layout. Measure open/layout/edit/export latency and peak worker/validation/history memory against documented budgets; use measured explicit limits instead of unsupported performance claims. Audit network, active markup/resource handling, CSP behavior and static MIME. Add engine package acquisition/hash verification before frontend build in CI, then run a production-preview real-engine smoke on the exact dist artifact. Enable the editor by the boot contract below. Deploy the tested artifact through existing Pages jobs; verify actual domain and HTTPS with a public basic exercise, not private material. Record release build ID, schema support, evidence, known restrictions and rollback commit.
- **Tests:** Cold cache and returning client, missing asset recovery, correct CNAME/worker/data/WASM paths, actual-origin open/edit/undo/download/reopen, zero score-bearing network traffic, pre-deploy failure blocks upload.
- **Acceptance:** All release gates have evidence; exact qualified artifact is published; working editor is reachable on the domain and can complete the required user flow. No claim of completion based only on a green shell build.

## Landing-screen enablement contract

### Map to the existing detailed tasks

| Completion task | Existing packet tasks covered                  | Remaining original roadmap area                   |
| --------------- | ---------------------------------------------- | ------------------------------------------------- |
| RC01            | RT02–RT04 runtime/browser baseline             | E01                                               |
| RC02            | APP01                                          | I02                                               |
| RC03            | NE01–NE02                                      | E02 projections/ABI                               |
| RC04            | NE03                                           | E02 transactions                                  |
| RC05            | NE04–NE07                                      | E02 required edits                                |
| RC06            | APP02                                          | F01                                               |
| RC07            | NE08, APP03, remaining RT04 read/save evidence | F02, E03                                          |
| RC08            | APP04                                          | C01 worker/client task in original IMPLEMENTATION |
| RC09            | APP05–APP06                                    | U01–U02                                           |
| RC10            | APP07–APP08                                    | M01–M06, X01, S01                                 |
| RC11            | RT05, remaining RT03 asset-loader packaging    | E01/G02 reproducibility and assets                |
| RC12            | APP09                                          | G01–G03                                           |

RT01's local target compile is already accomplished; clean reproducibility/qualification remains RC11. RC01–RC12 are completion-guide IDs; keep the mapped RT/NE/APP and original roadmap IDs in progress records. Requirements R01–R18/N01–N07 retain the full [finishing-plan coverage map](features/engine/FINISHING_PLAN.md#requirement-coverage-checklist); the task mapping above accounts for every pending RT/NE/APP task.

### Runtime readiness and user transitions

There is currently no feature flag to turn on: the button is literally `disabled`, and no open handler or editor exists. Removing that attribute would not implement opening or editing. Replace App with real state-driven orchestration after the native feasibility sign-off, and replace the existing test that asserts permanent disablement with tests for boot and editor behavior.

```text
boot -> load/validate manifest and same-origin module worker
     -> initialize -> validated EngineInfo for selected qualified build
     -> ready-to-open (picker and drop enabled)
failure -> engine-unavailable (explanation and retry; no fake ready state)

choose/drop -> confirm dirty replacement when applicable
            -> fresh candidate generation/worker
            -> admission -> native open -> compatibility -> layout -> first page
            -> promote if still newest -> close previous worker
failure/cancel -> terminate candidate -> retain previous document

select -> current native projection -> capabilities -> draft/apply
       -> revision-checked command -> fresh IDs/layout -> refreshed page
download -> frozen validated bytes -> offer -> captured clean baseline
```

Keep initialization automatic on first visit and provide retry on failure. Disable conflicting controls while a transaction/export is active, not permanently for all sessions. Certified simple scores must support every required family; protected constructs get specific restrictions. Keep original-file download available only through a working admitted restricted-preview path, with clear labeling. Do not market preview-only as completion of this editor.

## Publishing integration details

The existing workflow installs npm dependencies, runs checks, builds Vite and deploys `dist`. It never obtains ignored `engine/.build` files; neither GitHub Actions nor GitHub Pages can see this computer's local Qt/WASM output. An asset acquisition/verification stage is mandatory.

Use a separate reproducible engine-build workflow and immutable public artifact bundle. Frontend deployment reads the committed qualified lock, retrieves that exact project artifact, verifies all digests, extracts only permitted paths into the generated public engine directory and builds. Pin the artifact identity; never use a floating latest engine. Keep binary acquisition separate from normal runtime: a deployed client fetches engine assets only from the same site origin. If the chosen artifact service has retention limits, copy the qualified bundle to durable public release storage and pin its identity there before release.

Proposed new script names are `engine:verify-assets` (fails closed on missing/mismatched assets), `engine:stage-assets` (copies verified complete package), `test:browser` and `test:release` (production-preview native smoke). Implement their behavior and CI steps; these npm commands do not exist yet. A normal build for a publishable editor must fail if qualified runtime assets are missing, rather than silently falling back to the current landing shell.

Keep `public/CNAME` containing `musescore.lab.justinbornais.ca` so Vite copies it into dist. Existing deployment configuration is not proof of current DNS/HTTPS state; verify those at release. Serve worker JS as JS, WASM as `application/wasm`, and preload data as a successful binary response. Test URL resolution under both the configured custom-domain root and any supported repository base path; avoid hardcoded filesystem URLs. Configure deployable security policy (including tested WASM/script/worker/font/connect sources) within Pages' actual capabilities. Single-thread WASM is the baseline; shared-memory cross-origin isolation is not a new deployment prerequisite.

Validate the artifact before upload so a failed native smoke leaves the previous site intact. Keep prior matching frontend/engine assets available during version rollout for cached old pages, or prove the selected immutable asset-host strategy prevents mixed versions. Rollback must restore a matching frontend/manifest/engine set. No service worker or new backend is needed for this baseline.

## Required evidence before declaring finished

For each C task, update [PROGRESS](PROGRESS.md) with mapped RT/NE/APP task IDs, changed files/commit, exact command/browser versions, fixture identity, actual outcomes and remaining failures. Keep local private score bytes, SVG exports, logs containing score text and desktop artifacts out of source control and public CI. Keep meaningful permanent regression tests; remove only generated temporary score/output files using scoped cleanup in finally blocks.

The release record must include: build/source/patch/toolchain identities; certified schema/feature table; every method and command positive/negative result; native and desktop preservation comparisons; real worker timer/disposal evidence; accessibility/browser matrix; measured memory/performance; network/privacy and adversarial input results; production asset/license/source verification; domain smoke and rollback reference. An unrun check stays unrun. Pending native correctness questions belong in the existing stronger-reasoning tasks, with evidence and the next experiment, rather than repeated generic declarations that the upstream wrapper lacks editing.

All ten native commands, all thirteen worker methods, safe files/export, actual editor controls, recovery and release gates remain required. MuseScore 3 import, playback, blank-score creation, cloud accounts, runtime backend and direct disk overwrite remain outside the initial scope as already documented. No additional feature decision is needed to proceed with the approved work.
