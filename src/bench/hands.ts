/**
 * Hand tracking for the workbench: a pinch (thumb tip to index tip) is the "click", the point between the two fingertips is the pointer.
 * MediaPipe's hand landmarker runs on the camera picture; nothing leaves the phone. `pinchStep` is pure (and tested): it turns the
 * 21 landmarks of one frame into a pinch state with hysteresis, so a pinch does not flicker at the threshold.
 */
import { OneEuro } from '../vision/oneEuro';

export interface Landmark { x: number; y: number; z?: number }
export interface PinchState { on: boolean; /** consecutive frames that disagree with `on` (debounce) */ streak: number; ratio: number; x: number; y: number }

/**
 * thumb-to-index distance relative to the hand's size. The model never puts the two tips on the same point: touching tips measure
 * ~0.1-0.2, fingers close but apart ~0.3-0.45, an open hand 0.7+. A pinch starts below PINCH_ON and ends only above PINCH_OFF.
 */
export const PINCH_ON = 0.2, PINCH_OFF = 0.34;

/**
 * The hand's size on the picture: the longer of wrist-to-middle-knuckle and the knuckle line (index to little finger, scaled to the same
 * length on a typical hand). Whichever way the hand is turned, one of the two is seen nearly full length, so the ratio stays fair.
 */
export function handSize(lm: Landmark[], aspect = 1): number {
  const d = (a: Landmark, b: Landmark) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  return Math.max(d(lm[0], lm[9]), d(lm[5], lm[17]) * 1.25) || 1e-6;
}

export function pinchStep(lm: Landmark[], prev: PinchState | null, aspect = 1): PinchState {
  const t = lm[4], i = lm[8];
  const size = handSize(lm, aspect);
  // depth from the model is noisy: it only counts a little
  const d = Math.hypot((t.x - i.x) * aspect, t.y - i.y, ((t.z ?? 0) - (i.z ?? 0)) * 0.3);
  const ratio = d / size;
  const was = prev?.on ?? false;
  // wanting to switch: two frames in a row to start (~65 ms), three to stop, so a flicker never drops what the hand holds
  const want = was ? ratio < PINCH_OFF : ratio < PINCH_ON;
  const streak = want === was ? 0 : (prev?.streak ?? 0) + 1;
  const need = was ? 3 : 2;
  const on = streak >= need ? !was : was;
  return { on, streak: streak >= need ? 0 : streak, ratio, x: (t.x + i.x) / 2, y: (t.y + i.y) / 2 };
}

export type HandEvent = { kind: 'down' | 'move' | 'up'; sx: number; sy: number } | { kind: 'lost' };

/** Runs the landmarker on a <video> and emits pointer events in screen pixels. `place` maps a point of the picture (0..1) to the screen. */
export class HandTracker {
  private lm: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  private raf = 0;
  private state: PinchState | null = null;
  private lostFor = 0;
  // in screen pixels: steady when the hand is still, keeps up when it moves
  private fx = new OneEuro(1.0, 0.015);
  private fy = new OneEuro(1.0, 0.015);
  private lastT = 0;
  ready = false;
  /** time one hand detection takes (ms, smoothed), for the diagnostics line */
  ms = 0;
  /** latest hand seen (for the on-screen cursor) */
  cursor: { sx: number; sy: number; pinching: boolean } | null = null;
  /** latest landmarks (picture fractions), so the hand can be drawn back over the virtual parts */
  landmarks: Landmark[] | null = null;

  constructor(private video: HTMLVideoElement, private place: (nx: number, ny: number) => { sx: number; sy: number } | null, private emit: (e: HandEvent) => void) {}

  async start() {
    const base = import.meta.env.BASE_URL ?? '/';
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks(`${base}vendor/mediapipe`);
    const make = (delegate: 'GPU' | 'CPU') => HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: `${base}vendor/hand_landmarker.task`, delegate }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
    // GPU first: on a phone the CPU path took 40-55 ms per detection on the page's own thread (measured), which slowed the pinch and
    // the drawing; the GPU path is several times faster. Some phones refuse it: then the CPU.
    try { this.lm = await make('GPU'); } catch { this.lm = await make('CPU'); }
    this.ready = true;
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      const v = this.video;
      if (!this.lm || v.readyState < 2 || !v.videoWidth) return;
      const now = performance.now();
      if (now - this.lastT < 30) return; // ~30 detections a second
      this.lastT = now;
      let res;
      try { res = this.lm.detectForVideo(v, now); } catch { return; }
      this.ms = this.ms * 0.8 + (performance.now() - now) * 0.2;
      this.onResult(res?.landmarks?.[0] ?? null, v.videoWidth / v.videoHeight, now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private onResult(lm: Landmark[] | null, aspect: number, now: number) {
    this.landmarks = lm;
    if (!lm) {
      this.lostFor++;
      if (this.lostFor === 1) this.cursor = null;
      // the model misses a frame now and then: what the hand holds is dropped only when the hand has really left (~0.35 s)
      if (this.lostFor === 10 && this.state?.on) { this.state = null; this.emit({ kind: 'up', sx: -1, sy: -1 }); }
      if (this.lostFor > 10) this.state = null;
      return;
    }
    this.lostFor = 0;
    const prev = this.state;
    const st = pinchStep(lm, prev, aspect);
    const p = this.place(st.x, st.y);
    if (!p) return;
    const dt = Math.max(1 / 120, Math.min(0.2, (now - (this.state ? this.lastEmit : now - 33)) / 1000));
    this.lastEmit = now;
    const sx = this.fx.filter(p.sx, dt), sy = this.fy.filter(p.sy, dt);
    this.state = st;
    this.cursor = { sx, sy, pinching: st.on };
    if (st.on && !prev?.on) this.emit({ kind: 'down', sx, sy });
    else if (!st.on && prev?.on) this.emit({ kind: 'up', sx, sy });
    else this.emit({ kind: 'move', sx, sy });
  }
  private lastEmit = 0;

  stop() { cancelAnimationFrame(this.raf); try { this.lm?.close(); } catch { /* ignore */ } this.lm = null; this.ready = false; this.cursor = null; this.landmarks = null; }
}
