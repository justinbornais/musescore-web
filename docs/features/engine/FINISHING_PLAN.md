# Finish the engine and editor from the current checkout

**Implementation update, 2026-12-30:** this historical plan now has a working native editor implementation. See [RELEASE_REPORT](../../RELEASE_REPORT.md) and [PROGRESS](../../PROGRESS.md) for completed components, tested restrictions and remaining compatibility work; the former missing-component inventory below is not current status.

This packet supplements the original roadmap with detailed RT/NE/APP task instructions. Current starting point: [RELEASE_COMPLETION](../../RELEASE_COMPLETION.md) and [API_COMPLETION](API_COMPLETION.md). At `24dc51a`, RT01 has local compile evidence; RT03/RT04 have partial Node font/render/export evidence. RT02, the edit bridge, production application and release qualification remain open. E01/E03 are not signed off.

## Verified starting point

| Exists and has been exercised                                                         | Does not exist or has not been proven                                                   |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Emscripten 4.0.7; Qt 6.10.2; complete local MuseScore WASM build and Node score smoke | Audited deployable runtime asset package and actual browser worker proof                |
| Full candidate source and recursive submodules at the locked revision                 | Browser worker initialization, timer dispatch, disposal and memory qualification        |
| Compiled/installed offscreen QPA plugin; XML/SVG Qt WASM smoke                        | Native `mw_*` bridge, safe graph projections, hit testing and editing commands          |
| Engine CMake configure/generate, including cached rerun                               | Production FileGateway, worker client, inspector, score viewport and native download    |
| TS command unions, method request validation, rational reduction, pure state reducer  | Complete result DTO validation, replay protection and integration of reducer into React |
| Disabled landing screen, npm checks/build, Pages deployment                           | End-to-end editor qualification, recovery, preservation and certified schema matrix     |

`engine/upstream.lock.json` now records local JS/WASM/data hashes with `notForDeployment:true`; `supportedSchemas` remains empty. Do not advertise schema support or deployment readiness from the Node smoke alone. Installed tools and ignored generated outputs are not automatically available to CI; RC11/RT05 must provide the qualified release input.

## Read only the packet needed for the next task

| Work                                                                                 | Implementation detail                                          | Existing normative contracts                                                                              |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Build candidate, fix/prove worker runtime, package assets                            | [RUNTIME_PORT](RUNTIME_PORT.md), RT01–RT05                     | [BUILD](BUILD.md), [WINDOWS_SETUP](WINDOWS_SETUP.md)                                                      |
| Native ABI, document ownership, projections, transactions and all edit families      | [NATIVE_IMPLEMENTATION](NATIVE_IMPLEMENTATION.md), NE01–NE08   | [BRIDGE](BRIDGE.md), [COMMANDS](COMMANDS.md), [EDITING](../EDITING.md)                                    |
| TypeScript contracts, file admission, worker transport, UI, saving and qualification | [EDITOR_IMPLEMENTATION](EDITOR_IMPLEMENTATION.md), APP01–APP09 | [API](../../API.md), [DATABASE](../../DATABASE.md), [UI](../../UI.md), [NATIVE_FILES](../NATIVE_FILES.md) |

Each task specifies objective, dependencies, references, affected components, implementation instructions, testing and acceptance. Proposed filenames in these packets are implementation targets, not existing implementations. Preserve their responsibility boundaries; routine helper naming does not need architecture approval.

## Dependency order and parent roadmap mapping

| Sequence | Detailed tasks                                  | Parent work                | Deliverable                                                           |
| -------- | ----------------------------------------------- | -------------------------- | --------------------------------------------------------------------- |
| 1        | RT01; APP01 can progress independently          | I02, E01 / EB01–EB02       | Compiled baseline, complete enforceable contracts                     |
| 2        | RT02–RT04                                       | E01 / EB02                 | Real module-worker initialization and native read/render/save harness |
| 3        | RT05; NE01–NE03                                 | E02 / EB03–EB05            | Reproducible patched build, safe ABI, graph/geometry and transactions |
| 4        | NE04–NE07; APP02 after baseline read/save proof | E02, F01 / EB06–EB10       | All command families plus safe file admission                         |
| 5        | NE08; APP03                                     | F02 proof, E03 / EB10–EB11 | Preservation/export proof and written feasibility sign-off            |
| 6        | APP04–APP06                                     | C01, U01, U02 / EB12       | Production lifecycle, actual open/render/select UI                    |
| 7        | APP07–APP08                                     | M01–M06, X01, S01 / EB13   | Complete edit/undo/native-download and recovery flows                 |
| 8        | APP09                                           | G01–G03 / EB14             | Qualified deployed editor and accurate support claims                 |

```mermaid
flowchart TD
  RT01 --> RT02 --> RT03 --> RT04 --> RT05
  APP01 --> NE01
  RT04 --> NE01 --> NE02 --> NE03
  NE03 --> NE04 --> NE05
  NE03 --> NE06
  NE05 --> NE07
  NE06 --> NE07
  APP01 --> APP02
  RT04 --> APP02
  NE07 --> NE08
  APP02 --> NE08
  RT05 --> APP03
  NE08 --> APP03 --> APP04 --> APP05 --> APP06 --> APP07 --> APP08 --> APP09
```

The first RT04 harness is restricted to tiny authored, trusted fixtures before production admission exists. It must never become a bypass for arbitrary user files. APP02 must be in place for the real file corpus and feasibility sign-off. No production editing UI is enabled before APP03 passes. This ordering permits useful contract/admission work while retaining the native feasibility gate.

## First implementation session

1. Read AGENTS, PROGRESS, this page, RT01 and APP01. Do not reinstall the toolchain merely because older historical reports say it is absent.
2. RT01 now compiles the actual `webmscore` target through `engine/build/build-windows.ps1`; keep logs under ignored `engine/.build`. See [PROGRESS](../../PROGRESS.md) for the first-run failures, checked portability patches and passing evidence. Preserve a corresponding-source rebuild before release.
3. Complete the real Qt application/module-worker probe in RT02. The current Node score smoke initializes Qt, but uses a Node `window` alias and cannot satisfy worker lifecycle or browser qualification.
4. Advance one task/commit at a time. Record exact source/patch/toolchain IDs, command exit codes, fixture IDs and observed results in PROGRESS. Run the task's relevant checks before claiming it done.
5. The first wrapper ledger now lives in `engine/upstream.lock.json`; it confirms that upstream exposes load/layout/render/export only. Implement and review project edit bindings separately, recording exact callable signatures and owning source paths. Never invent an API to make the plan appear implementable.

## Meaning of working condition

The shipped editor must open certified MSCZ/MSCX files through both picker and drop, display native notation, select intended objects, execute every required safe edit family, undo/redo, and download native bytes that reopen with the intended changes. Source style, unrelated notation and classified resources must survive. Protected constructs receive explicit restrictions. Recovery, accessibility, bounds, failure behavior, privacy and performance follow the existing R01–R18/N01–N07 requirements; they are not silently deferred by this packet.

The supplied private CBW score is a required local integration case, not the only test. Its previously observed 17 master measures/two staves and linked excerpt must be independently reconfirmed by the new engine. It cannot exercise explicit-rest duration algorithms by itself. Use the authored EF01–EF17 corpus to cover mandatory safe editing paths, and EF18 for the private score without committing or uploading it.

## Technical uncertainties that require evidence

No new owner feature decision is needed for the approved path. Stronger native reasoning is required for Qt library reconstruction, native transaction ownership/rollback, written-versus-sounding pitch conversion, safe rest rewriting, linked excerpts, structural references, writer purity and package-role preservation. A missing proof blocks only its dependent task, but a mandatory edit family must work on the certified simple subset before release. Do not resolve a difficult primitive by marking every input read-only.

If the Windows port requires additional native build software, record the actual failing executable/check and smallest remedy. If the browser-only design cannot meet a mandatory requirement, follow E03's architectural review procedure with evidence and concrete alternatives. Docker, WSL, a runtime backend, arbitrary XML mutation and lossy conversion are not implicit fallbacks.

## Requirement coverage checklist

Use this map to organize proof; a row is not marked passed by writing the implementation.

| Requirements                                                 | Implement in                                     | Required evidence                                                                                                          |
| ------------------------------------------------------------ | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| R01 local picker/drop                                        | APP02, APP04–APP05                               | Same admitted snapshot for both paths; cancellation/replacement races; no score request                                    |
| R02 native structure/schema understanding                    | RT04, NE01–NE02, APP02–APP03                     | Independent graph inventory, correct master/part separation, exact schema matrix                                           |
| R03 native pages/fonts/styles                                | RT03–RT04, NE02, NE08, APP06                     | Native font database, all pages, style-preserving export/reopen and missing-font behavior                                  |
| R04 note/rest/annotation/range selection                     | NE02, APP06                                      | Native hit identities, overlap chooser and keyboard event/range navigation                                                 |
| R05/R07 pitch/chord tone/rest replacement                    | NE04, APP07                                      | All five command paths with expected spelling/timing, undo/redo and native reopen                                          |
| R06 rhythm                                                   | NE05, APP07                                      | Explicit-rest interval grid, exact fractions, no sounding-event overwrite                                                  |
| R08 harmony; R09 lyrics                                      | NE06, APP07                                      | Anchored parsed/literal text and verse/syllabic semantics; protected rich/melisma cases                                    |
| R10 measures                                                 | NE07, APP07                                      | Whole-score alignment, safe boundaries/state inheritance, final-measure rejection                                          |
| R11 undo/redo                                                | NE03, APP01, APP04, APP07                        | Native atomic transaction, rollback, branching and content-token correctness                                               |
| R12/R13 native download/preservation                         | NE08, APP08                                      | Exact-original no-op; actual edited download desktop reopen; resource/style/part oracle                                    |
| R14 safe restrictions                                        | NE02, NE04–NE08, APP03, APP05–APP07              | Per-command native capability enforcement and clear explanations; no blanket unsupported-content deletion                  |
| R15 unsaved work; R16 recovery                               | APP01, APP05, APP08                              | Dirty prompts and beforeunload where supported; frozen offered token; explicit opt-in IDB restore/download/deletion        |
| R17 privacy/file safety; N01/N06 static same-origin security | RT03, RT05, APP02, APP04, APP06, APP08–APP09     | Bounded adversarial corpus, no active content/external references or score telemetry, production hosting/CSP/network audit |
| R18 keyboard/responsive accessibility                        | APP05–APP09                                      | Actual keyboard core flow, focus/screen-reader checks, responsive viewport/browser-zoom matrix                             |
| N02/N04 worker responsiveness and bounded resources          | RT02–RT05, NE03, APP03–APP04, APP06, APP08–APP09 | Real worker timers/cancel/watchdogs; measured caches/history/peak memory/latency                                           |
| N03 supported browsers                                       | RT02–RT04, APP03, APP09                          | Versioned Chromium/Edge/Firefox/WebKit automation plus final Safari smoke                                                  |
| N05 exact transactions; N07 maintainability/provenance       | RT05, NE01–NE08, APP01, APP04, APP09             | Native rational/transaction tests, strict types, source/patch/artifact identity and corresponding-source rebuild           |
