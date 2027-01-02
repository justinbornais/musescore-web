# Viewer and editor performance

## Viewer transposition profile

The transpose benchmark measures from the select control's change event to decoding the replacement image in Chromium. The older measurements below include Playwright polling time and use a different timer. Each number here is the median of seven runs on Windows 11 with Chromium 161.0.8219.4 and a Core Ultra 9 275HX. All three single staff workloads use an authored exercise. The largest adds 5,992 chord symbols.

| Operation                                    | Measures | Previous engine | Font change only | Font change and batching |
| -------------------------------------------- | -------: | --------------: | ---------------: | -----------------------: |
| Transpose and decode updated page            |      100 |          431 ms |           325 ms |                   324 ms |
| Initialize candidate worker                  |      100 |          341 ms |           228 ms |                   227 ms |
| Apply native transpose and lay out the score |      100 |           14 ms |            14 ms |                    14 ms |
| Transpose and decode updated page            |      500 |          507 ms |           397 ms |                   400 ms |
| Apply native transpose and lay out the score |      500 |           47 ms |            47 ms |                    47 ms |
| Transpose and decode updated page            |    1,500 |        1,991 ms |         1,879 ms |                 1,806 ms |
| Apply native transpose and lay out the score |    1,500 |          858 ms |           851 ms |                   789 ms |

MuseScore collects pitch, key signature and harmony edits in one native undo transaction and lays out the result at command completion. The viewer opens each candidate from the original bytes, which also gives the editor a single Undo step and preserves a working view if the candidate fails. The worker already registers bundled fonts with Qt. Using MuseScore's existing on-demand glyph metrics loader avoids preparing styles the score never uses. Cold opening may do more font work for a score that selects a less common font.

The native range operation now checks for a fretboard summary once after transposing all chord symbols. It previously searched the score for a summary after each chord symbol, even if the score had none. This saves time on scores with many chord symbols. The benchmark measures one workstation and does not measure peak memory or production network latency.

To reproduce, build the previous engine from `bab6461` in a separate worktree and compare it with the current pinned engine:

```sh
git worktree add --detach ../musescore-web-transpose-baseline bab6461
npm --prefix ../musescore-web-transpose-baseline ci
npm --prefix ../musescore-web-transpose-baseline run build
npm run build
node scripts/benchmark-viewer.mjs ../musescore-web-transpose-baseline/dist 7 1500 --chords --transpose-only
node scripts/benchmark-viewer.mjs dist 7 1500 --chords --transpose-only
node scripts/compare-transpose-fonts.mjs ../musescore-web-transpose-baseline/dist dist
```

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
