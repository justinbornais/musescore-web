import {
  isEngineRequest,
  type EngineRequest,
  type EngineResponse,
  type AppError,
  type FileFormat,
  type Method,
} from '../domain/contracts';
import {
  isSnapshot,
  object,
  resultGuards,
  type Snapshot,
  type MethodResults,
  type OpenResult,
  type Capabilities,
} from '../domain/dto';
import { FileGateway, FileAdmissionError } from '../files/FileGateway';
import { NativeAbi, NativeAbiFault } from './NativeAbi';
import { DuplicateRequest, ReplayGuard } from './ReplayGuard';
import {
  isEngineAssetSeed,
  loadModule,
  type ArtifactManifest,
  type EngineAssetSeed,
} from './WasmModuleLoader';

interface Scope {
  location: Location;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage(value: EngineResponse, transfer: Transferable[]): void;
  close(): void;
}
const scope = globalThis as unknown as Scope;
let session: string | null = null,
  replay: ReplayGuard | null = null,
  native: NativeAbi | null = null,
  manifest: ArtifactManifest | null = null;
let gateway: FileGateway | null = null,
  handle = 0,
  revision = 0,
  originalToken = '',
  poisoned = false;
let queue = Promise.resolve();
let engineCache: { port: MessagePort; seed: EngineAssetSeed | null } | null = null;
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const envelope = (value: unknown): value is EngineResponse =>
  object(value) &&
  value.protocol === 1 &&
  typeof value.requestId === 'string' &&
  typeof value.sessionId === 'string' &&
  typeof value.revision === 'number' &&
  Number.isSafeInteger(value.revision) &&
  typeof value.ok === 'boolean' &&
  (value.ok ? 'result' in value : object(value.error));

function restrictions(snapshot: Snapshot): Snapshot {
  if (gateway?.serializationSafe) return snapshot;
  const capabilities = Object.fromEntries(
    Object.keys(snapshot.capabilities).map((key) => [
      key,
      {
        allowed: false,
        reasonCode: 'UNKNOWN_PACKAGE_ROLE',
        explanation: 'This package contains content that cannot be safely serialized.',
      },
    ]),
  ) as Capabilities;
  return { ...snapshot, capabilities };
}
function snapshot(): Snapshot {
  if (!native || !session) throw new NativeAbiFault();
  const result = native.json(
    'mw_dispatch',
    [handle],
    [
      encode({
        protocol: 1,
        requestId: 'snapshot:1',
        sessionId: session,
        method: 'snapshot',
        params: {},
      }),
    ],
    envelope,
  );
  if (!result.ok || !isSnapshot(result.result)) throw new NativeAbiFault();
  return restrictions(result.result);
}

async function execute(request: EngineRequest): Promise<unknown> {
  const params = request.params;
  if (request.method === 'initialize') {
    if (native && manifest)
      return {
        ...native.json('mw_info', [], [], resultGuards.initialize),
        buildId: manifest.buildId,
      };
    const cache = engineCache;
    engineCache = null;
    const loaded = await loadModule(
      new URL(`${import.meta.env.BASE_URL}engine/manifest.json`, scope.location.origin),
      cache?.seed ?? null,
      (seed) => {
        try {
          cache?.port.postMessage(seed);
        } catch {
          // A browser that cannot share the compiled module still uses the verified loader.
        }
      },
    ).finally(() => cache?.port.close());
    native = new NativeAbi(loaded.module);
    manifest = loaded.manifest;
    const info = native.json('mw_info', [], [], resultGuards.initialize);
    if (
      info.protocolVersion !== 1 ||
      info.nativeBaseVersion !== manifest.nativeBaseVersion ||
      manifest.supportedSchemas.some((schema) => !info.supportedSchemas.includes(schema))
    )
      throw new NativeAbiFault();
    return { ...info, buildId: manifest.buildId, supportedSchemas: manifest.supportedSchemas };
  }
  if (!native || !manifest) throw new Error('Engine unavailable');
  if (request.method === 'open') {
    if (
      handle ||
      !object(params) ||
      typeof params.name !== 'string' ||
      !(params.bytes instanceof ArrayBuffer)
    )
      throw new Error('Invalid open lifecycle');
    // The transport transferred this buffer. Admission keeps it as the immutable source.
    gateway = FileGateway.admit(params.name, params.bytes, 'take');
    if (!manifest.supportedSchemas.includes(gateway.schema))
      throw new FileAdmissionError(
        'UNSUPPORTED_VERSION',
        'This score schema is not supported by this build.',
      );
    const adapter = native;
    const metadata = encode({
      sessionId: request.sessionId,
      name: gateway.name,
      format: gateway.format,
    });
    const opened = gateway.readNative((bytes) =>
      adapter.json(
        'mw_open',
        [],
        [metadata, bytes],
        (value): value is { handle: number; snapshot: Snapshot } =>
          object(value) &&
          typeof value.handle === 'number' &&
          Number.isInteger(value.handle) &&
          value.handle > 0 &&
          value.handle <= 0xffffffff &&
          isSnapshot(value.snapshot),
      ),
    );
    handle = opened.handle;
    revision = 0;
    originalToken = opened.snapshot.contentToken;
    const state = restrictions(opened.snapshot),
      warnings = gateway.serializationSafe
        ? []
        : ['Unsupported package entries: preview and original download only.'];
    const mode = gateway.serializationSafe ? 'certifiedEditable' : 'restrictedPreview';
    const result: OpenResult = {
      summary: {
        sessionId: request.sessionId,
        filename: gateway.name,
        sourceFormat: gateway.format,
        sourceSchema: gateway.schema,
        writerSchema: '4.70',
        revision,
        contentToken: state.contentToken,
        staffCount: state.score.staves.length,
        measureCount: state.score.measureIds.length,
        warnings,
        mode,
      },
      snapshot: state,
      compatibility: {
        sourceSchema: gateway.schema,
        writerSchema: '4.70',
        engineBuildId: manifest.buildId,
        mode,
        warnings,
        capabilities: state.capabilities,
      },
    };
    return result;
  }
  if (request.method === 'close') {
    if (handle) native.json('mw_close', [handle], [], resultGuards.close);
    handle = 0;
    gateway = null;
    return {};
  }
  if (!handle || !gateway) throw new Error('Document unavailable');
  if (request.expectedRevision !== undefined && request.expectedRevision !== revision)
    throw new FileAdmissionError('STALE_REVISION', 'Refresh the current score revision.');
  if (request.method === 'snapshot') return snapshot();
  if (request.method === 'export') {
    if (!object(params) || (params.format !== 'mscz' && params.format !== 'mscx'))
      throw new Error('Invalid format');
    const format: FileFormat = params.format;
    const current = snapshot();
    let bytes: ArrayBuffer;
    if (current.contentToken === originalToken && format === gateway.format)
      bytes = gateway.originalBytes();
    else {
      if (!gateway.serializationSafe)
        throw new FileAdmissionError(
          'UNSAFE_EDIT',
          'Only the original file can be downloaded for this score.',
        );
      const raw = native.call('mw_export', [handle], [encode(request)], 20 * 1024 * 1024);
      bytes = gateway.packageExport(new Uint8Array(raw).buffer, format);
    }
    return {
      bytes,
      // eslint-disable-next-line no-control-regex -- remove controls from download basenames.
      filename: `${gateway.name.replace(/\.(mscz|mscx)$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/gu, '_')}-edited.${format}`,
      mime: 'application/octet-stream',
      contentToken: current.contentToken,
      writerSchema:
        current.contentToken === originalToken && format === gateway.format
          ? gateway.schema
          : '4.70',
      warnings: gateway.schema === '4.70' ? [] : ['Edited output uses MuseScore schema 4.70.'],
    };
  }
  if (['execute', 'undo', 'redo'].includes(request.method) && !gateway.serializationSafe)
    throw new FileAdmissionError('UNSAFE_EDIT', 'This package cannot be safely edited.');
  const response = native.json('mw_dispatch', [handle], [encode(request)], envelope);
  if (!response.ok) throw new FileAdmissionError(response.error.code, response.error.message);
  if (!resultGuards[request.method](response.result)) throw new NativeAbiFault();
  revision = response.revision;
  return response.result;
}

scope.onmessage = (event) => {
  // Capture each message before queueing; synchronous WASM is isolated in this worker.
  const input: unknown = event.data;
  if (
    !session &&
    !engineCache &&
    object(input) &&
    input.type === 'engine-assets' &&
    input.port instanceof MessagePort
  ) {
    engineCache = { port: input.port, seed: isEngineAssetSeed(input.seed) ? input.seed : null };
    return;
  }
  queue = queue
    .then(async () => {
      if (poisoned || !isEngineRequest(input)) {
        scope.close();
        return;
      }
      const request = input;
      if (session === null) {
        session = request.sessionId;
        replay = new ReplayGuard(session);
      }
      if (request.sessionId !== session || !replay) {
        scope.close();
        return;
      }
      let reserved = false;
      try {
        const cached = replay.begin(request);
        if (cached) {
          scope.postMessage(cached, []);
          return;
        }
        reserved = true;
        const result = await execute(request);
        if (!resultGuards[request.method](result)) throw new NativeAbiFault();
        const response: EngineResponse = {
          protocol: 1,
          requestId: request.requestId,
          sessionId: request.sessionId,
          ok: true,
          revision,
          result,
        };
        replay.complete(response);
        const transfers: Transferable[] = [];
        if (request.method === 'export' && resultGuards.export(result))
          transfers.push(result.bytes);
        scope.postMessage(response, transfers);
      } catch (error) {
        const fault = error instanceof NativeAbiFault;
        const failure: AppError =
          error instanceof FileAdmissionError || error instanceof DuplicateRequest
            ? { code: error.code, message: error.message, retryable: false }
            : {
                code: fault ? 'ENGINE_CRASH' : 'ENGINE_UNAVAILABLE',
                message: fault
                  ? 'The native engine stopped. Reopen the score.'
                  : 'The engine could not complete the operation.',
                retryable: false,
              };
        const response: EngineResponse = {
          protocol: 1,
          requestId: request.requestId,
          sessionId: request.sessionId,
          ok: false,
          revision,
          error: failure,
        };
        if (reserved) replay.complete(response);
        scope.postMessage(response, []);
        if (fault) {
          poisoned = true;
          scope.close();
        }
      }
    })
    .catch(() => {
      poisoned = true;
      scope.close();
    });
};

export type WorkerMethodResults = MethodResults;
export type WorkerMethod = Method;
