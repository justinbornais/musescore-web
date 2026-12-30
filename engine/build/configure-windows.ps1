param([string]$ToolsRoot = 'C:\DevTools\musescore-web')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'windows-env.ps1') -ToolsRoot $ToolsRoot
& (Join-Path $PSScriptRoot 'prepare-source-windows.ps1')
if ($LASTEXITCODE -ne 0) { throw 'Source preparation failed.' }
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$source = Join-Path $projectRoot 'engine\.upstream\web'
$build = Join-Path $projectRoot 'engine\.build\native-configure'
& cmake -S $source -B $build -G Ninja -DCMAKE_BUILD_TYPE=Release "-DCMAKE_TOOLCHAIN_FILE=$env:CMAKE_TOOLCHAIN_FILE" "-DQT_HOST_PATH=$env:QT_HOST_PATH" -DEMBED_PRELOADS=OFF
if ($LASTEXITCODE -ne 0) { throw "Native engine configuration failed: $LASTEXITCODE" }
Write-Host "Engine configured in $build. No engine compilation or browser certification is implied."
