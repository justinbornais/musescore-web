import { object } from '../domain/dto';
import type { NativeModule } from './NativeAbi';

export interface ArtifactManifest {
  manifestVersion: 1;
  buildId: string;
  nativeBaseVersion: string;
  supportedSchemas: string[];
  assets: { relativePath: string; bytes: number; sha256: string }[];
}
export interface InitializedModule extends NativeModule {
  _init(argc: number, argv: number): void;
}

/** In-memory cache shared only with workers created by this app tab. No score state. */
export interface EngineAssetSeed {
  key: string;
  compiled: WebAssembly.Module;
  data: ArrayBuffer;
}

export function isEngineAssetSeed(value: unknown): value is EngineAssetSeed {
  return (
    object(value) &&
    typeof value.key === 'string' &&
    value.key.length <= 500 &&
    value.compiled instanceof WebAssembly.Module &&
    value.data instanceof ArrayBuffer
  );
}

async function readVerified(url: URL, asset: ArtifactManifest['assets'][number]) {
  const result = await fetch(url, { cache: 'force-cache' });
  if (!result.ok || !result.body) throw new Error('Engine asset unavailable');
  const reader = result.body.getReader();
  const buffer = new ArrayBuffer(asset.bytes);
  const data = new Uint8Array(buffer);
  let offset = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      if (next.value.length > data.length - offset) throw new Error('Engine asset size mismatch');
      data.set(next.value, offset);
      offset += next.value.length;
    }
  } finally {
    await reader.cancel();
  }
  if (offset !== asset.bytes) throw new Error('Engine asset truncated');
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  if (digest !== asset.sha256) throw new Error('Engine asset checksum mismatch');
  return buffer;
}

export async function loadModule(
  manifestUrl: URL,
  cached: EngineAssetSeed | null,
  remember: (assets: EngineAssetSeed) => void,
): Promise<{ module: InitializedModule; manifest: ArtifactManifest }> {
  const response = await fetch(manifestUrl);
  if (!response.ok) throw new Error('Engine manifest unavailable');
  const text = await response.text();
  if (text.length > 65536) throw new Error('Engine manifest exceeds limit');
  const raw: unknown = JSON.parse(text);
  if (
    object(raw) &&
    raw.development === true &&
    !['localhost', '127.0.0.1', '[::1]'].includes(manifestUrl.hostname)
  )
    throw new Error('Development engine cannot be used on a public origin');
  if (
    !object(raw) ||
    raw.manifestVersion !== 1 ||
    typeof raw.buildId !== 'string' ||
    !/^[a-z0-9-]{1,100}$/.test(raw.buildId) ||
    typeof raw.nativeBaseVersion !== 'string' ||
    !Array.isArray(raw.supportedSchemas) ||
    !raw.supportedSchemas.every((value) => typeof value === 'string' && /^4\.\d\d$/.test(value)) ||
    !Array.isArray(raw.assets) ||
    raw.assets.length !== 3
  )
    throw new Error('Invalid engine manifest');
  const assets: ArtifactManifest['assets'] = [];
  for (const item of raw.assets) {
    if (
      !object(item) ||
      typeof item.relativePath !== 'string' ||
      !['webmscore.lib.js', 'webmscore.lib.wasm', 'webmscore.lib.data'].includes(
        item.relativePath,
      ) ||
      typeof item.bytes !== 'number' ||
      !Number.isSafeInteger(item.bytes) ||
      item.bytes <= 0 ||
      item.bytes > 100 * 1024 * 1024 ||
      typeof item.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(item.sha256) ||
      assets.some((asset) => asset.relativePath === item.relativePath)
    )
      throw new Error('Invalid engine asset');
    assets.push({ relativePath: item.relativePath, bytes: item.bytes, sha256: item.sha256 });
  }
  const manifest: ArtifactManifest = {
    manifestVersion: 1,
    buildId: raw.buildId,
    nativeBaseVersion: raw.nativeBaseVersion,
    supportedSchemas: raw.supportedSchemas,
    assets,
  };
  const base = new URL(`${manifest.buildId}/`, manifestUrl);
  const key = `${base.href}|${assets.map((asset) => `${asset.relativePath}:${asset.bytes}:${asset.sha256}`).join('|')}`;
  const asset = (name: string) => {
    const entry = assets.find((item) => item.relativePath === name);
    if (!entry) throw new Error('Unexpected engine asset');
    return entry;
  };
  const read = (name: string) => readVerified(new URL(name, base), asset(name));
  const reuse = cached?.key === key && cached.data.byteLength === asset('webmscore.lib.data').bytes;
  const [compiled, data] = await Promise.all([
    reuse
      ? cached.compiled
      : read('webmscore.lib.wasm').then((bytes) => WebAssembly.compile(bytes)),
    reuse ? cached.data : read('webmscore.lib.data'),
    read('webmscore.lib.js'),
  ]);
  const imported: unknown = await import(/* @vite-ignore */ new URL('webmscore.lib.js', base).href);
  if (!object(imported) || typeof imported.default !== 'function')
    throw new Error('Engine factory unavailable');
  const factory = imported.default as (options: Record<string, unknown>) => Promise<unknown>;
  let preload: ArrayBuffer | null = data;
  const module: unknown = await factory({
    instantiateWasm: (
      imports: WebAssembly.Imports,
      receive: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void,
    ) => {
      const instance = new WebAssembly.Instance(compiled, imports);
      receive(instance, compiled);
      return instance.exports;
    },
    getPreloadedPackage: () => preload,
    locateFile: (name: string) => {
      asset(name);
      return new URL(name, base).href;
    },
    print: () => {},
    printErr: () => {},
  });
  preload = null;
  if (
    !object(module) ||
    !(module.HEAPU8 instanceof Uint8Array) ||
    [
      '_malloc',
      '_free',
      'ccall',
      '_init',
      '_mw_info',
      '_mw_open',
      '_mw_dispatch',
      '_mw_export',
      '_mw_close',
    ].some((name) => typeof module[name] !== 'function')
  )
    throw new Error('Engine ABI mismatch');
  const initialized = module as unknown as InitializedModule;
  initialized._init(0, 0);
  if (!reuse) remember({ key, compiled, data });
  return { module: initialized, manifest };
}
