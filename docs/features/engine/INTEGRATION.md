# File, rendering, export and UI integration

Read [BRIDGE](BRIDGE.md), [COMMANDS](COMMANDS.md), [NATIVE_FILES](../NATIVE_FILES.md) and [UI](../../UI.md). This specification connects the native engine to the disabled entry screen without claiming a viewer alone completes the editor.

## Load pipeline

1. Initialize EngineClient in an isolated proof harness first. Fetch matching same-origin manifest, verify supported bridge protocol, start module worker, initialize Qt/runtime/fonts and call mw_info. Fail with retryable ENGINE_UNAVAILABLE if any resource, required export or build/protocol check fails.
2. File picker/drop supplies exactly one local File. Reject oversize/name/extension/signature mismatch before copying. Keep immutable original in main. Use a new session/candidate worker for admission/load so a failed candidate does not destroy live state. Superseding a candidate terminates only that candidate.
3. FileGateway reads bounded archive central directory and validates actual extraction, CRC, normalized paths, compression/encryption/ZIP64 policy, XML and image limits. A patched fflate version alone does not implement these safeguards. JS parser exceptions become typed failures, not partial manifests. Treat ZIP64 as unsupported initially unless its complete bounded parser is certified; reject deterministically before decompression.
4. For 4.70 sample packaging, identify one master top-level MSCX. Validate manifest resources separately from score selection: first container rootfile can be score_style.mss, other rootfiles can be excerpt scores/assets. Never globally select the first `.mscx` or count part/staff copies as master measures. Enforce NATIVE_FILES's stricter ambiguity policy even if upstream fallback picks first top-level score.
5. Reject DOCTYPE/entities/XInclude/external resolution, malformed UTF-8 and unsupported encodings. XML scanner must handle comments/CDATA/processing instructions/quoted attributes correctly while counting depth/nodes. Bound every stage. Use worker-compatible parsing; browser DOMParser is not assumed available in dedicated workers. A bounded XML parser choice with adversarial tests is a required F01 deliverable.
6. Inspect root schema, native dependencies and package roles. Only certified schemas reach native load. Unknown newer schemas are never opened with force/ignore-version. Generic preflight may identify a schema but cannot certify native preservation. Determine compatibility mode after native feature scan.
7. Call mw_open with admitted bytes; original package remains available for no-op/original download. The pinned loader uses a native temporary file to load project; confirm temp-file lifetime does not remove assets needed for later save. Add project-owned virtual-resource retention if source tracing/tests show that is necessary.
8. Project native master summary, compute capabilities, complete layout, obtain page sizes and first-page sanitized SVG. Admit document only after this succeeds. Atomic UI swap: new session+summary+page become active, then close old worker and release its resources. On failure candidate closes and old document stays usable.

Never unpack arbitrary paths into host filesystem or invoke native plugins. Treat a style/text/image that can trigger external fetch as unsafe independent of archive correctness.

## Package role table to implement

| Role in inspected sample                                     | Required behavior                                                                                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Main top-level MSCX                                          | Native writer owns edited score; never overlay old XML                                                                               |
| `score_style.mss`                                            | Native format-owned style; verify preservation in writer output and effective native style inventory                                 |
| `Excerpts/.../*.mscx` and style files                        | Native linked score content; mutation requires certified propagation and writer export                                               |
| `audiosettings.json`, `automation.json`, excerpt equivalents | Classify format/version handling from source; preserve safe opaque bytes only after dependency review, otherwise block edited export |
| `viewsettings.json` and excerpt equivalents                  | Preserve/classify separately; UI zoom must not silently rewrite source view settings                                                 |
| `Thumbnails/thumbnail.png`                                   | Generated preview, regenerate or omit only if native reader permits; never merge stale preview back over edited score                |
| `META-INF/container.xml`                                     | Generated package declaration; every required referenced entry must exist after packaging                                            |
| Unknown entry                                                | No guessed passthrough: classify with proof or disable edited export                                                                 |

This is a role worklist, not certification that settings are opaque. Assets untouched by edit preserve payload bytes where guaranteed; compressed bytes/ZIP order may differ. Native-owned files can change representation but must preserve tested semantics outside command delta.

## Page rendering and geometry

Native layout produces page unit dimensions and native element page-space bounds. Select one unit convention per build (unscaled engine page units), return it with page width/height and preserve SVG viewBox correspondence. Test against an asymmetric authored page and nondefault page style; do not assume SVG points, millimeters and engraving units are interchangeable.

Render page SVG lazily, sanitize via a maintained strict configuration, and create Blob URLs for `<img>`. Allow only passive elements/attributes required by actual generated SVG (e.g. path/group/defs/local use/text where supported); reject scripts, event attributes, foreignObject, external href/CSS URLs, nested active SVG data and animation. Local `#fragment` uses require valid IDs in same SVG; raster data resources require verified allowed MIME/dimensions/budget. Test sanitizer output remains readable with notation fonts/glyphs. No score SVG enters innerHTML.

Prefer rendered native glyph outlines when that is how the engine exports; if text/font references remain, bundle verified fonts in the intended security context rather than fetching arbitrary source-specified families. Loading fonts only in browser CSS cannot repair native layout metrics. Wait for native fonts before layout; report substituted/unavailable text/music fonts, preserving source style names.

Coordinate conversion uses actual content rect (exclude borders/padding):

```text
scaleX = renderedImageContentWidth / nativePageWidth
scaleY = renderedImageContentHeight / nativePageHeight
nativeX = (clientX - imageContentLeft) / scaleX
nativeY = (clientY - imageContentTop) / scaleY
```

Keep page image aspect ratio so scaleX≈scaleY; if letterboxed calculate true image content bounds before hit testing. Pointer conversion uses viewport coordinates on both sides, not page offsets mixed with client coordinates. Account for scroll/resize/zoom on every calculation. Native hit test receives current layoutRevision. Test at 50/100/200% UI zoom plus browser zoom and device pixel ratios 1/2.

Hit candidates: eligible notehead/rest/harmony/lyric first, measure region fallback. Rank true containment, then smallest target bounds/distance and stable native zOrder. Return all ambiguous overlapping objects for chooser/keyboard cycling; do not silently select the highest pitch or first voice. A chord's overall rectangle is not an individual notehead. Include event/staff/voice labels. UI pointer target inflation follows ENGINE; native canonical geometry remains uninflated.

After mutation/undo, mark every rendered page and geometry stale, advance layoutRevision on completed new layout and accept no old hit result. Visible loading overlay prevents interaction during relayout. Keep only visible pages plus neighbors with 6-page/32 MiB limit; revoke URLs on eviction/session change/unmount. Zoom alone rescales view, does not change score style/layout or dirty state. DOM event list supports selection/editing without relying on image pixels.

## Native serialization is not automatically pure

**Observed:** `_saveMsc` uses the native MSCZ writer and implements MSCX by reading the score XML out of that output. Its excerpt branch temporarily changes metadata, then removes entries. This path is not a proven pure exporter for the application's needs. Baseline must always export master score, not excerptId-selected output. Trace processWriter/current-project behavior and compare live semantic inventory before/after success **and failed writer calls**. Remove or guard transient changes so export never silently mutates live content, dirty token or native history. Do not claim edited resource-safe MSCX from a root-XML extraction.

Export plan:

```text
require expectedRevision matches live; resolve frozen contentToken
if unchanged source token AND requested source format: return exact original bytes
require edited serialization capability, writerSchema and all package roles certified
serialize native master into temporary bytes (exclusive queue)
validate/merge only classified opaque resources; regenerate container/previews as certified
validate CRC, root/resources/schema and expected semantic delta in candidate reopen
ensure live source state/history still unchanged
return bytes + frozen token + sanitized filename + warnings
offer download, mark only that frozen token as last offered baseline
```

Even no-op original bytes must be from the current opened source identity, not a previous session. After undo to opened state this optimization is valid; after recovery the stored recovery blob is source for that session and dirty baseline remains null until download. Format conversion still invokes validated writer and resource checks. Edited MSCX is blocked if dependencies require package entries. Writer upgrade requires explicit UI confirmation and appears in result warnings.

Second engine reopen costs memory: benchmark two-worker peak. If it exceeds budget use the separately proved checkpoint/unload/validate/reopen strategy; never discard live state before a valid recovery snapshot exists. Export failure leaves dirty state and current document recoverable. Filename strip paths/controls/reserved names, bounded basename, no automatic overwrite. Blob URL cleanup must permit browser handoff. UI may say “Download offered”; it cannot know disk persistence.

## Replacing the screenshot's disabled screen

Progressively implement production controls only after E03. Native loader initializes to ready/error first; file input enables only when loader can actually open admitted schemas. Label button “Initializing score engine…” while starting, and “Retry engine setup” on failure. Remove “being built” message only when shipped assets exist and pass compatibility checks.

After opening: header file name, Open/Download, Undo/Redo; duration toolbar; page viewport; selected-measure event list; capability-based inspector; status line with staff/voice/measure and dirty/compatibility information. Native unsupported mode displays preview/original-download options honestly. Global ready does not enable every edit: per-object command capability still governs.

Use App state reducer to distinguish document, operation, selected draft and compatibility. Native error must preserve text draft. On selection change with pending draft Apply/Discard/Cancel before request. On dirty document replacement Download/Discard/Cancel; download handoff cannot imply disk save success. Ctrl/Cmd+S uses frozen native export, not browser page Save. No musical shortcut inside text inputs/IME. Crashed state disables all mutations and offers original/recovery reload into new session.

Self-host loader/fonts/WASM/preloads under buildId. Pages build copies audited artifacts into dist; deployment does not compile the native dependency on every ordinary frontend commit. Add a separate reproducible engine-build workflow with source matching and artifact verification. Production smoke must verify actual static MIME/URLs/worker loading/custom-domain path. No runtime engine CDN, remote score conversion, analytics or score uploads.

## Local sample acceptance

The supplied CBW score stays outside repository/CI artifacts. Test with 4.70 input, 17 master measures across 2 staves and linked lead-sheet excerpt. Record compatibility warning/reasons for irregular measures and spanners. Compare original metadata/style/excerpt/resource inventories after certified changes and desktop reopen. Expected protected operations must reject cleanly, not mutate content to bypass safety. Test ordinary pitch/harmony/lyric operations only where native capability proves them safe; add tiny authored fixtures for duration/rest and simple measure operations not safely demonstrable on this score. Release cannot rely on one representative score.
