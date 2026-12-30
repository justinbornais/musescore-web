// GPL-3.0-only. Included at the end of pinned web/main.cpp to reuse its owning
// project registry and native load/render/write paths without duplicating ownership.
#include <QJsonDocument>
#include <QJsonObject>
#include <QJsonArray>
#include <set>
#include <cctype>
#include "engraving/dom/measure.h"
#include "engraving/dom/segment.h"
#include "engraving/dom/chord.h"
#include "engraving/dom/note.h"
#include "engraving/dom/rest.h"
#include "engraving/dom/lyrics.h"
#include "engraving/dom/harmony.h"
#include "engraving/dom/staff.h"
#include "engraving/dom/part.h"
#include "engraving/dom/page.h"
#include "engraving/dom/pitchspelling.h"
#include "engraving/editing/editdata.h"
#include "engraving/editing/transpose.h"
#include "engraving/dom/factory.h"
#include "engraving/dom/durationtype.h"

namespace mw {
using namespace mu::engraving;
struct Context {
    MasterScore* score = nullptr;
    QString session;
    QString name;
    QString format;
    int revision = 0;
    int layoutRevision = 1;
    uint32_t ordinal = 0;
    QString token = "initial";
    QString selected;
    std::vector<QString> tokens { "initial" };
    uint32_t nextToken = 0;
    std::map<QString, EngravingItem*> ids;
    std::map<EngravingItem*, QString> reverse;
};
static std::unique_ptr<Context> context;
static uint32_t nextHandle = 0;
static uint32_t handle = 0;
static WasmRes json(const QJsonObject& value) { return WasmRes(QJsonDocument(value).toJson(QJsonDocument::Compact)); }
static QJsonObject fraction(const Fraction& value) {
    return {{"numerator", double(value.numerator())}, {"denominator", double(value.denominator())}};
}
static QString id(EngravingItem* item) {
    auto existing = context->reverse.find(item);
    if (existing != context->reverse.end()) return existing->second;
    QString value = QString("%1:%2").arg(context->revision).arg(++context->ordinal);
    context->ids[value] = item;
    context->reverse[item] = value;
    return value;
}
static QJsonObject denied() {
    return {{"allowed", false}, {"reasonCode", "NATIVE_COMMAND_NOT_QUALIFIED"}, {"explanation", "This native edit has not been qualified yet."}};
}
static QJsonObject capabilities() {
    QJsonObject commands;
    for (const auto* kind : {"setPitch", "shiftPitch", "setDuration", "replaceRest", "addChordTone", "removeNote", "setHarmony", "setLyric", "insertMeasures", "deleteMeasures"}) commands[kind] = denied();
    commands["exportMscz"] = denied(); commands["exportMscx"] = denied();
    return commands;
}
static bool safeEvent(ChordRest* event) {
    if (!event || event->tuplet() || event->staffMove() || !event->staff()->isPitchedStaff(event->tick())) return false;
    if (event->isChord()) {
        auto* chord = toChord(event);
        if (chord->noteType() != NoteType::NORMAL || !chord->graceNotes().empty() || chord->tremoloTwoChord()) return false;
        for (auto* note : chord->notes()) if (note->tieFor() || note->tieBack() || !note->spannerFor().empty() || !note->spannerBack().empty()) return false;
    }
    return true;
}
static bool plain(TextBase* text) { return text->xmlText() == TextBase::plainToXmlText(text->plainText()); }
static bool validText(const QJsonValue& value, int maximum, bool multiline) {
    if (!value.isString() || value.toString().toUcs4().size() > maximum) return false;
    for (const auto character : value.toString()) {
        const auto code = character.unicode();
        if ((code < 32 && !(multiline && (code == 9 || code == 10))) || (code >= 127 && code <= 159)) return false;
    }
    return true;
}
static bool integer(const QJsonValue& value, int minimum, int maximum) {
    return value.isDouble() && value.toDouble() >= minimum && value.toDouble() <= maximum && value.toDouble() == value.toInt();
}
static QJsonObject scoreSummary();
static void invalidate() {
    context->ids.clear(); context->reverse.clear(); context->selected.clear();
    ++context->revision; ++context->layoutRevision;
}
static QJsonObject changed(bool didChange) {
    return {{"changed", didChange}, {"contentToken", context->token}, {"changedMeasureIds", scoreSummary()["measureIds"]},
      {"selection", QJsonValue::Null}, {"canUndo", context->score->undoStack()->canUndo()},
      {"canRedo", context->score->undoStack()->canRedo()}, {"capabilities", capabilities()}};
}
static QJsonObject scoreSummary() {
    QJsonArray measures, staves, parts;
    for (auto* measure = context->score->firstMeasure(); measure; measure = measure->nextMeasure()) measures.append(id(measure));
    int index = 0;
    for (auto* part : context->score->parts()) {
        QJsonArray staffIds;
        for (auto* staff : part->staves()) {
            QString staffId = QString("staff:%1").arg(index++);
            staffIds.append(staffId);
            auto transposition = staff->transpose(Fraction(0, 1));
            staves.append(QJsonObject{{"id", staffId}, {"partId", QString("part:%1").arg(parts.size())},
                {"name", part->partName().toQString()}, {"kind", staff->isPitchedStaff(Fraction(0, 1)) ? "pitched" : "protected"},
                {"transposition", QJsonObject{{"chromatic", transposition.chromatic}, {"diatonic", transposition.diatonic}}}});
        }
        parts.append(QJsonObject{{"id", QString("part:%1").arg(parts.size())}, {"name", part->partName().toQString()}, {"staffIds", staffIds}});
    }
    return {{"title", context->name}, {"parts", parts}, {"staves", staves}, {"measureIds", measures}};
}
static QJsonObject snapshot() {
    return {{"score", scoreSummary()}, {"selection", QJsonValue::Null}, {"canUndo", context->score->undoStack()->canUndo()},
        {"canRedo", context->score->undoStack()->canRedo()}, {"contentToken", context->token}, {"capabilities", capabilities()}};
}
static QJsonObject bounds(EngravingItem* item) {
    const auto rectangle = item->pageBoundingRect();
    auto* page = item->findAncestor(ElementType::PAGE);
    int pageIndex = -1;
    for (size_t index = 0; index < context->score->pages().size(); ++index) if (context->score->pages()[index] == page) pageIndex = int(index);
    return {{"page", pageIndex}, {"x", rectangle.x()}, {"y", rectangle.y()}, {"width", rectangle.width()}, {"height", rectangle.height()}};
}
static QJsonObject noteView(Note* note) {
    const auto transpose = note->staff()->transpose(note->tick());
    const int written = note->pitch() - transpose.chromatic;
    return {{"id", id(note)}, {"soundingMidi", note->pitch()},
        {"writtenPitch", QJsonObject{{"step", QString("CDEFGAB").mid(tpc2step(note->tpc2()), 1)},
          {"alter", tpc2alterByKey(note->tpc2(), Key::C)}, {"octave", (written - tpc2alterByKey(note->tpc2(), Key::C)) / 12 - 1}}},
        {"bounds", bounds(note)}, {"capabilities", capabilities()}};
}
static QJsonObject measureView(Measure* measure) {
    QJsonArray events;
    for (auto* segment = measure->first(); segment; segment = segment->next()) {
        if (segment->segmentType() != SegmentType::ChordRest) continue;
        for (size_t track = 0; track < context->score->nstaves() * 4; ++track) {
            auto* item = segment->element(track);
            if (!item || (!item->isChord() && !item->isRest())) continue;
            auto* event = toChordRest(item);
            QJsonArray notes, harmonies, lyrics;
            if (item->isChord()) for (auto* note : toChord(item)->notes()) notes.append(noteView(note));
            for (auto* lyric : event->lyrics()) lyrics.append(QJsonObject{{"id", id(lyric)}, {"verse", lyric->verse() + 1},
                {"plainText", lyric->plainText().toQString()}, {"syllabic", int(lyric->syllabic())}, {"hasMelisma", lyric->ticks() != Fraction(0, 1)}, {"bounds", bounds(lyric)}});
            for (auto* annotation : segment->annotations()) if (annotation->isHarmony() && annotation->track() == track) {
                auto* harmony = toHarmony(annotation);
                harmonies.append(QJsonObject{{"id", id(harmony)}, {"plainText", harmony->plainText().toQString()}, {"bounds", bounds(harmony)}});
            }
            events.append(QJsonObject{{"id", id(event)}, {"measureId", id(measure)}, {"staffId", QString("staff:%1").arg(track / 4)},
                {"voice", int(track % 4)}, {"kind", item->isChord() ? "chord" : "rest"},
                {"offset", fraction(segment->tick() - measure->tick())}, {"duration", fraction(event->actualTicks())},
                {"notes", notes}, {"harmonies", harmonies}, {"lyrics", lyrics}, {"bounds", bounds(event)}, {"capabilities", capabilities()}});
        }
    }
    return {{"id", id(measure)}, {"displayNumber", QString::number(measure->no() + 1)}, {"actualDuration", fraction(measure->ticks())}, {"events", events}};
}
static bool exact(const QJsonObject& object, const QStringList& expected) {
    auto actual = object.keys(); auto keys = expected; actual.sort(); keys.sort(); return actual == keys;
}
// Qt's JSON object representation drops duplicate keys. Check token structure
// before materializing it, including differently escaped spellings of one key.
class JsonKeys {
    const QByteArray& bytes;
    int at = 0;
    void whitespace() { while (at < bytes.size() && (bytes[at] == ' ' || bytes[at] == '\n' || bytes[at] == '\r' || bytes[at] == '\t')) ++at; }
    bool string(QString& result) {
        whitespace(); if (at >= bytes.size() || bytes[at] != '"') return false;
        const int begin = at++; bool escaped = false;
        while (at < bytes.size()) {
            const char c = bytes[at++];
            if (escaped) { escaped = false; continue; }
            if (c == '\\') { escaped = true; continue; }
            if (c == '"') {
                QJsonParseError error;
                const auto decoded = QJsonDocument::fromJson("[" + bytes.mid(begin, at - begin) + "]", &error);
                if (error.error != QJsonParseError::NoError || !decoded.isArray()) return false;
                result = decoded.array().at(0).toString();
                for (int i = 0; i < result.size(); ++i) {
                    if (result[i].isHighSurrogate()) { if (++i >= result.size() || !result[i].isLowSurrogate()) return false; }
                    else if (result[i].isLowSurrogate()) return false;
                }
                return true;
            }
        }
        return false;
    }
    bool value(int depth) {
        whitespace(); if (depth > 64 || at >= bytes.size()) return false;
        if (bytes[at] == '"') { QString text; return string(text); }
        if (bytes[at] == '{' || bytes[at] == '[') {
            const bool object = bytes[at++] == '{'; const char end = object ? '}' : ']'; std::set<QString> names;
            whitespace(); if (at < bytes.size() && bytes[at] == end) { ++at; return true; }
            for (;;) {
                if (object) { QString name; if (!string(name) || !names.insert(name).second) return false;
                    whitespace(); if (at >= bytes.size() || bytes[at++] != ':') return false; }
                if (!value(depth + 1)) return false;
                whitespace(); if (at >= bytes.size()) return false;
                const char separator = bytes[at++]; if (separator == end) return true; if (separator != ',') return false;
            }
        }
        const int begin = at;
        while (at < bytes.size() && bytes[at] != ',' && bytes[at] != '}' && bytes[at] != ']' && !isspace(static_cast<unsigned char>(bytes[at]))) ++at;
        return at > begin;
    }
public:
    explicit JsonKeys(const QByteArray& data): bytes(data) {}
    bool valid() { if (!value(0)) return false; whitespace(); return at == bytes.size(); }
};
static QJsonObject parse(const char* data, uint32_t size) {
    if (!data || !size || size > 65536) return {};
    const QByteArray bytes(data, size);
    if (QString::fromUtf8(bytes).toUtf8() != bytes || !JsonKeys(bytes).valid()) return {};
    QJsonParseError error;
    const auto value = QJsonDocument::fromJson(QByteArray(data, size), &error);
    return error.error == QJsonParseError::NoError && value.isObject() ? value.object() : QJsonObject{};
}
static WasmRes reply(const QJsonObject& request, const QJsonValue& result) {
    return json({{"protocol", 1}, {"requestId", request["requestId"]}, {"sessionId", request["sessionId"]},
      {"ok", true}, {"revision", context->revision}, {"result", result}});
}
static WasmRes error(const QJsonObject& request, const char* code, const char* message) {
    return json({{"protocol", 1}, {"requestId", request["requestId"]}, {"sessionId", request["sessionId"]},
      {"ok", false}, {"revision", context ? context->revision : 0},
      {"error", QJsonObject{{"code", code}, {"message", message}, {"retryable", false}}}});
}
static WasmRes execute(const QJsonObject& request, const QJsonObject& command) {
    auto* score = context->score;
    const auto kind = command["kind"].toString();
    EngravingItem* item = nullptr;
    for (const auto* field : {"noteId", "eventId", "restId", "chordId", "anchorId"}) if (command.contains(field)) {
        auto entry = context->ids.find(command[field].toString());
        if (entry == context->ids.end()) return error(request, "INVALID_ELEMENT", "Select a current element.");
        item = entry->second;
    }
    ChordRest* event = item && item->isNote() ? toNote(item)->chord() : item && item->isChordRest() ? toChordRest(item) : nullptr;
    if (event && !safeEvent(event)) return error(request, "UNSAFE_EDIT", "This event has a protected native relation.");
    std::function<void()> apply;
    if (kind == "setPitch" || kind == "shiftPitch" || kind == "replaceRest" || kind == "addChordTone") {
        if (!event) return error(request, "INVALID_ELEMENT", "Select a note, chord or explicit rest.");
        int pitch = -1, tpc1 = TPC_INVALID, tpc2 = TPC_INVALID;
        const auto transpose = event->staff()->transpose(event->tick());
        if (kind == "shiftPitch") {
            if (!item->isNote() || !exact(command, {"kind", "noteId", "semitones"}) ||
                !integer(command["semitones"], -12, 12) || (abs(command["semitones"].toInt()) != 1 && abs(command["semitones"].toInt()) != 12))
                return error(request, "INVALID_REQUEST", "Invalid pitch shift.");
            auto* note = toNote(item); pitch = note->pitch() + command["semitones"].toInt();
            tpc1 = abs(command["semitones"].toInt()) == 12 ? note->tpc1() : pitch2tpc(pitch, note->staff()->key(note->tick()), Prefer::NEAREST);
            auto inverse = transpose; inverse.flip(); tpc2 = Transpose::transposeTpc(tpc1, inverse, true);
        } else {
            QString field = kind == "setPitch" ? "noteId" : kind == "replaceRest" ? "restId" : "chordId";
            if (!exact(command, {"kind", field, "step", "alter", "octave"}) || !command["step"].isString() ||
                command["step"].toString().size() != 1 || !QString("CDEFGAB").contains(command["step"].toString()) ||
                !integer(command["alter"], -2, 2) || !integer(command["octave"], -1, 9)) return error(request, "INVALID_REQUEST", "Invalid written pitch.");
            const int step = QString("CDEFGAB").indexOf(command["step"].toString());
            const int intervals[] = {0, 2, 4, 5, 7, 9, 11};
            pitch = (command["octave"].toInt() + 1) * 12 + intervals[step] + command["alter"].toInt() + transpose.chromatic;
            tpc2 = step2tpc(step, AccidentalVal(command["alter"].toInt()));
            tpc1 = Transpose::transposeTpc(tpc2, transpose, true);
        }
        if (pitch < 0 || pitch > 127) return error(request, "INVALID_PITCH", "The pitch is outside MIDI 0–127.");
        if (kind == "setPitch" || kind == "shiftPitch") {
            if (!item->isNote()) return error(request, "INVALID_ELEMENT", "Select a note.");
            auto* note = toNote(item);
            if (pitch == note->pitch() && tpc1 == note->tpc1() && tpc2 == note->tpc2()) return reply(request, changed(false));
            apply = [=] { score->undoChangePitch(note, pitch, tpc1, tpc2); };
        } else if (kind == "addChordTone") {
            if (!item->isChord()) return error(request, "INVALID_ELEMENT", "Select a chord.");
            auto* chord = toChord(item);
            for (auto* note : chord->notes()) if (note->pitch() == pitch) return error(request, "INVALID_PITCH", "This chord already contains the pitch.");
            apply = [=] { auto* note = Factory::createNote(chord); note->setParent(chord); note->setTrack(chord->track()); note->setPitch(pitch); note->setTpc1(tpc1); note->setTpc2(tpc2); score->undoAddElement(note); };
        } else {
            if (!item->isRest() || !event->lyrics().empty() || !event->segment()->annotations().empty()) return error(request, "UNSAFE_EDIT", "Select an unannotated explicit rest.");
            apply = [=] {
                auto* chord = Factory::createChord(event->segment()); chord->setTrack(event->track()); chord->setDurationType(event->durationType()); chord->setTicks(event->ticks());
                auto* note = Factory::createNote(chord); note->setPitch(pitch); note->setTpc1(tpc1); note->setTpc2(tpc2); chord->add(note);
                const auto tick = event->tick(); auto* measure = event->measure(); score->undoRemoveElement(event); score->undoAddCR(chord, measure, tick);
            };
        }
    } else if (kind == "removeNote") {
        if (!exact(command, {"kind", "noteId"}) || !item || !item->isNote()) return error(request, "INVALID_ELEMENT", "Select a note.");
        auto* note = toNote(item); auto* chord = note->chord();
        if (chord->notes().size() > 1) apply = [=] { score->undoRemoveElement(note); };
        else {
            if (!chord->lyrics().empty() || !chord->segment()->annotations().empty()) return error(request, "UNSAFE_EDIT", "Removing the last tone would affect annotations.");
            apply = [=] { auto* rest = Factory::createRest(chord->segment()); rest->setTrack(chord->track()); rest->setDurationType(chord->durationType()); rest->setTicks(chord->ticks());
                const auto tick = chord->tick(); auto* measure = chord->measure(); score->undoRemoveElement(chord); score->undoAddCR(rest, measure, tick); };
        }
    } else if (kind == "setDuration") {
        const int denominator = command["denominator"].toInt();
        if (!event || !exact(command, {"kind", "eventId", "denominator", "dots"}) || !integer(command["denominator"], 1, 64) || (denominator & (denominator - 1)) || !integer(command["dots"], 0, 2))
            return error(request, "INVALID_REQUEST", "Invalid duration.");
        const int dots = command["dots"].toInt();
        const Fraction target((1 << (dots + 1)) - 1, denominator * (1 << dots));
        if (target == event->ticks()) return reply(request, changed(false));
        const auto end = event->tick() + target;
        if (end > event->measure()->endTick() || !event->lyrics().empty() || !event->segment()->annotations().empty()) return error(request, "RHYTHM_CONFLICT", "The duration crosses a measure or annotation boundary.");
        auto cursor = event->endTick();
        while (cursor < end) {
            ChordRest* rest = nullptr;
            for (auto* s = event->measure()->first(); s; s = s->next()) if (s->segmentType() == SegmentType::ChordRest && s->tick() == cursor) {
                auto* candidate = s->element(event->track());
                if (candidate && candidate->isRest()) rest = toChordRest(candidate);
            }
            if (!rest || !safeEvent(rest) || !rest->lyrics().empty() || !rest->segment()->annotations().empty() || rest->endTick() <= cursor)
                return error(request, "RHYTHM_CONFLICT", "Lengthening requires contiguous unannotated explicit rests.");
            cursor = rest->endTick();
        }
        apply = [=] { score->changeCRlen(event, target, true); };
    } else if (kind == "setHarmony") {
        if (!item || !exact(command, {"kind", "anchorId", "text"}) || !validText(command["text"], 256, false))
            return error(request, "INVALID_TEXT", "Invalid chord symbol.");
        auto text = muse::String::fromQString(command["text"].toString());
        if (item->isHarmony()) {
            auto* harmony = toHarmony(item);
            if (!plain(harmony)) return error(request, "UNSAFE_EDIT", "Formatted chord symbols are protected.");
            if (harmony->plainText() == text) return reply(request, changed(false));
            apply = [=] { if (text.empty()) score->undoRemoveElement(harmony); else harmony->undoChangeProperty(Pid::TEXT, text); };
        } else if (event && !text.empty()) {
            for (auto* annotation : event->segment()->annotations()) if (annotation->isHarmony() && annotation->track() == event->track()) return error(request, "UNSAFE_EDIT", "Select the existing chord symbol explicitly.");
            apply = [=] { auto* harmony = Factory::createHarmony(event->segment()); harmony->setParent(event->segment()); harmony->setTrack(event->track()); harmony->setHarmony(text); score->undoAddElement(harmony); };
        } else return error(request, "INVALID_ELEMENT", "Select a chord-symbol anchor.");
    } else if (kind == "setLyric") {
        if (!item || !item->isChord() || !exact(command, {"kind", "chordId", "verse", "text", "syllabic"}) || !integer(command["verse"], 1, 8) || !validText(command["text"], 1024, true))
            return error(request, "INVALID_TEXT", "Invalid lyric.");
        const auto syllabic = command["syllabic"].toString();
        const std::map<QString, LyricsSyllabic> states{{"single", LyricsSyllabic::SINGLE}, {"begin", LyricsSyllabic::BEGIN}, {"middle", LyricsSyllabic::MIDDLE}, {"end", LyricsSyllabic::END}};
        if (!states.count(syllabic)) return error(request, "INVALID_TEXT", "Invalid lyric syllabic state.");
        auto* chord = toChord(item); const int verse = command["verse"].toInt() - 1;
        auto* lyric = chord->lyrics(verse); const auto text = muse::String::fromQString(command["text"].toString());
        if (lyric && (!plain(lyric) || lyric->ticks() != Fraction(0, 1))) return error(request, "UNSAFE_EDIT", "Formatted or extended lyrics are protected.");
        if ((!lyric && text.empty()) || (lyric && lyric->plainText() == text && lyric->syllabic() == states.at(syllabic))) return reply(request, changed(false));
        apply = [=] {
            if (lyric && text.empty()) score->undoRemoveElement(lyric);
            else if (lyric) { lyric->undoChangeProperty(Pid::TEXT, TextBase::plainToXmlText(text)); lyric->undoChangeProperty(Pid::SYLLABIC, int(states.at(syllabic))); }
            else { auto* created = Factory::createLyrics(chord); created->setParent(chord); created->setTrack(chord->track()); created->setVerse(verse); created->setSyllabic(states.at(syllabic)); created->setPlainText(text); score->undoAddElement(created); }
        };
    } else if (kind == "insertMeasures" || kind == "deleteMeasures") {
        if (!score->spanner().empty() || !score->excerpts().empty()) return error(request, "UNSAFE_EDIT", "Structural edits with spanners or linked parts are protected.");
        for (auto* m = score->firstMeasure(); m; m = m->nextMeasure()) if (m->ticks() != m->timesig() || m->repeatStart() || m->repeatEnd()) return error(request, "UNSAFE_EDIT", "Irregular or repeated measures are protected.");
        if (kind == "insertMeasures") {
            if (!exact(command, {"kind", "beforeMeasureId", "count"}) || !integer(command["count"], 1, 32) || score->nmeasures() + command["count"].toInt() > 2000) return error(request, "DOCUMENT_LIMIT", "Invalid measure insertion count.");
            Measure* before = nullptr;
            if (!command["beforeMeasureId"].isNull()) { auto found = context->ids.find(command["beforeMeasureId"].toString()); if (found == context->ids.end() || !found->second->isMeasure()) return error(request, "INVALID_ELEMENT", "Select a current measure."); before = toMeasure(found->second); }
            const int count = command["count"].toInt();
            apply = [=] { for (int i = 0; i < count; ++i) score->insertMeasure(before); };
        } else {
            if (!exact(command, {"kind", "firstMeasureId", "lastMeasureId"})) return error(request, "INVALID_REQUEST", "Invalid measure range.");
            auto first = context->ids.find(command["firstMeasureId"].toString()), last = context->ids.find(command["lastMeasureId"].toString());
            if (first == context->ids.end() || last == context->ids.end() || !first->second->isMeasure() || !last->second->isMeasure()) return error(request, "INVALID_ELEMENT", "Select current measure endpoints.");
            auto* begin = toMeasure(first->second); auto* finish = toMeasure(last->second);
            int count = 0; bool found = false;
            for (auto* m = begin; m; m = m->nextMeasure()) { ++count; if (m == finish) { found = true; break; } }
            if (!found || count >= int(score->nmeasures())) return error(request, "UNSAFE_EDIT", "Keep at least one measure and use forward range order.");
            apply = [=] { score->deleteMeasures(begin, finish, false); };
        }
    } else return error(request, "INVALID_REQUEST", "Unknown native command.");
    const auto previous = score->undoStack()->currentIndex();
    score->startCmd(muse::TranslatableString::untranslatable("Browser score edit"));
    apply();
    score->endCmd(false, true);
    const auto current = score->undoStack()->currentIndex();
    if (current == previous) return reply(request, changed(false));
    context->tokens.resize(current); context->token = QString("state:%1").arg(++context->nextToken); context->tokens.push_back(context->token);
    invalidate(); return reply(request, changed(true));
}
}

extern "C" {
EMSCRIPTEN_KEEPALIVE WasmResBytes mw_info() {
    return mw::json({{"buildId", "development-native-bridge"}, {"protocolVersion", 1}, {"nativeBaseVersion", "4.7.5"},
      {"supportedSchemas", QJsonArray{}}, {"fontIds", QJsonArray{"Leland", "Edwin"}}, {"capabilities", QJsonObject{}}});
}
EMSCRIPTEN_KEEPALIVE WasmResBytes mw_open(const char* metadata, uint32_t metadataBytes, const char* data, uint32_t dataBytes) {
    const auto request = mw::parse(metadata, metadataBytes);
    if (mw::context || !mw::exact(request, {"sessionId", "name", "format"}) || !request["sessionId"].isString() ||
        !request["name"].isString() || !data || dataBytes == 0 || dataBytes > 20 * 1024 * 1024 ||
        (request["format"] != "mscz" && request["format"] != "mscx")) return mw::error(request, "INVALID_REQUEST", "Invalid native open request.");
    auto format = request["format"].toString().toUtf8();
    WasmResBytes result = _load(format.constData(), data, dataBytes, true);
    uint32_t code = 0, size = 0, pointer = 0;
    memcpy(&code, result, 4); memcpy(&size, result + 4, 4);
    if (code == 0 && size == 4) memcpy(&pointer, result + 8, 4);
    free(const_cast<uint8_t*>(result));
    if (!pointer) return mw::error(request, "INVALID_FILE", "The native reader could not open this score.");
    mw::context = std::make_unique<mw::Context>();
    mw::context->score = reinterpret_cast<mu::engraving::MasterScore*>(pointer);
    mw::context->session = request["sessionId"].toString(); mw::context->name = request["name"].toString(); mw::context->format = request["format"].toString();
    mw::handle = ++mw::nextHandle;
    return mw::json({{"handle", double(mw::handle)}, {"snapshot", mw::snapshot()}});
}
EMSCRIPTEN_KEEPALIVE WasmResBytes mw_dispatch(uint32_t handle, const char* data, uint32_t bytes) {
    auto request = mw::parse(data, bytes);
    if (!mw::context || handle != mw::handle || request["sessionId"] != mw::context->session || request["protocol"] != 1)
      return mw::error(request, "INVALID_REQUEST", "Invalid native session.");
    if ((!mw::exact(request, {"protocol", "requestId", "sessionId", "method", "params"}) && !mw::exact(request, {"protocol", "requestId", "sessionId", "expectedRevision", "method", "params"})) ||
        !request["requestId"].isString() || request["requestId"].toString().size() > 128 || !request["method"].isString() || !request["params"].isObject()) return mw::error(request, "INVALID_REQUEST", "Invalid native request envelope.");
    makeCurrent(mw::context->score);
    const auto method = request["method"].toString(); const auto params = request["params"].toObject();
    if ((request.contains("expectedRevision") && request["expectedRevision"] != mw::context->revision) ||
        ((method == "execute" || method == "undo" || method == "redo") && !request.contains("expectedRevision"))) return mw::error(request, "STALE_REVISION", "Refresh the current native revision.");
    if (method == "execute" && mw::exact(params, {"command"}) && params["command"].isObject()) return mw::execute(request, params["command"].toObject());
    if ((method == "undo" || method == "redo") && params.isEmpty()) {
        auto* score = mw::context->score; const bool undo = method == "undo";
        if (undo ? !score->undoStack()->canUndo() : !score->undoStack()->canRedo()) return mw::error(request, "NO_HISTORY", "There is no native history in this direction.");
        mu::engraving::EditData edit; score->undoRedo(undo, &edit);
        const auto index = score->undoStack()->currentIndex();
        if (index >= mw::context->tokens.size()) return mw::error(request, "ENGINE_CRASH", "Native history token mismatch.");
        mw::context->token = mw::context->tokens[index]; mw::invalidate();
        return mw::reply(request, mw::changed(true));
    }
    if (method == "snapshot" && params.isEmpty()) return mw::reply(request, mw::snapshot());
    if (method == "select" && mw::exact(params, {"id"})) {
        if (params["id"].isNull()) { mw::context->selected.clear(); return mw::reply(request, QJsonValue::Null); }
        auto entry = mw::context->ids.find(params["id"].toString());
        if (entry == mw::context->ids.end()) return mw::error(request, "INVALID_ELEMENT", "Select a current native object.");
        mw::context->selected = entry->first;
        return mw::reply(request, QJsonObject{{"id", entry->first}, {"kind", QString::fromUtf8(entry->second->typeName()).toLower()},
          {"label", QString::fromUtf8(entry->second->typeName())}, {"capabilities", mw::capabilities()}});
    }
    if (method == "queryMeasure" && mw::exact(params, {"measureId"})) {
        auto entry = mw::context->ids.find(params["measureId"].toString());
        if (entry == mw::context->ids.end() || !entry->second->isMeasure()) return mw::error(request, "INVALID_ELEMENT", "Select a current measure.");
        return mw::reply(request, mw::measureView(mu::engraving::toMeasure(entry->second)));
    }
    if (method == "layout" && params.isEmpty()) {
        mw::context->score->setLayoutAll(); mw::context->score->update(); ++mw::context->layoutRevision;
        QJsonArray pages; int index = 0;
        for (auto* page : mw::context->score->pages()) {
            const auto rectangle = page->pageBoundingRect();
            pages.append(QJsonObject{{"index", index++}, {"width", rectangle.width()}, {"height", rectangle.height()}});
        }
        return mw::reply(request, QJsonObject{{"contentRevision", mw::context->revision}, {"layoutRevision", mw::context->layoutRevision}, {"unit", "enginePage"}, {"pages", pages}});
    }
    if (method == "renderPage" && mw::exact(params, {"page", "layoutRevision"})) {
        if (params["layoutRevision"] != mw::context->layoutRevision) return mw::error(request, "STALE_LAYOUT", "Refresh the page layout.");
        if (!mw::integer(params["page"], 0, int(mw::context->score->pages().size()) - 1)) return mw::error(request, "INVALID_REQUEST", "Invalid page.");
        const int page = params["page"].toInt();
        WasmResBytes result = _saveSvg(reinterpret_cast<uintptr_t>(mw::context->score), page, true, -1);
        uint32_t code = 0, size = 0; memcpy(&code, result, 4); memcpy(&size, result + 4, 4);
        QByteArray svg(reinterpret_cast<const char*>(result + 8), size); free(const_cast<uint8_t*>(result));
        if (code || size > 32 * 1024 * 1024) return mw::error(request, "DOCUMENT_LIMIT", "The rendered page is too large.");
        return mw::reply(request, QJsonObject{{"contentRevision", mw::context->revision}, {"layoutRevision", mw::context->layoutRevision},
          {"page", page}, {"bounds", mw::bounds(mw::context->score->pages()[page])}, {"svg", QString::fromUtf8(svg)}});
    }
    if (method == "hitTest" && mw::exact(params, {"page", "x", "y", "layoutRevision"})) {
        if (params["layoutRevision"] != mw::context->layoutRevision) return mw::error(request, "STALE_LAYOUT", "Refresh the page layout.");
        if (!mw::integer(params["page"], 0, int(mw::context->score->pages().size()) - 1) || !params["x"].isDouble() || !params["y"].isDouble()) return mw::error(request, "INVALID_REQUEST", "Invalid page point.");
        QJsonArray candidates;
        for (auto* measure = mw::context->score->firstMeasure(); measure; measure = measure->nextMeasure()) mw::measureView(measure);
        for (const auto& [id, item] : mw::context->ids) {
            const auto rectangle = mw::bounds(item);
            if (rectangle["page"] != params["page"]) continue;
            const double x = params["x"].toDouble(), y = params["y"].toDouble();
            if (x >= rectangle["x"].toDouble() && x <= rectangle["x"].toDouble() + rectangle["width"].toDouble() &&
                y >= rectangle["y"].toDouble() && y <= rectangle["y"].toDouble() + rectangle["height"].toDouble())
                candidates.append(QJsonObject{{"id", id}, {"kind", QString::fromUtf8(item->typeName()).toLower()},
                  {"label", QString::fromUtf8(item->typeName())}, {"bounds", rectangle}});
        }
        return mw::reply(request, QJsonObject{{"layoutRevision", mw::context->layoutRevision}, {"candidates", candidates}});
    }
    return mw::error(request, "UNSUPPORTED_FEATURE", "This native operation is not implemented yet.");
}
EMSCRIPTEN_KEEPALIVE WasmResBytes mw_export(uint32_t handle, const char* data, uint32_t bytes) {
    auto request = mw::parse(data, bytes);
    if (!mw::context || handle != mw::handle || request["sessionId"] != mw::context->session ||
        request["expectedRevision"] != mw::context->revision) return mw::error(request, "STALE_REVISION", "Refresh the document before exporting.");
    // Native writer proof only. Production packaging/preservation authorization remains separate.
    return _saveMsc(reinterpret_cast<uintptr_t>(mw::context->score), true, -1);
}
EMSCRIPTEN_KEEPALIVE WasmResBytes mw_close(uint32_t handle) {
    if (mw::context && handle == mw::handle) { destroy(reinterpret_cast<uintptr_t>(mw::context->score)); mw::context.reset(); }
    return mw::json({});
}
}
