# Technical documentation

The user-authorized [URL opening specification](features/URL_OPEN.md) extends local opening with `?url=` HTTP(S) downloads and a browser-permitted file-URL picker fallback.

Current implementation: a working local browser editor backed by the native MuseScore 4.7.5 WASM engine. Read [RELEASE_REPORT](RELEASE_REPORT.md) for actual qualification, release inputs and supported restrictions. Planning documents dated 2026-12-29 describe the design and historical starting state; they are not the current implementation status.

Read [REQUIREMENTS](REQUIREMENTS.md) for scope, [ARCHITECTURE](ARCHITECTURE.md) for decisions, and [IMPLEMENTATION](IMPLEMENTATION.md) for ordered work. Start each implementation session with [AGENTS](../AGENTS.md) and [PROGRESS](PROGRESS.md).

The RC/RT/NE/APP task definitions remain in [RELEASE_COMPLETION](RELEASE_COMPLETION.md), [API_COMPLETION](features/engine/API_COMPLETION.md) and [FINISHING_PLAN](features/engine/FINISHING_PLAN.md). Their missing-component descriptions are historical. Current evidence and deviations live in [RELEASE_REPORT](RELEASE_REPORT.md) and [PROGRESS](PROGRESS.md). Installed setup is recorded in [WINDOWS_SETUP](features/engine/WINDOWS_SETUP.md).

| Document                                            | Owns                                                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [REQUIREMENTS](REQUIREMENTS.md)                     | Product behavior, compatibility policy, acceptance criteria                                    |
| [ARCHITECTURE](ARCHITECTURE.md)                     | Stack, boundaries, feasibility, risks, decision register                                       |
| [DATABASE](DATABASE.md)                             | In-memory model and local recovery storage                                                     |
| [API](API.md)                                       | Browser worker protocol and engine contracts                                                   |
| [UI](UI.md)                                         | Layout, controls, keyboard and accessible interactions                                         |
| [TESTING](TESTING.md)                               | Test corpus, regression and release gates                                                      |
| [IMPLEMENTATION](IMPLEMENTATION.md)                 | Task definitions and dependency order                                                          |
| [PROGRESS](PROGRESS.md)                             | Actual completion, blockers, deviations                                                        |
| [Release completion](RELEASE_COMPLETION.md)         | Current remaining tasks, exact enablement conditions, release assets and Pages publication     |
| [API completion](features/engine/API_COMPLETION.md) | Missing typed method results, native commands, transport and asynchronous state repairs        |
| [Native files](features/NATIVE_FILES.md)            | Safe import, fidelity and export                                                               |
| [Editing](features/EDITING.md)                      | Musical semantics and atomic commands                                                          |
| [Engine integration](features/ENGINE.md)            | Feasibility spike, WASM bridge, geometry and rendering                                         |
| [Research](RESEARCH.md)                             | Sources, alternatives and backend contingency                                                  |
| [Troubleshooting](TROUBLESHOOTING.md)               | Corrected failure diagnosis, local score results, current blockers and implementation recovery |
| [Browser engine packet](features/engine/README.md)  | Detailed native build/ABI/command/integration requirements and 14 ordered subtasks             |

Normative precedence: confirmed user decisions in REQUIREMENTS, then architecture decisions, then API/data/feature contracts, then UI and implementation tasks. A conflict is a documentation defect: resolve it explicitly before implementing affected behavior. PROGRESS records evidence, never silently changes requirements. Proposed names and interfaces are project designs, not claims that an upstream library already implements them.
