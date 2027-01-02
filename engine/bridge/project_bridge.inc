// GPL-3.0-only. Included at the end of pinned web/main.cpp to reuse its owning
// project registry and native load/render/write paths without duplicating ownership.
#include <QJsonDocument>
#include <QJsonObject>
#include <QJsonArray>
#include <QDataStream>
#include <QCryptographicHash>
#include <set>
#include <cctype>
#include <malloc.h>
#include "engraving/dom/measure.h"
#include "engraving/dom/segment.h"
#include "engraving/dom/chord.h"
#include "engraving/dom/note.h"
#include "engraving/dom/rest.h"
#include "engraving/dom/lyrics.h"
#include "engraving/dom/harmony.h"
#include "engraving/dom/keysig.h"
#include "engraving/dom/staff.h"
#include "engraving/dom/part.h"
#include "engraving/dom/page.h"
#include "engraving/dom/system.h"
#include "engraving/dom/pitchspelling.h"
#include "engraving/dom/accidental.h"
#include "engraving/dom/articulation.h"
#include "engraving/dom/slur.h"
#include "engraving/dom/stafftype.h"
#include "engraving/dom/utils.h"
#include "engraving/types/symnames.h"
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
    std::vector<QString> tokens { "initial" };
    uint32_t nextToken = 0;
    size_t baselineBytes = 0;
    QJsonObject summary;
    std::map<QString, EngravingItem*> ids;
    std::map<EngravingItem*, QString> reverse;
};
static std::unique_ptr<Context> context;
static uint32_t nextHandle = 0;
static uint32_t handle = 0;
static WasmRes json(const QJsonObject& value) { return WasmRes(QJsonDocument(value).toJson(QJsonDocument::Compact)); }
static QJsonObject fraction(const Fraction& value,bool canonical=true) {
    const auto result=canonical?value.reduced():value;
    return {{"numerator", double(result.numerator())}, {"denominator", double(result.denominator())}};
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
    return {{"allowed", false}, {"reasonCode", "UNSUPPORTED_NOTATION"}, {"explanation", "This edit is restricted to preserve complex notation, linked parts or score structure."}};
}
static bool safeEvent(ChordRest* event);
static QJsonObject capabilities(EngravingItem* target = nullptr) {
    QJsonObject commands;
    auto* event = target && target->isNote() ? toNote(target)->chord() : target && target->isChordRest() ? toChordRest(target) : nullptr;
    const bool permitted = !event || safeEvent(event);
    for (const auto* kind : {"setPitch", "shiftPitch", "dragPitch", "setArticulation", "setSlur", "setDuration", "replaceRest", "addChordTone", "removeNote", "setHarmony", "setLyric", "insertMeasures", "deleteMeasures"}) commands[kind] = permitted ? QJsonObject{{"allowed", true}} : denied();
    if (!context->score->spanner().empty() || !context->score->excerpts().empty()) { commands["insertMeasures"] = denied(); commands["deleteMeasures"] = denied(); }
    if(!target)for(auto* measure=context->score->firstMeasure();measure;measure=measure->nextMeasure())if(measure->ticks()!=measure->timesig()||measure->repeatStart()||measure->repeatEnd()){commands["insertMeasures"]=denied();commands["deleteMeasures"]=denied();break;}
    commands["exportMscz"] = QJsonObject{{"allowed", true}}; commands["exportMscx"] = QJsonObject{{"allowed", true}};
    commands["transposeScore"] = target ? denied() : QJsonObject{{"allowed", true}};
    return commands;
}
static bool safeEvent(ChordRest* event) {
    if (!event || event->tuplet() || event->staffMove() || !event->staff()->isPitchedStaff(event->tick())) return false;
    if (event->isChord()) {
        auto* chord = toChord(event);
        if (chord->noteType() != NoteType::NORMAL || !chord->graceNotes().empty() || chord->tremoloTwoChord()) return false;
        for (auto* note : chord->notes()) if (note->tuning()!=0.0 || Accidental::isMicrotonal(note->accidentalType()) || note->tieFor() || note->tieBack() || !note->spannerFor().empty() || !note->spannerBack().empty()) return false;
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
static bool invariants() {
    if (!context || context->score->nstaves() == 0 || context->score->nstaves() > 32 || context->score->nmeasures() == 0 || context->score->nmeasures() > 2000) return false;
    for (auto* measure = context->score->firstMeasure(); measure; measure = measure->nextMeasure()) {
        std::vector<Fraction> ends(context->score->nstaves() * 4, measure->tick());
        for (auto* segment = measure->first(); segment; segment = segment->next()) {
            if (segment->segmentType() != SegmentType::ChordRest) continue;
            for (size_t track = 0; track < ends.size(); ++track) {
                auto* item = segment->element(track);
                if (!item || !item->isChordRest()) continue;
                auto* event = toChordRest(item);
                if (event->actualTicks() <= Fraction(0, 1) || event->tick() < ends[track] || event->endTick() > measure->endTick()) return false;
                ends[track] = event->endTick();
                if (item->isChord()) {
                    if (toChord(item)->notes().empty()) return false;
                    for (auto* note : toChord(item)->notes()) if (note->pitch() < 0 || note->pitch() > 127 || note->tpc1() < TPC_MIN || note->tpc1() > TPC_MAX || note->tpc2() < TPC_MIN || note->tpc2() > TPC_MAX) return false;
                }
            }
        }
    }
    return true;
}
static QJsonArray measureIds() {
    QJsonArray measures;
    for (auto* measure = context->score->firstMeasure(); measure; measure = measure->nextMeasure()) {
        measures.append(id(measure));
    }
    return measures;
}
static QJsonValue selection() {
    auto* item=context->score->getSelectedElement();
    if(!item || !(item->isNote()||item->isChordRest()||item->isHarmony()||item->isLyrics()))return QJsonValue::Null;
    return QJsonObject{{"id",id(item)},{"kind",QString::fromUtf8(item->typeName()).toLower()},{"label",QString::fromUtf8(item->typeName())},{"capabilities",capabilities(item)}};
}
static void invalidate() {
    context->ids.clear(); context->reverse.clear();
    context->summary = {};
    ++context->revision; ++context->layoutRevision;
}
static QJsonObject changed(bool didChange) {
    return {{"changed", didChange}, {"contentToken", context->token}, {"changedMeasureIds", didChange ? measureIds() : QJsonArray{}},
      {"selection", selection()}, {"canUndo", context->score->undoStack()->canUndo()},
      {"canRedo", context->score->undoStack()->canRedo()}, {"capabilities", capabilities()}};
}
static QVariant canonicalStyleValue(const QVariant& value) {
    // MuseScore's native XML writer emits six significant decimal digits.
    // Compare at that wire precision; pitches and musical fractions remain exact.
    auto real=[](double number){return QString::number(number,'g',6);};
    if(value.metaType().id()==QMetaType::Double||value.metaType().id()==QMetaType::Float)return QString("real:")+real(value.toDouble());
    if(value.metaType().id()==QMetaType::QPointF){const auto point=value.toPointF();return QString("point:")+real(point.x())+","+real(point.y());}
    if(value.metaType().id()==QMetaType::QSizeF){const auto size=value.toSizeF();return QString("size:")+real(size.width())+","+real(size.height());}
    return value;
}
static QString styleSignature(Score* score) {
    QByteArray bytes; QDataStream stream(&bytes, QIODevice::WriteOnly);
    for (int index = 0; index < int(Sid::STYLES); ++index) stream << canonicalStyleValue(score->style().styleV(Sid(index)).toQVariant());
    return QString::fromLatin1(QCryptographicHash::hash(bytes,QCryptographicHash::Sha256).toHex());
}
static QString musicalSignature(Score* score, const QString& style) {
    QByteArray bytes; QDataStream stream(&bytes,QIODevice::WriteOnly); stream << style;
    auto duration=[&stream](const Fraction& value){const auto reduced=value.reduced();stream<<qint64(reduced.numerator())<<qint64(reduced.denominator());};
    for(auto* measure=score->firstMeasure();measure;measure=measure->nextMeasure()) {
        duration(measure->ticks());stream << qint64(measure->timesig().numerator()) << qint64(measure->timesig().denominator());
        for(auto* segment=measure->first();segment;segment=segment->next()) {
            if(segment->segmentType()!=SegmentType::ChordRest) continue;
            for(size_t track=0;track<score->nstaves()*4;++track) {
                auto* item=segment->element(track);if(!item||!item->isChordRest())continue;auto* event=toChordRest(item);
                stream << quint32(track);duration(segment->tick());duration(event->actualTicks());stream << item->isChord();
                if(item->isChord()){
                  for(auto* note:toChord(item)->notes())stream << note->pitch() << note->tpc1() << note->tpc2() << note->tuning() << bool(note->tieFor()) << bool(note->tieBack());
                  for(auto* articulation:toChord(item)->articulations())stream << int(articulation->symId());
                }
                for(auto* lyric:event->lyrics()){stream << lyric->verse() << lyric->plainText().toQString() << int(lyric->syllabic());duration(lyric->ticks());}
                for(auto* annotation:segment->annotations())if(annotation->isHarmony()&&annotation->track()==track)stream << toHarmony(annotation)->harmonyName().toQString() << toHarmony(annotation)->rootTpc() << toHarmony(annotation)->bassTpc();
            }
        }
    }
    for(const auto& entry:score->spanner())if(entry.second->isSlur()){duration(entry.second->tick());duration(entry.second->tick2());stream << quint32(entry.second->track()) << quint32(entry.second->track2());}
    return QString::fromLatin1(QCryptographicHash::hash(bytes,QCryptographicHash::Sha256).toHex());
}
static QJsonObject scoreSummary() {
    if (!context->summary.isEmpty()) return context->summary;
    QJsonArray staves, parts, linked;
    for (auto* excerpt : context->score->excerpts()) {
        auto* score = excerpt->excerptScore();
        linked.append(musicalSignature(score, styleSignature(score)));
    }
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
    const auto style = styleSignature(context->score);
    context->summary = {{"title", context->name}, {"parts", parts}, {"staves", staves}, {"measureIds", measureIds()},
        {"styleSignature", style}, {"notationSignature", musicalSignature(context->score, style)}, {"linkedPartSignatures", linked}};
    return context->summary;
}
static QJsonObject snapshot() {
    return {{"score", scoreSummary()}, {"selection", selection()}, {"canUndo", context->score->undoStack()->canUndo()},
        {"canRedo", context->score->undoStack()->canRedo()}, {"contentToken", context->token}, {"capabilities", capabilities()}};
}
static QJsonObject bounds(EngravingItem* item) {
    const auto rectangle = item->pageBoundingRect();
    auto* page = item->isPage() ? item : item->findAncestor(ElementType::PAGE);
    int pageIndex = -1;
    for (size_t index = 0; index < context->score->pages().size(); ++index) if (context->score->pages()[index] == page) pageIndex = int(index);
    return {{"page", pageIndex}, {"x", rectangle.x()}, {"y", rectangle.y()}, {"width", rectangle.width()}, {"height", rectangle.height()}};
}
static QJsonObject noteView(Note* note) {
    const auto transpose = note->staff()->transpose(note->tick());
    const int written = note->pitch() - transpose.chromatic;
    return {{"id", id(note)}, {"soundingMidi", note->pitch()},
        {"dragStep",note->spatium()*note->staff()->staffType(note->tick())->lineDistance().val()*0.5},
        {"writtenPitch", QJsonObject{{"step", QString("CDEFGAB").mid(tpc2step(note->tpc2()), 1)},
          {"alter", tpc2alterByKey(note->tpc2(), Key::C)}, {"octave", (written - tpc2alterByKey(note->tpc2(), Key::C)) / 12 - 1}}},
        {"bounds", bounds(note)}, {"capabilities", capabilities(note)}};
}
static QJsonObject measureView(Measure* measure) {
    QJsonArray events;
    for (auto* segment = measure->first(); segment; segment = segment->next()) {
        if (segment->segmentType() != SegmentType::ChordRest) continue;
        for (size_t track = 0; track < context->score->nstaves() * 4; ++track) {
            auto* item = segment->element(track);
            if (!item || (!item->isChord() && !item->isRest())) continue;
            auto* event = toChordRest(item);
            QJsonArray notes, harmonies, lyrics, articulations, slurs;
            if(item->isChord())for(auto* articulation:toChord(item)->articulations())articulations.append(QString::fromUtf8(SymNames::nameForSymId(articulation->symId()).ascii()));
            for(const auto& entry:context->score->spanner())if(entry.second->isSlur()&&entry.second->startElement()==event&&entry.second->endElement()&&entry.second->endElement()->findMeasure())slurs.append(QJsonObject{{"endMeasureId",id(entry.second->endElement()->findMeasure())}});
            if (item->isChord()) for (auto* note : toChord(item)->notes()) notes.append(noteView(note));
            for (auto* lyric : event->lyrics()) lyrics.append(QJsonObject{{"id", id(lyric)}, {"verse", lyric->verse() + 1},
                {"plainText", lyric->plainText().toQString()}, {"syllabic", int(lyric->syllabic())}, {"hasMelisma", lyric->ticks() != Fraction(0, 1)}, {"bounds", bounds(lyric)}});
            for (auto* annotation : segment->annotations()) if (annotation->isHarmony() && annotation->track() == track) {
                auto* harmony = toHarmony(annotation);
                const int root=harmony->rootTpc();
                const auto rootPitch=tpcIsValid(root)?QJsonValue(QJsonObject{{"step",QString("CDEFGAB").mid(tpc2step(root),1)},{"alter",tpc2alterByKey(root,Key::C)}}):QJsonValue::Null;
                harmonies.append(QJsonObject{{"id", id(harmony)}, {"plainText", harmony->harmonyName().toQString()}, {"root",rootPitch}, {"bounds", bounds(harmony)}});
            }
            events.append(QJsonObject{{"id", id(event)}, {"measureId", id(measure)}, {"staffId", QString("staff:%1").arg(track / 4)},
                {"voice", int(track % 4)}, {"kind", item->isChord() ? "chord" : "rest"},
                {"offset", fraction(segment->tick() - measure->tick())}, {"duration", fraction(event->actualTicks())},
                {"notes", notes}, {"articulations",articulations}, {"slurs",slurs}, {"harmonies", harmonies}, {"lyrics", lyrics}, {"bounds", bounds(event)}, {"capabilities", capabilities(event)}});
        }
    }
    return {{"id", id(measure)}, {"displayNumber", QString::number(measure->no() + 1)}, {"actualDuration", fraction(measure->ticks())}, {"timeSignature",fraction(measure->timesig(),false)}, {"events", events}};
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

static bool standardSignature(const KeySigEvent& signature) {
    const auto fifths = int(signature.concertKey());
    return !signature.custom() && !signature.isAtonal() && fifths >= -7 && fifths <= 7;
}

static bool hasMicrotonalNote(const Chord* chord) {
    for (auto* note : chord->notes()) {
        if (note->tuning() != 0.0 || Accidental::isMicrotonal(note->accidentalType())) return true;
    }
    for (auto* grace : chord->graceNotes()) {
        if (hasMicrotonalNote(grace)) return true;
    }
    return false;
}

static const char* transposeRestriction(Score* score) {
    const Fraction start(0, 1);
    Key source = Key::INVALID;
    for (auto* staff : score->staves()) {
        if (!staff->isPitchedStaff(start)) continue;
        const auto signature = staff->keySigEvent(start);
        if (!standardSignature(signature) ||
            (source != Key::INVALID && source != signature.concertKey())) {
            return "Transposition requires a common opening concert key signature.";
        }
        source = signature.concertKey();
    }
    if (source == Key::INVALID) return "This score has no pitched staff at the start.";
    for (auto* measure = score->firstMeasure(); measure; measure = measure->nextMeasure()) {
        for (auto* segment = measure->first(); segment; segment = segment->next()) {
            for (auto* item : segment->elist()) {
                if (!item) continue;
                if (item->isKeySig() && !standardSignature(toKeySig(item)->keySigEvent())) {
                    return "Custom or atonal key signatures cannot be transposed.";
                }
                if (item->isChord() && hasMicrotonalNote(toChord(item))) {
                    return "Microtonal notes cannot be transposed.";
                }
            }
            for (auto* item : segment->annotations()) {
                if (item->isFretDiagram()) return "Scores with fretboard diagrams cannot be transposed.";
            }
        }
    }
    return nullptr;
}

static WasmRes execute(const QJsonObject& request, const QJsonObject& command) {
    auto* score = context->score;
    while (size_t(mallinfo().uordblks) > context->baselineBytes + 56 * 1024 * 1024 && score->undoStack()->discardOldestApplied()) context->tokens.erase(context->tokens.begin());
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
    bool applySucceeded = true;
    if (kind == "transposeScore") {
        if (!exact(command, {"kind", "fifths"}) || !integer(command["fifths"], -7, 7)) {
            return error(request, "INVALID_REQUEST", "Choose a standard key signature.");
        }
        if (const auto* reason = transposeRestriction(score)) return error(request, "UNSAFE_EDIT", reason);
        const auto target = static_cast<Key>(command["fifths"].toInt());
        apply = [score, target, &applySucceeded] {
            score->cmdSelectAll();
            applySucceeded = score->selection().isRange() &&
                Transpose::transpose(score, TransposeMode::TO_KEY, TransposeDirection::CLOSEST,
                                     target, 0, true, true, true);
            score->deselectAll();
        };
    } else if (kind == "setPitch" || kind == "shiftPitch" || kind == "dragPitch" || kind == "replaceRest" || kind == "addChordTone") {
        if (!event) return error(request, "INVALID_ELEMENT", "Select a note, chord or explicit rest.");
        int pitch = -1, tpc1 = TPC_INVALID, tpc2 = TPC_INVALID;
        const auto transpose = event->staff()->transpose(event->tick());
        if(kind=="dragPitch"){
            if(!item->isNote()||!exact(command,{"kind","noteId","steps"})||!integer(command["steps"],-28,28))return error(request,"INVALID_REQUEST","Invalid pitch drag.");
            if(!command["steps"].toInt())return reply(request,changed(false));
            auto* note=toNote(item);const int line=note->line()-command["steps"].toInt();bool invalid=false;
            auto accidental=event->measure()->findAccidental(event->segment(),event->staffIdx(),line,invalid);
            if(invalid)accidental=AccidentalVal::NATURAL;
            const int step=absStep(line,event->staff()->clef(event->tick()));
            if(step<0)return error(request,"INVALID_PITCH","Pitch is outside the supported range.");
            pitch=step2pitch(step)+(step/7)*12+int(accidental);tpc1=step2tpc(step%7,accidental);tpc2=tpc1;
            if(note->concertPitch())tpc2=note->transposeTpc(tpc1);else {pitch+=transpose.chromatic;tpc1=note->transposeTpc(tpc2);}
        } else if (kind == "shiftPitch") {
            if (!item->isNote() || !exact(command, {"kind", "noteId", "semitones"}) ||
                !integer(command["semitones"], -12, 12) || (abs(command["semitones"].toInt()) != 1 && abs(command["semitones"].toInt()) != 12))
                return error(request, "INVALID_REQUEST", "Invalid pitch shift.");
            auto* note = toNote(item); pitch = note->pitch() + command["semitones"].toInt();
            tpc1 = abs(command["semitones"].toInt()) == 12 ? note->tpc1() : pitch2tpc(pitch, note->staff()->key(note->tick()), command["semitones"].toInt()>0?Prefer::SHARPS:Prefer::FLATS);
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
        if (kind == "setPitch" || kind == "shiftPitch" || kind=="dragPitch") {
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
        const bool breve=command["denominator"].toDouble()==0.5; const int denominator=breve?1:command["denominator"].toInt();
        if (!event || !exact(command, {"kind", "eventId", "denominator", "dots"}) || (!breve&&!integer(command["denominator"], 1, 64)) || (denominator & (denominator - 1)) || !integer(command["dots"], 0, 2))
            return error(request, "INVALID_REQUEST", "Invalid duration.");
        const int dots = command["dots"].toInt();
        const Fraction target(((1 << (dots + 1)) - 1)*(breve?2:1), denominator * (1 << dots));
        if (target == event->ticks()) return reply(request, changed(false));
        const auto end = event->tick() + target;
        if (!event->lyrics().empty() || !event->segment()->annotations().empty()) return error(request, "RHYTHM_CONFLICT", "The duration crosses an annotation boundary.");
        for(const auto& entry:score->spanner())if(entry.second->tick()<end&&entry.second->tick2()>=event->tick())return error(request,"UNSAFE_EDIT","Duration changes intersecting a spanner are protected.");
        if(end>event->measure()->endTick())for(auto* m=event->measure();m&&m->tick()<end;m=m->nextMeasure())if(m->ticks()!=m->timesig()||m->repeatStart()||m->repeatEnd())return error(request,"RHYTHM_CONFLICT","Repeated or irregular measure boundaries are protected.");
        int append=0;auto extraEnd=score->lastMeasure()->endTick();
        while(extraEnd<end){if(!score->excerpts().empty()||!score->spanner().empty()||++append>8||score->nmeasures()+append>2000||score->lastMeasure()->ticks()!=score->lastMeasure()->timesig()||score->lastMeasure()->repeatEnd())return error(request,"UNSAFE_EDIT","Cannot extend this score safely.");extraEnd+=score->lastMeasure()->timesig();}
        auto cursor = event->endTick();
        while (cursor < end) {
            ChordRest* rest = nullptr;
            if(cursor>=score->lastMeasure()->endTick())break;
            for (auto* s = event->segment(); s; s = s->next1()) if (s->segmentType() == SegmentType::ChordRest && s->tick() == cursor) {
                auto* candidate = s->element(event->track());
                if (candidate && candidate->isRest()) rest = toChordRest(candidate);
            }
            if (!rest || !safeEvent(rest) || !rest->lyrics().empty() || !rest->segment()->annotations().empty() || rest->endTick() <= cursor)
                return error(request, "RHYTHM_CONFLICT", "Lengthening requires contiguous unannotated explicit rests.");
            cursor = rest->endTick();
        }
        apply = [=] {for(int i=0;i<append;++i)score->insertMeasure(nullptr);score->changeCRlen(event, target, true); };
    } else if(kind=="setArticulation"){
        const std::map<QString,SymId> symbols{{"accent",SymId::articAccentAbove},{"staccato",SymId::articStaccatoAbove},{"tenuto",SymId::articTenutoAbove},{"marcato",SymId::articMarcatoAbove}};
        const auto name=command["articulation"].toString();
        if(!event||!event->isChord()||!exact(command,{"kind","chordId","articulation"})||!symbols.count(name))return error(request,"INVALID_REQUEST","Select an ordinary chord and articulation.");
        const auto symbol=symbols.at(name);
        apply=[=]{auto* articulation=Factory::createArticulation(toChord(event));articulation->setSymId(symbol);if(!score->toggleArticulation(event,articulation))delete articulation;};
    } else if(kind=="setSlur"){
        if(!event||!event->isChord()||!exact(command,{"kind","chordId","enabled"})||!command["enabled"].isBool())return error(request,"INVALID_REQUEST","Select a chord for a slur.");
        std::vector<Spanner*> existing;for(const auto& entry:score->spanner())if(entry.second->isSlur()&&entry.second->startElement()==event)existing.push_back(entry.second);
        const bool enabled=command["enabled"].toBool();
        if(existing.size()>1)return error(request,"UNSAFE_EDIT","Multiple starting slurs require explicit desktop editing.");
        if(!existing.empty()){auto* slur=toSlur(existing.front());if(slur->isHammerOnPullOff()||slur->isIncoming()||slur->isOutgoing()||!slur->endElement())return error(request,"UNSAFE_EDIT","Specialized or partial slurs are protected.");}
        if((enabled&&!existing.empty())||(!enabled&&existing.empty()))return reply(request,changed(false));
        if(!enabled){auto* slur=existing.front();apply=[=]{score->undoRemoveElement(slur);};}
        else{
            ChordRest* next=nullptr;for(auto* segment=event->segment()->next1();segment;segment=segment->next1()){auto* candidate=segment->element(event->track());if(candidate&&candidate->isChord()){next=toChordRest(candidate);break;}}
            if(!next||!safeEvent(next))return error(request,"UNSAFE_EDIT","A following ordinary chord in the same voice is required.");
            for(auto* m=event->measure();m&&m->tick()<=next->tick();m=m->nextMeasure())if(m->repeatEnd()||m->repeatStart())return error(request,"UNSAFE_EDIT","Slurs across repeat boundaries are protected.");
            apply=[=]{score->addSlur(event,next,nullptr);};
        }
    } else if (kind == "setHarmony") {
        if (!item || !exact(command, {"kind", "anchorId", "text"}) || !validText(command["text"], 256, false))
            return error(request, "INVALID_TEXT", "Invalid chord symbol.");
        auto text = muse::String::fromQString(command["text"].toString().replace(QChar(0x266d),"b").replace(QChar(0x266f),"#"));
        if (item->isHarmony()) {
            auto* harmony = toHarmony(item);
            if (!plain(harmony)) return error(request, "UNSAFE_EDIT", "Formatted chord symbols are protected.");
            if (harmony->harmonyName() == text) return reply(request, changed(false));
            apply = [=] { if (text.empty()) score->undoRemoveElement(harmony); else { auto* replacement=harmony->clone(); replacement->setPlainText(text); replacement->setHarmony(text); score->undoChangeElement(harmony,replacement);score->select(replacement,SelectType::SINGLE,0); } };
        } else if (event && !text.empty()) {
            for (auto* annotation : event->segment()->annotations()) if (annotation->isHarmony() && annotation->track() == event->track()) return error(request, "UNSAFE_EDIT", "Select the existing chord symbol explicitly.");
            apply = [=] { auto* harmony = Factory::createHarmony(event->segment()); harmony->setParent(event->segment()); harmony->setTrack(event->track()); harmony->setPlainText(text); harmony->setHarmony(text); score->undoAddElement(harmony);score->select(harmony,SelectType::SINGLE,0); };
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
    auto* selected=score->getSelectedElement();
    if(item&&!(selected&&selected->isNote()&&event&&toNote(selected)->chord()==event))score->select(item,SelectType::SINGLE,0);
    score->startCmd(muse::TranslatableString::untranslatable("Browser score edit"));
    apply();
    if (!applySucceeded || !invariants() || size_t(mallinfo().uordblks) > context->baselineBytes + 64 * 1024 * 1024) {
        score->endCmd(true, true);
        if (!invariants()) return error(request, "ENGINE_CRASH", "Native rollback invariants failed.");
        if (!applySucceeded) return error(request, "UNSAFE_EDIT", "The score cannot be transposed to that key within the supported pitch range.");
        return error(request, "UNSAFE_EDIT", "The edit was rolled back because it violated score invariants.");
    }
    score->endCmd(false, true);
    const auto current = score->undoStack()->currentIndex();
    if (current == previous) return reply(request, changed(false));
    context->tokens.resize(current); context->token = QString("state:%1").arg(++context->nextToken); context->tokens.push_back(context->token);
    while (score->undoStack()->size() > 100 && score->undoStack()->discardOldestApplied()) context->tokens.erase(context->tokens.begin());
    invalidate(); return reply(request, changed(true));
}
}

extern "C" {
EMSCRIPTEN_KEEPALIVE WasmResBytes mw_styleAudit(uint32_t handle) {
    if(!mw::context||handle!=mw::handle)return mw::json({});
    QJsonObject values;
    for(int i=0;i<int(mu::engraving::Sid::STYLES);i++){
        const auto value=mw::canonicalStyleValue(mw::context->score->style().styleV(mu::engraving::Sid(i)).toQVariant());
        QByteArray bytes;QDataStream stream(&bytes,QIODevice::WriteOnly);stream<<value;
        values[QString::number(i)]=QJsonObject{{"value",value.toString()},{"data",QString::fromLatin1(bytes.toHex())}};
    }
    return mw::json(values);
}
EMSCRIPTEN_KEEPALIVE WasmResBytes mw_info() {
    return mw::json({{"buildId", "musescore-web-abi1"}, {"protocolVersion", 1}, {"nativeBaseVersion", "4.7.5"},
      {"supportedSchemas", QJsonArray{"4.50", "4.70"}}, {"fontIds", QJsonArray{"Leland", "Edwin"}}, {"capabilities", QJsonObject{}}});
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
    mw::context->baselineBytes = size_t(mallinfo().uordblks);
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
        if (params["id"].isNull()) { mw::context->score->deselectAll(); return mw::reply(request, QJsonValue::Null); }
        auto entry = mw::context->ids.find(params["id"].toString());
        if (entry == mw::context->ids.end()) return mw::error(request, "INVALID_ELEMENT", "Select a current native object.");
        mw::context->score->select(entry->second,mu::engraving::SelectType::SINGLE,0);
        return mw::reply(request, QJsonObject{{"id", entry->first}, {"kind", QString::fromUtf8(entry->second->typeName()).toLower()},
          {"label", QString::fromUtf8(entry->second->typeName())}, {"capabilities", mw::capabilities(entry->second)}});
    }
    if (method == "queryMeasure" && mw::exact(params, {"measureId"})) {
        auto entry = mw::context->ids.find(params["measureId"].toString());
        if (entry == mw::context->ids.end() || !entry->second->isMeasure()) return mw::error(request, "INVALID_ELEMENT", "Select a current measure.");
        return mw::reply(request, mw::measureView(mu::engraving::toMeasure(entry->second)));
    }
    if (method == "layout" && params.isEmpty()) {
        // Load, edit commits and native Undo/Redo already update the page layout.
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
        using namespace mu::engraving;
        auto* page = mw::context->score->pages()[params["page"].toInt()];
        const double x = params["x"].toDouble(), y = params["y"].toDouble();
        QJsonArray candidates;
        auto addHit = [&](EngravingItem* item, Measure* owner) {
            if (!owner || owner->isMMRest()) return;
            const auto r = item->pageBoundingRect();
            if (x < r.x() || x > r.right() || y < r.y() || y > r.bottom()) return;
            const auto label = QString::fromUtf8(item->typeName());
            candidates.append(QJsonObject{{"id", mw::id(item)}, {"kind", label.toLower()},
                {"measureId", mw::id(owner)}, {"label", label}, {"bounds", mw::bounds(item)}});
        };
        // Query the drawn page's spatial index and preserve bounding-box hit behavior.
        for (auto* item : page->items(muse::RectF(x - .01, y - .01, .02, .02))) {
            auto* event = item->isNote() ? toNote(item)->chord() : item->isChordRest() ? toChordRest(item) : nullptr;
            if (event && event->segment() && event->segment()->element(event->track()) == event) {
                addHit(item, event->findMeasure());
            } else if (item->isHarmony() || item->isLyrics()) {
                addHit(item, item->findMeasure());
            }
        }
        // Measures are also selectable in their empty space.
        for (auto* system : page->systems()) {
            for (auto* item : system->measures()) {
                if (item->isMeasure()) addHit(item, toMeasure(item));
            }
        }
        return mw::reply(request, QJsonObject{{"layoutRevision", mw::context->layoutRevision}, {"candidates", candidates}});
    }
    return mw::error(request, "UNSUPPORTED_FEATURE", "This native operation is not implemented yet.");
}
EMSCRIPTEN_KEEPALIVE WasmResBytes mw_export(uint32_t handle, const char* data, uint32_t bytes) {
    auto request = mw::parse(data, bytes);
    if (!mw::context || handle != mw::handle || request["sessionId"] != mw::context->session || request["method"] != "export" || !request["params"].isObject() ||
        !mw::exact(request["params"].toObject(), {"format"}) || (request["params"].toObject()["format"] != "mscz" && request["params"].toObject()["format"] != "mscx") ||
        request["expectedRevision"] != mw::context->revision) return mw::error(request, "STALE_REVISION", "Refresh the document before exporting.");
    // Native writer proof only. Production packaging/preservation authorization remains separate.
    makeCurrent(mw::context->score);
    return _saveMsc(reinterpret_cast<uintptr_t>(mw::context->score), request["params"].toObject()["format"] == "mscz", -1);
}
EMSCRIPTEN_KEEPALIVE WasmResBytes mw_close(uint32_t handle) {
    if (mw::context && handle == mw::handle) { destroy(reinterpret_cast<uintptr_t>(mw::context->score)); mw::context.reset(); }
    return mw::json({});
}
}
