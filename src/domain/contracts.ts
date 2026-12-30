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
  | { kind: 'setPitch'; noteId: string; step: 'A'|'B'|'C'|'D'|'E'|'F'|'G'; alter: -2|-1|0|1|2; octave: number }
  | { kind: 'shiftPitch'; noteId: string; semitones: -12|-1|1|12 }
  | { kind: 'setDuration'; eventId: string; denominator: 1|2|4|8|16|32|64; dots: 0|1|2 }
  | { kind: 'replaceRest'; restId: string; step: 'A'|'B'|'C'|'D'|'E'|'F'|'G'; alter: -2|-1|0|1|2; octave: number }
  | { kind: 'addChordTone'; chordId: string; step: 'A'|'B'|'C'|'D'|'E'|'F'|'G'; alter: -2|-1|0|1|2; octave: number }
  | { kind: 'removeNote'; noteId: string }
  | { kind: 'setHarmony'; anchorId: string; text: string }
  | { kind: 'setLyric'; chordId: string; verse: number; text: string; syllabic: 'single'|'begin'|'middle'|'end' }
  | { kind: 'insertMeasures'; beforeMeasureId: string|null; count: number }
  | { kind: 'deleteMeasures'; firstMeasureId: string; lastMeasureId: string };

export type Method =
  | 'initialize' | 'open' | 'snapshot' | 'queryMeasure' | 'hitTest' | 'select'
  | 'execute' | 'undo' | 'redo' | 'layout' | 'renderPage' | 'export' | 'close';

export interface EngineRequest {
  protocol: 1;
  requestId: string;
  sessionId: string;
  expectedRevision?: number;
  method: Method;
  params: unknown;
}

export type EngineResponse =
  | { protocol: 1; requestId: string; sessionId: string; ok: true; revision: number; result: unknown }
  | { protocol: 1; requestId: string; sessionId: string; ok: false; revision: number; error: AppError };

export interface Rational {
  numerator: number;
  denominator: number;
}

export type DocumentState =
  | { status: 'idle' }
  | { status: 'ready'; sessionId: string; filename: string; revision: number; contentToken: string; cleanToken: string }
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
  if (!Number.isSafeInteger(value.numerator) || !Number.isSafeInteger(value.denominator) || value.denominator <= 0) {
    throw new RangeError('Invalid rational value');
  }
  const gcd = (a: number, b: number): number => b === 0 ? Math.abs(a) : gcd(b, a % b);
  const divisor = gcd(value.numerator, value.denominator) || 1;
  return { numerator: value.numerator / divisor, denominator: value.denominator / divisor };
}

export function isEngineRequest(value: unknown): value is EngineRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const request = value as Record<string, unknown>;
  const keys = new Set(['protocol','requestId','sessionId','expectedRevision','method','params']);
  if (Object.keys(request).some((key) => !keys.has(key))) return false;
  return request.protocol === 1 && typeof request.requestId === 'string' && request.requestId.length > 0
    && typeof request.sessionId === 'string' && request.sessionId.length > 0
    && (request.expectedRevision === undefined || (Number.isSafeInteger(request.expectedRevision) && (request.expectedRevision as number) >= 0))
    && typeof request.method === 'string'
    && ['initialize','open','snapshot','queryMeasure','hitTest','select','execute','undo','redo','layout','renderPage','export','close'].includes(request.method)
    && Object.hasOwn(request, 'params');
}
