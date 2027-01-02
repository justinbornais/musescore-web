# Viewer and editor performance

## Local comparison

Median of seven runs per build on Windows 11, Core Ultra 9 275HX, Chromium 161.0.8219.4. Both production builds were served over loopback. Each run opened a fresh browser context and used a 100-measure single-staff exercise derived from the project's authored fixture. The same run opened the score, transposed it, revisited a page, clicked notation, edited a pitch and downloaded MSCZ. The edit timer runs inside the browser from button activation to decoding the updated image. Other timings include Playwright interaction time.

| Operation                                      | Before (`33814f5`) |    After |
| ---------------------------------------------- | -----------------: | -------: |
| Startup to enabled file picker                 |           1,343 ms | 1,337 ms |
| Open to first decoded page with engine ready   |             218 ms |   220 ms |
| Transpose and decode updated page              |           1,307 ms |   834 ms |
| Revisit a rendered page                        |             123 ms |    41 ms |
| Click notation and wait for pitch controls     |              92 ms |    31 ms |
| Apply pitch and decode updated page            |              59 ms |    49 ms |
| Export MSCZ and finish download                |           1,034 ms |   591 ms |
| WASM and data GETs reaching the server per run |                  4 |        2 |

Startup and first open were effectively flat on this workload. These measurements describe one workstation and score. This is not the eight-staff reference workload or a low-memory browser test.

To repeat the comparison, save separate production builds and run the benchmark against each:

```sh
npm run build
node scripts/benchmark-viewer.mjs dist 7
```

## Runtime changes

- Subsequent score workers reuse one verified compiled WASM module and its preload data within the tab. The loader still checks the manifest and JavaScript asset and verifies binary sizes and hashes on cache misses. Every worker instantiates its own memory and owns its own score. The first load still downloads the native runtime. Browsers that cannot share the compiled module can load their own verified copy.
- Admission keeps the original file and opaque image resources needed for export. The worker adopts the transferred input buffer and releases expanded score XML and writer-owned archive entries after validation. All archive checks run before native opening.
- Clicks query the displayed page's native spatial index and keep the existing bounding-box behavior for notation. Native operations update layout before the layout query returns its geometry. Read-only queries reuse score summaries within the current revision.
- Recent pages are cached only for the current layout, with at most three SVGs and a 4 MiB UTF-16 budget. Page navigation and editing use the same cache. Edits refresh from the native mutation result and skip page rendering when a command makes no change.
- Export and recovery still reopen the output in an independent worker and compare native signatures and each measure's musical data. The two workers can compare the same measure concurrently. Peak process memory was not measured in this comparison.
