import type { Layout } from '../core/connectivity';
import type { Snapshot } from './engine';
import type { FromWorker, ToWorker } from './worker';

export interface SimClient {
  send(m: ToWorker): void;
  dispose(): void;
}

export function createSimClient(onSnapshot: (s: Snapshot) => void): SimClient {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<FromWorker>) => { if (e.data.type === 'snapshot') onSnapshot(e.data.snapshot); };
  return { send: (m) => worker.postMessage(m), dispose: () => worker.terminate() };
}

export type { Layout };
