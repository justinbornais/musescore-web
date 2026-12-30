# Working editor release — 2026-12-30

The editor now opens, renders, selects, edits and downloads native MuseScore scores entirely in the browser. This report supersedes historical statements that only a disabled landing shell exists. No backend, Docker, WSL or score upload service is involved. The later user-authorized [URL opening](features/URL_OPEN.md) feature optionally downloads the explicitly linked score through credential-free HTTP(S) CORS; the original local-file workflows need no external score requests.

## Implemented scope and evidence

| Area / completion tasks | Actual implementation                                                                                                                                                        | Verification                                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RC01 / RT02–RT04        | Real offscreen Qt GUI application in a dedicated module worker; worker-safe Qt timers; deterministic worker termination                                                      | Three real Chrome lifecycle cycles without window/document shims; four browser engines run the application                                                                       |
| RC02 / APP01            | Strict request/result contracts, exact rational helpers, text normalization, operation/session/revision/token state                                                          | Unit tests reject invalid inputs, stale responses, replay changes, lost transfers, timeouts and export races                                                                     |
| RC03–RC05 / NE01–NE07   | Native project handles, revision-scoped opaque IDs, master graph projections, page geometry, selection, all ten command families, native atomic undo and redo                | All ten commands execute, undo, redo, export and reopen in three real worker cycles; history test proves 100 retained transactions after 105 edits                               |
| RC06 / APP02            | Bounded ZIP/XML admission, CRC/path/expansion limits, master root resolution, raster limits, immutable original, package role classification                                 | FileGateway tests, including optional private local integration, malformed/hostile containers and pre-native staff/measure limits                                                |
| RC07 / NE08 / APP03     | Native writer followed by independent validation worker; measure/event/pitch/spelling/text/style/linked-part comparisons; opaque resource preservation                       | Every authored native command exports/reopens; browser download validates independently; supplied score edit/download reopens in desktop MuseScore                               |
| RC08 / APP04            | Serialized actual worker dispatcher, bounded queue, copied transfers, replay guard, watchdog, poisoned-instance termination                                                  | Unit transport faults plus real application browser tests                                                                                                                        |
| RC09–RC10 / APP05–APP08 | Picker/drop, transactional replacement, page navigation and zoom, hit testing, event list, Inspector, history, dirty warnings, download, original rescue and opt-in recovery | Browser tests cover successful editing, failed replacement preservation, keyboard selection, cross-measure hit selection, rejected rhythm changes and draft discard cancellation |
| RC11 / RT05             | Optimized native assets with byte lengths/SHA-256, immutable release URLs, source/toolchain/Qt-patch provenance, bundled notices, automatic verified staging                 | Production build stages only the pinned engine; deployment checks execute actual editor workflows before Pages upload                                                            |
| RC12 / APP09            | Engine initialization controls landing availability; native controls use protected capabilities; same-origin static deployment                                               | Local production browser matrix; live-origin verification recorded in PROGRESS after deployment                                                                                  |

The ten command families are set pitch, shift pitch, replace rest, add chord tone, remove note, change duration, edit chord symbol, edit lyric, insert measures and delete a measure range. All mutations use inspected native undo-aware primitives. Removing the final chord tone produces a same-duration rest. Duration expansion consumes only contiguous unannotated explicit rests and never overwrites a sounding neighbour. The score retains at least one measure.

The subsequent [U04 interaction extension](features/INTERACTIONS.md) adds three native command families: staff-position pitch drag, articulation toggling and slur add/remove. Score-local pointer-anchored Ctrl/Cmd wheel zoom, retained-selection chromatic/octave arrows, duration keys 1–8, dot toggling and MuseScore articulation/slur shortcuts use the same real worker and native history. Breve and safe cross-bar duration expansion use native rest handling; trailing measure extension is restricted to ordinary scores without linked parts, spanners, repeats or irregular measures. Native harmony parsing exposes Eb/E♭ as root E, alter -1. Export verification additionally covers articulations, slur endpoints and native harmony roots through master and linked-part notation signatures. Native qualification now exercises 22 command cases in each of three worker lifecycles. Current application/browser results are recorded in PROGRESS.

No-op input downloads remain byte-identical in their original format. An edited download is acknowledged as clean only after bytes for the matching frozen content token are offered. Download acknowledgment is not proof that the user saved the file to disk.

## Runtime and reproducible inputs

The definitive runtime filenames, lengths, SHA-256 values, build identifier and source revision are in [engine/artifact.manifest.json](../engine/artifact.manifest.json). Native upstream is partitioncloud/webmscore commit `4ced072818bb74f4b3d4e5a8bc28df88d1d67172`, based on MuseScore 4.7.5. Toolchain: Emscripten 4.0.7 and Qt 6.10.2, single threaded, optimized Release. FastLink builds are rejected by release staging and by the runtime on a remote host.

The checked-in bridge and PowerShell build drivers are corresponding project source. The Qt timer patch replaces the two browser-window timer lookups with the actual global object; the copied matching Qt kit's Core archive replaces exactly that object. Original Qt installation remains untouched. Archive/source hashes are recorded in the manifest. See [WINDOWS_SETUP](features/engine/WINDOWS_SETUP.md), `engine/build/rebuild-qt-worker-windows.ps1`, `engine/build/configure-windows.ps1` and `engine/build/build-windows.ps1`.

App builds need Node 24 and npm only: `npm ci`, `npm run build`. `prebuild` downloads or reuses the exact locked native assets and verifies all lengths/hashes before copying. Runtime assets are served from the site's own origin; score bytes never go to GitHub. Native rebuilding is a separate developer operation. A new engine release requires optimized build, native qualification, committed bridge/build inputs, `node scripts/stage-engine.mjs --release`, release asset publication and browser qualification. Do not overwrite an existing immutable engine release with different bytes.

`public/THIRD_PARTY_NOTICES.txt` contains upstream component and font notices, conservatively including optional components. `scripts/collect-notices.mjs` regenerates it from pinned native/Qt sources and installed application package licenses. Runtime files also carry LICENSE and source-location notices. The project is GPL-3.0-only; embedded fonts retain their licenses and names, including Leland.

## Qualification commands

```powershell
npm ci
npm run check
npm run build
npx playwright install chromium firefox webkit
npm run test:browser
# Installed Edge is included automatically on Windows.

# Native command and bounded-history qualification (installed Chrome):
$env:MUSESCORE_SMOKE_SCORE = (Resolve-Path tests/fixtures/authored/basic.mscx).Path
node engine/tests/qt-worker-browser.mjs --engine --commands --history
Remove-Item Env:MUSESCORE_SMOKE_SCORE

# Optional private integration; set the local score path, never copy it into the repository:
$env:MUSESCORE_SMOKE_SCORE = 'C:\local\score.mscz'
npx playwright test --project=chromium e2e/private-score.spec.ts
Remove-Item Env:MUSESCORE_SMOKE_SCORE
```

The two private integration tests specifically expect the supplied CBW score's 17 master measures and one linked part. They check permitted pitch editing and articulation/slur propagation to linked parts, exact notation-signature restoration after undo, independent export validation, installed MuseScore Studio reopen/export and unchanged original input hash. Each cleans its own temporary directory in `finally`. Set `MUSESCORE_DESKTOP` for a nondefault desktop executable. No private content, screenshots or generated exports belong in source control or CI artifacts.

The browser suite also covers B-flat instrument written/sounding pitch and serialized native tonal spelling, protected microtonal controls with a byte-identical original download, and absence of foreign-origin requests during open/edit/download/recovery. All musical test material committed to this repository is an elementary authored exercise. Generated transposition/microtonal variants derive only from that exercise.

Local production matrix: Chromium 161.0.8219.4, Firefox 162.0.1, WebKit 27.2 and installed Edge 159.0.4402.78 on Windows. The 28 core feature cases and four additional worker-failure/original-rescue cases pass; four optional private tests skip unless explicitly supplied a local path. Native ABI qualification additionally uses installed Chrome 159.0.8154.108. Unit checks pass 60 cases with one optional private file case skipped; supplying the local score passes that additional case too. The private desktop export test passed separately in Chromium. Native metadata, score bodies and temporary score outputs are not included in the report.

## Deliberate restrictions and deviations

- Admission currently accepts native schemas **4.50 and 4.70**, not every file labeled MuseScore 4. Other minor schemas and MuseScore 3 are rejected. Edited files use writer schema 4.70; the UI confirms the upgrade when needed.
- Tuplets, ties, note spanners, grace-note relationships, nonpitched/cross-staff events, two-note tremolos and microtonal notes are protected from ordinary edits. Complex native notation can remain visible while affected operations are disabled or rejected. Structural edits are blocked for linked excerpts, spanners, repeated or irregular measures. Rich text and melisma edits are restricted. The minimal UI does not create those advanced constructs.
- Unknown package roles disable edited serialization. Raster resources are retained; resource-bearing MSCX conversion is refused. The SVG preview deliberately strips image/external-link/active elements. An embedded score image may therefore be omitted from the preview even though its bytes remain preserved in the native package. Original download remains available.
- Export compares the projected musical graph, score styles and linked excerpt inventories. This is a strong corruption guard, not an assertion that every possible MuseScore extension or undocumented XML construct has been exhaustively certified. A broader EF01–EF18 corpus, unusual instrument changes, rich-text variants and custom resource fidelity remain ongoing compatibility work. Do not advertise complete desktop MuseScore compatibility.
- The viewport renders one page at a time with previous/next navigation and zoom, rather than retaining a scrolling stack of every SVG. This bounds browser DOM/image memory. All native pages remain accessible. IDs and geometry are renewed after mutations; stale overlays/hit choices are cleared.
- Recovery is disabled by default. IndexedDB stores checkpoint bytes as ArrayBuffers for WebKit compatibility and reads older Blob records too. External repository methods return Blobs. At most three checkpoints and 100 MiB are retained; another tab's owned entry is never silently replaced or evicted. Recovery failure leaves editing/download available.
- History retains at most 100 native transactions. Native allocation growth beyond the post-open baseline prunes older applied transactions at 56 MiB and rolls back a proposed edit beyond 64 MiB. This conservatively counts graph/layout allocation too. Each WASM worker has a 512 MiB memory ceiling; export validation temporarily uses a second worker. Low-memory mobile hardware and maximum-size scores need further profiling.
- Automated WebKit is tested on Windows; a physical Safari/macOS/iOS device and exhaustive assistive-technology/manual accessibility certification have **not** been run. Keyboard event selection, semantic controls and focus indicators are implemented and exercised. Linux browser tests run in deployment CI; native engine builds currently use the documented Windows path.
- Playback, arbitrary notation insertion, score creation from scratch, full desktop engraving controls and MuseScore 3 remain outside this minimal release.

These limitations do not leave the landing screen disabled: ordinary supported scores can open, edit and download using the real native engine. Future changes must retain conservative protections and expand the authored regression corpus before lifting a restriction.
