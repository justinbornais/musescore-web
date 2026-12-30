# Implementation agent instructions

## Start here

This is MuseScore Web: a working minimal browser editor for local native MuseScore files. Start with [docs/RELEASE_REPORT.md](docs/RELEASE_REPORT.md) for current implementation evidence, supported scope and remaining limitations. Native WASM owns editing and writing; the React editor uses a real dedicated worker. The historical engine packet remains design guidance, not a current list of missing components. Do not replace implemented native behavior with XML or mock editing.

Read [docs/README.md](docs/README.md), [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md) and [docs/PROGRESS.md](docs/PROGRESS.md). Then load only your task's referenced API/data/UI/feature sections. The owner confirmed 4.x first, 3.x later, conservative restrictions on unsafe edits and acceptance of GPL.

## Mandatory workflow

Use [RELEASE_REPORT](docs/RELEASE_REPORT.md) and the latest entries in [PROGRESS](docs/PROGRESS.md) as current status. [RELEASE_COMPLETION](docs/RELEASE_COMPLETION.md), [API_COMPLETION](docs/features/engine/API_COMPLETION.md) and [FINISHING_PLAN](docs/features/engine/FINISHING_PLAN.md) retain task definitions and historical acceptance criteria. Real browser worker lifecycle, native editing ABI, production UI, recovery and native export are implemented. Ordinary application development downloads the hash-pinned engine with `npm run engine:stage`; rebuilding C++ requires the documented Windows toolchain, without Docker/WSL. Never enable editing before actual engine initialization succeeds.

1. Pick the next unblocked task from IMPLEMENTATION. Confirm dependencies are complete using evidence in PROGRESS; do not trust a checkbox alone. Work incrementally, one reviewable task at a time.
2. Read applicable feature contracts and task acceptance criteria before editing. Record task as in progress. Do not implement unrelated features or skip the engine feasibility gate to build an impressive UI.
3. Follow the documented architecture. The native engine owns the score graph, musical invariants, editing transactions and native writer. React holds read-only projections. All heavy score operations run in a worker.
4. Implement narrowly. Keep protocol types and validation synchronized. Never invent XML tags, pitch/TPC conversions, native API capabilities, object IDs or preservation guarantees. Inspect pinned upstream code and tests.
5. Add meaningful tests required by your task and TESTING; run typecheck, relevant tests and production build when application files exist. Report what ran and what could not run. Do not label manual desktop validation as passed without actually performing it.
6. Update PROGRESS with task status, files/commit, test commands/results, evidence links, risks and next task. Update requirements/feature contracts when an approved behavior changes. Mark deviations explicitly.
7. Stop affected work and escalate significant architectural problems. Describe evidence, impact and concrete options. Do not replace the engine, add a backend, silently drop features, allow lossy export or weaken safety checks without architecture review.

## Technical constraints

- No runtime server, account, telemetry or cloud score upload. Serve bundled assets from the same origin. User-authorized `?url=` score opening may make a credential-free HTTP(S) CORS GET as specified in [URL_OPEN](docs/features/URL_OPEN.md); ordinary local editing makes no external score requests.
- No MusicXML round trip as canonical persistence and no second editable JSON score. No direct field/DOM patches bypassing native undo/invariants.
- Source-pin engine and fonts with reproducible build provenance and notices. The ordinary `webmscore` npm package is not assumed to support MuseScore 4.
- Enforce capability restrictions inside the worker as well as UI. Unsupported content must survive or edits/export must be disabled. Future native schemas are rejected, not force-opened.
- Use exact rational duration arithmetic and native spelling/transposition. No float equality for music timing; no MIDI-only pitch edits.
- Never execute plugins or active score content. Respect archive/XML/resource limits. No SVG/score markup `innerHTML` or unvalidated external references.
- Every mutation is atomic, revision checked and undoable. Timeouts terminate native work; do not automatically retry mutations. Never keep stale geometry interactive.
- Original input is immutable. Recovery is opt-in and best effort. Download means bytes offered, not confirmed disk save.

## Coding conventions once implementation starts

TypeScript strict, explicit discriminated unions at boundaries, `unknown` before validation, no unexplained `any`/non-null assertions or disabled lint checks. React function components; state reducer/context for session orchestration; pure DTO validation helpers. Keep engine imports below the adapter boundary. Use native CSS variables/CSS modules and accessible HTML. Avoid speculative abstractions, generic plugin architectures, extra state frameworks or premature page-level invalidation optimization.

Use descriptive domain names: `writtenPitch`, `soundingMidi`, `contentToken`, `layoutRevision`, `measureId`. Tests assert semantic outcomes, not just snapshots of implementation output. Record fixture provenance; use user-supplied material or newly authored basic exercises, never fetch commercial/protected scores for fixtures. Do not expose private score contents in logs, screenshots, CI artifacts or issue reports without authorization.

Source comments explain invariants and non-obvious native behavior. Formatting/lint rules are set in I01 and applied consistently. Do not edit generated WASM or minified bundles manually. Do not commit build checkouts, node_modules, private uploaded scores or personal recovery data.

## Stronger reasoning tasks

E01–E03, F02 native package role classification, rhythm editing, linked-part propagation, schema upgrades and future 3.x compatibility require an agent/reviewer with native MuseScore/C++ expertise. If you cannot establish correctness from upstream source and executable tests, mark BLOCKED and escalate. Do not improvise a plausible implementation. This is a required review capability, not permission to spawn agents unless the user or other applicable instructions authorize delegation.

## Completion

A task is done only when its acceptance criteria and required validations pass and PROGRESS reflects the actual result. A preview, mock, successful build or no-op conversion is not proof of editability/fidelity. Push/deploy only within current user authorization; never treat roadmap deployment tasks as automatic permission to publish.
