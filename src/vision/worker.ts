/// <reference lib="webworker" />
import { loadCv } from './cv';
import { VisionCore, defaultVisionOpts, type MatPose, type Track, type VisionOpts } from './core';

export type ToVision =
  | { type: 'init'; opts?: Partial<VisionOpts> }
  | { type: 'frame'; id: number; width: number; height: number; data: ArrayBuffer; t: number }
  | { type: 'fov'; hfovDeg: number }
  | { type: 'auto'; on: boolean }
  | { type: 'reset' };
export type FromVision =
  | { type: 'ready' }
  | { type: 'tracks'; id: number; tracks: Track[]; focal: number; mat: MatPose | null; calib: VisionCore['calibration']; stats: VisionCore['stats']; busyMs: number };

let core: VisionCore | null = null;
let failures = 0; // frames in a row that threw: past a few, the tracker starts over
const post = (m: FromVision) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (e: MessageEvent<ToVision>) => {
  const m = e.data;
  if (m.type === 'init') {
    const cv = await loadCv();
    core = new VisionCore(cv, { ...defaultVisionOpts(), ...m.opts });
    post({ type: 'ready' });
  } else if (m.type === 'frame' && core) {
    const t0 = performance.now();
    // always answer: a frame that throws must not leave the page waiting for this worker forever (that froze the tracking)
    let tracks: Track[] = [];
    try { tracks = core.process({ data: new Uint8ClampedArray(m.data), width: m.width, height: m.height }, m.t); }
    catch { failures++; if (failures > 3) { core.reset(); failures = 0; } }
    post({ type: 'tracks', id: m.id, tracks, focal: core.focal, mat: tracks.length ? core.matPose : null, calib: core.calibration, stats: core.stats, busyMs: performance.now() - t0 });
  } else if (m.type === 'fov') core?.setFov(m.hfovDeg);
  else if (m.type === 'auto') core?.setAuto(m.on);
  else if (m.type === 'reset') core?.reset();
};
