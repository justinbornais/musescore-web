# Technical documentation

Planning date: 2026-12-29. A deployed React/Vite landing shell, partial contracts and desktop-export diagnostics exist. No score editor or WASM editing engine has been implemented or validated. Read [TROUBLESHOOTING](TROUBLESHOOTING.md) for evidence and the [browser engine packet](features/engine/README.md) for detailed next implementation steps.

Read [REQUIREMENTS](REQUIREMENTS.md) for scope, [ARCHITECTURE](ARCHITECTURE.md) for decisions, and [IMPLEMENTATION](IMPLEMENTATION.md) for ordered work. Start each implementation session with [AGENTS](../AGENTS.md) and [PROGRESS](PROGRESS.md).

| Document                                           | Owns                                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [REQUIREMENTS](REQUIREMENTS.md)                    | Product behavior, compatibility policy, acceptance criteria                                    |
| [ARCHITECTURE](ARCHITECTURE.md)                    | Stack, boundaries, feasibility, risks, decision register                                       |
| [DATABASE](DATABASE.md)                            | In-memory model and local recovery storage                                                     |
| [API](API.md)                                      | Browser worker protocol and engine contracts                                                   |
| [UI](UI.md)                                        | Layout, controls, keyboard and accessible interactions                                         |
| [TESTING](TESTING.md)                              | Test corpus, regression and release gates                                                      |
| [IMPLEMENTATION](IMPLEMENTATION.md)                | Task definitions and dependency order                                                          |
| [PROGRESS](PROGRESS.md)                            | Actual completion, blockers, deviations                                                        |
| [Native files](features/NATIVE_FILES.md)           | Safe import, fidelity and export                                                               |
| [Editing](features/EDITING.md)                     | Musical semantics and atomic commands                                                          |
| [Engine integration](features/ENGINE.md)           | Feasibility spike, WASM bridge, geometry and rendering                                         |
| [Research](RESEARCH.md)                            | Sources, alternatives and backend contingency                                                  |
| [Troubleshooting](TROUBLESHOOTING.md)              | Corrected failure diagnosis, local score results, current blockers and implementation recovery |
| [Browser engine packet](features/engine/README.md) | Detailed native build/ABI/command/integration requirements and 14 ordered subtasks             |

Normative precedence: confirmed user decisions in REQUIREMENTS, then architecture decisions, then API/data/feature contracts, then UI and implementation tasks. A conflict is a documentation defect: resolve it explicitly before implementing affected behavior. PROGRESS records evidence, never silently changes requirements. Proposed names and interfaces are project designs, not claims that an upstream library already implements them.
