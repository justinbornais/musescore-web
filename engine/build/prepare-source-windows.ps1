$ErrorActionPreference = 'Stop'
function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$lock = Get-Content -LiteralPath (Join-Path $projectRoot 'engine\upstream.lock.json') -Raw | ConvertFrom-Json
$source = Join-Path $projectRoot 'engine\.upstream'
if (-not (Test-Path -LiteralPath (Join-Path $source '.git'))) {
    Invoke-Checked 'git' @('clone', '--filter=blob:none', '--no-checkout', '--depth', '1', '--branch', $lock.tag, $lock.repository, $source)
    Invoke-Checked 'git' @('-C', $source, 'checkout', '--detach', $lock.commit)
}
$revision = & git -C $source rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $revision -ne $lock.commit) { throw 'Unexpected upstream revision.' }
$sparse = & git -C $source config --get core.sparseCheckout
if ($sparse -eq 'true') { throw 'A sparse inspection checkout cannot be used to build.' }
Invoke-Checked 'git' @('-C', $source, 'submodule', 'update', '--init', '--recursive', '--depth', '1')
$submodules = & git -C $source submodule status --recursive
if ($LASTEXITCODE -ne 0 -or @($submodules | Where-Object { $_ -match '^[-+U]' }).Count -gt 0) { throw 'Submodule revision mismatch.' }
$submodules
