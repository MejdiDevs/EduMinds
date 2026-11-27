import { create } from 'zustand';
import { terminalPoints, type CardPose, type CircuitSpec, type Link, type TerminalPoint } from './circuit';
import { createSimClient, type SimClient } from '../sim/client';
import type { Snapshot } from '../sim/engine';
import type { FxEvent } from '../store';
import { rodrigues } from '../vision/core';

export type ArView = 'normal' | 'voltage';

/** Per-frame data lives outside React: scene components read it every frame without re-rendering. */
/** What "now" means for carrying poses forward: the wall clock, or a source's own (virtual) time. */
export const clock = { now: (): number => performance.now() };

/** what the 3D layer is doing (written by it each frame), for the phone diagnostics */
export const probe = { surfaceVisible: false, open: 0, glLost: false, frames3d: 0, errors: [] as string[] };

export const live = {
  /** capture size and focal length (pixels) of the frames the poses refer to */
  frame: null as { w: number; h: number; f: number } | null,
  cards: [] as CardPose[],
  terminals: [] as TerminalPoint[],
  terminalByKey: new Map<string, TerminalPoint>(),
  links: [] as Link[],
  /** workbench wiring: the terminal under the hand (a pinch there starts a wire) and the one a wire being drawn would land on */
  hoverPort: null as string | null,
  wireTarget: null as string | null,
  /** brightness (0..1) and colour balance of the camera picture, so virtual objects are lit like the room */
  light: { luma: 0.6, tint: [1, 1, 1] as [number, number, number] },
  /** when the last tracking result arrived (ms), and how many cards came from flow only */
  at: 0,
  /** last result of the vision worker, for diagnostics */
  stats: { detected: 0, tracked: 0, detectMs: 0, flowMs: 0, poseMs: 0, frameId: 0, perFrame: [] as { id: number; ago: number; flow: boolean; err: number }[] },
};

interface ArState {
  status: 'idle' | 'starting' | 'running' | 'error';
  error: string | null;
  sourceKind: 'camera' | 'demo' | null;
  engineReady: boolean; // the vision worker has loaded OpenCV
  tracked: number;     // cards currently tracked
  fps: number;         // tracking results per second
  latencyMs: number;   // vision time per frame
  /** focal self-calibration: field of view in use, whether it is automatic, and whether enough views agree */
  calib: { auto: boolean; samples: number; hfov: number; settled: boolean; spread: number; median: number };
  cardIds: number[];
  links: Link[];
  pinNet: Record<string, number | null>;
  version: number;
  snapshot: Snapshot | null;
  fx: FxEvent[];
  view: ArView;
  running: boolean;
  speed: number;
  set(p: Partial<ArState>): void;
}

export const useAr = create<ArState>((set) => ({
  status: 'idle', error: null, sourceKind: null, engineReady: false, tracked: 0, fps: 0, latencyMs: 0, calib: { auto: true, samples: 0, hfov: 0, settled: false, spread: -1, median: 0 }, cardIds: [], links: [], pinNet: {},
  version: 0, snapshot: null, fx: [], view: 'normal', running: true, speed: 1,
  set: (p) => set(p),
}));

let client: SimClient | null = null;
let fxId = 1;

export function startArSim() {
  if (client) return;
  client = createSimClient((snapshot) => {
    const s = useAr.getState();
    if (snapshot.version !== s.version) return;
    const now = performance.now();
    const fx = snapshot.events.length
      ? [...s.fx.filter((f) => now - f.at < 12000), ...snapshot.events.map((e) => ({ ...e, id: fxId++, at: now }))]
      : s.fx;
    useAr.setState({ snapshot, fx });
  });
}

export function pushCircuit(spec: CircuitSpec) {
  const s = useAr.getState();
  const version = s.version + 1;
  const withVersion = { ...spec, version };
  useAr.setState({ version, pinNet: Object.fromEntries(spec.pinNet) });
  client?.send({ type: 'circuit', spec: withVersion });
}

export const simControl = {
  run: (running: boolean) => { useAr.setState({ running }); client?.send({ type: 'run', running }); },
  speed: (speed: number) => { useAr.setState({ speed }); client?.send({ type: 'speed', speed }); },
  newParts: () => { client?.send({ type: 'reset' }); useAr.setState({ fx: [] }); },
  rearm: () => client?.send({ type: 'resetSupply' }),
};

/** The card where it is now: the last measured pose carried forward by its measured velocity (at most 0.15 s), so the
 * 3D model keeps up with the video between tracking results. */
export function poseNow(c: CardPose, now = clock.now()): CardPose {
  if (!c.at || !c.vT || !c.vW) return c;
  const dt = Math.min(0.15, Math.max(0, (now - c.at) / 1000));
  if (dt < 1e-3) return c;
  const Rd = rodrigues([c.vW[0] * dt, c.vW[1] * dt, c.vW[2] * dt]);
  const R = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) R[i * 3 + j] += Rd[i * 3 + k] * c.R[k * 3 + j];
  return { ...c, R, t: [c.t[0] + c.vT[0] * dt, c.t[1] + c.vT[1] * dt, c.t[2] + c.vT[2] * dt] };
}

let tCache = { at: -1, map: new Map<string, TerminalPoint>() };
/** Terminal positions at this instant (every card carried forward), shared by everything drawn in one frame. */
export function terminalsNow(now = clock.now()): Map<string, TerminalPoint> {
  if (now - tCache.at < 4) return tCache.map;
  tCache = { at: now, map: new Map(terminalPoints(live.cards.map((c) => poseNow(c, now))).map((t) => [t.key, t])) };
  return tCache.map;
}
