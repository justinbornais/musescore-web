#include <QtCore/QXmlStreamReader>
#include <QtGui/QImage>
#include <QtGui/QPainter>
#include <QtSvg/QSvgRenderer>
#include <cstdio>

int main()
{
    QXmlStreamReader reader(QStringLiteral("<probe version=\"1\"/>"));
    if (!reader.readNextStartElement() || reader.name() != QStringLiteral("probe")) {
        return 1;
    }
    QSvgRenderer renderer(QByteArray("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"8\" height=\"8\"><rect width=\"8\" height=\"8\" fill=\"red\"/></svg>"));
    if (!renderer.isValid()) {
        return 2;
    }
    QImage image(8, 8, QImage::Format_ARGB32);
    image.fill(Qt::transparent);
    {
        QPainter painter(&image);
        renderer.render(&painter);
    }
    if (image.pixelColor(4, 4) != QColor(Qt::red)) {
        return 3;
    }
    std::printf("Qt %s: WASM toolchain smoke passed\n", qVersion());
    return 0;
}
