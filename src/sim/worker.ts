/// <reference lib="webworker" />
import type { Layout } from '../core/connectivity';
import { Engine, type Snapshot } from './engine';
import type { CircuitSpec } from '../ar/circuit';

export type ToWorker =
  | { type: 'layout'; layout: Layout; version: number }
  | { type: 'circuit'; spec: CircuitSpec }
  | { type: 'run'; running: boolean }
  | { type: 'speed'; speed: number }
  | { type: 'reset' }
  | { type: 'resetSupply' };
export type FromWorker = { type: 'snapshot'; snapshot: Snapshot };

const engine = new Engine();
let running = true;
let speed = 1;
let last = performance.now();
let dirtyPost = true;

const post = () => (self as unknown as Worker).postMessage({ type: 'snapshot', snapshot: engine.snapshot() } satisfies FromWorker);

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  switch (m.type) {
    case 'layout': engine.setLayout(m.layout, m.version); dirtyPost = true; break;
    case 'circuit': engine.setCircuit(m.spec); dirtyPost = true; break;
    case 'run': running = m.running; last = performance.now(); break;
    case 'speed': speed = m.speed; break;
    case 'reset': engine.reset(); dirtyPost = true; break;
    case 'resetSupply': engine.resetSupply(); dirtyPost = true; break;
  }
};

setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (running) { engine.step(dt * speed); post(); dirtyPost = false; }
  else if (dirtyPost) { post(); dirtyPost = false; }
}, 16);
