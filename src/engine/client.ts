import type { Method } from '../domain/contracts';
import { resultGuards } from '../domain/dto';
import { EngineClient, type Params, type RevisionOptions } from './EngineClient';
import { isEngineAssetSeed, type EngineAssetSeed } from './WasmModuleLoader';

let cachedEngine: EngineAssetSeed | null = null;
export function createEngineClient(): EngineClient {
  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (isEngineAssetSeed(data)) cachedEngine = data;
    port1.close();
  };
  const bootstrap = { type: 'engine-assets', port: port2, seed: cachedEngine };
  try {
    worker.postMessage(bootstrap, [port2]);
  } catch {
    // Some hosts cannot clone compiled WebAssembly across worker boundaries.
    worker.postMessage({ ...bootstrap, seed: null }, [port2]);
  }
  return new EngineClient(worker, () => port1.close());
}
export function rpc<M extends Method>(
  client: EngineClient,
  method: M,
  params: Params[M],
  options: RevisionOptions<M>,
) {
  return client.request(method, params, resultGuards[method], options);
}
