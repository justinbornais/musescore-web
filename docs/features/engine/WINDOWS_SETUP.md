# Native Windows build tools

The owner authorized a native Windows setup without Docker or WSL. This is an approved build-host alternative to the original Linux-first plan. The browser-only runtime architecture and native engine feasibility gates remain unchanged.

## Installed configuration

Default tools root: `C:\DevTools\musescore-web`. No administrator installation, permanent PATH change, Qt Creator, Visual Studio installation, Docker or WSL was needed.

| Component              | Installed version / location relative to tools root           |
| ---------------------- | ------------------------------------------------------------- |
| emsdk checkout         | `emsdk`, commit `edd18ad591c79d6dd4ab74a718caca49d21d8fa2`    |
| Emscripten             | 4.0.7, SDK release `ef4e9cedeac3332e4738087567552063f4f250d3` |
| Qt WASM                | `Qt\6.10.2\wasm_singlethread`                                 |
| Windows Qt host tools  | `Qt\6.10.2\msvc2022_64`                                       |
| Selected Qt components | qtbase, qtdeclarative, qtsvg, qt5compat, in both kits         |
| Qt source              | `Qt\6.10.2\Src\qtbase`                                        |
| Installer              | aqtinstall 3.3.0 in isolated `python` virtual environment     |
| Existing build tools   | CMake 4.3.0-rc1, Ninja 1.13.2, system Git/Node/Python         |

The SDK also downloads its own Node 24.19.0 and Python 3.13.3 for compiler helpers. `EMSDK_NODE` and `EMSDK_PYTHON` select these; the existing application Node remains on PATH. The installation's Python dependency snapshot is `python-requirements.txt` in the tools root. This is setup evidence, not a certified engine artifact manifest.

## Use the environment

From the repository in PowerShell:

```powershell
. .\engine\build\windows-env.ps1
```

Dot sourcing activates Emscripten and sets QT_HOST_PATH, CMAKE_PREFIX_PATH and CMAKE_TOOLCHAIN_FILE for the current terminal. Open a new terminal to use the normal environment again. Custom installations pass `-ToolsRoot 'D:\Tools\musescore-web'` consistently to the scripts.

## Repeat installation and verification

Run these scripts in order on a fresh Windows machine with Git, Python, CMake, Ninja and Node available:

```powershell
& .\engine\build\setup-windows.ps1
& .\engine\build\prepare-source-windows.ps1
& .\engine\build\build-offscreen-windows.ps1
& .\engine\build\verify-windows.ps1
& .\engine\build\configure-windows.ps1
```

Setup uses the pinned emsdk checkout and aqt version. It skips Qt kits with the required module configurations already present, preserving the installed offscreen changes. It rejects a mismatched existing emsdk revision. Qt archive downloads are checked by aqt against the repository checksums. Source preparation verifies the native candidate SHA, rejects sparse checkouts and verifies recursive submodule status. It uses the repository's ignored `engine/.upstream` directory, not the old temporary inspection checkout.

Offscreen preparation copies Qt sources into ignored `engine/.build/offscreen/src`, checks each upstream-derived replacement matches exactly once and builds with the Windows host tools and Emscripten target compiler. The script copies the locally built archive and initialization object into the dedicated WASM kit, along with the pinned upstream CMake import definitions. It moves the standard DOM platform plugin's CMake files to `wasm_singlethread/.musescore-web-backup/Qt6Gui`; it does not remove the original plugin binary. Use this kit only for this project. Restoring its default DOM plugin requires moving those saved CMake files back before building conventional Qt web applications.

Verification configures and compiles a small Qt-linked WASM executable and runs it using Node. It parses a literal XML probe and checks the expected element, then renders a simple red SVG rectangle into a QImage and checks the center pixel. It links the Core, Gui, Svg and Core5Compat modules and explicitly loads the private dependency targets required by the offscreen import. It also runs the Windows moc/rcc tools and verifies offscreen installation files and exclusion of the default DOM plugin. Success means the compiler, linker, Qt libraries and host tools work together. It does not prove score rendering, worker initialization or edits.

The full candidate engine has also passed CMake configure/generate on this Windows setup with EMBED_PRELOADS=OFF. The repeatable driver is `configure-windows.ps1`; the generated Ninja build is ignored under `engine/.build/native-configure`. The first configure downloads upstream third-party sources and runs many compiler feature checks, so it takes several minutes. The original configure log is retained locally at `engine/.build/native-configure.log`. Full engine compilation has not yet run. The source's existing dependency downloads still need immutable provenance auditing before release.

## Remaining runtime issue discovered during setup

A preliminary smoke using QCoreApplication reached main and parsed XML but failed during application destruction: Qt's `QWasmTimer::clearTimeout` calls `emscripten::val::global("window").call("clearTimeout", ...)`. The installed Qt source confirms the window dependency in `src/corelib/platform/wasm/qwasmsuspendresumecontrol.cpp` (also used by setTimeout). The checked-in smoke deliberately tests Qt XML without starting a Qt application/event dispatcher. The failure is not presented as a passed worker-runtime test.

E01/EB02 must inspect the engine's initialization and Qt platform integration, then establish an appropriate worker-global timer implementation and real worker initialization/teardown tests. Do not fabricate a DOM or claim that the offscreen platform plugin alone resolves every Qt worker dependency. A Qt source/library patch may be necessary and must enter the versioned patch/build provenance. Full engine compilation and browser read/render/save proof remain separate work under [BUILD](BUILD.md) and [TASKS](TASKS.md).

References: [Qt 6.10 WebAssembly requirements](https://doc.qt.io/qt-6.10/wasm.html), [Emscripten Windows installation](https://emscripten.org/docs/getting_started/downloads.html), [aqt commands](https://aqtinstall.readthedocs.io/en/latest/cli.html).
