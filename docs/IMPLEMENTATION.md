# Dependency-aware implementation roadmap

**Current status:** the minimal native browser editor is implemented. This page retains original task definitions. [RELEASE_REPORT](RELEASE_REPORT.md) maps completed components to executable evidence and describes further compatibility qualification; [PROGRESS](PROGRESS.md) records actual commits and deployment.

Current starting point: [RELEASE_COMPLETION](RELEASE_COMPLETION.md) consolidates the remaining RC01–RC12 implementation and publication steps; [API_COMPLETION](features/engine/API_COMPLETION.md) gives the missing method/result contracts and code paths. These tasks map to the original roadmap below and the RT/NE/APP packet; no existing requirement is removed.

Implementation was authorized after planning, but the initial attempt stopped during I01. Read [TROUBLESHOOTING](TROUBLESHOOTING.md) and [PROGRESS](PROGRESS.md) before resuming. The report gives the ordered recovery sequence and source pointers for I01/I02/E01/E02/F01/E03; original task acceptance criteria below still apply. Partial tooling and source inspection do not satisfy these tasks. Each task is intended to be independently reviewable; split further if needed without changing semantics. Never mark a native proof complete using a mock.

## Phase 0 — foundation

Current execution overlay: [FINISHING_PLAN](features/engine/FINISHING_PLAN.md) expands the remaining work after Windows setup into RT01–RT05, NE01–NE08 and APP01–APP09. Use its dependency map and code-level steps with the original acceptance criteria below. I01 is complete; I02 remains partial; E01 now has a compiled local engine and real-score Node smoke, but no browser-worker qualification or edit bridge. RT04 is a trusted-fixture harness before F01; production file opening still requires admission and E03 sign-off.

### I01 — Initialize application/tooling

- **Objective:** Create the smallest typed development/build/test foundation after implementation is authorized.
- **Dependencies:** Completed documentation baseline and confirmed Q1–Q3.
- **References:** ARCHITECTURE stack/directory sections; TESTING layers; AGENTS conventions.
- **Affected components:** Future package/config files, `src/app`, CI, project README.
- **Instructions:** Verify Node 24 compatible tool versions, pin package manager/runtime and lockfile; initialize React/TypeScript/Vite; strict TS, lint/format, fast test and build scripts. Add minimal empty shell only; no fake score engine. Document Windows setup and expected commands. Add GPL-3.0 project license and notice strategy without mislabeling third-party assets.
- **Testing:** Typecheck/lint, one meaningful shell smoke test, production build and clean-install CI.
- **Acceptance:** Fresh checkout installs from lockfile and passes documented scripts; no unnecessary runtime packages, backend, score telemetry or assumed engine support.

### I02 — Define shared contracts and limits

- **Objective:** Make protocol/state/error/data types enforceable before feature code.
- **Dependencies:** I01.
- **References:** API; DATABASE DTO/ID/token sections; NATIVE_FILES limits.
- **Affected components:** `src/domain`, `src/app` reducer, contract tests.
- **Instructions:** Define discriminated command/request/result unions, runtime validators, exact rational helpers and centralized limits; define independent document/operation state. Specify contentToken and stale-response behavior in executable types. Do not add a second editable score model.
- **Testing:** Invalid envelopes/fields, fraction reduction/overflow, stale session/revision, initial/dirty/recovered token transitions.
- **Acceptance:** Every API method/command maps to validated types; unknown inputs fail; mocked state transitions preserve current document on failed candidate open.

## Phase 1 — native engine feasibility (mandatory gate)

Execute the [EB01–EB14 task packet](features/engine/TASKS.md) for detailed build, native bridge and integration instructions. EB01–EB11 expand the feasibility work; EB12–EB14 map back to the production integration and release phases. Their outputs must satisfy the original parent task acceptance criteria below. No native task is marked complete by writing this packet.

### E01 — Select and reproduce a native WASM candidate [stronger reasoning]

- **Objective:** Establish that a source-pinned 4.x engine builds and runs locally in target browsers.
- **Dependencies:** I01, I02.
- **References:** RESEARCH; ARCHITECTURE A02/A10; ENGINE build/feasibility sections.
- **Affected components:** Future `engine/upstream.lock.json`, build patches/docs, artifact manifest, isolated browser harness, compatibility report.
- **Instructions:** Compare 4-capable forks; inspect native read/write/layout/undo sources. Pin one commit/toolchain, build single-thread WASM reproducibly and audit licenses/fonts. Load authored native files, render Leland pages and export/reopen native bytes. Record actual maximum schema and memory/size/timing, not README claims.
- **Testing:** Fresh reproducible build, Chromium/Firefox/WebKit worker load/render/save smoke; desktop reopen; repeated allocation/disposal check.
- **Acceptance:** Build/source/notices are reproducible; real 4.x source files load and reopen; actual schema matrix and upstream symbol map recorded. Failure blocks E02 and dependent work and triggers documented alternatives.

### E02 — Prototype native editing and geometry bridge [stronger reasoning]

- **Objective:** Prove all required native primitives before frontend investment.
- **Dependencies:** E01, I02.
- **References:** API commands; ENGINE geometry/transactions; EDITING entire document.
- **Affected components:** Native `engine/bridge`, patches, prototype TS adapter and native tests.
- **Instructions:** Bind typed commands and safe IDs; native spelling/transposition, rest-aware duration, chord/lyric semantics, measure operations, undo/redo and object geometry. Produce minimal harness demonstrations for every command family. Detect protected relations/capabilities. Use native transactions, never unchecked field changes.
- **Testing:** Real pitch/duration/harmony/lyric/measure edit -> undo/redo -> export -> desktop reopen; overlapping noteheads; injected failure rollback.
- **Acceptance:** Every mandatory primitive works on baseline fixtures; geometry selects intended note; blocked relations leave state unchanged; exact upstream symbols and bridge invariants are documented. Missing primitives are blockers, not TODO stubs.

### F01 — Implement bounded native file admission

- **Objective:** Place security and root/resource validation before production native loading.
- **Dependencies:** I02, E01.
- **References:** NATIVE_FILES admission/limits; API errors; TESTING negative corpus.
- **Affected components:** `src/files`, domain validators, synthetic fixtures.
- **Instructions:** Choose ZIP/parser tools based on required bounded behavior; implement declared-root resolution from observed schemas, streaming byte/CRC/path checks, UTF-8/XML/resource limits and schema screening. Keep immutable originals/manifests. Do not expose partially admitted documents.
- **Testing:** Every required negative fixture and exact-limit/one-over cases; valid root variations and extensions; cancel during extraction.
- **Acceptance:** Valid candidates produce explicit role/compatibility data; invalid/ambiguous/oversize inputs fail safely without executing native parse or changing active document.

### E03 — Sign off browser-only editing feasibility [stronger reasoning]

- **Objective:** Decide whether the approved architecture can deliver the requested editor.
- **Dependencies:** E02, F01.
- **References:** ENGINE feasibility list; REQUIREMENTS release definition; RESEARCH contingency; TESTING oracle.
- **Affected components:** Prototype harness, compatibility matrix, architecture evidence and PROGRESS.
- **Instructions:** Execute the full proof checklist using admitted multi-staff/polyphonic files; validate all command families and semantic/resource preservation in desktop. Measure browser memory/performance, replacement/export validation peak allocations. Resolve build/font/native API gaps. Record supported schemas and protected content. No full UI needed for proof.
- **Testing:** Complete real-engine corpus smoke, target browser engines, desktop oracle and initial production-sized benchmark.
- **Acceptance:** Written pass evidence for every feasibility item and no unexplained data loss. Otherwise mark BLOCKED, stop Phase 2+ dependent work and seek stronger architecture review/owner decision on alternatives. A backend is not silently added.

## Phase 2 — production document lifecycle

### F02 — Implement preservation and export packaging [stronger reasoning]

- **Objective:** Turn proven native serialization into a safe user download contract.
- **Dependencies:** E03.
- **References:** NATIVE_FILES fidelity/output sections; DATABASE authority; TESTING semantic oracle.
- **Affected components:** `src/files` package roles/export validation, native serializer adapter, manifests/tests.
- **Instructions:** Classify writer-owned/opaque/cache/forbidden entries per certified schema. Preserve opaque payloads, validate part/resource links, reject unknown-role collisions. Implement exact-original no-op and native edited MSCZ, resource-safe MSCX and writer-upgrade warning metadata. Freeze export token; prove reopen validation memory strategy.
- **Testing:** No-op byte equality, edited native reopen, resource checksums, cache handling, linked-part protection, missing resource, export error rollback.
- **Acceptance:** All output contracts hold on certified corpus; unsupported preservation blocks edited export; no stale XML/resource merge or implicit asset loss.

### C01 — Build production worker client and lifecycle

- **Objective:** Provide reliable queued RPC and failure isolation.
- **Dependencies:** E03, I02.
- **References:** API ordering/timeouts; ARCHITECTURE lifecycle; DATABASE IDs/history.
- **Affected components:** `src/services/EngineClient`, `src/worker`, production TS engine adapter.
- **Instructions:** Adapt prototype bridge to protocol v1; serialize operations; enforce expectedRevision, duplicate handling, watchdogs, candidate worker disposal, transferable ownership and stale response rejection. Expose only typed DTOs. Preserve current document on failed replacement.
- **Testing:** Real worker request/response, races, duplicate mutations, timeouts/crash, open cancellation and memory cleanup; mocked transport tests for edge ordering.
- **Acceptance:** No replayed mutation, dangling native object or stale-session result; all API failure states recover through documented UI actions.

### U01 — Build editor shell and file-open flow

- **Objective:** Give users an honest local file-opening experience.
- **Dependencies:** C01, F02.
- **References:** UI layout/state/privacy; REQUIREMENTS R01/R14/R15; NATIVE_FILES.
- **Affected components:** App reducer, shell, picker/drop zone, compatibility/error dialogs.
- **Instructions:** Implement empty/loading/ready/error/crashed states; picker/drop, single file checks and dirty replacement prompts. Show schema and protected-mode explanations. Keep file content local. Implement draft-safe modal focus handling.
- **Testing:** Picker/drop equivalence, cancellation, multi-file error, failed candidate retention, dirty replacement, keyboard/focus checks.
- **Acceptance:** Certified file opens through both paths; incompatible input is explained; original/active score is never discarded by an unsuccessful open.

### U02 — Render pages, selection and event list

- **Objective:** Make notation visible and reliably selectable.
- **Dependencies:** U01.
- **References:** ENGINE rendering/geometry; UI selection/accessibility; DATABASE layout DTOs.
- **Affected components:** ScoreViewport, page/image cache, sanitizer, overlay, DOM event list, inspector selection.
- **Instructions:** Render sanitized SVG as image Blob URLs; virtualize/cache pages, support fit/zoom, inverse coordinate mapping and overlap chooser. Build keyboard-accessible selected-measure event list. Invalidate geometry after mutations; disable stale surface interaction.
- **Testing:** Polyphonic/grand-staff hit tests at zoom/scroll/browser zoom; active SVG blocking; cache eviction/URL disposal; keyboard list selection; visual baseline.
- **Acceptance:** Selected native object matches visible target and event-list label; fonts render before layout; no active SVG/network or stale-geometry edits.

## Phase 3 — editing controls (native primitives already proven)

### M01 — Pitch and chord-tone editing

- **Objective:** Expose safe ordinary note changes.
- **Dependencies:** U02.
- **References:** EDITING pitch; API command union; REQUIREMENTS R05/R07.
- **Affected components:** Pitch inspector, toolbar/shortcuts, adapter capabilities/tests.
- **Instructions:** Wire written pitch, semitone/octave shift, rest replacement, add/remove chord tone through commands. Surface unsafe-relation reasons and native spelling; refresh DTOs/geometry/selection atomically.
- **Testing:** Pitch boundaries, transposition/enharmonics, duplicate tone, last-note rest, tied note rejection and native round-trip.
- **Acceptance:** Intended pitch/tone changes persist after reopen; unaffected events/styles remain; invalid edits do not change revision/history.

### M02 — Duration and dots editing

- **Objective:** Edit rhythm without unintended note movement.
- **Dependencies:** M01.
- **References:** EDITING exact rhythm; DATABASE fractions; REQUIREMENTS R06.
- **Affected components:** Duration toolbar/inspector, native rhythm command guards/tests.
- **Instructions:** Expose supported denominations/dots; native shorten/fill and lengthen/consume-safe-rest logic. Block implicit gap/tuplet/pickup/annotated-rest cases not certified; errors preserve selection and draft.
- **Testing:** Complete duration/dot matrix, exact bar end, rest splitting, cross-voice independence, note collision and rollback/undo.
- **Acceptance:** Exact measure/voice invariants hold; no ripple/overwriting; unsafe requests explain why and leave score unchanged.

### M03 — Chord-symbol editing

- **Objective:** Add/edit/remove anchored harmony annotations.
- **Dependencies:** U02, C01.
- **References:** EDITING harmony; UI drafts; REQUIREMENTS R08.
- **Affected components:** Harmony inspector/editor, native parse/literal binding/tests.
- **Instructions:** Explicit anchor/record selection, bounded Unicode plain text, native parse with tested literal fallback, empty removes. Preserve rich symbols and avoid ambiguous duplicates.
- **Testing:** Parsed/literal/slash examples, Unicode, invalid text, empty removal, rich-text restriction, commit/cancel/IME and native reopen.
- **Acceptance:** Symbol semantics/text/anchor persist and each Apply is one command; unparsed text is labeled or rejected rather than silently misinterpreted.

### M04 — Lyric editing

- **Objective:** Edit ordinary lyric syllables/verses safely.
- **Dependencies:** U02, C01.
- **References:** EDITING lyrics; API text validation; UI keyboard; REQUIREMENTS R09.
- **Affected components:** Lyric inspector, verse/syllabic controls, event navigation, native lyric binding/tests.
- **Instructions:** Implement verse 1–8, explicit syllabic state, text commit/remove and next/previous chord navigation. Protect melisma/rich text. Keep text drafts separate from committed native content.
- **Testing:** Multi-verse/Unicode, rest rejection, existing verse selection, last chord, hyphens, IME, draft focus and native reopen/undo.
- **Acceptance:** Lyrics attach to intended chord/voice/verse and preserve content; controls never silently split words or destroy spans.

### M05 — Measure insertion and deletion

- **Objective:** Offer bounded score-wide structural edits.
- **Dependencies:** M01, M02, M03, M04.
- **References:** EDITING measures/invariants; NATIVE_FILES parts; REQUIREMENTS R10.
- **Affected components:** Measure range/dialog UI, native structural/capability bridge, structural fixtures.
- **Instructions:** Insert-before/append count and inclusive range deletion using native master-score commands. Inherit effective boundary state; enforce staff alignment, final-measure and protected-boundary rules. Confirm deletion; ensure native link handling or block it.
- **Testing:** Beginning/middle/end, multiple staves/voices, inherited signatures, unsafe references/parts/repeats/pickups, count limits, undo/redo and desktop reopen.
- **Acceptance:** All staves remain aligned and references valid; intended range only is changed; unsafe structural edit is atomic rejection.

### M06 — Integrate history and dirty-state UX

- **Objective:** Make every edit reversible and download status honest.
- **Dependencies:** M01–M05.
- **References:** DATABASE history/tokens; UI keyboard/state; API undo/redo; REQUIREMENTS R11/R15.
- **Affected components:** History controls, session reducer, keyboard manager, native history limits.
- **Instructions:** Wire undo/redo transactions, selection refresh, revision versus token, initial baseline token, new branch after undo and bounded history. Resolve drafts before score history; install dirty unload guard only as needed.
- **Testing:** Mixed command sequence, undo to opened/downloaded token, redo branch clearing, history eviction, text-field undo and failed command history preservation.
- **Acceptance:** Every supported content action is one undo unit; dirty state is accurate across export/undo/recovery; eviction never alters current score.

## Phase 4 — save and recovery

### X01 — User download and version messaging

- **Objective:** Deliver native files through the browser.
- **Dependencies:** F02, M06.
- **References:** NATIVE_FILES output; API export; UI download; REQUIREMENTS R12/R13.
- **Affected components:** DownloadService, file menu, Ctrl/Cmd+S, export status/upgrade confirmation.
- **Instructions:** Freeze token, queue validated native export, offer safe named Blob download, revoke URLs after handoff; same-format no-op returns original. Block resource-losing MSCX and explain writer upgrade. Preserve dirty state on export failure.
- **Testing:** Real browser download bytes/reopen; format switching, filename hazards, queued edit/export race, cancellation/error and original preservation.
- **Acceptance:** Downloaded bytes open correctly in certified desktop; label says offered rather than saved; original file is never overwritten.

### S01 — Optional IndexedDB recovery

- **Objective:** Recover committed local work without cloud persistence.
- **Dependencies:** X01, C01.
- **References:** DATABASE local persistence; UI recovery; REQUIREMENTS R16.
- **Affected components:** RecoveryRepository, preference/restore/delete UI, checkpoint scheduler.
- **Instructions:** Default off; implement atomic checkpoint records, debounce/budget/retention, per-tab ownership, restore as untrusted file and empty history, record-download fallback and explicit deletion controls. Do not rely on asynchronous unload saving.
- **Testing:** Reload restore, quota/IDB failure, old schema/engine, concurrent tabs, stale write token, expiry and deleting copies.
- **Acceptance:** Latest successful committed checkpoint restores expected score; failures are nonfatal; opt-out does not leave undisclosed new score persistence.

## Phase 5 — release qualification

### G01 — Functional/accessibility/native regression audit

- **Objective:** Prove complete feature coverage and safe failure behavior.
- **Dependencies:** S01, all editing tasks.
- **References:** TESTING full matrix; UI accessibility; REQUIREMENTS R01–R18.
- **Affected components:** E2E/native/desktop fixtures, UI defect fixes, compatibility report.
- **Instructions:** Execute source/export semantic comparisons, desktop oracle and keyboard/screen reader/responsive flows. Map each requirement to evidence. Fix failures in the owning component with regression tests; document all protected constructs in Help.
- **Testing:** Full approved corpus/browser matrix, real download/reopen and mixed editing sequences.
- **Acceptance:** All functional criteria pass, no unexplained object/style/resource loss, no silent unsupported edits and no unresolved core keyboard traps.

### G02 — Security, performance and static delivery audit

- **Objective:** Validate production limits, deployment constraints and provenance.
- **Dependencies:** G01.
- **References:** ENGINE performance; NATIVE_FILES limits; ARCHITECTURE hosting; TESTING release gates.
- **Affected components:** Production bundle/hosting configuration, adversarial tests, benchmark/license reports.
- **Instructions:** Profile reference workload, exercise negative corpus and lifecycle leaks, audit zero score-bearing requests, CSP/MIME/caches and matching-source links. Validate reproducible engine hashes/source notices. Prepare static deployment instructions; do not publish without current authorization.
- **Testing:** Production-build measurements, repeated open/close, browser crashes/limits, network audit, clean deployment preview and source rebuild spot check.
- **Acceptance:** Measured targets pass or owner-approved limit revisions are documented; all hard safety checks pass; static hosting works without a score backend; matching source/notices available for release.

### G03 — Release documentation and progress reconciliation

- **Objective:** Make completed behavior and remaining limitations reviewable.
- **Dependencies:** G02.
- **References:** REQUIREMENTS release definition; AGENTS completion; PROGRESS.
- **Affected components:** README, Help, compatibility/validation reports, task statuses.
- **Instructions:** Replace planning caveats only with evidence; list supported schemas/browsers/constructs, limits, setup, download semantics, recovery/privacy and known issues. Cross-check all tasks/requirements, record unresolved risks/deviations and identify next approved work. Commit/push only when authorized.
- **Testing:** Documentation link/contract review and reproduction of published setup/check commands in a clean checkout.
- **Acceptance:** No stale unsupported capability claims, all mandatory tasks have evidence, reproducible setup and known limitations are explicit.

## Phase 6 — confirmed later compatibility work

### L01 — Specify and implement MuseScore 3.x admission/migration [stronger reasoning]

- **Objective:** Add the owner's requested later 3.x support without changing the UI architecture.
- **Dependencies:** G03 and approval to start this later phase.
- **References:** REQUIREMENTS Q1; RESEARCH engine lineage; NATIVE_FILES fidelity; API EngineInfo schemas.
- **Affected components:** Compatibility adapter, package roles, source-version UI, migration fixtures and docs.
- **Instructions:** First produce a reviewed 3.x sub-spec defining supported schemas, import migration, whether output remains 3.x or upgrades to 4.x, styles/parts/font differences and explicit upgrade consent. Then implement using native readers/writers with the same protocol. Do not add an independent 3.x writer or assume a 4.x engine saves backward.
- **Testing:** New 3.x authored/user-provided corpus, desktop 3.x/4.x oracle, migration preservation and old 4.x regression matrix.
- **Acceptance:** Sub-spec approved before code; 3.x input behavior and output target are explicit, tested and non-lossy for admitted subset; existing 4.x workflows remain valid.

## Milestones and dependency notes

M0: I01–I02 foundation. M1: E01/E02/F01/E03 proven native architecture. M2: F02/C01/U01/U02 safe opening/rendering. M3: M01–M06 minimal editing. M4: X01/S01 complete save/recovery. M5: G01–G03 qualified initial release. M6: L01 later compatibility.

F02 and C01 may be developed independently after E03. M03 and M04 do not depend on pitch UI. This is dependency guidance, not authorization to delegate agents. E03 is a hard gate for Phase 2+; mock interfaces may support unit tests but cannot satisfy dependencies. Each phase can be split into small commits; no task is complete until its specified evidence is recorded.
