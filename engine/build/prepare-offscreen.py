"""Apply the pinned upstream's Qt worker plugin changes to a generated copy.

Source: partitioncloud/webmscore at 4ced0728, buildscripts/qt/build_offscreen_plugin.sh.
Qt source/license headers are preserved; generated files stay outside source control.
"""

import argparse
from pathlib import Path
import shutil

parser = argparse.ArgumentParser()
parser.add_argument("qt_version_root", type=Path)
parser.add_argument("destination", type=Path)
args = parser.parse_args()
source = args.qt_version_root / "Src/qtbase/src/plugins/platforms/offscreen"
destination = args.destination
destination.mkdir(parents=True, exist_ok=True)
for name in ["main.cpp", "offscreen.json", "qoffscreencommon.cpp", "qoffscreenintegration.cpp",
             "qoffscreenwindow.cpp", "qoffscreencommon.h", "qoffscreenintegration.h", "qoffscreenwindow.h"]:
    shutil.copy2(source / name, destination / name)

target = destination / "qoffscreenintegration.cpp"
text = target.read_text(encoding="utf-8")
replacements = [
    ("#if defined(Q_OS_UNIX)\n#include <QtGui/private/qgenericunixeventdispatcher_p.h>",
     "#if defined(Q_OS_WASM)\n#include <QtCore/private/qeventdispatcher_wasm_p.h>\n"
     "#include <QtCore/private/qwasmsuspendresumecontrol_p.h>\n"
     "#include <QtGui/private/qgenericunixfontdatabase_p.h>\n"
     "#elif defined(Q_OS_UNIX)\n#include <QtGui/private/qgenericunixeventdispatcher_p.h>"),
    ("#if defined(Q_OS_UNIX)\n#if defined(Q_OS_MAC)\n"
     "    m_fontDatabase.reset(new QCoreTextFontDatabaseEngineFactory<QCoreTextFontEngine>);",
     "#if defined(Q_OS_WASM)\n    m_fontDatabase.reset(new QGenericUnixFontDatabase());\n"
     "#elif defined(Q_OS_UNIX)\n#if defined(Q_OS_MAC)\n"
     "    m_fontDatabase.reset(new QCoreTextFontDatabaseEngineFactory<QCoreTextFontEngine>);"),
    ("#if defined(Q_OS_UNIX)\n    return createUnixEventDispatcher();",
     "#if defined(Q_OS_WASM)\n"
     "    return new QEventDispatcherWasm(std::make_shared<QWasmSuspendResumeControl>());"),
]
for before, after in replacements:
    if text.count(before) != 1:
        raise RuntimeError("Pinned Qt source does not match the offscreen patch")
    text = text.replace(before, after)
target.write_text(text, encoding="utf-8", newline="\n")
print(f"Prepared worker offscreen plugin sources in {destination}")
