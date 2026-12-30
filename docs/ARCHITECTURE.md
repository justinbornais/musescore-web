# Architecture

User-authorized URL opening adds one bounded HTTP(S) CORS GET on the main thread before the existing File/worker admission boundary. `ScoreUrl.ts` owns URL validation and bounded transfer; `useScoreUrl.ts` owns one-shot readiness, abort and retry. Native ownership and serialization do not change. CSP permits HTTP(S) connections for this explicit feature, while scripts/workers/fonts remain same-origin. No credentials/referrer are sent, no proxy is added and `file://` references require a user picker. See [URL_OPEN](features/URL_OPEN.md); the historical no-external-fetch baseline below is amended only for requested score downloads.

**Implementation update, 2026-12-30:** the frontend-only native WASM architecture is now working. Current source/artifact inputs, worker boundaries, one-page viewport, native export validation and conservative capability limits are summarized in [RELEASE_REPORT](RELEASE_REPORT.md). Historical feasibility concerns below are retained as decision history.

Planning baseline with Q1–Q3 confirmed in [REQUIREMENTS](REQUIREMENTS.md). Browser-only editing feasibility is conditional; see [RESEARCH](RESEARCH.md). A deployed React/Vite landing shell and compiled local native WASM engine exist; Node render/export/reopen passed, but browser worker/editing integration is still missing. No runtime backend exists or is required by the approved design. [RELEASE_COMPLETION](RELEASE_COMPLETION.md) and [API_COMPLETION](features/engine/API_COMPLETION.md) identify the remaining implementation and publication work; the [engine packet](features/engine/README.md) contains detailed native algorithms.

## Decisions

| ID  | Decision                                                         | Reason / consequence                                                                                              |
| --- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| A01 | Static frontend, all score processing local                      | Fits open/edit/download and privacy goals; no database server                                                     |
| A02 | Native MuseScore-derived WASM is authoritative                   | Avoid reimplementing native engraving and complex graph writes; requires custom bridge and likely GPL approval Q3 |
| A03 | No MusicXML canonical intermediate or handwritten native writer  | Reduces loss and semantic duplication                                                                             |
| A04 | One document-owning module worker                                | Isolates heavy work and permits hard timeout termination; single-thread WASM baseline                             |
| A05 | Project-owned typed engine adapter                               | Separates React from native internals and accommodates a reviewed backend replacement if needed                   |
| A06 | Capability-gated edits and certified schema/feature matrix       | Q2 dependency; prevents unverified mutation of complex notation                                                   |
| A07 | Native undo transactions, exact fractional timing                | Keeps music invariants in one place                                                                               |
| A08 | Native page SVG images plus selection overlay and DOM event list | Accurate engraving, independent hit testing and accessible controls                                               |
| A09 | IndexedDB only for opt-in recovery                               | No server persistence; storage failure cannot block manual save                                                   |
| A10 | Source-pinned engine build/artifact manifest                     | Fork/npm versions are not interchangeable; reproducibility is a release requirement                               |

## Stack

Use React with TypeScript strict mode and Vite for a small SPA. Node 24 LTS and npm are the proposed development baseline; I01 verifies current compatible patch versions and locks them. Use native CSS/CSS modules, no UI framework or styling runtime initially. React state/reducer plus context is sufficient: do not add Redux, Zustand or a general event bus. Use semantic HTML/dialog primitives and tested focus handling; add a narrowly scoped accessible component library only with a documented concrete gap.

Runtime dependency candidates: a source-pinned engine artifact, a validated bounded ZIP implementation (fflate candidate), and a maintained SVG sanitizer (DOMPurify candidate with explicit configuration). Do not add XML-to-JSON or score JSON libraries. Build/test: TypeScript, ESLint, formatter, Vitest, React Testing Library and Playwright; use native engine tests for C++ bridge. Pin compatible versions/lockfile at initialization, no invented exact package versions in planning. No dependency installation occurs in this documentation phase.

## Boundaries and data flow

```mermaid
flowchart LR
    FILE[Local File] --> UI[React UI / EngineClient]
    UI -->|typed queued RPC| W[Module worker]
    W --> FG[FileGateway / limits / resource manifest]
    FG --> EA[EngineAdapter]
    EA --> WASM[Native MuseScore WASM graph]
    WASM -->|DTO / geometry / page SVG| UI
    WASM -->|native serialization| FG
    FG -->|frozen export bytes| DL[Blob download]
    FG -->|opt-in checkpoint| IDB[IndexedDB]
```

`ui/` never imports native module, ZIP internals or worker filesystem. `domain/` contains DTOs/validation/error codes, not a second score model. `engine/` TypeScript adapter owns bridge calls; native C++ patch layer handles graph edits. `files/` owns admission/package roles, `storage/` owns IDB, `services/` owns download/worker client. Main thread orchestrates candidate open in a separate worker so a failed replacement preserves the previous live document. Cap simultaneously loaded candidates to one; cancel/dispose earlier candidates. Peak two-engine load during replacement is measured in E01; if unsafe, serialize a recovery snapshot and use a proven unload/reload path, requiring explicit review.

## Planned directory structure

```text
AGENTS.md, README.md, docs/
src/
  app/                    # App, session reducer, providers
  ui/                     # shell, toolbar, score viewport, inspector, dialogs, event list
  domain/                 # protocol DTOs, commands, validation, errors, limits
  services/               # EngineClient, download service
  worker/                 # RPC dispatch, lifecycle, serialization queue
  engine/                 # TS adapter, native bridge wrapper, capabilities
  files/                  # container inspection, manifest/resource roles, export packaging
  storage/                # RecoveryRepository and IDB schema
  styles/                 # tokens and global layout
public/engine/, public/fonts/  # reproducibly built self-hosted assets + notices
engine/                   # upstream lock, native bridge patches, build documentation
tests/unit/, tests/integration/, tests/e2e/, tests/fixtures/
scripts/                  # later reproducible build/check tooling
.github/workflows/        # later CI and static build checks
```

These paths are planned responsibilities, not scaffolding to create during documentation. Prefer colocated UI tests where convenient; fixture provenance and native compatibility matrix remain centralized.

## Session lifecycle

```text
idle -> initializing -> opening -> ready
ready -> mutating -> layout -> ready
ready -> exporting -> ready
ready -> openingCandidate -> confirm replacement -> ready(new session)
any native fatal failure -> crashed -> restore/reopen -> ready
```

Use separate `operation` and `document` state so a candidate-open error does not discard existing document. See UI for dirty prompts. History, revision/token and rendering caches follow DATABASE/API. Stale rendering cannot accept input. Dispose workers/URLs/listeners on replacement and component unmount.

## Security and hosting

Treat native parser input as hostile even inside WASM. Enforce preflight limits before native parsing, resource limits during decoding and watchdog termination; WASM does not itself solve denial of service. Self-host all executable assets. Production host must deliver `.wasm` as `application/wasm`, immutable hashed assets, HTML with short revalidation, HTTPS and an appropriate Content Security Policy. Baseline policy: scripts/workers/connect from self, no objects/frames, no base rewriting, images self/blob plus narrowly required sanitized data resources, fonts self, style self. Permit `wasm-unsafe-eval` only if needed by measured browser support; never broad `unsafe-eval` as an unexamined workaround. External resource resolution remains disabled regardless of CSP. Threaded-engine headers are a gated architecture change.

Log bounded error codes, timing and counts locally in development. Never log score XML, lyrics, archive contents or personal filenames to telemetry. No telemetry service initially. About/Help includes project and third-party notices with matching source links.

## Risks and escalation

| Risk                                             | Mitigation / owner task                                                           |
| ------------------------------------------------ | --------------------------------------------------------------------------------- |
| Existing wrapper lacks editing and note geometry | E01–E03 native bridge proof; stronger reasoning required                          |
| 4.x fork maintenance/build complexity            | Immutable source lock, reproducible build, candidate comparison E01               |
| Writer normalizes or loses content/resources     | F02 compatibility matrix, semantic oracle, fail-closed admission                  |
| Browser memory/latency inadequate                | Worker/caches/limits, real browser benchmarks E01/G02; backend contingency review |
| TPC/transposition/rhythm/native links corrupt    | Native transactions, protected subset, source review and C++ regression tests     |
| Unknown feature scope grows to desktop parity    | Explicit capability matrix and owner review for scope expansions                  |
| Font metrics/Unicode change layout               | In-engine font load, licensed corpus coverage, warnings and visual tests          |
| Download/recovery mistaken for durable save      | Honest UI labels, manual download primary, best-effort recovery                   |

Do not estimate the native engine work as ordinary frontend plumbing. If E03 fails, stop dependent implementation and present measured alternatives. A backend contingency changes privacy, operations and API requirements and must be explicitly approved.
