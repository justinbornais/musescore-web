# Browser engine execution plan

These subtasks expand the existing roadmap, not a second competing roadmap. Read [overview](README.md) and the current [FINISHING_PLAN](FINISHING_PLAN.md). EB01/EB02 have partial Windows setup/configure evidence; no EB task has passed its complete native acceptance gate. The RT/NE/APP packets refine the remaining code steps and map back to these IDs. Native tasks require source/C++/engraving expertise. Each DONE record in PROGRESS must link changed files, exact checks, measured results and any unresolved restrictions. Dependencies below refer to these EB IDs unless a top-level task is named.

## EB01 — Freeze reproducible source/build inputs (E01)

- **Objective:** Make the candidate build reproducible independently of the temporary inspection checkout.
- **Dependencies:** I01 and I02 foundation; owner GPL/4.x decisions already confirmed.
- **References:** [BUILD](BUILD.md), upstream.lock, TROUBLESHOOTING.
- **Affected components:** engine build driver/image/lock/patch series.
- **Instructions:** Use the approved native Windows scripts and matching Windows Qt host kit, or a separately pinned Linux CI environment; Docker/WSL are not local prerequisites. Fetch immutable source and recursive submodules, verify every revision, freeze compiler/Qt inputs, separate source/setup/configure/build stages, add strict failure propagation. Keep generated inputs ignored. Record toolchain download checksums and rebuild offscreen plugin where required. RT01–RT05 identify remaining compile, Qt library patch/probe and provenance work. No silent toolchain version substitutions.
- **Testing:** Empty-workspace setup succeeds; wrong commit/checksum, missing submodule, failed configure and wrong Qt kit fail deterministically.
- **Acceptance:** Another developer/CI runner reproduces source/toolchain preparation from checked-in instructions with no reliance on personal temp files; manifest inputs are explicit.

## EB02 — Build unmodified candidate and worker harness (E01)

- **Objective:** Prove native read/render/save services before adding editing patches.
- **Dependencies:** EB01.
- **References:** BUILD configure/artifact sections; ENGINE feasibility.
- **Affected components:** ignored native output, engine release manifest, isolated browser proof harness.
- **Instructions:** Compile debug/release candidate and browser wrappers, inventory every generated asset, load same-origin single-thread module in a real module worker. Load authored MSCX/MSCZ, render pages and save master natively. Record writer/reader schema from runtime. Do not expose this harness as completed production editor.
- **Testing:** Chromium/Firefox/WebKit worker initialization, Leland layout, open/save/close, missing WASM/preload failure, desktop reopen, initial memory/latency.
- **Acceptance:** Actual emitted artifacts and matching source/notices identified; real browser smoke passes, no DOM dependency in worker, no forced unsupported-version load.

## EB03 — Implement ABI and context ownership (E02)

- **Objective:** Establish the project-controlled native boundary with safe lifetimes.
- **Dependencies:** EB02, complete I02 request/parameter validator work.
- **References:** [BRIDGE](BRIDGE.md) ownership/ABI/validation.
- **Affected components:** engine/bridge C++, upstream target patches, TS EngineAdapter, ABI tests.
- **Instructions:** Add mw_info/open/dispatch/export/close, Context registry and handle validation. Match WasmRes ownership, marshal UTF-8/binary separately, implement bounded result decoding and exact frees. Preserve NotationProject/current-context conventions. No score pointer in public DTOs. Ordinary domain errors use stable AppError mapping.
- **Testing:** Unknown handle, malformed/duplicate-key JSON, invalid byte lengths, failed allocation/load, double-close, corrupted result header and allocation/free accounting.
- **Acceptance:** All entry points validate, all failure paths dispose safely, no native pointer exposed, trapped runtime terminates worker rather than continuing.

## EB04 — Project graph, IDs, capability index and geometry (E02)

- **Objective:** Identify what users see and what can be edited safely.
- **Dependencies:** EB03.
- **References:** [COMMANDS](COMMANDS.md) projection/capabilities; BRIDGE IDs; [INTEGRATION](INTEGRATION.md) page coordinates.
- **Affected components:** native graph walker/DTO serializer/ID registry/capability scan/bounds queries.
- **Instructions:** Walk master-only staves/measures/segments/tracks, expose exact timing and notes/text with protected flags. Implement revision-scoped IDs, on-demand measure projection, dependency index and native page bounds for individual noteheads/rests/text. Verify lyric verse mapping and written/sounding representation against source.
- **Testing:** Grand staff, simultaneous voices, multiple chord tones, embedded excerpts, transposing staff, pickup, tuplets/melisma/rich text flags, reordered layout, stale ID and overlapping hit candidates.
- **Acceptance:** Master counts/timing/selection match independent inventory and desktop; capability reasons are explicit; no XML/SVG-order identity assumption.

## EB05 — Implement transaction/history foundation (E02)

- **Objective:** Make mutations atomic and reversible before command families are exposed.
- **Dependencies:** EB04.
- **References:** BRIDGE transactions/tokens; DATABASE history; TESTING rollback requirements.
- **Affected components:** native transaction guard, history token map, JS serial queue and failure tests.
- **Instructions:** Trace startCmd/endCmd/undoRedo context requirements and nested macro behavior. Implement one owner per transaction, no-op handling, rollback, monotonic revision and history-state tokens, fresh selection restoration, redo-branch invalidation and bounded native history accounting/eviction. Recovery uses null clean token.
- **Testing:** Synthetic undo-aware native mutation, injected rejection midway, projection failure after commit, undo/redo/new branch, history eviction and stale IDs after undo.
- **Acceptance:** Failed edit leaves semantic graph/history/token unchanged or safely terminates if rollback fails; each committed action is one native macro; token semantics remain accurate.

## EB06 — Implement pitch and chord/rest tone commands (E02/M01 primitives)

- **Objective:** Prove safe written-pitch and chord-tone changes.
- **Dependencies:** EB05.
- **References:** COMMANDS pitch/tone recipes; EDITING pitch; API exact command fields.
- **Affected components:** native pitch conversion and command handlers, command/capability fixtures.
- **Instructions:** Trace spelling/TPC/transposition helpers before using undoChangePitch; bind shifts, explicit pitch, rest replacement, add/remove tone. Use factories/undo ownership correctly. Reject unsafe relations and duplicate tones; handle last-tone-to-rest preserving duration and safe anchors.
- **Testing:** Explicit enharmonic, transposing instrument, MIDI boundaries, duplicate tone, last tone, annotated replacement restrictions, rejected tie/microtone, undo/redo and desktop reopen.
- **Acceptance:** Intended pitch/spelling changes only, no lost timing/annotations/links; exported native semantics match independently expected delta.

## EB07 — Implement exact rhythm commands (E02/M02 primitives)

- **Objective:** Change duration/dots without overwriting sounding events.
- **Dependencies:** EB06.
- **References:** COMMANDS duration; EDITING exact rhythm; native changeCRlen implementation.
- **Affected components:** native edit planner/rest rewrite/guard tests.
- **Instructions:** Build exact affected-interval plan, check explicit-rest cover and protected anchors, select/prove native rest spelling and duration rewrite path. Block implicit gaps/irregular/tuplet contexts until certified. No generic input-state command that silently ripples or truncates following notes.
- **Testing:** Supported duration/dot combinations, compound meter, shorten/fill, lengthen/split rests, exact bar edge, collision, another voice unaffected, injected rollback, native export/reopen.
- **Acceptance:** Exact voice invariants and unchanged other sounding onsets hold; invalid requests cannot modify score/history.

## EB08 — Implement harmony and lyric commands (E02/M03/M04 primitives)

- **Objective:** Safely edit anchored musical text with native semantics.
- **Dependencies:** EB05, EB04.
- **References:** COMMANDS annotation recipes; API text limits; EDITING harmony/lyrics.
- **Affected components:** native annotation factory/property undo/text parser handlers and fixtures.
- **Instructions:** Distinguish explicit harmony record ID from event-add anchor, native parsed/literal state, plain/rich text. Implement lyric verse mapping, syllabic state and ownership; use native escaping. Existing-object setter changes must be undo-aware across all affected fields. Protect melismas and unproved links.
- **Testing:** Parsed/literal/slash symbols, duplicates, Unicode scalar limits, controls, empty removal, first/eighth verse, rich/melisma restriction, failed parse, undo/redo and desktop reopen.
- **Acceptance:** Correct native anchor/verse/text/semantic fields survive; no annotation flattened or silently selected by ambiguous anchor.

## EB09 — Implement structural operations and link qualification (E02/M05 primitives)

- **Objective:** Prove score-wide measure insert/delete and per-family linked-part behavior.
- **Dependencies:** EB06, EB07, EB08.
- **References:** COMMANDS measures/linked excerpts; EDITING structural restrictions.
- **Affected components:** native structure planner/reference scan/link tests.
- **Instructions:** Trace insertMeasure/deleteMeasures endpoints/defaults and transaction ownership, implement simple-boundary operations across staves with signature inheritance and final-measure protection. Classify linked-part propagation for every command family separately. Keep unproved cases blocked instead of regenerating/deleting excerpts.
- **Testing:** Start/middle/end inserts, ranges, signatures, irregular/repeat/spanner/frame boundaries, linked master/excerpt changes and undo, desktop comparison of parts.
- **Acceptance:** No dangling references or staff misalignment; unchanged notation retains semantics; blocked linked/structural cases explained explicitly.

## EB10 — Build bounded admission and preservation/export (F01/F02 proof)

- **Objective:** Meet container/resource safety and native round-trip contracts.
- **Dependencies:** EB03, EB04; command preservation tests require EB06–EB09.
- **References:** NATIVE_FILES; INTEGRATION load/role table/serialization.
- **Affected components:** FileGateway, worker-safe XML/ZIP validators, native pure-export patch if required, package merger.
- **Instructions:** Enforce real expanded limits/CRC/paths and secure XML; classify every package role, validate master versus excerpt roots. Trace writer purity and retain required virtual resources. Implement frozen revision export, exact-original fast path, certified opaque merge and safe MSCX restriction, then candidate reopen validation with measured memory strategy.
- **Testing:** Entire negative corpus, multiple rootfiles with style first, missing resource, edited style/part/resource preservation, writer failure purity, no-op byte identity, malicious image/SVG, OOM/reopen recovery.
- **Acceptance:** Valid admitted bytes produce safe native output or honest restriction; original and live graph remain unchanged by export itself; no stale XML/parts merged back.

## EB11 — Complete browser-only proof and artifact qualification (E03)

- **Objective:** Pass the hard engine gate using implemented commands and real browser evidence.
- **Dependencies:** EB01–EB10.
- **References:** ENGINE feasibility/performance; TESTING; local sample acceptance in INTEGRATION.
- **Affected components:** proof harness, qualification report, manifest/schema/capability lists, PROGRESS.
- **Instructions:** Run full native command corpus and desktop oracle in debug/release and target browser engines; benchmark load/edit/selection/memory including two-worker export/replace peak. Test supplied local score without committing it. Certify exact schema/feature combinations and matching artifacts/notices. Document all protected behavior.
- **Testing:** Mandatory feasibility checklist with successful/rejected commands, undo/redo, styles/parts/resources, close/reopen and failure injection.
- **Acceptance:** Every mandatory edit works on admitted baseline fixtures, unsupported content remains safe, measured budgets pass or approved changes exist; otherwise E03 remains BLOCKED with concrete evidence, not a read-only substitute.

## EB12 — Integrate production worker/render/selection (C01/U01/U02)

- **Objective:** Replace placeholder loading with real document lifecycle and notation selection.
- **Dependencies:** EB11.
- **References:** BRIDGE worker lifecycle; INTEGRATION rendering/UI; UI/ API.
- **Affected components:** EngineClient, module worker, App reducer, FileOpen, ScoreViewport, DOM event list, sanitizer/cache.
- **Instructions:** Implement exclusive queue, dedup sequence, watchdog/cancel, candidate swap and stale response rejection. Enable Open only after artifact initialization; native first page must be ready before document swap. Add page Blob rendering, coordinate transforms, overlap chooser, per-measure DOM navigation and stale-layout overlay.
- **Testing:** Browser open/drop/cancel/dirty replacement, missing asset, crash/timeout, zoom/scroll/DPR hit tests, active SVG rejection, keyboard/a11y event selection and cache disposal.
- **Acceptance:** No fake ready state or stale geometry interactions; native object matches clicked/list-selected item; score stays local and failures preserve previous document.

## EB13 — Wire editing, downloads and recovery (M01–M06/X01/S01)

- **Objective:** Complete the minimal editor's user flows using proven native commands.
- **Dependencies:** EB12; all command and preservation qualification in EB11.
- **References:** UI; EDITING; DATABASE recovery; INTEGRATION UI/export.
- **Affected components:** inspector/toolbar/drafts/keyboard/history, DownloadService, RecoveryRepository.
- **Instructions:** Wire explicit Apply and per-object capability reasons, draft conflict handling, native undo/redo/dirty tokens, frozen native export and format-upgrade warnings. Add optional IDB recovery without score telemetry. Follow existing task acceptance rather than treating a connected button as complete.
- **Testing:** Every UI command success/rejection/native reopen, draft/IME/keyboard, download actual bytes, undo to clean state, quota/stale checkpoint/multitab recovery and source unchanged.
- **Acceptance:** User can complete approved open/edit/undo/download flow; honest protections and recoverability remain intact across all documented failures.

## EB14 — Qualify deployed static editor (G01–G03)

- **Objective:** Demonstrate the editor works under actual hosting and document true support.
- **Dependencies:** EB13.
- **References:** TESTING release matrix; ARCHITECTURE hosting; BUILD artifact contract.
- **Affected components:** deployment smoke/corpus/benchmarks/notices, Help/README/PROGRESS.
- **Instructions:** Test same-origin Pages asset resolution/WASM MIME/worker/CSP behavior and zero score-bearing requests; repeat desktop/browser compatibility and accessibility/resize checks. Publish source matching only actually shipped binary. Update support claims from evidence. New engine build workflow must not put private scores in public artifacts.
- **Testing:** Actual production-like static origin, clean browser/cache refresh, all required release checks and source rebuild verification.
- **Acceptance:** Required R/N criteria satisfied with linked evidence, exact schemas/limitations shown in UI, no unresolved native corruption or false editing claim. Commit/publish only within current explicit authorization.

## Dependency flow

```mermaid
flowchart TD
  EB01 --> EB02 --> EB03 --> EB04 --> EB05
  EB05 --> EB06 --> EB07
  EB05 --> EB08
  EB07 --> EB09
  EB08 --> EB09
  EB04 --> EB10
  EB09 --> EB10
  EB10 --> EB11 --> EB12 --> EB13 --> EB14
```

Tasks intentionally separate unmodified build, ABI, command proof and UI integration so failures are diagnosable. Documentation packets are not permission to weaken dependencies. I01/I02 can be completed without E01; the native harness can proceed after those foundations while the production shell remains disabled.
