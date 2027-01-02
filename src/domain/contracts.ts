export type FileFormat = 'mscz' | 'mscx';

export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'INVALID_FILE'
  | 'INVALID_XML'
  | 'UNSUPPORTED_VERSION'
  | 'UNSUPPORTED_FEATURE'
  | 'ARCHIVE_LIMIT'
  | 'DOCUMENT_LIMIT'
  | 'AMBIGUOUS_ROOT'
  | 'MISSING_RESOURCE'
  | 'UNSAFE_EDIT'
  | 'INVALID_PITCH'
  | 'RHYTHM_CONFLICT'
  | 'INVALID_TEXT'
  | 'STALE_REVISION'
  | 'STALE_LAYOUT'
  | 'INVALID_ELEMENT'
  | 'NO_HISTORY'
  | 'DUPLICATE_REQUEST'
  | 'ENGINE_UNAVAILABLE'
  | 'ENGINE_TIMEOUT'
  | 'ENGINE_CRASH'
  | 'EXPORT_FAILED'
  | 'STORAGE_UNAVAILABLE'
  | 'QUOTA_EXCEEDED';

export interface AppError {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  details?: { field?: string; capability?: string; limit?: number };
}

export type Command =
  | {
      kind: 'setPitch';
      noteId: string;
      step: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
      alter: -2 | -1 | 0 | 1 | 2;
      octave: number;
    }
  | { kind: 'shiftPitch'; noteId: string; semitones: -12 | -1 | 1 | 12 }
  | { kind: 'transposeScore'; fifths: number }
  | { kind: 'dragPitch'; noteId: string; steps: number }
  | {
      kind: 'setArticulation';
      chordId: string;
      articulation: 'accent' | 'staccato' | 'tenuto' | 'marcato';
    }
  | { kind: 'setSlur'; chordId: string; enabled: boolean }
  | {
      kind: 'setDuration';
      eventId: string;
      denominator: 0.5 | 1 | 2 | 4 | 8 | 16 | 32 | 64;
      dots: 0 | 1 | 2;
    }
  | {
      kind: 'replaceRest';
      restId: string;
      step: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
      alter: -2 | -1 | 0 | 1 | 2;
      octave: number;
    }
  | {
      kind: 'addChordTone';
      chordId: string;
      step: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
      alter: -2 | -1 | 0 | 1 | 2;
      octave: number;
    }
  | { kind: 'removeNote'; noteId: string }
  | { kind: 'setHarmony'; anchorId: string; text: string }
  | {
      kind: 'setLyric';
      chordId: string;
      verse: number;
      text: string;
      syllabic: 'single' | 'begin' | 'middle' | 'end';
    }
  | { kind: 'insertMeasures'; beforeMeasureId: string | null; count: number }
  | { kind: 'deleteMeasures'; firstMeasureId: string; lastMeasureId: string };

export type Method =
  | 'initialize'
  | 'open'
  | 'snapshot'
  | 'queryMeasure'
  | 'hitTest'
  | 'select'
  | 'execute'
  | 'undo'
  | 'redo'
  | 'layout'
  | 'renderPage'
  | 'export'
  | 'close';

export interface EngineRequest {
  protocol: 1;
  requestId: string;
  sessionId: string;
  expectedRevision?: number;
  method: Method;
  params: unknown;
}

export type EngineResponse =
  | {
      protocol: 1;
      requestId: string;
      sessionId: string;
      ok: true;
      revision: number;
      result: unknown;
    }
  | {
      protocol: 1;
      requestId: string;
      sessionId: string;
      ok: false;
      revision: number;
      error: AppError;
    };

export interface Rational {
  numerator: number;
  denominator: number;
}

export type DocumentState =
  | { status: 'idle' }
  | {
      status: 'ready';
      sessionId: string;
      filename: string;
      revision: number;
      contentToken: string;
      cleanToken: CleanToken;
    }
  | { status: 'crashed'; filename: string; recoveryAvailable: boolean };

export type OperationState =
  | { status: 'idle' }
  | { status: 'initializing' }
  | { status: 'opening'; candidateName: string }
  | { status: 'mutating' }
  | { status: 'layout' }
  | { status: 'exporting' }
  | { status: 'error'; error: AppError };

export const INPUT_LIMITS = {
  maxFileBytes: 20 * 1024 * 1024,
  maxExpandedBytes: 100 * 1024 * 1024,
  maxEntries: 1000,
  maxRootXmlBytes: 20 * 1024 * 1024,
  maxEntryBytes: 25 * 1024 * 1024,
  maxXmlDepth: 128,
  maxXmlNodes: 500_000,
  maxStaves: 32,
  maxMeasures: 2000,
} as const;

export function reduceRational(value: Rational): Rational {
  if (
    !Number.isSafeInteger(value.numerator) ||
    !Number.isSafeInteger(value.denominator) ||
    value.denominator <= 0
  ) {
    throw new RangeError('Invalid rational value');
  }
  const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
  const divisor = gcd(value.numerator, value.denominator) || 1;
  return { numerator: value.numerator / divisor, denominator: value.denominator / divisor };
}

function rationalFromBigInt(numerator: bigint, denominator: bigint): Rational {
  if (denominator <= 0n) throw new RangeError('Invalid rational value');
  const abs = (value: bigint) => (value < 0n ? -value : value);
  let left = abs(numerator);
  let right = denominator;
  while (right !== 0n) [left, right] = [right, left % right];
  const divisor = left || 1n;
  const reducedNumerator = numerator / divisor;
  const reducedDenominator = denominator / divisor;
  if (
    reducedNumerator > BigInt(Number.MAX_SAFE_INTEGER) ||
    reducedNumerator < BigInt(Number.MIN_SAFE_INTEGER) ||
    reducedDenominator > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    throw new RangeError('Rational result exceeds the safe integer range');
  }
  return { numerator: Number(reducedNumerator), denominator: Number(reducedDenominator) };
}

export function addRational(left: Rational, right: Rational): Rational {
  reduceRational(left);
  reduceRational(right);
  const a = BigInt(left.numerator);
  const b = BigInt(left.denominator);
  const c = BigInt(right.numerator);
  const d = BigInt(right.denominator);
  return rationalFromBigInt(a * d + c * b, b * d);
}

export function subtractRational(left: Rational, right: Rational): Rational {
  return addRational(left, { numerator: -right.numerator, denominator: right.denominator });
}

export function compareRational(left: Rational, right: Rational): -1 | 0 | 1 {
  reduceRational(left);
  reduceRational(right);
  const a = BigInt(left.numerator) * BigInt(right.denominator);
  const b = BigInt(right.numerator) * BigInt(left.denominator);
  return a < b ? -1 : a > b ? 1 : 0;
}

export type CleanToken = string | null;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function exactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    record(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function id(value: unknown): value is string {
  return typeof value === 'string' && /^[\x21-\x7e]{1,128}$/.test(value);
}

function requestIdentifier(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const match = /^([A-Za-z0-9_-]{1,64}):([1-9][0-9]{0,15})$/.exec(value);
  return match !== null && Number.isSafeInteger(Number(match[2]));
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function wellFormedUnicode(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return false;
    }
  }
  return true;
}

export function normalizePlainText(value: unknown, allowTabAndLineFeed: boolean): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.replace(/\r\n?/gu, '\n');
  if (!wellFormedUnicode(normalized)) return null;
  let controls: RegExp;
  if (allowTabAndLineFeed) {
    // eslint-disable-next-line no-control-regex -- reject XML controls while allowing LF and TAB.
    controls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u;
  } else {
    // eslint-disable-next-line no-control-regex -- harmony text cannot contain controls.
    controls = /[\u0000-\u001f\u007f-\u009f]/u;
  }
  return controls.test(normalized) ? null : normalized;
}

export function normalizeCommandText(value: unknown): Command | null {
  if (!record(value)) return null;
  if (value.kind === 'setHarmony' && typeof value.text === 'string') {
    const text = normalizePlainText(value.text, false);
    if (text === null) return null;
    const command = { ...value, text };
    return validCommand(command) ? command : null;
  }
  if (value.kind === 'setLyric' && typeof value.text === 'string') {
    const text = normalizePlainText(value.text, true);
    if (text === null) return null;
    const command = { ...value, text };
    return validCommand(command) ? command : null;
  }
  return validCommand(value) ? value : null;
}

export function validBasename(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || !wellFormedUnicode(value)) return false;
  return (
    [...value].length <= 240 &&
    value !== '.' &&
    value !== '..' &&
    // eslint-disable-next-line no-control-regex -- filenames cannot contain separators or controls.
    !/[\\/\u0000-\u001f\u007f-\u009f]/u.test(value)
  );
}

function pitch(value: Record<string, unknown>): boolean {
  return (
    typeof value.step === 'string' &&
    ['A', 'B', 'C', 'D', 'E', 'F', 'G'].includes(value.step) &&
    typeof value.alter === 'number' &&
    [-2, -1, 0, 1, 2].includes(value.alter) &&
    integer(value.octave, -1, 9)
  );
}

function validCommand(value: unknown): value is Command {
  if (!record(value) || typeof value.kind !== 'string') return false;
  switch (value.kind) {
    case 'transposeScore':
      return exactKeys(value, ['kind', 'fifths']) && integer(value.fifths, -7, 7);
    case 'setPitch':
      return (
        exactKeys(value, ['kind', 'noteId', 'step', 'alter', 'octave']) &&
        id(value.noteId) &&
        pitch(value)
      );
    case 'replaceRest':
      return (
        exactKeys(value, ['kind', 'restId', 'step', 'alter', 'octave']) &&
        id(value.restId) &&
        pitch(value)
      );
    case 'addChordTone':
      return (
        exactKeys(value, ['kind', 'chordId', 'step', 'alter', 'octave']) &&
        id(value.chordId) &&
        pitch(value)
      );
    case 'shiftPitch':
      return (
        exactKeys(value, ['kind', 'noteId', 'semitones']) &&
        id(value.noteId) &&
        typeof value.semitones === 'number' &&
        [-12, -1, 1, 12].includes(value.semitones)
      );
    case 'setDuration':
      return (
        exactKeys(value, ['kind', 'eventId', 'denominator', 'dots']) &&
        id(value.eventId) &&
        typeof value.denominator === 'number' &&
        [0.5, 1, 2, 4, 8, 16, 32, 64].includes(value.denominator) &&
        integer(value.dots, 0, 2)
      );
    case 'removeNote':
      return exactKeys(value, ['kind', 'noteId']) && id(value.noteId);
    case 'dragPitch':
      return (
        exactKeys(value, ['kind', 'noteId', 'steps']) &&
        id(value.noteId) &&
        integer(value.steps, -28, 28)
      );
    case 'setArticulation':
      return (
        exactKeys(value, ['kind', 'chordId', 'articulation']) &&
        id(value.chordId) &&
        ['accent', 'staccato', 'tenuto', 'marcato'].includes(String(value.articulation))
      );
    case 'setSlur':
      return (
        exactKeys(value, ['kind', 'chordId', 'enabled']) &&
        id(value.chordId) &&
        typeof value.enabled === 'boolean'
      );
    case 'setHarmony':
      return (
        exactKeys(value, ['kind', 'anchorId', 'text']) &&
        id(value.anchorId) &&
        typeof value.text === 'string' &&
        wellFormedUnicode(value.text) &&
        [...value.text].length <= 256 &&
        // eslint-disable-next-line no-control-regex -- user-entered notation text must reject control characters.
        !/[\u0000-\u001f\u007f-\u009f]/u.test(value.text)
      );
    case 'setLyric':
      return (
        exactKeys(value, ['kind', 'chordId', 'verse', 'text', 'syllabic']) &&
        id(value.chordId) &&
        integer(value.verse, 1, 8) &&
        typeof value.text === 'string' &&
        wellFormedUnicode(value.text) &&
        [...value.text].length <= 1024 &&
        normalizePlainText(value.text, true) === value.text &&
        typeof value.syllabic === 'string' &&
        ['single', 'begin', 'middle', 'end'].includes(value.syllabic)
      );
    case 'insertMeasures':
      return (
        exactKeys(value, ['kind', 'beforeMeasureId', 'count']) &&
        (value.beforeMeasureId === null || id(value.beforeMeasureId)) &&
        integer(value.count, 1, 32)
      );
    case 'deleteMeasures':
      return (
        exactKeys(value, ['kind', 'firstMeasureId', 'lastMeasureId']) &&
        id(value.firstMeasureId) &&
        id(value.lastMeasureId)
      );
    default:
      return false;
  }
}

export function validMethodParams(method: Method, params: unknown): boolean {
  switch (method) {
    case 'initialize':
    case 'snapshot':
    case 'undo':
    case 'redo':
    case 'layout':
    case 'close':
      return exactKeys(params, []);
    case 'open':
      return (
        exactKeys(params, ['name', 'format', 'bytes']) &&
        validBasename(params.name) &&
        (params.format === 'mscx' || params.format === 'mscz') &&
        params.name.toLowerCase().endsWith(`.${params.format}`) &&
        params.bytes instanceof ArrayBuffer &&
        params.bytes.byteLength > 0 &&
        params.bytes.byteLength <= INPUT_LIMITS.maxFileBytes
      );
    case 'queryMeasure':
      return exactKeys(params, ['measureId']) && id(params.measureId);
    case 'hitTest':
      return (
        exactKeys(params, ['page', 'x', 'y', 'layoutRevision']) &&
        integer(params.page, 0, 1999) &&
        typeof params.x === 'number' &&
        Number.isFinite(params.x) &&
        typeof params.y === 'number' &&
        Number.isFinite(params.y) &&
        integer(params.layoutRevision, 0, Number.MAX_SAFE_INTEGER)
      );
    case 'select':
      return exactKeys(params, ['id']) && (params.id === null || id(params.id));
    case 'execute':
      return exactKeys(params, ['command']) && validCommand(params.command);
    case 'renderPage':
      return (
        exactKeys(params, ['page', 'layoutRevision']) &&
        integer(params.page, 0, 1999) &&
        integer(params.layoutRevision, 0, Number.MAX_SAFE_INTEGER)
      );
    case 'export':
      return (
        exactKeys(params, ['format']) && (params.format === 'mscz' || params.format === 'mscx')
      );
    default:
      return false;
  }
}

export function isEngineRequest(value: unknown): value is EngineRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const request = value as Record<string, unknown>;
  const keys = new Set([
    'protocol',
    'requestId',
    'sessionId',
    'expectedRevision',
    'method',
    'params',
  ]);
  if (Object.keys(request).some((key) => !keys.has(key))) return false;
  if (typeof request.method !== 'string') return false;
  const revisionRequired = ['execute', 'undo', 'redo', 'export'].includes(request.method);
  const knownMethods: Method[] = [
    'initialize',
    'open',
    'snapshot',
    'queryMeasure',
    'hitTest',
    'select',
    'execute',
    'undo',
    'redo',
    'layout',
    'renderPage',
    'export',
    'close',
  ];
  return (
    request.protocol === 1 &&
    requestIdentifier(request.requestId) &&
    id(request.sessionId) &&
    (request.expectedRevision === undefined ||
      integer(request.expectedRevision, 0, Number.MAX_SAFE_INTEGER)) &&
    (!revisionRequired || integer(request.expectedRevision, 0, Number.MAX_SAFE_INTEGER)) &&
    knownMethods.includes(request.method as Method) &&
    Object.hasOwn(request, 'params') &&
    validMethodParams(request.method as Method, request.params)
  );
}
