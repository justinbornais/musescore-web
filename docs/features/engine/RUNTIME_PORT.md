# Compile and qualify the Windows-built engine runtime

Prerequisites: [FINISHING_PLAN](FINISHING_PLAN.md), [WINDOWS_SETUP](WINDOWS_SETUP.md), [BUILD](BUILD.md). These tasks expand EB01/EB02. The pinned native target has compiled locally and the Node load/layout/render/export/reopen smoke passed on the supplied score. This checkpoint does not include real browser-worker qualification. RT01 has local evidence; RT02–RT05 remain open. Commands and remaining tests below are not passed unless called out explicitly.

## RT01 — Compile the actual native target and inventory outputs

- **Objective:** Replace configure-only evidence with actual engine binaries.
- **Dependencies:** Installed Windows setup; existing I01 foundation. Finish APP01 before project protocol dispatch is added; it does not prevent this compiler check.
- **References:** BUILD configure/artifact contract; WINDOWS_SETUP; upstream `web/CMakeLists.txt`, `buildscripts/cmake/EmbedFiles.cmake`.
- **Affected components:** Existing `engine/build/configure-windows.ps1`; new `engine/build/build-windows.ps1`; ignored `engine/.build`; future `engine/reports/native-symbols.md`.
- **Implementation instructions:**
  1. Verify source SHA/submodules, tool versions and offscreen plugin provenance using existing drivers. Keep the current configured baseline separate from subsequent patched builds.
  2. Run from the repository in PowerShell, checking each exit code:

     ```powershell
     . .\engine\build\windows-env.ps1
     & .\engine\build\verify-windows.ps1
     if ($LASTEXITCODE -ne 0) { throw 'Toolchain verification failed' }
     & .\engine\build\configure-windows.ps1
     if ($LASTEXITCODE -ne 0) { throw 'Configure failed' }
     cmake --build engine/.build/native-configure --target webmscore --parallel 4
     if ($LASTEXITCODE -ne 0) { throw 'Engine compile/link failed' }
     ```

  3. The existing directory is configured as Release. Start with four jobs to bound memory; lower to two/one on observed pressure. Do not assume a high CPU count permits equally high parallel compilation.
  4. `engine/build/build-windows.ps1` now wraps configuration/build, captures the complete log and validates the three emitted runtime files. Its current checks do not yet compare every tool/patch identity against a signed manifest; retain that as a reproducibility follow-up. Do not invoke upstream's Makefile or `npm run build`, whose scripts assume Unix shell tools and perform unpinned installs. Never report a copy/bundle success after compilation failed.
  5. Diagnose the first compiler/linker failure before making a portability patch. Record file, command, target, error and smallest source change. Do not disable audio or native modules merely to shorten the initial proof; the baseline still initializes some of these services.
  6. Inventory every emitted runtime file. Source currently sets `.lib.js` executable suffix, ES module output, a modularized factory and EMBED_PRELOADS=OFF; confirm actual loader/WASM/data filenames and dependencies from output, rather than hardcoding this prediction. Exclude symbol maps from production assets unless deliberately needed.
  7. `engine/upstream.lock.json` now records the observed wrapper signatures and local artifact hashes. This ledger is not a project command API: the pinned wrapper exposes no editing/history/hit-test methods. Keep public wrappers separate from internal native methods in the next bridge-specific ledger.
- **Testing requirements:** Actual target compile/link exits zero; missing compiler/configure failure propagates; no stale artifact reuse after a failed build; loaded asset inventory agrees with emitted files. Generated files remain ignored.
- **Acceptance criteria:** **Met locally** for a Windows Release compile: loader, WASM and preload data exist from the pinned source/toolchain, the real-score Node smoke passed, and no custom edit code is represented as upstream functionality. Browser deployment/reproduction qualification remains pending.

## RT02 — Prove and repair Qt worker lifecycle

- **Objective:** Run a genuine Qt application/event dispatcher in a browser module worker without DOM emulation.
- **Dependencies:** RT01; existing offscreen plugin. The small probe may be developed before full linking finishes.
- **References:** WINDOWS_SETUP runtime issue; BRIDGE lifecycle; installed Qt `src/corelib/platform/wasm/qwasmsuspendresumecontrol.cpp` and `src/corelib/kernel/qeventdispatcher_wasm.cpp`; upstream `web/main.cpp::_init`.
- **Affected components:** New `engine/probes/qt-worker/`; `engine/patches/qt/`; versioned Qt rebuild driver; separate ignored patched Qt prefix; runtime tests.
- **Implementation instructions:**
  1. Reproduce the existing QCoreApplication destructor failure using a dedicated probe. The production setup smoke omits that object and is insufficient. Record initial failing output before applying the fix.
  2. Build the probe with QGuiApplication, the installed static offscreen plugin and a tiny exported initialize/pump/dispose API. Instantiate it in a real module Worker. The host page sends messages and receives structured status; it never passes DOM objects. Report `typeof window`, `typeof document`, worker identity and timer callbacks as boolean/count diagnostics without score data.
  3. Test a scheduled QTimer callback, a cancelled timer, application destruction with a timer pending, delayed callback after cancellation, repeated worker startup/termination and runtime errors. Merely constructing QGuiApplication and leaking it does not prove disposal safety.
  4. Observed source issue: both `QWasmTimer::setTimeout` and `clearTimeout` call `val::global("window")`. In browser dedicated workers, timers are available on the actual global object. Proposed minimal source change is to call `val::global()` for both operations, preserving receiver binding and numeric browser timer behavior. Source-review all reached event-dispatch/clipboard/font integration paths for other DOM assumptions; do not blindly replace all occurrences of `window` or `document`.
  5. This is a **QtCore library source change**, not an offscreen-plugin-only change. Editing the installed `.cpp` file or rebuilding only qoffscreen cannot update the already compiled QtCore archive. Do not patch generated/minified WASM or inject fake `window`/`document` globals.
  6. Create a versioned patch against the exact Qt 6.10.2 source and verify expected matches/checksum. Rebuild the affected Qt libraries in a separate source/build/install prefix with matching Emscripten, threading, exceptions, private-header configuration, bundled dependencies and ABI. Inspect the prebuilt kit's configuration first and record the reproduced options. Rebuild dependent modules if a feature/ABI mismatch is detected, rather than mixing incompatible Qt archives.
  7. Implement `engine/build/rebuild-qt-worker-windows.ps1` only after a real configure/build experiment establishes the exact working flags. Its stages must be verify inputs → copy/patch generated source → configure → compile/install → rebuild offscreen → rerun probes. Source, build and install directories must be distinct and under verified generated/tool directories. Store the successful recipe and logs; do not invent a supposedly proven rebuild command here.
  8. If the Qt configure path requests a missing host compiler/helper, identify the failing check and the smallest native Windows package required. The installed engine toolchain already works; do not silently introduce Docker/WSL or full IDE installations.
  9. Repeat the probe and engine initialization with the rebuilt Qt kit. Derive a new build identity and update environment selection explicitly; preserve the original kit for comparison. Node's timer handles are objects, unlike browser timer IDs: do not claim Node application-timer support from this browser-specific correction. The existing Node XML/SVG compiler smoke is a separate check.
- **Testing requirements:** Probe fails before/fixes after the patch on Chromium, Firefox and WebKit workers; timer fire/cancel/teardown semantics match expected counts; no DOM shim, callback into freed state, unhandled rejection or unexpected network. Qt/runtime traps terminate the worker.
- **Acceptance criteria:** Versioned source patch plus an exercised rebuild recipe and real worker lifecycle evidence exist. If source inspection/runtime tests establish a different valid fix, document its reasoning and regression coverage before replacing this proposal. A mock worker cannot satisfy RT02.

## RT03 — Add a same-origin loader and isolated browser harness

- **Objective:** Load the actual baseline engine using a browser-compatible module path.
- **Dependencies:** RT01 and RT02 for a reliable initialized runtime.
- **References:** BUILD artifact contract; upstream `web-public/src/helper.js`, `index.js`, `rollup.config.js`; BRIDGE ABI.
- **Affected components:** New `engine/harness/` host/worker; `src/engine/ArtifactManifest.ts`, `WasmModuleLoader.ts`; local staged assets; harness browser test configuration.
- **Implementation instructions:**
  1. Inventory factory options and preRun/runtime-ready initialization from emitted glue and upstream helper. Resolve runtime-ready only after preloads, Qt/offscreen initialization and font loading complete, not when HTTP download finishes. Register handlers before invoking the factory so a synchronous failure cannot be missed.
  2. Use one project module worker and one module factory instance; import the generated ES factory directly behind a loader boundary. Do not import the upstream worker-helper (nested worker) or CDN bundle. `rollup.config.js` includes CDN URLs, import-meta rewrites and legacy Webpack paths that do not meet this application's hosting contract.
  3. Give the loader an explicit same-origin immutable artifact base. `locateFile` resolves only manifest-allowlisted relative paths below that base. Reject absolute URLs, traversal and unexpected asset names. Keep main/worker execution independent of `document.baseURI`, current page route and development server fallbacks.
  4. Stage emitted assets by copying from verified build output; never edit generated glue in place. If conversion of loader extension is required for ESM tooling, implement a deterministic packaging step and hash the final file. Retain actual payload names referenced by the factory, or transform and test all references together.
  5. Use the pinned upstream's low-level initialize/read/save wrappers only inside the trusted harness until NE01 exists. Record which functions are native C exports versus higher-level JS wrappers. Harness pointers stay private and are never returned to UI/test pages as editable IDs.
  6. Mute native content-bearing logs at the adapter. Retain sanitized stage/error classifications for diagnostics. Stop initialization on missing fonts, invalid manifest/protocol, missing exports or failed preload.
  7. Serve the harness through a local static origin; no file:// execution and no production public file picker. Add a test-only way for browser automation to provide tiny authored fixture bytes. Keep harness out of the deployed application bundle.
- **Testing requirements:** Actual module Worker initializes; wrong manifest/hash/export, missing/corrupt WASM/data/font, failed factory, timeout and worker termination yield bounded failures; no CDN requests or dependence on page DOM.
- **Acceptance criteria:** Same-origin real artifacts initialize in supported browser engines; errors can be reproduced and classified; application Open remains disabled until later release gates.

## RT04 — Demonstrate native read, layout, SVG and save

- **Objective:** Establish baseline services before implementing editing.
- **Dependencies:** RT03.
- **References:** ENGINE feasibility list; INTEGRATION; TESTING EF01/EF03/EF14/EF15; upstream `_load`, `_saveSvg`, `_saveMsc`, WasmRes.
- **Affected components:** Harness native-service adapter/tests; initial independent fixture inventories; native symbol ledger; compatibility evidence report.
- **Implementation instructions:**
  1. Create tiny authored basic exercises with expected master staff/measure/event inventories. Open MSCX and MSCZ separately, always master score (`excerptId = -1` in the inspected wrapper). Never use a downloaded song as a test fixture.
  2. Read source schema and native runtime version; identify actual writer schema by inspecting an exported file. Treat native maximum reader version as a ceiling, not a certified input matrix. Keep production certified schemas empty until qualification.
  3. Complete native layout, obtain every page's dimensions, render SVG and inspect Leland availability. Confirm assets from `EmbedFiles.cmake` reach the virtual paths expected by `_init/loadFonts`, including styles, chord definitions, instruments and font metadata. A CSS webfont is not the native font database.
  4. Save master native MSCZ and native uncompressed MSCX, reopen both in another disposable native module and desktop MuseScore, and independently compare expected semantics. MSCX requiring external resources is not yet a safe standalone output; NE08 owns packaging restrictions.
  5. Trace `QTemporaryFile` removal in `_load`: confirm image/resource data needed after loading stay owned/accessible. If missing later, retain project-owned virtual resources for session lifetime and test reopen/export; do not preserve an arbitrary user-supplied filesystem path.
  6. Check graph/history before and after serialization. `_saveMsc` includes part metadata operations and a compressed-to-XML extraction path; use master only and prove purity rather than assuming the native writer is side-effect-free.
  7. Measure first load/layout/save and repeated open/close memory. A worker's forced termination frees its module; separately test orderly document close and cancellation during candidate load.
- **Testing requirements:** Real browser and desktop reopen, exact fixture inventory agreement, visible pages/fonts, protected style/resource fixture, save failure purity, repeated disposal and missing-resource failures.
- **Acceptance criteria:** Reader/layout/SVG/native-save paths work for identified fixture schemas with evidence. This satisfies the baseline prerequisite of native editing, not the final editor feasibility sign-off.

## RT05 — Freeze build patches, manifests and debug/release reproduction

- **Objective:** Make every subsequently tested engine attributable and reproducible.
- **Dependencies:** RT04; update after each native patch.
- **References:** BUILD complete manifest; architecture A10; TESTING release evidence; NE01 ABI.
- **Affected components:** `engine/patches/series`, Qt patch series, lock extensions, build/package drivers, artifact manifest/schema, matching source/notices output, future engine CI.
- **Implementation instructions:**
  1. Record recursive submodule pins, transitive source downloads, font licenses/hashes, Qt patch inputs and source hashes, compiler/Qt kit identity and applied patch order. CMake currently downloads some dependencies from mutable source URLs: replace with verified immutable inputs/checksums before release; a successful cached configure is not reproducibility evidence.
  2. Apply only checked patches to the exact source. Never build from a developer's unrelated dirty checkout or accept a patch fuzzy-match silently. Keep upstream fixes, Qt worker changes and project bridge integration separate in the patch ledger.
  3. Create independent debug/release directories. Inspect `web/CMakeLists.txt`: it unconditionally defines NDEBUG/QT_NO_DEBUG and uses `-g4`/legacy Emscripten settings. Prove their behavior under 4.0.7 and fix configuration-specific assertion/debug flags in a recorded patch. Do not claim native assertions are active from the word Debug alone. Preserve functional feature flags between debug and release.
  4. Apply BUILD's explicit memory/thread/export requirements; verify final command lines contain the intended initial/max memory and only required runtime exports. Memory settings are tested ceilings, not measured process usage. No pthread/SharedArrayBuffer deployment requirement.
  5. Package the full loader/WASM/data/font inventory with hashes and source/license material into an immutable buildId directory. Publish no private fixtures or local logs containing score data. Do not turn artifact existence into `supportedSchemas` automatically.
  6. Implement a manifest validator and a packaging verification command. Check assets, byte counts/hashes, safe paths, ABI/protocol, font availability and corresponding source/notices. CI must consume verified assets explicitly; existing Pages/check workflows compile only the React shell and do not produce WASM.
  7. After native feature completion, reproduce from a clean build workspace and run the same corpus on both configurations. Explain output nondeterminism before claiming byte reproduction. Linux release reproduction remains a separate task; native Windows development does not require Docker/WSL.
- **Testing requirements:** Wrong source/tool/patch/hash and missing asset fail; empty-workspace rebuild; debug assertions demonstrated; debug/release semantic equivalence and same-origin packaged load.
- **Acceptance criteria:** Build identities cover all inputs and actual runtime assets; matching source/notices can be obtained; a changed engine cannot silently reuse an old manifest or browser cache.

Qt rebuild guidance: [Qt 6.10 WebAssembly](https://doc.qt.io/qt-6.10/wasm.html), [configure workflow](https://doc.qt.io/qt-6.10/configure-options.html). Those sources establish the cross-build workflow; the project's exact patched-library recipe remains an RT02 deliverable.
