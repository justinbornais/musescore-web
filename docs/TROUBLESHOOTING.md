# Implementation recovery and current roadblocks

**Resolution, 2026-12-30:** the Qt worker timers, native editing bridge, frontend lifecycle, rendering, downloads and recovery have been implemented. See [RELEASE_REPORT](RELEASE_REPORT.md) for current architecture, regression fixes and compatibility limits. The investigation below records the historical failure state.

Investigation: 2026-12-29 America/Toronto (2026-12-30 UTC). Read with [PROGRESS](PROGRESS.md) for current task status and [IMPLEMENTATION](IMPLEMENTATION.md) for acceptance criteria. This report replaces the previous turn's incomplete diagnosis; it does not certify an editor implementation.

## What went wrong

Current checkpoint update: the missing local-toolchain issue described historically below is resolved by [WINDOWS_SETUP](features/engine/WINDOWS_SETUP.md). Engine configure/generate passes; full engine compilation, Qt application/worker lifecycle, bridge and editor remain unproven. Follow [FINISHING_PLAN](features/engine/FINISHING_PLAN.md) for current executable next tasks rather than reinstalling Docker/WSL or repeating the old source-inspection-only path.

The first implementation attempt stopped during foundation setup. That gap has since been partially repaired: package metadata/dependencies, Vite build and dev configuration, a responsive “engine unavailable” shell, foundational protocol types and tests now exist. There is still no file-open flow, worker, engine bridge or score editor. Installing and building the shell does not complete I01/I02 or E01.

The reported native export failure was not reproduced with a correct argument-vector invocation. The earlier PowerShell `Start-Process -ArgumentList` call passed paths containing spaces, parentheses and a semicolon without preserving executable argument boundaries. PowerShell joins ArgumentList into a command line. Incorrect quoting is the likely cause of that attempt's exit 1320; the numerical code alone does not establish a format or parser error. It has not been mapped to a documented MuseScore error. Use a process API that escapes an argument array with `shell: false`, and wait for exit. A GUI executable invoked indirectly can return control before output is available, so an empty immediate output check is also insufficient.

A source-level editing API gap was expected in the plan, not a newly demonstrated impossibility. Stopping at that gap left E02 unattempted. The required work is a native binding extension and reproducible WASM build, followed by executable validation. Browser-only delivery remains conditional rather than disproven.

## Verified local score results

The user-supplied `CBW 304 - Awake, Awake; Fling off the Night.mscz` was inspected locally without placing its content in the repository. No remote score source was fetched.

| Observation                      | Result                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Source file size                 | 103,482 bytes                                                                                             |
| Original SHA-256                 | `e19062ab22a46065b08d18bc49dc645b2620ad3f49de1b71ae82fbba138ac5b6`                                        |
| ZIP integrity                    | 11 entries; Python ZIP CRC check passed                                                                   |
| Native schema / writer field     | `4.70` / `4.7.4`                                                                                          |
| Master score                     | 2 direct score staves, 17 measures per staff                                                              |
| Additional score                 | One packaged lead-sheet excerpt, with 1 staff and 17 measures                                             |
| Native desktop export            | Exit 0; temporary MSCX produced, 81,231 bytes; XML parse succeeded, schema `4.70`, 2 direct master staves |
| Repeat using new Node diagnostic | Exit 0; same output size; source hash unchanged                                                           |

This establishes desktop read/export viability. It does **not** establish browser loading, note editing, exact resource/style preservation, updated linked parts, semantic equivalence or a complete native export/reopen test. MSCX export is a developer diagnostic; it is not the final resource-preserving MSCZ download path.

The main XML contains harmonies, lyrics, slur/spanner records and measure length overrides, as well as an embedded linked score. Measure length overrides were found on 4 master staff-measure records; do not infer that every measure is a simple full bar. There were no explicit `Rest` elements in the inspected main XML; duration lengthening must not assume that expendable adjacent rests exist. These observations require native semantic interpretation, not tag-count-based capability decisions.

The original “one part” metadata describes an instrument part, not one staff. The main document's 2 staves and 17 measures produce 34 staff-measure XML records; counting them as 34 score-wide measures is incorrect. Embedded part structures can also inflate global Staff counts. Model projections must use the correct master-score scope.

## Concrete unresolved blockers

| Blocker                                      | Evidence                                                                                                                                | Required resolution / roadmap task                                                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundation incomplete                        | Landing shell, Vite build and Pages deployment now exist; lint/format rules, GPL text and native/browser test tooling remain incomplete | Finish I01/I02. A deployed disabled shell does not complete native editing.                                                                     |
| No installed/built 4.x browser engine        | Temporary source only; no WASM artifact in inspected web-public checkout                                                                | Build E01 candidate in reproducible Linux/CI environment and record artifact provenance                                                         |
| Registry discovery is not engine acquisition | `webmscore4` and the previously tried scoped names return npm 404; source package name is `webmscore4`                                  | Do not keep guessing npm names. Evaluate source-pinned releases/assets or build source; validate provenance either way.                         |
| Missing local cross-build environment        | Docker and emcc were not found on PATH; `wsl --list --quiet` reports WSL not installed; CMake/Ninja exist                               | Prepare approved Linux runner/container or install a suitable build environment. WSL executable presence is not proof of a usable distribution. |
| Missing score command bindings               | Reviewed native exports and JS wrapper provide load/save/render/segment positions, not this project's mutation/selection protocol       | Implement E02 native bridge and typed adapter, with transactions and IDs                                                                        |
| Geometry insufficient                        | Segment/measure positions do not identify individual notes in chords/voices                                                             | Export native element bounds/identity after layout and test page-coordinate mapping                                                             |
| Native write fidelity unknown                | No edited WASM save/reopen or opaque resource-role matrix                                                                               | F01/F02 plus E03 preservation tests; do not blindly merge old XML/parts                                                                         |
| Sample has protected constructs              | Linked excerpt, spanners and irregular measure lengths                                                                                  | Validate restrictions and preservation; enable only proven-safe operations, not every command globally                                          |
| No browser evidence                          | No compiled harness or target-browser runs                                                                                              | E03 real worker/browser tests before production UI phases                                                                                       |

The checked-in [candidate lock](../engine/upstream.lock.json) now records immutable SHA `4ced072818bb74f4b3d4e5a8bc28df88d1d67172`, tag `webmscore-4.7.5-4`. It explicitly has no artifact and no certified schemas. Do not treat this source lock as a signed-off dependency.

## Source map for native bridge work

All paths below refer to the [pinned source tree](https://github.com/partitioncloud/webmscore/tree/4ced072818bb74f4b3d4e5a8bc28df88d1d67172), not project implementation. Symbols were found by source inspection; correct invocation/context, link propagation and transactional behavior still require tests.

| Responsibility              | Inspect first                                                                                  | Caution                                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Existing C exports          | `web/main.cpp`, `web/score.cpp`, `web/wasmres.*`                                               | Match allocation/free and current-project ownership conventions; no raw pointers in UI                    |
| JS/worker bridge            | `web-public/src/index.js`, `worker-helper.js`, `schemas.ts`                                    | Extend both bindings and serialization; project API names are not upstream methods                        |
| Native transactions/history | `src/engraving/dom/score.h`: `startCmd`, `endCmd`, `undoRedo`; `src/engraving/editing/undo.*`  | Prove rollback, linked-score handling and history bounds                                                  |
| Pitch and native selection  | `Score::undoChangePitch`, `cmdPitchUp/Down`, `cmdPitchUp/DownOctave`, `select`                 | Handle TPC1/TPC2, written/sounding pitch and transposition                                                |
| Rhythm and note creation    | `Score::changeCRlen`, `setNoteRest`                                                            | Native operations may have broader overwrite/ripple semantics; enforce our stricter rest-only rules first |
| Structural edits            | `Score::insertMeasure`, `deleteMeasures`                                                       | Native availability does not prove safe spanner/excerpt repair in WASM context                            |
| Annotation lifecycle        | `undoAddElement`, `undoRemoveElement` and native Harmony/Lyrics implementations                | Text parsing, parent/track assignment and links require focused source review                             |
| Bounds                      | `src/engraving/dom/engravingitem.h`: `pageBoundingRect`, `pagePos`, layout data bounds         | Require valid completed layout; generic item rectangles may need notehead-specific handling               |
| Package interpretation      | `src/engraving/infrastructure/mscreader.cpp`: `mainFileName`, `readScoreFile`, excerpt readers | This score's container lists resources as well as scores; first rootfile is a style file                  |

## Required sequence to resume

1. Finish I01 and I02: actual shell/build/CI/license, typed protocol, validation and limits. Keep existing diagnostics isolated from browser runtime code.
2. Complete E01 acquisition/build: full recursive upstream/submodule checkout in ignored build directory, Linux build environment, pinned compiler/Qt/Emscripten and offscreen Qt patches. The inspected upstream README requests Emscripten 4.0.7, Qt 6.10.2 host plus wasm_singlethread kits. These are inputs to reproduce, not a locally verified working combination. Record exact successful flags, artifact sizes/hashes/notices and source archive. A sparse inspection checkout alone is insufficient to compile.
3. Build a real worker load/render/native-save harness before adding mutation complexity. Prove the **4.70** sample schema works with the candidate; a 4.x version label alone is insufficient.
4. Implement E02 in small vertical slices: IDs/projection/bounds and selection; pitch + undo/redo + export/reopen; rhythm guards/rest rewriting; harmony; lyric; structural operations. Each slice must include failed-command rollback, unrelated-content preservation and desktop verification. Preserve the eventual API envelope throughout.
5. Implement bounded F01 container admission, including corrected root/resource discrimination below. Execute E03 with authored fixtures and the local sample. Report which sample operations are blocked by design. Do not bypass protections just to make the sample appear fully editable.
6. On a passed E03, proceed F02/C01 then U01/U02, M01–M06, X01/S01 and G01–G03. Each task retains its existing testing and acceptance requirements. L01 remains the confirmed later 3.x phase.

No backend change is justified solely by the previous export invocation error. If a reproduced WASM build/memory/command failure blocks the gate, provide measured evidence and use the contingency review in RESEARCH. A server conversion CLI still does not implement an interactive native edit API.

## Small repairs delivered in this investigation

- Fixed package metadata to private ESM/GPL-3.0-only, pinned installed dependency versions, Node/npm development versions and synchronized lockfile. Added React/Vite shell/config. A project license text, lint/format rules and CI remain in I01.
- Replaced npm's generated always-failing test script with Vitest and added `typecheck`/`check`. Later foundation work added the Vite shell and initial protocol helpers; typecheck now checks those inputs too. None of these checks establishes native browser editing correctness.
- Added `.gitignore` for dependencies, build outputs and private native score files.
- Added safe native-process runner and temporary native score diagnostic. It passes arguments separately, waits with a timeout, checks output existence/size and original checksum, reports counts instead of score text, and deletes generated output from its own temporary directory.
- Added 4 regression tests for Windows-sensitive argument boundaries, nonzero exit/log privacy, timeout and missing executable, plus 3 protocol/rational tests. These pass. This is developer/contract helper coverage, not application/native editing test coverage.

Reproduce from the project directory (PowerShell):

```powershell
npm ci
npm run check
npm run diagnose:score -- "C:\Program Files\MuseScore 4\bin\MuseScore4.exe" "C:\Users\justi\Documents\MuseScore4\Scores (MS4)\CBW Transcriptions\CBW 304 - Awake, Awake; Fling off the Night.mscz"
```

Expected local diagnostic: exitCode 0, outputExists true, nonzero outputBytes, sourceUnchanged true and passed true. A passing diagnostic proves successful native export only. Subsequent foundation work added `npm run dev` and `npm run build` for the disabled shell, and the application was committed/deployed; the documentation remains local. The working score editor and native/browser proofs are still absent.

For exact next implementation instructions use the [browser engine packet](features/engine/README.md), including source-pinned build steps, ABI/ownership, native command plans, integration requirements and EB01–EB14 task acceptance gates.

Final validation: fresh `npm ci`, `npm run check` (7 tests), `npm run build`, `npm audit` (0 vulnerabilities), desktop score diagnostic, local Markdown link/code-fence checks and `git diff --check` passed. No browser/WASM/edited-score regression suite exists yet.
