import type { Command, FileFormat, Method, Rational } from './contracts';

export interface Capability {
  allowed: boolean;
  reasonCode?: string;
  explanation?: string;
}
export type Capabilities = Record<Command['kind'] | 'exportMscz' | 'exportMscx', Capability>;
export interface Bounds {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface NoteView {
  dragStep?: number;
  id: string;
  soundingMidi: number;
  writtenPitch: { step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'; alter: number; octave: number };
  bounds: Bounds;
  capabilities: Capabilities;
}
export interface HarmonyView {
  root?: { step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'; alter: number } | null;
  id: string;
  plainText: string;
  bounds: Bounds;
}
export interface LyricView {
  id: string;
  verse: number;
  plainText: string;
  syllabic: number;
  hasMelisma: boolean;
  bounds: Bounds;
}
export interface EventView {
  articulations?: string[];
  slurs?: { endMeasureId: string }[];
  id: string;
  measureId: string;
  staffId: string;
  voice: number;
  kind: 'chord' | 'rest';
  offset: Rational;
  duration: Rational;
  notes: NoteView[];
  harmonies: HarmonyView[];
  lyrics: LyricView[];
  bounds: Bounds;
  capabilities: Capabilities;
}
export interface MeasureView {
  timeSignature?: Rational;
  id: string;
  displayNumber: string;
  actualDuration: Rational;
  events: EventView[];
}
export interface ScoreSummary {
  notationSignature?: string;
  styleSignature?: string;
  linkedPartSignatures?: string[];
  title: string;
  measureIds: string[];
  parts: { id: string; name: string; staffIds: string[] }[];
  staves: {
    id: string;
    name: string;
    partId: string;
    kind: 'pitched' | 'protected';
    transposition: { chromatic: number; diatonic: number };
  }[];
}
export interface SelectionInfo {
  id: string;
  kind: string;
  label: string;
  capabilities: Capabilities;
}
export interface Snapshot {
  score: ScoreSummary;
  selection: SelectionInfo | null;
  canUndo: boolean;
  canRedo: boolean;
  contentToken: string;
  capabilities: Capabilities;
}
export interface CommandResult {
  changed: boolean;
  contentToken: string;
  changedMeasureIds: string[];
  selection: SelectionInfo | null;
  canUndo: boolean;
  canRedo: boolean;
  capabilities: Capabilities;
}
export interface EngineInfo {
  buildId: string;
  protocolVersion: 1;
  nativeBaseVersion: string;
  supportedSchemas: string[];
  fontIds: string[];
  capabilities: Record<string, unknown>;
}
export interface LayoutSummary {
  contentRevision: number;
  layoutRevision: number;
  unit: 'enginePage';
  pages: { index: number; width: number; height: number }[];
}
export interface PageResult {
  contentRevision: number;
  layoutRevision: number;
  page: number;
  bounds: Bounds;
  svg: string;
}
export interface OpenResult {
  summary: {
    sessionId: string;
    filename: string;
    sourceFormat: FileFormat;
    sourceSchema: string;
    writerSchema: string;
    revision: number;
    contentToken: string;
    staffCount: number;
    measureCount: number;
    warnings: string[];
    mode: 'certifiedEditable' | 'restrictedPreview';
  };
  snapshot: Snapshot;
  compatibility: {
    sourceSchema: string;
    writerSchema: string;
    engineBuildId: string;
    mode: 'certifiedEditable' | 'restrictedPreview';
    warnings: string[];
    capabilities: Capabilities;
  };
}
export interface ExportResult {
  writerSchema?: string;
  bytes: ArrayBuffer;
  filename: string;
  mime: 'application/octet-stream';
  contentToken: string;
  warnings: string[];
}
export interface MethodResults {
  initialize: EngineInfo;
  open: OpenResult;
  snapshot: Snapshot;
  queryMeasure: MeasureView;
  hitTest: {
    layoutRevision: number;
    candidates: { id: string; measureId?: string; kind: string; label: string; bounds: Bounds }[];
  };
  select: SelectionInfo | null;
  execute: CommandResult;
  undo: CommandResult;
  redo: CommandResult;
  layout: LayoutSummary;
  renderPage: PageResult;
  export: ExportResult;
  close: Record<string, never>;
}

export const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, limit = 4096): value is string =>
  typeof value === 'string' && value.length <= limit;
const id = (value: unknown): value is string =>
  typeof value === 'string' && /^[\x21-\x7e]{1,128}$/.test(value);
const int = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
const array = <T>(
  value: unknown,
  guard: (value: unknown) => value is T,
  max: number,
): value is T[] => Array.isArray(value) && value.length <= max && value.every(guard);
const bool = (value: unknown): value is boolean => typeof value === 'boolean';
function fraction(value: unknown): value is Rational {
  return (
    object(value) && int(value.numerator, -Number.MAX_SAFE_INTEGER) && int(value.denominator, 1)
  );
}
export function isBounds(value: unknown): value is Bounds {
  return (
    object(value) &&
    int(value.page, -1, 1999) &&
    [value.x, value.y, value.width, value.height].every(
      (v) => typeof v === 'number' && Number.isFinite(v),
    ) &&
    Number(value.width) >= 0 &&
    Number(value.height) >= 0
  );
}
export function isCapabilities(value: unknown): value is Capabilities {
  return (
    object(value) &&
    [
      'setPitch',
      'shiftPitch',
      'transposeScore',
      'dragPitch',
      'setArticulation',
      'setSlur',
      'setDuration',
      'replaceRest',
      'addChordTone',
      'removeNote',
      'setHarmony',
      'setLyric',
      'insertMeasures',
      'deleteMeasures',
      'exportMscz',
      'exportMscx',
    ].every((key) => {
      const capability = value[key];
      return (
        object(capability) &&
        bool(capability.allowed) &&
        (capability.reasonCode === undefined || text(capability.reasonCode, 128)) &&
        (capability.explanation === undefined || text(capability.explanation, 1024)) &&
        (capability.allowed ||
          (text(capability.reasonCode, 128) && text(capability.explanation, 1024)))
      );
    })
  );
}
export function isNote(value: unknown): value is NoteView {
  if (!object(value) || !object(value.writtenPitch)) return false;
  const pitch = value.writtenPitch;
  return (
    id(value.id) &&
    int(value.soundingMidi, 0, 127) &&
    (value.dragStep === undefined ||
      (typeof value.dragStep === 'number' &&
        Number.isFinite(value.dragStep) &&
        value.dragStep > 0)) &&
    typeof pitch.step === 'string' &&
    /^[CDEFGAB]$/.test(pitch.step) &&
    int(pitch.alter, -3, 3) &&
    int(pitch.octave, -1, 10) &&
    isBounds(value.bounds) &&
    isCapabilities(value.capabilities)
  );
}
const harmony = (value: unknown): value is HarmonyView =>
  object(value) &&
  id(value.id) &&
  text(value.plainText) &&
  isBounds(value.bounds) &&
  (value.root === undefined ||
    value.root === null ||
    (object(value.root) &&
      /^[CDEFGAB]$/.test(String(value.root.step)) &&
      int(value.root.alter, -3, 3)));
const lyric = (value: unknown): value is LyricView =>
  harmony(value) &&
  object(value) &&
  int(value.verse, 1, 1024) &&
  int(value.syllabic, 0, 3) &&
  bool(value.hasMelisma);
export function isEvent(value: unknown): value is EventView {
  return (
    object(value) &&
    id(value.id) &&
    id(value.measureId) &&
    id(value.staffId) &&
    (value.articulations === undefined ||
      array(value.articulations, (item): item is string => text(item, 128), 128)) &&
    (value.slurs === undefined ||
      array(
        value.slurs,
        (item): item is { endMeasureId: string } => object(item) && id(item.endMeasureId),
        128,
      )) &&
    int(value.voice, 0, 3) &&
    ['chord', 'rest'].includes(String(value.kind)) &&
    fraction(value.offset) &&
    value.offset.numerator >= 0 &&
    fraction(value.duration) &&
    value.duration.numerator > 0 &&
    array(value.notes, isNote, 128) &&
    (value.kind === 'chord' ? value.notes.length > 0 : value.notes.length === 0) &&
    array(value.harmonies, harmony, 128) &&
    array(value.lyrics, lyric, 1024) &&
    isBounds(value.bounds) &&
    isCapabilities(value.capabilities)
  );
}
export const isMeasure = (value: unknown): value is MeasureView =>
  object(value) &&
  id(value.id) &&
  text(value.displayNumber, 128) &&
  fraction(value.actualDuration) &&
  (value.timeSignature === undefined || fraction(value.timeSignature)) &&
  value.actualDuration.numerator > 0 &&
  array(value.events, isEvent, 32768);
export function isScore(value: unknown): value is ScoreSummary {
  if (
    !object(value) ||
    (value.notationSignature !== undefined &&
      (typeof value.notationSignature !== 'string' ||
        !/^[a-f0-9]{64}$/.test(value.notationSignature))) ||
    (value.styleSignature !== undefined &&
      (typeof value.styleSignature !== 'string' || !/^[a-f0-9]{64}$/.test(value.styleSignature))) ||
    (value.linkedPartSignatures !== undefined &&
      !array(
        value.linkedPartSignatures,
        (item): item is string => typeof item === 'string' && /^[a-f0-9]{64}$/.test(item),
        32,
      )) ||
    !text(value.title) ||
    !array(value.measureIds, id, 2000) ||
    !value.measureIds.length
  )
    return false;
  return (
    array(
      value.parts,
      (part): part is ScoreSummary['parts'][number] =>
        object(part) && id(part.id) && text(part.name) && array(part.staffIds, id, 32),
      32,
    ) &&
    array(
      value.staves,
      (staff): staff is ScoreSummary['staves'][number] =>
        object(staff) &&
        id(staff.id) &&
        id(staff.partId) &&
        text(staff.name) &&
        ['pitched', 'protected'].includes(String(staff.kind)) &&
        object(staff.transposition) &&
        int(staff.transposition.chromatic, -128, 128) &&
        int(staff.transposition.diatonic, -128, 128),
      32,
    ) &&
    value.staves.length > 0
  );
}
export const isSelection = (value: unknown): value is SelectionInfo | null =>
  value === null ||
  (object(value) &&
    id(value.id) &&
    text(value.kind, 64) &&
    text(value.label, 1024) &&
    isCapabilities(value.capabilities));
export const isSnapshot = (value: unknown): value is Snapshot =>
  object(value) &&
  isScore(value.score) &&
  isSelection(value.selection) &&
  bool(value.canUndo) &&
  bool(value.canRedo) &&
  id(value.contentToken) &&
  isCapabilities(value.capabilities);
export const isCommandResult = (value: unknown): value is CommandResult =>
  object(value) &&
  bool(value.changed) &&
  id(value.contentToken) &&
  array(value.changedMeasureIds, id, 2000) &&
  isSelection(value.selection) &&
  bool(value.canUndo) &&
  bool(value.canRedo) &&
  isCapabilities(value.capabilities);
export const isLayout = (value: unknown): value is LayoutSummary =>
  object(value) &&
  int(value.contentRevision) &&
  int(value.layoutRevision) &&
  value.unit === 'enginePage' &&
  array(
    value.pages,
    (page): page is LayoutSummary['pages'][number] =>
      object(page) &&
      int(page.index, 0, 1999) &&
      typeof page.width === 'number' &&
      Number.isFinite(page.width) &&
      page.width > 0 &&
      typeof page.height === 'number' &&
      Number.isFinite(page.height) &&
      page.height > 0,
    2000,
  ) &&
  value.pages.length > 0;
const warnings = (value: unknown): value is string[] =>
  array(value, (item): item is string => text(item, 1024), 128);
const mode = (value: unknown) => value === 'certifiedEditable' || value === 'restrictedPreview';
export const resultGuards: { [M in Method]: (value: unknown) => value is MethodResults[M] } = {
  initialize: (value): value is EngineInfo =>
    object(value) &&
    id(value.buildId) &&
    value.protocolVersion === 1 &&
    text(value.nativeBaseVersion, 64) &&
    array(value.supportedSchemas, (schema): schema is string => text(schema, 32), 32) &&
    array(value.fontIds, (font): font is string => text(font, 128), 128) &&
    object(value.capabilities),
  open: (value): value is OpenResult => {
    if (
      !object(value) ||
      !isSnapshot(value.snapshot) ||
      !object(value.summary) ||
      !object(value.compatibility)
    )
      return false;
    const summary = value.summary,
      compatibility = value.compatibility;
    return (
      id(summary.sessionId) &&
      text(summary.filename, 480) &&
      ['mscz', 'mscx'].includes(String(summary.sourceFormat)) &&
      text(summary.sourceSchema, 32) &&
      text(summary.writerSchema, 32) &&
      int(summary.revision) &&
      id(summary.contentToken) &&
      int(summary.staffCount, 1, 32) &&
      int(summary.measureCount, 1, 2000) &&
      warnings(summary.warnings) &&
      mode(summary.mode) &&
      text(compatibility.sourceSchema, 32) &&
      text(compatibility.writerSchema, 32) &&
      id(compatibility.engineBuildId) &&
      mode(compatibility.mode) &&
      warnings(compatibility.warnings) &&
      isCapabilities(compatibility.capabilities)
    );
  },
  snapshot: isSnapshot,
  queryMeasure: isMeasure,
  select: isSelection,
  execute: isCommandResult,
  undo: isCommandResult,
  redo: isCommandResult,
  layout: isLayout,
  renderPage: (value): value is PageResult =>
    object(value) &&
    int(value.contentRevision) &&
    int(value.layoutRevision) &&
    int(value.page, 0, 1999) &&
    isBounds(value.bounds) &&
    text(value.svg, 32 * 1024 * 1024) &&
    value.svg.includes('<svg'),
  hitTest: (value): value is MethodResults['hitTest'] =>
    object(value) &&
    int(value.layoutRevision) &&
    array(
      value.candidates,
      (candidate): candidate is MethodResults['hitTest']['candidates'][number] =>
        object(candidate) &&
        id(candidate.id) &&
        (candidate.measureId === undefined ||
          candidate.measureId === '' ||
          id(candidate.measureId)) &&
        text(candidate.kind, 64) &&
        text(candidate.label, 1024) &&
        isBounds(candidate.bounds),
      32768,
    ),
  export: (value): value is ExportResult =>
    object(value) &&
    value.bytes instanceof ArrayBuffer &&
    value.bytes.byteLength > 0 &&
    value.bytes.byteLength <= 20 * 1024 * 1024 &&
    text(value.filename, 480) &&
    value.mime === 'application/octet-stream' &&
    id(value.contentToken) &&
    warnings(value.warnings),
  close: (value): value is Record<string, never> =>
    object(value) && Object.keys(value).length === 0,
};
