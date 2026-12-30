# Native engine integration

Owns native bridge and rendering details. Read [ARCHITECTURE](../ARCHITECTURE.md), [API](../API.md), then this file. No native bridge implementation exists yet.

Detailed implementation instructions now live in the [browser engine packet](engine/README.md): build, ABI/ownership, command algorithms, file/render/export integration and 14 dependency-aware subtasks. This document remains the summary and feasibility acceptance policy.

Source inspection follow-up: [TROUBLESHOOTING](../TROUBLESHOOTING.md) records the exact candidate SHA, native transaction/edit/geometry symbols, missing build prerequisites and desktop sample-export results. No native bridge implementation or WASM build has been attempted. [upstream.lock.json](../../engine/upstream.lock.json) identifies an unbuilt candidate only; supportedSchemas is intentionally empty. npm `webmscore4` was also checked and returned 404; the source package name alone is not a distribution channel.

## Feasibility gate E01–E03

Use a source-pinned MuseScore 4-capable webmscore fork as the candidate. Never depend on a moving branch or download executable WASM from an arbitrary CDN at runtime. A stronger reasoning agent must inspect actual C++ sources and produce a symbol map for native read/write, layout, property/undo commands, insertion/deletion, chord parsing, lyric anchoring, transposition and geometry. Names in our API are not upstream symbols.

Proof must run in a real browser worker and demonstrate all of the following with user-provided or newly authored basic exercise files:

1. Reproducible build/load, native MSCX and MSCZ opening, all pages rendered with Leland.
2. Correctly identified notehead selection in a polyphonic multi-staff score using native object bounds, not segment heuristics.
3. One pitch change with tonal spelling; duration change consuming rests; harmony and lyric change; score-wide measure insertion/deletion; one undo/redo for each.
4. Native export and desktop reopen with no corrupt timing, accidental migration or unexplained object/style/resource loss.
5. Peak memory, cold-load size/time, repeated open/close allocation behavior and tests in target browser engines.
6. Reproducible source, patches and license inventory for every shipped engine/font artifact.

Fail if any mandatory edit is unavailable, rollback is unreliable, required fidelity cannot be verified, or normal target files exhaust memory. Investigate a focused native binding extension; if it still fails, record evidence and request architecture review. Do not proceed by shipping a read-only viewer as the requested editor.

## Build boundary

Future `engine/` contains `upstream.lock.json`, `patches/`, `bridge/`, `build/README.md`, and artifact manifest. Keep upstream source in an ignored build checkout; commit reproducible patches and immutable source references rather than copying the whole MuseScore tree into application source. Build Linux artifacts in a pinned container/CI environment, consumable on Windows/macOS developer machines without rebuilding C++ each frontend change. No application runtime backend or Docker requirement for end users.

The manifest records source SHA, compiler/Qt/Emscripten versions, feature flags, bridge protocol, writer schema, sizes, checksums, source archive URL and notices. Rebuild in E01; freeze exact versions only after successful build evidence. Single threaded WASM inside a worker is the baseline so static hosting does not need cross-origin isolation. If the only viable candidate needs threads/SharedArrayBuffer or special headers, escalate that deployment constraint rather than concealing it.

Expose only narrowly typed bridge calls in API. Compile out/disable network, plugins, playback and unused conversion paths where practical. No soundfonts are needed for initial editing. Release every native score, buffer, temporary file and page cache when closing; native errors must not leak partially constructed scores.

## Native truth and transactions

Use native editing and undo facilities. Native transactions must include link propagation, relayout invalidation and structural repair. No raw field mutation that bypasses engraving invariants. Use an adapter-local transaction guard and assert rollback leaves the same semantic snapshot and content token. If native undo cannot cover an operation, prove snapshot/restore rollback with resource/history handling before enabling it; do not invent an inverse operation.

Projection includes only required visible metadata. Unknown object types may be preserved by the native writer only when verified. There is no guarantee that an unknown future XML subtree survives native loading. Such files are rejected or restricted to original-byte download as specified in NATIVE_FILES.

## Geometry and selection

Native bridge must emit IDs and page-space rectangles for noteheads, rests, harmony, lyrics and measure regions. Include staff, voice, event and measure identity. Scale native units through one documented page transform. SVG glyph/path IDs are not the identity contract. Existing segment/measure positions are useful for scrolling but do not solve note selection.

```text
client point -> subtract rendered page origin -> inverse page scale
 -> native hitTest(page, x, y, layoutRevision)
 -> smallest eligible note/text bound; stable zOrder breaks ties
 -> optional cycle among overlapping candidates; select returned opaque ID
```

Inflate small bounds to a minimum 8 CSS pixel target radius for mouse and 22 for touch, after converting into native units. Preserve true bounds for highlighting. Inspector offers explicit voice/event/note choices where overlapping objects cannot be distinguished. Keyboard navigation uses ordered native events, not nearest pixels.

## Rendering

Native engine lays out the entire document initially, then produces page SVG lazily. Main thread displays each page SVG through an SVG Blob URL in an `<img>`; overlay handles selections, focus and hit testing. Never inject score-derived SVG with `innerHTML`. Sanitize SVG using a strict allowlist, removing scripts, event handlers, foreignObject and external references; allow only required local fragment references and verified internally generated raster data resources. Reject unknown active content. Raster resources must be validated and bounded; original SVG attachments remain opaque unless safely rasterized by the engine. Test CSP and external-reference blocking.

Font metrics must be available inside the engine before layout. Merely applying a CSS Leland font to a rendered page is insufficient. Preserve source score style/font choices; use Leland for default/fallback notation only and report unavailable fonts. Bundle a licensed text font with coverage for the certified corpus. Unsupported characters produce a warning, not a silent promise of fidelity; custom font upload is later scope.

Use fixed paginated layout and vertical scrolling, fit width/fit page/50–200% zoom. Zoom changes CSS transform only, not score layout/style. Keep visible pages plus one page on either side; LRU cap 6 SVG pages or 32 MiB, whichever first. Revoke object URLs on eviction/close. After mutation increment layoutRevision, invalidate all page geometry and SVG (safe baseline); optimize affected pages only after regression evidence. Retain stale page images only behind a visible “Updating score” overlay with selection/editing disabled.

## Performance gate

Reference workload: 8 ordinary staves, 100 measures, 4 voices maximum, no audio assets; reference desktop with 8 GiB RAM and a current mainstream browser. Initial targets: warm open <=5 seconds, edit-to-visible-page <=500 ms p95, pointer selection <=100 ms p95, no sustained main-thread task >100 ms during engine work, peak process memory attributable to app <=512 MiB where measurable. Record exact machine/browser, 20 edits and measured distribution. These are release targets, not claims. Hard admission limits in NATIVE_FILES protect memory but do not imply scores at every limit meet interactive targets. If targets cannot be met, document evidence and revise limits with owner approval.
