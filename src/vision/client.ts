import type { MatPose, Track, VisionCore, VisionOpts } from './core';
import type { FromVision, ToVision } from './worker';

export interface VisionResult { tracks: Track[]; focal: number; mat: MatPose | null; calib: VisionCore['calibration']; stats: { detectMs: number; flowMs: number; poseMs: number }; busyMs: number; frameId: number }

/** Runs the vision core in a worker. Frames are dropped while it is busy, so the display never waits for it. */
export class VisionClient {
  private worker!: Worker;
  ready = false;
  busy = false;
  private busySince = 0;
  private opts?: Partial<VisionOpts>;
  private fov: number | null = null;
  private auto: boolean | null = null;
  private nextId = 1;
  onResult: ((r: VisionResult) => void) | null = null;
  onReady: (() => void) | null = null;

  constructor(opts?: Partial<VisionOpts>) {
    this.opts = opts;
    this.boot();
  }
  private boot() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.ready = false; this.busy = false;
    this.worker.onmessage = (e: MessageEvent<FromVision>) => {
      if (e.data.type === 'ready') {
        this.ready = true;
        if (this.fov !== null) this.send({ type: 'fov', hfovDeg: this.fov });
        if (this.auto !== null) this.send({ type: 'auto', on: this.auto });
        this.onReady?.();
      } else if (e.data.type === 'tracks') { this.busy = false; this.onResult?.({ tracks: e.data.tracks, focal: e.data.focal, mat: e.data.mat, calib: e.data.calib, stats: e.data.stats, busyMs: e.data.busyMs, frameId: e.data.id }); }
    };
    this.worker.onerror = () => this.restart();
    this.send({ type: 'init', opts: this.opts });
  }
  /** a worker that died or stopped answering is replaced: tracking must never stay frozen */
  private restart() { try { this.worker.terminate(); } catch { /* gone already */ } this.boot(); }
  private send(m: ToVision, transfer: Transferable[] = []) { this.worker.postMessage(m, transfer); }
  /** can a frame go now? (also replaces a worker that has not answered for 2.5 s) */
  canSubmit(): boolean {
    if (this.ready && this.busy && performance.now() - this.busySince > 2500) this.restart();
    return this.ready && !this.busy;
  }
  /** returns the frame id, or 0 when the worker is busy (the frame is dropped) */
  submit(img: ImageData, tSeconds: number): number {
    if (!this.canSubmit()) return 0;
    this.busy = true; this.busySince = performance.now();
    const data = img.data.buffer as ArrayBuffer;
    const id = this.nextId++;
    this.send({ type: 'frame', id, width: img.width, height: img.height, data, t: tSeconds }, [data]);
    return id;
  }
  setFov(hfovDeg: number) { this.fov = hfovDeg; this.auto = false; this.send({ type: 'fov', hfovDeg }); }
  setAuto(on: boolean) { this.auto = on; this.send({ type: 'auto', on }); }
  reset() { this.send({ type: 'reset' }); }
  dispose() { this.worker.terminate(); }
}
