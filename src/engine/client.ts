import type { Method } from '../domain/contracts';
import { resultGuards } from '../domain/dto';
import { EngineClient, type Params, type RevisionOptions } from './EngineClient';

export function createEngineClient(): EngineClient {
  return new EngineClient(
    new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }),
  );
}
export function rpc<M extends Method>(
  client: EngineClient,
  method: M,
  params: Params[M],
  options: RevisionOptions<M>,
) {
  return client.request(method, params, resultGuards[method], options);
}
