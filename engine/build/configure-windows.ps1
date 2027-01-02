param([string]$ToolsRoot = 'C:\DevTools\musescore-web', [switch]$FastLink)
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
$engravingModule = Join-Path $projectRoot 'engine\.upstream\src\engraving\engravingmodule.cpp'
$engravingText = [IO.File]::ReadAllText($engravingModule)
$eagerFontMetrics = '        m_engravingfonts->loadAllFonts();'
$lazyFontMetrics = '        // The web worker already registers bundled Qt fonts in loadFonts(). Load SMuFL metrics on demand.'
if ($engravingText.Contains($eagerFontMetrics)) {
    [IO.File]::WriteAllText($engravingModule, $engravingText.Replace($eagerFontMetrics, $lazyFontMetrics))
} elseif (-not $engravingText.Contains($lazyFontMetrics)) {
    throw 'Pinned upstream engraving font initialization changed.'
}
$upstream = Join-Path $projectRoot 'engine\.upstream'
$harmonyPatch = Join-Path $PSScriptRoot 'batch-transpose-harmony.patch'
git -C $upstream apply --reverse --check $harmonyPatch 2>$null
if ($LASTEXITCODE -ne 0) {
    git -C $upstream apply $harmonyPatch
    if ($LASTEXITCODE -ne 0) { throw 'Pinned upstream harmony transposition changed.' }
}
$bridgeSource = Join-Path $projectRoot 'engine\bridge\project_bridge.inc'
$undoHeader = Join-Path $projectRoot 'engine\.upstream\src\engraving\editing\undo.h'
$undoText = [IO.File]::ReadAllText($undoHeader)
$undoMarker = '    void cleanRedoStack() { remove(m_currentIndex); }'
$boundedHistory = @'

    // Browser port: release only an applied oldest macro, retaining current graph ownership.
    bool discardOldestApplied() {
        if (m_currentIndex == 0 || m_activeCommand || m_macroList.empty()) return false;
        auto* oldest = m_macroList.front(); oldest->cleanup(true); delete oldest;
        m_macroList.erase(m_macroList.begin()); m_stateList.erase(m_stateList.begin());
        --m_currentIndex; return true;
    }
'@
if (-not $undoText.Contains('bool discardOldestApplied()')) {
    if (-not $undoText.Contains($undoMarker)) { throw 'Pinned native undo-stack layout changed.' }
    [IO.File]::WriteAllText($undoHeader, $undoText.Replace($undoMarker, $undoMarker + $boundedHistory))
}
if (Test-Path -LiteralPath $bridgeSource) {
    Copy-Item -LiteralPath $bridgeSource -Destination (Join-Path $source 'musescore_web_bridge.inc') -Force
    $main = Join-Path $source 'main.cpp'
    $mainText = [IO.File]::ReadAllText($main)
    $bridgeInclude = '#include "musescore_web_bridge.inc"'
    if (-not $mainText.Contains($bridgeInclude)) { [IO.File]::WriteAllText($main, $mainText + "`n" + $bridgeInclude + "`n") }
}
$workerCore = Join-Path $ToolsRoot 'Qt\6.10.2\wasm_worker\lib\libQt6Core.a'
$workerCmake = @'

if(MUSE_WEB_QTCORE_ARCHIVE)
    set_target_properties(Qt6::Core PROPERTIES IMPORTED_LOCATION_RELEASE "${MUSE_WEB_QTCORE_ARCHIVE}")
endif()
'@
if (-not $webCmakeText.Contains('if(MUSE_WEB_QTCORE_ARCHIVE)')) { [IO.File]::WriteAllText($webCmake, $webCmakeText + $workerCmake) }
$fastLinkCmake = @'

if(MUSE_WEB_FAST_LINK)
    set_property(TARGET webmscore APPEND_STRING PROPERTY LINK_FLAGS " -O0")
endif()
'@
$currentCmake = [IO.File]::ReadAllText($webCmake)
if (-not $currentCmake.Contains('if(MUSE_WEB_FAST_LINK)')) { [IO.File]::WriteAllText($webCmake, $currentCmake + $fastLinkCmake) }
$currentCmake = [IO.File]::ReadAllText($webCmake)
if (-not $currentCmake.Contains('-sMAXIMUM_MEMORY=536870912')) {
    [IO.File]::WriteAllText($webCmake, $currentCmake + "`nset_property(TARGET webmscore APPEND_STRING PROPERTY LINK_FLAGS `" -sMAXIMUM_MEMORY=536870912`")`n")
}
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
if (-not (Test-Path -LiteralPath $workerCore)) { throw 'Build the patched Qt worker kit before configuring the project bridge.' }
$fast = if ($FastLink) { 'ON' } else { 'OFF' }
& cmake -S $source -B $build -G Ninja -DCMAKE_BUILD_TYPE=Release "-DCMAKE_INSTALL_PREFIX:PATH=$install" "-DCMAKE_TOOLCHAIN_FILE=$env:CMAKE_TOOLCHAIN_FILE" "-DQT_HOST_PATH=$env:QT_HOST_PATH" "-DMUSE_WEB_QTCORE_ARCHIVE=$workerCore" "-DMUSE_WEB_FAST_LINK=$fast" -DEMBED_PRELOADS=OFF
if ($LASTEXITCODE -ne 0) { throw "Native engine configuration failed: $LASTEXITCODE" }
Write-Host "Engine configured in $build. No engine compilation or browser certification is implied."
