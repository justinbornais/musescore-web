# Project progress

Updated: 2026-12-29. This file records actual work; the roadmap is not a completion report.

## Completed

- Repository created locally at `C:\Users\justi\Documents\Code\musescore-web` and on GitHub as `justinbornais/musescore-web`; `main` tracks `origin/main`. Initial README commit: `fc33e5e`.
- Documentation baseline created: AGENTS, requirements, architecture, data/storage, internal API, UI, testing, dependency-aware task roadmap and complex feature specifications.
- Research reviewed public tool/source/license documentation; browser-only native rendering is established by upstream capability, but this project's editing implementation has not been proven.
- Owner confirmed Q1 (4.x first, 3.x later), Q2 (preserve complex content/restrict unsafe edits) and Q3 (GPL acceptable).

The planning phase installed no dependencies. Subsequent work completed the minimal React/Vite shell, typed foundational contracts and diagnostics. The investigation corrected the desktop-export diagnosis. There is still no file admission, editing UI, C++ bridge, engine build, browser benchmark or score application test coverage.

## Recovery investigation completed

- Added [TROUBLESHOOTING](TROUBLESHOOTING.md) with verified failure analysis, exact source map, build prerequisites and ordered work needed to complete the editor.
- Confirmed the local score's archive CRC, native schema `4.70`, two master staves / 17 measures, packaged lead-sheet excerpt and protected notation. Corrected the native package root-selection spec: container rootfiles include styles/resources and excerpt scores.
- Desktop native MSCX export succeeds with proper separate process arguments: exit 0, 81,231 output bytes; original SHA-256 unchanged. Earlier exit 1320 is not evidence of format incompatibility. Browser editing and fidelity remain untested.
- Source-inspected candidate `partitioncloud/webmscore` at `4ced072818bb74f4b3d4e5a8bc28df88d1d67172`; checked in an explicitly unbuilt candidate lock. npm `webmscore4` returns 404; source wrapper does not expose required score mutation APIs. Docker/emcc not found on PATH; WSL reports not installed.
- Fixed ESM/private/GPL package metadata, pinned dependencies and development versions, synchronized lockfile, added ignore rules and usable typecheck/test scripts with Vitest config.
- Added safe bounded native process invocation and reusable `diagnose:score`, plus four passing tests for path argument integrity, failure/log privacy, timeout and missing executable. `npm run check` passes. The diagnostic passes on the supplied local score and removes its temporary export.
- Reinstalled from the lockfile with `npm ci` and reran `npm run check`: both passed. All 16 project Markdown files passed local-link/fence validation; `git diff --check` passed. Browser build, browser editing, desktop semantic comparison and WASM tests remain not run because the application/engine is absent.
- Continued I01/I02 foundations: pinned Vite/React setup, `vite.config.ts`, browser entry, responsive engine-unavailable shell, strict TypeScript CSS declarations, typed protocol/command unions, runtime envelope validation and exact rational reduction helpers. Added 3 contract tests. `npm run check` passes 7 tests; `npm run build` passes and emits the static shell; `npm audit` reports zero vulnerabilities.
- Completed the remaining local I01 checks: ESLint, Prettier, GPL license text and GitHub Actions check workflow. Added a React Testing Library smoke test for the deliberately disabled landing screen. `npm run check` now includes typecheck, lint, formatting and all tests; production build passes.
- Extended I02 contracts with exact method-parameter validation, strict command payload types, safe identifier/integer/text bounds, request ID syntax and required expected revisions for execute/undo/redo/export. Added a pure workspace state projection reducer for atomic open, failed-open preservation, dirty/clean tokens, recovery and stale-session replies. Five additional tests cover these paths; the full check passes 13 tests, build passes and `npm audit --omit=dev` reports zero vulnerabilities. Request sequence ordering/deduplication, comprehensive response/DTO schema validation and app integration remain outstanding.
- No commits, pushes, backend substitution or changes to the original score.

## Implementation status

Detailed engine planning follow-up: added the [browser engine packet](features/engine/README.md) with BUILD, BRIDGE, COMMANDS, INTEGRATION and TASKS specifications, plus 18 fixture definitions in TESTING. EB01–EB14 remain pending; no compiled functionality or native gate completion is claimed. Source ownership/export paths and native symbol availability were inspected at the candidate SHA. API requires revision-checked export, bounded dedup sequence/fingerprint behavior and unambiguous existing-harmony targeting. Envelope and method-parameter validation now exist, but sequence/dedup and response/DTO validation remain open. The workspace reducer is a tested projection and is not yet connected to the UI.

Publishing history correction: application/tooling/workflow commits were pushed through `9b0d2c7` and Pages deployment succeeded on the preceding task. AGENTS and docs remain local/untracked as previously requested. Earlier “no commits/pushes” statements describe the historical investigation checkpoint, not the current source tree.

| Task | Status                        | Evidence / next action                                                                                                                                           |
| ---- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I01  | DONE                          | Pinned React/Vite toolchain, strict TS, lockfile, lint/format/check scripts, CI workflow, GPL license and tested shell; `npm run check`, `npm run build` pass    |
| I02  | IN PROGRESS                   | Method and command validators, rational helpers, tested UI projection state and 13 tests; request sequence/dedup, response DTO schemas and UI integration remain |
| E01  | IN PROGRESS — build unstarted | Candidate source pinned/inspected; finish I01/I02, acquire build environment/artifacts and execute actual browser proof                                          |
| E02  | BLOCKED on prerequisites      | Symbol map documented; custom edit/geometry/undo bridge not implemented or tested                                                                                |
| F01  | PENDING                       | Bounded ZIP/XML admission not implemented; fflate 0.8.4 installed, still requires archive validation design/tests                                                |
| E03  | BLOCKED — hard gate           | No feasibility sign-off; prerequisite bridge, safe admission and browser measurements missing                                                                    |
| F02  | PENDING                       | Package role/preservation rules require source and corpus evidence                                                                                               |
| C01  | PENDING                       | Production worker client not implemented                                                                                                                         |
| U01  | PENDING                       | Editor shell/open flow not implemented                                                                                                                           |
| U02  | PENDING                       | Rendering/selection/event list not implemented                                                                                                                   |
| M01  | PENDING                       | Pitch/tone edits not implemented                                                                                                                                 |
| M02  | PENDING                       | Duration edits not implemented                                                                                                                                   |
| M03  | PENDING                       | Harmony edits not implemented                                                                                                                                    |
| M04  | PENDING                       | Lyric edits not implemented                                                                                                                                      |
| M05  | PENDING                       | Measure edits not implemented                                                                                                                                    |
| M06  | PENDING                       | History/dirty UI not implemented                                                                                                                                 |
| X01  | PENDING                       | Download flow not implemented                                                                                                                                    |
| S01  | PENDING                       | Recovery not implemented                                                                                                                                         |
| G01  | PENDING                       | No functional/native/accessibility qualification                                                                                                                 |
| G02  | PENDING                       | No performance/security/delivery qualification                                                                                                                   |
| G03  | PENDING                       | Initial release not prepared                                                                                                                                     |
| L01  | DEFERRED                      | Confirmed later 3.x goal; requires reviewed compatibility sub-spec                                                                                               |

## Outstanding risks and issues

| ID  | Issue                                                                               | Resolution owner / gate                                                   |
| --- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| B01 | webmscore public wrapper is not a ready-made editing API                            | E01/E02 stronger reasoning native work                                    |
| B02 | Actual certified 4.x minor schemas/writer version unknown                           | E01 and E03 corpus, native desktop oracle                                 |
| B03 | Native writer preservation of styles/parts/unknown package entries unverified       | F02 semantic/resource comparisons                                         |
| B04 | Browser memory/latency and duplicate-engine validation footprint unknown            | E01/E03/G02 measurements                                                  |
| B05 | Native rhythm/TPC/links/geometry binding feasibility unknown                        | E02 and command regression suites                                         |
| B06 | Exact engine/tool/font licenses and reproducible release assets not inventoried     | E01/G02; GPL accepted but artifact compliance still needs evidence        |
| B07 | No local WASM build environment/artifact; WSL unavailable and Docker/emcc not found | E01 Linux/CI build acquisition; see recovery report                       |
| B08 | Initial foundation unfinished and previous progress stale                           | I01 remains partial; complete shell/build/lint/CI/license before sign-off |

These are unresolved technical risks, not missing owner preferences. There are no outstanding product clarification questions from this planning round.

## Architectural deviations

None implemented. Baseline is frontend-only with native WASM, worker isolation, conservative capabilities and no backend. A failed gate requires a documented proposal; never overwrite this section with an unreviewed workaround.

## Session update template

For each task update: status (`PENDING`, `IN PROGRESS`, `BLOCKED`, `DONE`), objective accomplished, changed files/commit, relevant test commands and actual results, native/desktop/browser evidence where required, limitations/blockers, approved deviations and next unblocked task. An unavailable validation is recorded as not run, never passed.

## Documentation review

Planning review covered requested file structure, confirmed scope, native engine feasibility limits, all required edit families, preservation/export, UI/data/protocol alignment, adversarial cases, dependency order and task acceptance criteria. At the planning checkpoint, checks passed for 15 Markdown files, local links, code fences, all 22 task definitions and progress coverage. The recovery report and cross-references were added in the subsequent investigation. This review and the passing developer diagnostics are not an implementation feasibility proof.

Detailed engine packet review: checked 22 current project Markdown files for valid local links and balanced code fences; all 14 EB tasks include objective, dependencies, references, affected components, instructions, testing and acceptance. `git diff --check` passed. Confirmed only local/untracked AGENTS/docs changed, with no application source or deployment change. Packet requirements remain unimplemented until their explicit executable evidence gates pass.
