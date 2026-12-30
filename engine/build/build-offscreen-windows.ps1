param([string]$ToolsRoot = 'C:\DevTools\musescore-web')
$ErrorActionPreference = 'Stop'
function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}
. (Join-Path $PSScriptRoot 'windows-env.ps1') -ToolsRoot $ToolsRoot
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$work = Join-Path $projectRoot 'engine\.build\offscreen'
$source = Join-Path $work 'src'
$build = Join-Path $work 'build'
$qtRoot = Join-Path $ToolsRoot 'Qt\6.10.2'
Invoke-Checked (Join-Path $ToolsRoot 'python\Scripts\python.exe') @((Join-Path $PSScriptRoot 'prepare-offscreen.py'), $qtRoot, $source)
Invoke-Checked 'cmake' @('-S', (Join-Path $PSScriptRoot 'offscreen'), '-B', $build, '-G', 'Ninja', '-DCMAKE_BUILD_TYPE=Release', "-DCMAKE_TOOLCHAIN_FILE=$env:CMAKE_TOOLCHAIN_FILE", "-DQT_HOST_PATH=$env:QT_HOST_PATH", "-DOFFSCREEN_SOURCE_DIR=$($source.Replace('\', '/'))")
Invoke-Checked 'cmake' @('--build', $build, '--parallel', '4')
$upstream = Join-Path $projectRoot 'engine\.upstream'
$revision = & git -C $upstream rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $revision -ne '4ced072818bb74f4b3d4e5a8bc28df88d1d67172') { throw 'Prepare the pinned upstream source first.' }
$archive = Join-Path $build 'libqoffscreen.a'
$initObject = Join-Path $build 'CMakeFiles\QOffscreenIntegrationPlugin_init.dir\QOffscreenIntegrationPlugin_init.cpp.o'
foreach ($file in @($archive, $initObject)) {
    if (-not (Test-Path -LiteralPath $file)) { throw "Missing built plugin file: $file" }
}
$pluginDirectory = Join-Path $env:CMAKE_PREFIX_PATH 'plugins\platforms'
$objectDirectory = Join-Path $pluginDirectory 'objects-Release\QOffscreenIntegrationPlugin_init'
New-Item -ItemType Directory -Force -Path $objectDirectory | Out-Null
Copy-Item -LiteralPath $archive -Destination (Join-Path $pluginDirectory 'libqoffscreen.a') -Force
Copy-Item -LiteralPath $initObject -Destination $objectDirectory -Force
$cmakeDirectory = Join-Path $env:CMAKE_PREFIX_PATH 'lib\cmake\Qt6Gui'
Get-ChildItem -LiteralPath (Join-Path $upstream 'buildscripts\qt\lib\cmake\Qt6Gui') -Filter 'Qt6QOffscreenIntegration*.cmake' | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $cmakeDirectory -Force
}
# Preserve the standard DOM platform plugin's package files for restoration.
$backup = Join-Path $env:CMAKE_PREFIX_PATH '.musescore-web-backup\Qt6Gui'
New-Item -ItemType Directory -Force -Path $backup | Out-Null
Get-ChildItem -LiteralPath $cmakeDirectory -Filter 'Qt6QWasmIntegration*.cmake' | ForEach-Object {
    $savedFile = Join-Path $backup $_.Name
    if (Test-Path -LiteralPath $savedFile) { throw "Backup already exists for $($_.Name); inspect kit before replacing it." }
    Move-Item -LiteralPath $_.FullName -Destination $savedFile
}
Write-Host "Built and installed worker offscreen plugin into $env:CMAKE_PREFIX_PATH"
