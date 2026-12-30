param([string]$ToolsRoot = 'C:\DevTools\musescore-web')
$ErrorActionPreference = 'Stop'
function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}
. (Join-Path $PSScriptRoot 'windows-env.ps1') -ToolsRoot $ToolsRoot
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$build = Join-Path $projectRoot 'engine\.build\toolchain-smoke'
Invoke-Checked 'emcc' @('--version')
Invoke-Checked (Join-Path $env:QT_HOST_PATH 'bin\moc.exe') @('--version')
Invoke-Checked (Join-Path $env:QT_HOST_PATH 'bin\rcc.exe') @('--version')
Invoke-Checked 'cmake' @('-S', (Join-Path $PSScriptRoot 'smoke'), '-B', $build, '-G', 'Ninja', '-DCMAKE_BUILD_TYPE=Release', "-DCMAKE_TOOLCHAIN_FILE=$env:CMAKE_TOOLCHAIN_FILE", "-DQT_HOST_PATH=$env:QT_HOST_PATH")
Invoke-Checked 'cmake' @('--build', $build)
Invoke-Checked 'node' @((Join-Path $build 'toolchain-smoke.js'))
foreach ($file in @('plugins\platforms\libqoffscreen.a', 'plugins\platforms\objects-Release\QOffscreenIntegrationPlugin_init\QOffscreenIntegrationPlugin_init.cpp.o', 'lib\cmake\Qt6Gui\Qt6QOffscreenIntegrationPluginConfig.cmake')) {
    if (-not (Test-Path -LiteralPath (Join-Path $env:CMAKE_PREFIX_PATH $file))) { throw "Missing offscreen plugin file: $file" }
}
if (@(Get-ChildItem -LiteralPath (Join-Path $env:CMAKE_PREFIX_PATH 'lib\cmake\Qt6Gui') -Filter 'Qt6QWasmIntegration*.cmake').Count -ne 0) { throw 'DOM-dependent Qt platform plugin is still enabled.' }
Write-Host 'Compiler, Qt XML/SVG WASM execution, Windows Qt tools and offscreen installation checks passed.'
Write-Host 'This does not certify the MuseScore engine or browser-worker event dispatch.'
