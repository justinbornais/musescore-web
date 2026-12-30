cmake_minimum_required(VERSION 3.22)
project(musescore_web_offscreen LANGUAGES CXX)
find_package(Qt6 6.10.2 EXACT REQUIRED COMPONENTS Core Gui CorePrivate GuiPrivate)
set(CMAKE_AUTOMOC ON)
qt_add_plugin(QOffscreenIntegrationPlugin
    STATIC OUTPUT_NAME qoffscreen PLUGIN_TYPE platforms
    CLASS_NAME QOffscreenIntegrationPlugin)
target_sources(QOffscreenIntegrationPlugin PRIVATE
    "${OFFSCREEN_SOURCE_DIR}/main.cpp"
    "${OFFSCREEN_SOURCE_DIR}/qoffscreencommon.cpp"
    "${OFFSCREEN_SOURCE_DIR}/qoffscreenintegration.cpp"
    "${OFFSCREEN_SOURCE_DIR}/qoffscreenwindow.cpp")
target_compile_definitions(QOffscreenIntegrationPlugin PRIVATE QT_NO_FOREACH)
target_include_directories(QOffscreenIntegrationPlugin PRIVATE "${OFFSCREEN_SOURCE_DIR}")
target_link_libraries(QOffscreenIntegrationPlugin PRIVATE
    Qt::Core Qt::CorePrivate Qt::Gui Qt::GuiPrivate)
