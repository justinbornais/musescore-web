param([string]$ToolsRoot = 'C:\DevTools\musescore-web')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'windows-env.ps1') -ToolsRoot $ToolsRoot
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$work = Join-Path $projectRoot 'engine\.build\qt-worker'
$patched = Join-Path $work 'src'
$build = Join-Path $work 'build'
$source = Join-Path $ToolsRoot 'Qt\6.10.2\Src\qtbase\src\corelib\platform\wasm'
New-Item -ItemType Directory -Force -Path $patched | Out-Null
$original = Join-Path $source 'qwasmsuspendresumecontrol.cpp'
if ((Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash -ne '2A930FB365F974643664EC68B2F804C5D623CA392B5394FBD0782EF2DB069A3A') { throw 'Qt 6.10.2 source checksum mismatch.' }
$text = [IO.File]::ReadAllText($original)
$old = 'val::global("window").call'
if (($text.Split($old).Length - 1) -ne 2) { throw 'Unexpected Qt timer source; inspect before patching.' }
[IO.File]::WriteAllText((Join-Path $patched 'qwasmsuspendresumecontrol.cpp'), $text.Replace($old, 'val::global().call'))
& cmake -S (Join-Path $PSScriptRoot 'qt-worker') -B $build -G Ninja -DCMAKE_BUILD_TYPE=Release "-DCMAKE_TOOLCHAIN_FILE=$env:CMAKE_TOOLCHAIN_FILE" "-DQT_HOST_PATH=$env:QT_HOST_PATH" "-DPATCHED_SOURCE=$patched" "-DQT_WASM_SOURCE=$source"
if ($LASTEXITCODE -ne 0) { throw 'Qt worker object configuration failed.' }
& cmake --build $build --parallel 4
if ($LASTEXITCODE -ne 0) { throw 'Qt worker object compilation failed.' }
$target = Join-Path $ToolsRoot 'Qt\6.10.2\wasm_worker'
# Preserve the original kit; all subsequent archives/plugins/headers are copied as one ABI set.
& robocopy $env:CMAKE_PREFIX_PATH $target /E /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw 'Could not copy Qt kit.' }
$archive = Join-Path $target 'lib\libQt6Core.a'
$object = Join-Path $build 'CMakeFiles\worker-core.dir\src\qwasmsuspendresumecontrol.cpp.o'
if (-not (Test-Path -LiteralPath $object)) {
    $objects = @(Get-ChildItem -LiteralPath (Join-Path $build 'CMakeFiles\worker-core.dir') -Recurse -Filter 'qwasmsuspendresumecontrol.cpp.o')
    if ($objects.Count -ne 1) { throw 'Could not identify the compiled Qt timer object.' }
    $object = $objects[0].FullName
}
$ar = Join-Path $ToolsRoot 'emsdk\upstream\bin\llvm-ar.exe'
$members = & $ar t $archive
if ($LASTEXITCODE -ne 0 -or @($members | Where-Object { $_ -eq 'qwasmsuspendresumecontrol.cpp.o' }).Count -ne 1) { throw 'Unexpected QtCore archive member layout.' }
& $ar rcs $archive $object
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct the patched QtCore archive.' }
$provenance = @{
    qt = '6.10.2'; emscripten = '4.0.7'; baseKit = $env:CMAKE_PREFIX_PATH
    source = (Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash
    patchedSource = (Get-FileHash -LiteralPath (Join-Path $patched 'qwasmsuspendresumecontrol.cpp') -Algorithm SHA256).Hash
    object = (Get-FileHash -LiteralPath $object -Algorithm SHA256).Hash
    archive = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
    patch = 'QWasmTimer setTimeout/clearTimeout use the actual global object'
}
$provenance | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $target 'musescore-web-worker.json')
Write-Host "Reconstructed QtCore in $target. Runtime qualification still required."
