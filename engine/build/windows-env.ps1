param([string]$ToolsRoot = 'C:\DevTools\musescore-web')

$ErrorActionPreference = 'Stop'
$ToolsRoot = [IO.Path]::GetFullPath($ToolsRoot)
$qtVersionRoot = Join-Path $ToolsRoot 'Qt\6.10.2'
$activation = Join-Path $ToolsRoot 'emsdk\emsdk_env.ps1'
if (-not (Test-Path -LiteralPath $activation)) { throw "Missing SDK: $activation" }
$env:EMSDK_QUIET = '1'
& $activation
if ($LASTEXITCODE -ne 0) { throw 'Emscripten environment activation failed.' }
$env:QT_HOST_PATH = Join-Path $qtVersionRoot 'msvc2022_64'
$env:CMAKE_PREFIX_PATH = Join-Path $qtVersionRoot 'wasm_singlethread'
$env:CMAKE_TOOLCHAIN_FILE = Join-Path $env:CMAKE_PREFIX_PATH 'lib\cmake\Qt6\qt.toolchain.cmake'
if (-not (Test-Path -LiteralPath $env:CMAKE_TOOLCHAIN_FILE)) { throw 'Qt WASM kit is missing.' }
if (-not (Test-Path -LiteralPath (Join-Path $env:QT_HOST_PATH 'bin\moc.exe'))) { throw 'Qt Windows host kit is missing.' }
# These changes affect this PowerShell process only. EMSDK_NODE selects the SDK's
# bundled Node for compiler helpers; the application's existing Node stays on PATH.
$env:PATH = (Join-Path $env:QT_HOST_PATH 'bin') + [IO.Path]::PathSeparator + $env:PATH
Write-Host "Activated Emscripten 4.0.7 and Qt 6.10.2 from $ToolsRoot"
