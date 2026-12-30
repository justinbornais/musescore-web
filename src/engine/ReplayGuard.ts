import { isEngineRequest, type EngineRequest, type EngineResponse } from '../domain/contracts';

export class DuplicateRequest extends Error {
  readonly code = 'DUPLICATE_REQUEST';
  constructor() {
    super('This request cannot be executed again.');
  }
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.entries(value)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
    .join(',')}}`;
}

/** Session-local sequencing. Use inside the single worker queue, never across restarts. */
export class ReplayGuard {
  private nonce: string | null = null;
  private highWater = 0;
  private pending: { requestId: string; fingerprint: string; cache: boolean } | null = null;
  private readonly completed = new Map<string, { fingerprint: string; response: EngineResponse }>();

  constructor(private readonly sessionId: string) {}

  begin(request: EngineRequest): EngineResponse | null {
    if (!isEngineRequest(request) || request.sessionId !== this.sessionId) {
      throw new TypeError('Invalid session request');
    }
    const [nonce, sequenceText] = request.requestId.split(':');
    const sequence = Number(sequenceText);
    if (nonce === undefined || (this.nonce !== null && this.nonce !== nonce))
      throw new DuplicateRequest();
    const cache = ['execute', 'undo', 'redo'].includes(request.method);
    // Open/export binary payloads are intentionally never cached in this small mutation cache.
    const fingerprint = cache ? canonical(request) : '';
    const previous = this.completed.get(request.requestId);
    if (previous && previous.fingerprint === fingerprint && cache) {
      return structuredClone(previous.response);
    }
    if (this.pending !== null || sequence <= this.highWater) throw new DuplicateRequest();
    this.nonce = nonce;
    this.highWater = sequence;
    this.pending = { requestId: request.requestId, fingerprint, cache };
    return null;
  }

  complete(response: EngineResponse): void {
    const pending = this.pending;
    if (
      !pending ||
      response.requestId !== pending.requestId ||
      response.sessionId !== this.sessionId
    ) {
      throw new TypeError('Response does not belong to the reserved request');
    }
    if (pending.cache) {
      this.completed.set(response.requestId, {
        fingerprint: pending.fingerprint,
        response: structuredClone(response),
      });
      if (this.completed.size > 128) {
        const oldest = this.completed.keys().next().value;
        if (oldest !== undefined) this.completed.delete(oldest);
      }
    }
    this.pending = null;
  }
}
