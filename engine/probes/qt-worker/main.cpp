#include <QGuiApplication>
#include <QTimer>
#include <emscripten/emscripten.h>

static QGuiApplication* application = nullptr;
static int fired = 0;
static int canceledFired = 0;
static int argc = 1;
static char name[] = "worker-probe";
static char* argv[] = { name, nullptr };

extern "C" {
EMSCRIPTEN_KEEPALIVE void probeStart() {
    setenv("QT_QPA_PLATFORM", "offscreen", 1);
    application = new QGuiApplication(argc, argv);
    QTimer::singleShot(10, application, [] { fired++; });
    auto canceled = new QTimer(application);
    canceled->setSingleShot(true);
    QObject::connect(canceled, &QTimer::timeout, [] { canceledFired++; });
    canceled->start(20);
    canceled->stop();
}
EMSCRIPTEN_KEEPALIVE int probeCounts() { return fired * 100 + canceledFired; }
EMSCRIPTEN_KEEPALIVE void probeDispose() {
    QTimer::singleShot(10, application, [] { canceledFired++; });
    delete application;
    application = nullptr;
}
}
