# Feasibility and research

Reviewed 2026-12-29. Findings below are documentary research, not an executed proof of compatibility. No score files were downloaded for this planning exercise.

Implementation follow-up: see [TROUBLESHOOTING](TROUBLESHOOTING.md) for source inspection at the immutable candidate commit, registry/toolchain checks and successful desktop native export of the user-specified local score. The earlier desktop export failure was resolved through correct process arguments. No WASM editability or browser fidelity proof exists yet.

## Browser-only conclusion

**A backend is not inherently necessary.** File reading, archive processing, WebAssembly execution, score interaction and Blob downloads can all reside in the browser. Static hosting is sufficient for the proposed design. Build infrastructure for compiling C++ to WASM is a developer requirement, not a runtime backend.

The hard dependency is a usable native score editing engine. Browser-only delivery is conditional on the Phase 1 gate in [IMPLEMENTATION](IMPLEMENTATION.md). Rendering a score is insufficient evidence of editable native round trips. Do not promise delivery dates or broad file compatibility before that gate.

## Evidence and alternatives

| Candidate                                                                                                                                   | Observed capability                                                                                          | Decision                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| [MuseScore file format handbook](https://musescore.org/en/handbook/3/file-formats)                                                          | MSCZ packages native XML and resources; MSCX is native XML                                                   | Keep native format as the persistence contract                                                          |
| [LibreScore/webmscore](https://github.com/LibreScore/webmscore)                                                                             | Browser WASM parsing, rendering and worker support                                                           | Establishes feasibility of running native engraving in a browser                                        |
| [Public JS wrapper](https://raw.githubusercontent.com/LibreScore/webmscore/webmscore/web-public/src/index.js)                               | Load, native save, SVG and segment/measure positions; no public note-editing command API in reviewed wrapper | Extend a maintained compatible engine; do not treat it as a ready-made editor                           |
| [partitioncloud/webmscore](https://github.com/partitioncloud/webmscore) and [crespinl fork](https://github.com/crespinl/webmscore)          | Fork lineage includes MuseScore 4 builds; warns ordinary npm package targets MuseScore 3                     | Evaluate source-pinned 4.x candidate; README compatibility is not certification                         |
| [OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay), [FAQ](https://opensheetmusicdisplay.org/docs/faq/) | MusicXML display with limited display modifications                                                          | Not the native editing/persistence engine                                                               |
| [VexFlow](https://github.com/vexflow/vexflow)                                                                                               | Notation drawing primitives                                                                                  | Would require independent engraving, native parsing and editing layers; reject for initial architecture |
| [Leland](https://github.com/MuseScoreFonts/Leland)                                                                                          | SMuFL music font                                                                                             | Preferred notation font; retain exact font license and metrics with shipped artifact                    |

Do not convert native documents through MusicXML as the canonical save path: it adds a lossy boundary for styles, parts and MuseScore-specific objects. Do not infer note identity from SVG path order or use segment geometry as note geometry. Direct XML patching can preserve lexical data but makes timing, tonal spelling, ties, excerpts and structural references this project's responsibility; it is not a safe shortcut for the planned structural edits.

## Engine and licensing constraints

The reviewed [LibreScore license](https://raw.githubusercontent.com/LibreScore/webmscore/webmscore/LICENSE.GPL) and [4.x fork license](https://raw.githubusercontent.com/partitioncloud/webmscore/webmscore/LICENSE.txt) identify GPL version 3. Plan to ship a GPL-compatible application, full notices and matching engine source/build instructions if that route is approved by the owner. Do not label all bundled fonts with the engine's license: inventory each asset's actual license. Verify transitive Qt and other redistribution obligations from the pinned source before distribution. This is an implementation release gate, not a claim that every fork artifact is already suitable for redistribution.

Engine task E01 must record upstream URL, immutable commit, MuseScore base, maximum native schema, Emscripten/Qt/compiler versions, artifact hashes, size and memory results. The ordinary `webmscore` npm name must not be selected merely because installation succeeds.

## Backend contingency

Use only if the owner approves an architectural change after the WASM gate fails. A backend can host a native MuseScore-derived editing service when browser memory, compile feasibility or unavailable WASM dependencies block the client. It does not eliminate the need for edit commands or fidelity tests; MuseScore's conversion CLI alone is not an interactive editor.

Keep the UI-facing EngineClient contract. Replace the worker adapter with authenticated HTTPS requests to an isolated per-document native process. Add short-lived document sessions, ordered revision checks, upload limits, CPU/memory/time quotas, restricted filesystem/network access, explicit retention and deletion, transport security, deployment monitoring and privacy consent. Geometry and native downloads still use the same domain contracts. Network transfer now includes scores; local-only privacy claims must change. Database/session storage and deployment/API specifications must be redesigned and approved before implementation. Do not silently fall back to a remote conversion service.

## Unproven items

Custom native command bindings, element-level geometry, full-fidelity save of admitted features, acceptable WASM footprint and browser coverage are unproven. These require a stronger reasoning agent with C++/MuseScore experience. Later tasks may not fill gaps by inventing undocumented XML tags or pretending a library supports editing.
