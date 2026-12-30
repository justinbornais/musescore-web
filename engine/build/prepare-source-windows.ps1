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

# Windows checkouts without symlink privileges materialize Git symlinks as one-line files.
# Resolve the five font metadata aliases to their tracked sibling JSON files before packaging.
$indexEntries = & git -C $source ls-files -s
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect upstream Git index entries.' }
foreach ($entry in $indexEntries) {
    if ($entry -notmatch '^120000\s+[0-9a-f]+\s+\d+\t(.+)$') { continue }
    $relativeLink = $Matches[1]
    $linkPath = Join-Path $source ($relativeLink -replace '/', '\\')
    if (-not (Test-Path -LiteralPath $linkPath -PathType Leaf)) { throw "Git symlink target $relativeLink is missing from the checkout." }
    $linkText = [IO.File]::ReadAllText($linkPath).Trim()
    if ($linkText -notmatch '^[^/\\\r\n]+$') { continue }
    $targetName = $linkText
    if ([IO.Path]::IsPathRooted($targetName)) {
        throw "Unsupported Windows Git symlink target for $relativeLink."
    }
    $targetPath = Join-Path (Split-Path -Parent $linkPath) $targetName
    if (-not (Test-Path -LiteralPath $targetPath -PathType Leaf)) { throw "Git symlink $relativeLink points to missing file $targetName." }
    $linkText = [IO.File]::ReadAllText($linkPath).Trim()
    if ($linkText -eq $targetName) {
        $sourceBytes = [IO.File]::ReadAllBytes($targetPath)
        [IO.File]::WriteAllBytes($linkPath, $sourceBytes)
        Write-Host "Materialized Windows Git symlink: $relativeLink"
    }
}
$submodules
