# Reproducible native engine build

Prerequisites: [packet overview](README.md), project [ENGINE](../ENGINE.md), [candidate lock](../../../engine/upstream.lock.json). A complete local Windows native build and Node score render/export/reopen diagnostic now pass at `24dc51a`. Reproducible release packaging, real browser workers and editing are still unqualified; this specification describes those remaining obligations. See [RELEASE_COMPLETION RC11–RC12](../../RELEASE_COMPLETION.md) for fresh-runner artifact acquisition and publishing integration.

Current implementation runbook: [RUNTIME_PORT](RUNTIME_PORT.md). RT01 gives the actual next compiler command, RT02 owns the QtCore timer/library rebuild proof, and RT03–RT05 own module-worker loading, native baseline service tests and reproducible packaging. [FINISHING_PLAN](FINISHING_PLAN.md) connects these tasks to the native/editor work.

## Observed build facts

`web/CMakeLists.txt` selects C++17 and CMake >=3.22, sets `MUSE_THREADS_SUPPORT OFF`, `MUSE_CONFIGURATION_IS_WEB ON`, `MUSE_WEB_LIB ON`, and enables actions/draw/audio while disabling network, extensions and UI/QML modules. Some project/notation facilities are wired despite ordinary module options being off; do not infer absence of editing classes from those flags. Its current target excludes the regular unit-test harness. `web/Makefile` sets Qt host/target paths, configures Ninja release/debug output and copies generated files into `web-public`. It uses semicolon-separated shell steps: a later successful move must not conceal an earlier configure/build failure.

The README requests Emscripten 4.0.7 and Qt 6.10.2 host `gcc_64` plus target `wasm_singlethread`, including qtbase/qtdeclarative/qtsvg and qt5compat. A patched offscreen QPA plugin under `buildscripts/qt` avoids DOM-dependent Qt initialization. Host Qt must match target Qt. Rebuilding that plugin is necessary if Qt/emsdk changes. Compatibility of this entire combination is an E01 result to establish, not assume.

## Required project files

| Path (future unless already present)  | Contents                                                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `engine/upstream.lock.json`           | Existing candidate lock, later extended with verified dependency/submodule/toolchain pins       |
| `engine/build/Dockerfile`             | Linux build environment pinned to image digest; download URLs and checksums; no secrets         |
| `engine/build/build.sh`               | Fail-fast sequential source verification, patch, configure, build, JS bundle and package stages |
| `engine/patches/series`               | Ordered patch filenames and expected parent/source revision                                     |
| `engine/bridge/`                      | Project-owned C++ headers/sources copied into target build by reproducible patch                |
| `engine/build/manifest.schema.json`   | Validated release manifest schema                                                               |
| `public/engine/<buildId>/`            | Only audited runtime assets and asset manifest, never source checkout                           |
| `engine/.upstream/`, `engine/.build/` | Ignored local build inputs/output                                                               |

The original Linux x86_64 CI build remains a release reproducibility target. The owner approved native Windows development to avoid Docker/WSL; use [WINDOWS_SETUP](WINDOWS_SETUP.md), PowerShell drivers, the matching Windows Qt host kit and the same single-thread WASM target. Record build-host differences explicitly. No Dockerfile is required for the approved Windows setup. Do not install WSL/Docker as an incidental application dependency. A build service/runner is not a runtime backend. Never commit full upstream source, toolchain installations or private scores.

## Ordered source preparation

Future build driver must implement these stages in order and fail nonzero immediately on any error:

```sh
# Candidate source preparation inside the ignored build workspace.
git init upstream
git -C upstream remote add origin https://github.com/partitioncloud/webmscore.git
git -C upstream fetch --depth 1 origin 4ced072818bb74f4b3d4e5a8bc28df88d1d67172
git -C upstream checkout --detach FETCH_HEAD
git -C upstream submodule update --init --recursive
```

Verify HEAD and every submodule revision against the generated lock before accepting cached outputs. A sparse checkout used for inspection is not a compile tree. Record all applied patch checksums. Run `git apply --check` per patch before mutation and abort on mismatch; no three-way guessing in reproducible builds. Copy bridge source into a deterministic path and include it with target_sources or the target's explicit source list.

Install toolchain and Qt from pinned sources with recorded checksums. Prepare host and target Qt and offscreen plugin exactly as the pinned upstream build requires. Record compiler versions from executable output, not image tags alone. Use task-specific paths; do not override HOME. Keep source preparation separate from destructive build cleaning. Clean only a verified generated child of `engine/.build`.

## Configure/build requirements

1. Activate pinned emsdk. Verify `emcc`, CMake, Ninja, Node used by bundling and both Qt kit paths.
2. Configure `web/` in a new out-of-tree debug build with the target Qt toolchain and matching `QT_HOST_PATH`. Use upstream Makefile/CMake options as the initial baseline, but invoke configure and build as separately checked steps.
3. Build unmodified candidate first. Save logs and exact options in a manifest; do not introduce the bridge while debugging initial toolchain failure.
4. Run browser worker read/render/save smoke. If offscreen Qt requires `window`/`document`, fix the QPA setup; never emulate a fake DOM inside the native engine.
5. Apply bridge patches; add its exports; rebuild debug with useful symbol/assertion information. Run bridge smoke and memory tests.
6. Build release from a clean tree with identical functional flags. Run the same corpus and compare debug/release semantic output.
7. Run upstream JS bundling from the pinned lockfile, recording Node/npm used. Avoid `npm install <tool> --no-save` that silently changes tools: patch that build step to use pinned build dependencies. Check every generated loader's runtime asset URLs.

Single thread is mandatory for the baseline static Pages host. No SharedArrayBuffer/pthreads dependency or COOP/COEP requirement. Retain the existing audio-enabled baseline until read/edit tests pass; then remove optional audio only in a separate verified patch. Do not accidentally remove initialization services still needed for engraving. No soundfont download is part of score editing.

Memory growth is enabled by the inspected target. Set and record an explicit compatible maximum WASM memory in the new build configuration, initially 512 MiB as a ceiling to test, not a claim of sufficient capacity or total process usage. Total engine+JS+images must meet the separate ENGINE budget. Record initial memory/stack and test OOM behavior. A trap terminates the worker; never continue with a corrupted heap. Enable only runtime exports actually used by the adapter and malloc/free; project exports are KEEPALIVE or explicitly exported and verified in the resulting module.

## Artifact contract

Do not guess that the output consists only of `.wasm` and one JS file. Inventory actual generated JS/MJS/CJS, `.wasm`, preload `.data`/memory files and fonts. Runtime package contains only browser loader, WASM and required resources, with the loader configured to resolve sibling assets using an explicit artifact base URL. Exclude CJS/Node shims from browser entry. No `require('fs')` or runtime CDN access in worker code.

Manifest required fields:

```text
manifestVersion: 1
buildId: immutable source+patch+toolchain identity
source: { repository, commit, tag, submodules: [{path,commit}] }
patches: [{name,sha256}]
toolchain: {buildHost, imageDigest:null|string, emscripten,qtHost,qtTarget,cmake,ninja,node,npm}
build: {configuration,threads:false,flags,initialMemory,maxMemory,stackSize}
bridge: {abiVersion:1,protocolVersion:1,requiredExports:[...]}
compatibility: {readerSchemas:[],writerSchema,certifiedFixtureSet}
assets: [{relativePath,bytes,sha256,mime,licenseId}]
fonts: [{family,version,relativePath,sha256,licenseId,coverage}]
sources: {matchingSourceArchive,buildInstructions,notices}
```

Unknown writer schema blocks edited export; unknown schemas are never auto-advertised. Runtime checks manifest/protocol/build compatibility before initialization. Validate asset paths as relative within that build directory, never arbitrary URLs. Compile-time embedding or a release verification step checks asset hashes; do not confuse HTTPS delivery with source provenance. Serve assets from same origin using `new URL(..., import.meta.url)`/explicit base resolution verified against production layout.

`buildHost` records the native OS/architecture and runner/tool installation identity. `imageDigest` is null for the approved native Windows build and populated only for an actually used container image. This field does not require installing Docker or WSL. Pin installed tool/archive checksums and build flags for native hosts.

Ship GPL source and build material corresponding to actual binaries, Qt/transitive notices, and individual font licenses. Fonts must be loaded into native font database before first layout. Leland is the default/fallback preference; source styles remain unchanged. No license approval or font coverage is implied by the candidate lock.

## Build acceptance and recovery

Require a fresh clean build in CI and a second rebuild with equivalent semantic behavior and matching input provenance; compare artifact hashes, explain nondeterminism before claiming byte-reproducible output. Browser smoke must use the built release and same-origin deployment path, not upstream CDN assets. Test hashed asset cache refresh and a deliberately missing/corrupt `.wasm`/preload file. Failed load yields ENGINE_UNAVAILABLE and retry, not permanent disabled placeholder without explanation.

Failure report must name stage, pinned inputs, exit code, bounded diagnostic logs and minimum reproduction. Never upload score content with logs. Only change a toolchain pin after reviewing/recording the reason and rerunning all required tests. Until this passes, `artifact:null` and empty certified schemas remain truthful in upstream.lock.
