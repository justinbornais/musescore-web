param([string]$ToolsRoot = 'C:\DevTools\musescore-web')

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}
$ToolsRoot = [IO.Path]::GetFullPath($ToolsRoot)
New-Item -ItemType Directory -Force -Path $ToolsRoot | Out-Null
$python = Join-Path $ToolsRoot 'python\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    Invoke-Checked 'python' @('-m', 'venv', (Join-Path $ToolsRoot 'python'))
}
Invoke-Checked $python @('-m', 'pip', 'install', 'aqtinstall==3.3.0')
$sdk = Join-Path $ToolsRoot 'emsdk'
$sdkCommit = 'edd18ad591c79d6dd4ab74a718caca49d21d8fa2'
if (-not (Test-Path -LiteralPath (Join-Path $sdk '.git'))) {
    Invoke-Checked 'git' @('clone', '--no-checkout', 'https://github.com/emscripten-core/emsdk.git', $sdk)
    Invoke-Checked 'git' @('-C', $sdk, 'checkout', '--detach', $sdkCommit)
}
$actualCommit = & git -C $sdk rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $actualCommit -ne $sdkCommit) { throw 'Unexpected emsdk revision; use a separate tools directory.' }
Invoke-Checked (Join-Path $sdk 'emsdk.bat') @('install', '4.0.7')
Invoke-Checked (Join-Path $sdk 'emsdk.bat') @('activate', '4.0.7')
$qt = Join-Path $ToolsRoot 'Qt'
function Test-QtKit {
    param([string]$Architecture)
    $kit = Join-Path $qt "6.10.2\$Architecture"
    foreach ($module in @('Core', 'Qml', 'Svg', 'Core5Compat')) {
        if (-not (Test-Path -LiteralPath (Join-Path $kit "lib\cmake\Qt6$module\Qt6${module}Config.cmake"))) { return $false }
    }
    return $true
}
# aqt verifies the Qt repository's archive checksums during download.
if (-not (Test-QtKit 'msvc2022_64')) {
    Invoke-Checked $python @('-m', 'aqt', 'install-qt', 'windows', 'desktop', '6.10.2', 'win64_msvc2022_64', '--outputdir', $qt, '--archives', 'qtbase', 'qtdeclarative', 'qtsvg', '--modules', 'qt5compat')
}
if (-not (Test-QtKit 'wasm_singlethread')) {
    Invoke-Checked $python @('-m', 'aqt', 'install-qt', 'all_os', 'wasm', '6.10.2', 'wasm_singlethread', '--outputdir', $qt, '--archives', 'qtbase', 'qtdeclarative', 'qtsvg', '--modules', 'qt5compat')
}
if (-not (Test-Path -LiteralPath (Join-Path $qt '6.10.2\Src\qtbase\src\plugins\platforms\offscreen\qoffscreenintegration.cpp'))) {
    Invoke-Checked $python @('-m', 'aqt', 'install-src', 'windows', 'desktop', '6.10.2', '--outputdir', $qt, '--archives', 'qtbase')
}
. (Join-Path $PSScriptRoot 'windows-env.ps1') -ToolsRoot $ToolsRoot
Invoke-Checked 'emcc' @('--version')
Invoke-Checked (Join-Path $env:QT_HOST_PATH 'bin\moc.exe') @('--version')
