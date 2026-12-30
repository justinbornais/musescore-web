param([string]$ToolsRoot = 'C:\DevTools\musescore-web')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'windows-env.ps1') -ToolsRoot $ToolsRoot
& (Join-Path $PSScriptRoot 'prepare-source-windows.ps1')
if ($LASTEXITCODE -ne 0) { throw 'Source preparation failed.' }
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$source = Join-Path $projectRoot 'engine\.upstream\web'
$webCmake = Join-Path $source 'CMakeLists.txt'
$webCmakeText = [IO.File]::ReadAllText($webCmake)
$compatibilityPatches = @(
    @{
        Name = 'install-prefix quoting'
        Old = 'set(MUSE_APP_INSTALL_PREFIX "\"${CMAKE_INSTALL_PREFIX}\"")'
        New = 'set(MUSE_APP_INSTALL_PREFIX "${CMAKE_INSTALL_PREFIX}")'
    },
    @{
        Name = 'Windows Emscripten setting quoting'
        Old = 'set(WASM_LINK_FLAGS         "${WASM_LINK_FLAGS} -s EXPORTED_RUNTIME_METHODS=''[\"ccall\", \"cwrap\", \"stringToUTF8\", \"UTF8ToString\", \"getValue\", \"setValue\", \"HEAPU8\"]''")'
        New = 'set(WASM_LINK_FLAGS         "${WASM_LINK_FLAGS} -s EXPORTED_RUNTIME_METHODS=ccall,cwrap,stringToUTF8,UTF8ToString,getValue,setValue,HEAPU8")'
    },
    @{
        Name = 'Windows Emscripten exported function quoting'
        Old = 'set(WASM_LINK_FLAGS         "${WASM_LINK_FLAGS} -s EXPORTED_FUNCTIONS=''[\"_malloc\", \"_free\"]''")'
        New = 'set(WASM_LINK_FLAGS         "${WASM_LINK_FLAGS} -s EXPORTED_FUNCTIONS=_malloc,_free")'
    }
)
foreach ($patch in $compatibilityPatches) {
    if ($webCmakeText.Contains($patch.Old)) {
        $webCmakeText = $webCmakeText.Replace($patch.Old, $patch.New)
    } elseif (-not $webCmakeText.Contains($patch.New)) {
        throw "Pinned upstream web CMake changed around $($patch.Name); inspect before patching."
    }
}
[IO.File]::WriteAllText($webCmake, $webCmakeText)
$platformCmake = Join-Path $projectRoot 'engine\.upstream\buildscripts\cmake\GetPlatformInfo.cmake'
$platformText = [IO.File]::ReadAllText($platformCmake)
$oldEmscriptenCheck = 'if(${CMAKE_CXX_COMPILER} MATCHES "/em\\+\\+(-[a-zA-Z0-9.])?$")'
$newEmscriptenCheck = 'if(EMSCRIPTEN OR ${CMAKE_CXX_COMPILER} MATCHES "/em\\+\\+(-[a-zA-Z0-9.])?(\\.bat)?$")'
if ($platformText.Contains($oldEmscriptenCheck)) {
    $platformText = $platformText.Replace($oldEmscriptenCheck, $newEmscriptenCheck)
    [IO.File]::WriteAllText($platformCmake, $platformText)
} elseif (-not $platformText.Contains($newEmscriptenCheck)) {
    throw 'Upstream platform detection changed; inspect before applying the Emscripten compatibility patch.'
}
$build = Join-Path $projectRoot 'engine\.build\native-configure'
$install = Join-Path $ToolsRoot 'build\native-install'
& cmake -S $source -B $build -G Ninja -DCMAKE_BUILD_TYPE=Release "-DCMAKE_INSTALL_PREFIX:PATH=$install" "-DCMAKE_TOOLCHAIN_FILE=$env:CMAKE_TOOLCHAIN_FILE" "-DQT_HOST_PATH=$env:QT_HOST_PATH" -DEMBED_PRELOADS=OFF
if ($LASTEXITCODE -ne 0) { throw "Native engine configuration failed: $LASTEXITCODE" }
Write-Host "Engine configured in $build. No engine compilation or browser certification is implied."
