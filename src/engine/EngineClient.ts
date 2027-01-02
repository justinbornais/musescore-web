import {
  isEngineRequest,
  normalizeCommandText,
  type AppError,
  type Command,
  type EngineRequest,
  type EngineResponse,
  type ErrorCode,
  type FileFormat,
  type Method,
} from '../domain/contracts';

/** The client owns this port. Each replacement document gets a new client and worker. */
export interface WorkerPort {
  postMessage(message: EngineRequest, transfer: Transferable[]): void;
  addEventListener(
    type: 'message' | 'error' | 'messageerror',
    listener: (event: Event) => void,
  ): void;
  removeEventListener(
    type: 'message' | 'error' | 'messageerror',
    listener: (event: Event) => void,
  ): void;
  terminate(): void;
}

export interface Params {
  initialize: Record<string, never>;
  open: { name: string; format: FileFormat; bytes: ArrayBuffer };
  snapshot: Record<string, never>;
  queryMeasure: { measureId: string };
  hitTest: { page: number; x: number; y: number; layoutRevision: number };
  select: { id: string | null };
  execute: { command: Command };
  undo: Record<string, never>;
  redo: Record<string, never>;
  layout: Record<string, never>;
  renderPage: { page: number; layoutRevision: number };
  export: { format: FileFormat };
  close: Record<string, never>;
}

export type RevisionOptions<M extends Method> = M extends 'execute' | 'undo' | 'redo' | 'export'
  ? { expectedRevision: number }
  : { expectedRevision?: number };

export interface ClientResult<T> {
  revision: number;
  result: T;
}

export class EngineClientError extends Error implements AppError {
  readonly details?: AppError['details'];
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'EngineClientError';
  }
}

const errorCodes = new Set<ErrorCode>([
  'INVALID_REQUEST',
  'INVALID_FILE',
  'INVALID_XML',
  'UNSUPPORTED_VERSION',
  'UNSUPPORTED_FEATURE',
  'ARCHIVE_LIMIT',
  'DOCUMENT_LIMIT',
  'AMBIGUOUS_ROOT',
  'MISSING_RESOURCE',
  'UNSAFE_EDIT',
  'INVALID_PITCH',
  'RHYTHM_CONFLICT',
  'INVALID_TEXT',
  'STALE_REVISION',
  'STALE_LAYOUT',
  'INVALID_ELEMENT',
  'NO_HISTORY',
  'DUPLICATE_REQUEST',
  'ENGINE_UNAVAILABLE',
  'ENGINE_TIMEOUT',
  'ENGINE_CRASH',
  'EXPORT_FAILED',
  'STORAGE_UNAVAILABLE',
  'QUOTA_EXCEEDED',
]);

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function keys(value: Record<string, unknown>, expected: string[]): boolean {
  return (
    Object.keys(value).length === expected.length &&
    expected.every((key) => Object.hasOwn(value, key))
  );
}

function safeRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validError(value: unknown): value is AppError {
  if (
    !object(value) ||
    Object.keys(value).some((key) => !['code', 'message', 'retryable', 'details'].includes(key))
  )
    return false;
  if (
    !errorCodes.has(value.code as ErrorCode) ||
    typeof value.message !== 'string' ||
    value.message.length === 0 ||
    value.message.length > 1024 ||
    typeof value.retryable !== 'boolean'
  )
    return false;
  if (Object.hasOwn(value, 'details')) {
    if (!object(value.details)) return false;
    for (const [key, item] of Object.entries(value.details)) {
      if (key === 'limit') {
        if (!safeRevision(item)) return false;
      } else if (key === 'field' || key === 'capability') {
        if (typeof item !== 'string' || item.length === 0 || item.length > 128) return false;
      } else return false;
    }
  }
  return true;
}

function response(value: unknown): value is EngineResponse {
  if (
    !object(value) ||
    value.protocol !== 1 ||
    typeof value.requestId !== 'string' ||
    typeof value.sessionId !== 'string' ||
    !safeRevision(value.revision)
  )
    return false;
  if (value.ok === true)
    return keys(value, ['protocol', 'requestId', 'sessionId', 'ok', 'revision', 'result']);
  return (
    value.ok === false &&
    keys(value, ['protocol', 'requestId', 'sessionId', 'ok', 'revision', 'error']) &&
    validError(value.error)
  );
}

interface Pending {
  request: EngineRequest;
  bytes: number;
  accept: (value: unknown, revision: number) => void;
  reject: (error: EngineClientError) => void;
}

/** Serialized RPC transport. Result guards are mandatory until method DTOs are implemented. */
export class EngineClient {
  readonly sessionId: string;
  private readonly nonce: string;
  private sequence = 0;
  private revision = 0;
  private readonly queue: Pending[] = [];
  private active: Pending | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped: EngineClientError | null = null;
  private bufferedBytes = 0;

  constructor(
    private readonly worker: WorkerPort,
    private readonly releaseResources?: () => void,
  ) {
    this.sessionId = crypto.randomUUID();
    this.nonce = crypto.randomUUID();
    worker.addEventListener('message', this.onMessage);
    worker.addEventListener('error', this.onWorkerError);
    worker.addEventListener('messageerror', this.onWorkerError);
  }

  request<M extends Method, T>(
    method: M,
    params: Params[M],
    validate: (value: unknown) => value is T,
    options: RevisionOptions<M>,
  ): Promise<ClientResult<T>> {
    if (this.stopped) return Promise.reject(this.stopped);
    if (this.queue.length + (this.active ? 1 : 0) >= 8) {
      return Promise.reject(
        new EngineClientError('DOCUMENT_LIMIT', 'Too many pending score operations.', true),
      );
    }
    if (this.sequence === Number.MAX_SAFE_INTEGER) {
      this.stop(
        new EngineClientError('ENGINE_CRASH', 'The engine request sequence is exhausted.', false),
      );
      return Promise.reject(this.stopped);
    }
    let prepared: unknown = params;
    if (method === 'execute') {
      if (!object(prepared) || !keys(prepared, ['command'])) {
        return Promise.reject(
          new EngineClientError('INVALID_REQUEST', 'Invalid score command.', false),
        );
      }
      const command = object(prepared) ? normalizeCommandText(prepared.command) : null;
      if (command === null)
        return Promise.reject(
          new EngineClientError('INVALID_REQUEST', 'Invalid score command.', false),
        );
      prepared = { command };
    }
    const request: EngineRequest = {
      protocol: 1,
      requestId: `${this.nonce}:${++this.sequence}`,
      sessionId: this.sessionId,
      method,
      params: prepared,
      ...(options.expectedRevision === undefined
        ? {}
        : { expectedRevision: options.expectedRevision }),
    };
    if (!isEngineRequest(request)) {
      return Promise.reject(
        new EngineClientError('INVALID_REQUEST', 'Invalid engine request.', false),
      );
    }
    const bytes =
      method === 'open' && object(prepared) && prepared.bytes instanceof ArrayBuffer
        ? prepared.bytes.byteLength
        : 0;
    if (this.bufferedBytes + bytes > 40 * 1024 * 1024) {
      return Promise.reject(
        new EngineClientError('DOCUMENT_LIMIT', 'Too much pending score data.', true),
      );
    }
    // Snapshot queued data now. Transfer only our copy, never the caller's original.
    try {
      request.params = structuredClone(prepared);
    } catch {
      return Promise.reject(
        new EngineClientError('INVALID_REQUEST', 'Engine request could not be copied.', false),
      );
    }
    return new Promise<ClientResult<T>>((resolve, reject) => {
      this.bufferedBytes += bytes;
      this.queue.push({
        request,
        bytes,
        reject,
        accept: (value, revision) => {
          if (!validate(value)) throw new Error('Invalid method result');
          resolve({ result: value, revision });
        },
      });
      this.dispatch();
    });
  }

  /** Cancel/replacement uses worker termination; synchronous native work cannot process abort messages. */
  dispose(): void {
    this.stop(new EngineClientError('ENGINE_UNAVAILABLE', 'The engine session was closed.', false));
  }

  private dispatch(): void {
    if (this.active || this.stopped) return;
    const next = this.queue.shift();
    if (!next) return;
    this.active = next;
    const { request } = next;
    const timeout = ['initialize', 'open', 'layout'].includes(request.method) ? 30_000 : 15_000;
    this.timer = setTimeout(
      () =>
        this.stop(
          new EngineClientError(
            'ENGINE_TIMEOUT',
            'The score operation timed out. Reopen the document.',
            false,
          ),
        ),
      timeout,
    );
    const transfer: Transferable[] = [];
    // This payload was validated before cloning. Avoid realm-dependent instanceof
    // checks on the clone (e.g. browser frames or test hosts with separate globals).
    if (request.method === 'open') transfer.push((request.params as Params['open']).bytes);
    try {
      this.worker.postMessage(request, transfer);
    } catch {
      this.stop(
        new EngineClientError('ENGINE_CRASH', 'The engine request could not be delivered.', false),
      );
    }
  }

  private readonly onMessage = (event: Event): void => {
    if (this.stopped) return;
    const value: unknown = (event as MessageEvent<unknown>).data;
    // Other session identities cannot resolve any promise or update the live revision.
    if (object(value) && typeof value.sessionId === 'string' && value.sessionId !== this.sessionId)
      return;
    const active = this.active;
    if (
      object(value) &&
      typeof value.requestId === 'string' &&
      value.requestId !== active?.request.requestId
    ) {
      const [nonce, text] = value.requestId.split(':');
      const number = Number(text);
      const activeSequence = active
        ? Number(active.request.requestId.split(':')[1])
        : this.sequence + 1;
      if (
        nonce === this.nonce &&
        Number.isSafeInteger(number) &&
        number > 0 &&
        number < activeSequence
      )
        return;
    }
    if (
      !active ||
      !response(value) ||
      value.requestId !== active.request.requestId ||
      value.revision < this.revision
    ) {
      this.stop(
        new EngineClientError('ENGINE_CRASH', 'The engine returned an invalid response.', false),
      );
      return;
    }
    const mutation = ['execute', 'undo', 'redo'].includes(active.request.method);
    if (value.revision > this.revision + (value.ok && mutation ? 1 : 0)) {
      this.stop(
        new EngineClientError('ENGINE_CRASH', 'The engine returned an invalid revision.', false),
      );
      return;
    }
    if (value.ok) {
      try {
        active.accept(value.result, value.revision);
      } catch {
        this.stop(
          new EngineClientError('ENGINE_CRASH', 'The engine returned an invalid result.', false),
        );
        return;
      }
    } else {
      // Error text originates at an untrusted boundary. Show only bounded generic text.
      if (['ENGINE_CRASH', 'ENGINE_TIMEOUT', 'ENGINE_UNAVAILABLE'].includes(value.error.code)) {
        this.stop(
          new EngineClientError(
            value.error.code,
            'The engine session is unavailable. Reopen the document.',
            false,
          ),
        );
        return;
      }
      active.reject(
        new EngineClientError(
          value.error.code,
          'The score operation could not be completed.',
          value.error.retryable,
        ),
      );
    }
    this.revision = value.revision;
    this.bufferedBytes -= active.bytes;
    this.active = null;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (active.request.method === 'close' && value.ok) this.dispose();
    else this.dispatch();
  };

  private readonly onWorkerError = (): void => {
    this.stop(
      new EngineClientError(
        'ENGINE_CRASH',
        'The engine stopped unexpectedly. Reopen the document.',
        false,
      ),
    );
  };

  private stop(error: EngineClientError): void {
    if (this.stopped) return;
    this.stopped = error;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.worker.removeEventListener('message', this.onMessage);
    this.worker.removeEventListener('error', this.onWorkerError);
    this.worker.removeEventListener('messageerror', this.onWorkerError);
    const pending = [...(this.active ? [this.active] : []), ...this.queue];
    this.active = null;
    this.queue.length = 0;
    this.bufferedBytes = 0;
    for (const item of pending) item.reject(error);
    this.worker.terminate();
    this.releaseResources?.();
  }
}
