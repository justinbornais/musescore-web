param(
    [string]$ToolsRoot = 'C:\DevTools\musescore-web',
    [string]$ScorePath
)
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'configure-windows.ps1') -ToolsRoot $ToolsRoot
if ($LASTEXITCODE -ne 0) { throw 'Engine configuration failed.' }
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$build = Join-Path $projectRoot 'engine\.build\native-configure'
$log = Join-Path $projectRoot 'engine\.build\native-build.log'
cmake --build $build --target webmscore --parallel 4 *> $log
if ($LASTEXITCODE -ne 0) {
    Select-String -Path $log -Pattern 'FAILED:|error:' | Select-Object -First 12 | ForEach-Object { Write-Error $_.Line }
    throw "MuseScore WASM build failed. Full log: $log"
}
$artifacts = @('webmscore.lib.js', 'webmscore.lib.wasm', 'webmscore.lib.data')
foreach ($artifact in $artifacts) {
    $path = Join-Path $build $artifact
    if (-not (Test-Path -LiteralPath $path -PathType Leaf) -or (Get-Item -LiteralPath $path).Length -eq 0) {
        throw "Engine build did not produce required artifact: $path"
    }
}
Write-Host "Built webmscore artifacts in $build. Log: $log"
if ($ScorePath) {
    $test = Join-Path $projectRoot 'engine\tests\webmscore-smoke.mjs'
    & node $test $ScorePath
    if ($LASTEXITCODE -ne 0) { throw 'Native score open/render/export smoke failed.' }
}
