/**
 * Marker tracking, the way marker AR is normally done:
 *   - every card gets its own 6-DoF pose from its own code (solvePnP on the 4 corners, known size), so there is no
 *     mat, no reference frame and no "perfect view" requirement: any visible card is tracked on its own;
 *   - the detector (OpenCV ArUco, sub-pixel corners) finds cards, and Lucas-Kanade optical flow carries the corners
 *     from frame to frame, so a card keeps being tracked through blur, tilt and fast motion where detection alone fails;
 *   - corners go through a one-euro filter (steady when still, no lag when moving) before the pose is solved;
 *   - poses are solved starting from the previous pose, so the planar-pose flip ambiguity cannot jump.
 * Pure of the DOM: works on {data, width, height} RGBA frames, in a worker or in node.
 */
import type { Cv } from './cv';
import { OneEuro } from './oneEuro';

export type Pt = [number, number];
export interface FrameLike { data: Uint8ClampedArray | Uint8Array; width: number; height: number }
export interface VisionOpts {
  dictionary: string;      // OpenCV dictionary name, e.g. 'DICT_4X4_50'
  markerCm: number;        // side of the black square, in cm
  detectWidth: number;     // detection runs on a copy this wide (corners are mapped back)
  autoFocal?: boolean;     // measure the focal length from the cards (default on)
  hfovDeg: number;         // horizontal field of view of the long side, used for the intrinsics
  maxIds?: number;         // ids above this are ignored (noise)
  detectEvery?: number;    // run the (expensive) detector every N frames; optical flow carries the cards in between
  /** per-id side of the black square in cm, for markers that are not card-sized (the mat's corner markers) */
  sizes?: Record<number, number>;
  /**
   * The mat: four corner markers (which corner each id marks) and a first guess of the distance between them (cm).
   * The real distance is measured from the markers themselves (the mat can be any size); one pose of the whole mat is solved
   * from every corner of every marker in view, in a frame whose origin is the middle of the four codes (x right, y UP).
   */
  mat?: { corners: Record<number, 'TL' | 'TR' | 'BL' | 'BR'>; span: { x: number; y: number } };
}
import { FocalEstimator, focalFromCard } from './focal';

export const defaultVisionOpts = (): VisionOpts => ({ dictionary: 'DICT_4X4_50', markerCm: 3.6, detectWidth: 960, hfovDeg: 66, maxIds: 49, detectEvery: 3 });

export interface Track {
  id: number;
  corners: Pt[];                       // filtered, full-frame pixels, TL TR BR BL of the marker
  R: number[];                         // marker -> camera rotation, row-major 3x3 (OpenCV camera: x right, y down, z forward)
  t: [number, number, number];         // marker origin in the camera frame, cm
  reprojPx: number;
  detectedAgo: number;                 // frames since the detector last saw it (0 = this frame)
  fromFlow: boolean;                   // this frame's corners came from optical flow
  size: number;                        // side of the black square (cm)
}

/** The pose of the mat in the camera frame, solved from all its visible corner markers at once. */
export interface MatPose { R: number[]; t: [number, number, number]; reprojPx: number; markers: number; ids: number[]; /** measured distance between the corner codes (cm) and whether enough views agree */ span: { x: number; y: number; settled: boolean } }

interface State {
  corners: Pt[];
  filters: OneEuro[];
  rvec: number[] | null; tvec: number[] | null;
  lastDetect: number;
  lastSeen: number;
  hits: number;          // detections so far; a card must be seen twice before it exists
  R: number[]; t: [number, number, number]; reproj: number; fromFlow: boolean;
  size: number;
}

/** a code's four corners (its own order: its top-left, top-right, bottom-right, bottom-left) in the mat's frame, when it is turned `k` quarter turns anticlockwise */
export function turnedCorners(h: number, k: number): [number, number][] {
  const base: [number, number][] = [[-h, h], [h, h], [h, -h], [-h, -h]];
  return base.map(([x, y]) => { for (let i = 0; i < k; i++) [x, y] = [-y, x]; return [x, y] as [number, number]; });
}
/** every number finite (a degenerate corner set, e.g. corners dragged by a hand, can make a solve return NaN or Infinity) */
export const finite = (...a: ArrayLike<number>[]) => a.every((v) => Array.prototype.every.call(v, (x: number) => Number.isFinite(x)));
const MAX_FLOW_FRAMES = 14;          // carry a card on flow alone for at most this many frames without a detection
const quadArea = (c: Pt[]) => 0.5 * Math.abs(c.reduce((s, p, i) => { const q = c[(i + 1) % 4]; return s + p[0] * q[1] - q[0] * p[1]; }, 0));
const convex = (c: Pt[]) => {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4], d = c[(i + 2) % 4];
    const z = (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]);
    if (z === 0) return false;
    if (sign === 0) sign = Math.sign(z); else if (Math.sign(z) !== sign) return false;
  }
  return true;
};

export class VisionCore {
  private detector: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  private K: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  private dist: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  private obj: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  private prevGray: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  private size: [number, number] = [0, 0];
  private f = 1;
  private states = new Map<number, State>();
  private frame = 0;
  private lastT = 0;
  private lostFlow = false;
  stats = { detectMs: 0, flowMs: 0, poseMs: 0, detected: 0, tracked: 0 };
  /** pose of the mat this frame (null when no mat marker is in view) */
  matPose: MatPose | null = null;
  private lastMatR: number[] | null = null;
  private span = { x: 0, y: 0 };
  private spanSamples = { x: [] as number[], y: [] as number[] };
  private spanSettled = false;
  private matGone = 0; // frames without any mat marker: the last pose seeds the next solve for a while (it avoids the planar mirror solution)
  /** how each corner code is turned on the mat, in quarter turns (a code printed or stuck sideways still gives the right mat) */
  private matTurn = new Map<number, number>();

  constructor(private cv: Cv, public opts: VisionOpts = defaultVisionOpts()) {
    this.autoFocal = opts.autoFocal ?? true;
    if (opts.mat) this.span = { ...opts.mat.span };
    const params = new cv.aruco_DetectorParameters();
    params.cornerRefinementMethod = cv.CORNER_REFINE_SUBPIX;
    params.cornerRefinementWinSize = 5;
    params.adaptiveThreshWinSizeMin = 3; params.adaptiveThreshWinSizeMax = 43; params.adaptiveThreshWinSizeStep = 8;
    params.minMarkerPerimeterRate = 0.012;
    params.polygonalApproxAccuracyRate = 0.05;
    // strict on purpose: a corrected-but-wrong id (a 220 ohm read as 1 kohm) is worse than a missed frame
    params.errorCorrectionRate = 0.2;
    params.maxErroneousBitsInBorderRate = 0.2;
    this.detector = new cv.aruco_ArucoDetector(cv.getPredefinedDictionary(cv[opts.dictionary]), params, new cv.aruco_RefineParameters(10, 3, true));
    this.dist = cv.Mat.zeros(4, 1, cv.CV_64F);
    this.obj = this.objFor(opts.markerCm);
  }

  private objs = new Map<number, any>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  /** the 4 corners of a marker of this size, in its own frame (TL TR BR BL; x right, y up) */
  private objFor(size: number) {
    let o = this.objs.get(size);
    if (!o) { const h = size / 2; o = this.cv.matFromArray(4, 1, this.cv.CV_32FC3, [-h, h, 0, h, h, 0, h, -h, 0, -h, -h, 0]); this.objs.set(size, o); }
    return o;
  }
  private sizeOf(id: number) { return this.opts.sizes?.[id] ?? this.opts.markerCm; }

  /** Focal length in pixels for the current frame size (square pixels, principal point at the centre). */
  get focal() { return this.f; }
  /** Manual field of view: also switches the self-calibration off (the user knows better). */
  setFov(hfovDeg: number) { this.opts.hfovDeg = hfovDeg; this.autoFocal = false; this.fCal = null; this.size = [0, 0]; }
  setAuto(on: boolean) { this.autoFocal = on; if (on) this.fCal = null; this.size = [0, 0]; }
  /** self-calibration state, for the UI */
  get calibration() { const r = this.est.result(); return { auto: this.autoFocal, samples: this.est.count, hfov: Math.round((2 * Math.atan(Math.max(this.size[0], this.size[1]) / 2 / this.f) * 180) / Math.PI), settled: !!this.fCal && !!r, spread: r ? Math.round(r.spread * 100) / 100 : -1, median: r ? Math.round(r.f) : 0 }; }
  private autoFocal = true;
  private fCal: number | null = null;
  private keep: Pt[][] = []; // corner sets of tilted detections, to polish the focal by reprojection error
  private est = new FocalEstimator();

  reset() {
    this.lastMatR = null; this.matTurn.clear(); this.spanSamples = { x: [], y: [] }; this.spanSettled = false; if (this.opts.mat) this.span = { ...this.opts.mat.span };
    this.states.clear(); this.est.reset(); this.keep = []; this.fCal = null;
    this.prevGray?.delete(); this.prevGray = null;
  }

  private intrinsics(w: number, h: number) {
    if (this.size[0] === w && this.size[1] === h && this.K) return;
    this.size = [w, h];
    this.f = this.autoFocal && this.fCal ? this.fCal : (Math.max(w, h) / 2) / Math.tan((this.opts.hfovDeg * Math.PI) / 360);
    this.K?.delete();
    this.K = this.cv.matFromArray(3, 3, this.cv.CV_64F, [this.f, 0, w / 2, 0, this.f, h / 2, 0, 0, 1]);
  }

  /** One camera frame in, the tracked cards out. `t` is the frame time in seconds. */
  process(img: FrameLike, t: number): Track[] {
    const cv = this.cv;
    const { width: w, height: h } = img;
    this.intrinsics(w, h);
    const dt = Math.min(0.2, Math.max(1 / 120, t - this.lastT || 1 / 30));
    this.lastT = t;
    this.frame++;

    const rgba = cv.matFromArray(h, w, cv.CV_8UC4, img.data as unknown as number[]);
    const gray = new cv.Mat();
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    rgba.delete();

    // 1. carry known cards forward with optical flow
    const t0 = performance.now();
    this.flow(gray, dt);
    const t1 = performance.now();
    // 2. look for cards (new ones, and fresh corners for the known ones): every few frames, or at once if flow lost one
    const every = this.opts.detectEvery ?? 1;
    const doDetect = this.states.size === 0 || this.lostFlow || every <= 1 || this.frame % every === 0;
    this.lostFlow = false;
    if (doDetect) this.detect(gray, dt);
    const t2 = performance.now();
    // 3. drop what we lost, solve poses
    for (const [id, s] of this.states) {
      const limit = s.hits >= 2 ? MAX_FLOW_FRAMES : 8; // an unconfirmed sighting is forgotten sooner
      if (this.frame - s.lastDetect > limit) this.states.delete(id);
    }
    const out: Track[] = [];
    for (const [id, s] of this.states) {
      if (s.hits < 2) continue; // not confirmed yet
      if (this.solve(s)) out.push({ id, corners: s.corners.map((p) => [p[0], p[1]] as Pt), R: s.R, t: s.t, reprojPx: s.reproj, detectedAgo: this.frame - s.lastDetect, fromFlow: s.fromFlow, size: s.size });
    }
    if (this.autoFocal) this.calibrate(out);
    this.matPose = this.opts.mat ? this.solveMat(out) : null;
    const t3 = performance.now();
    this.stats = { detectMs: t2 - t1, flowMs: t1 - t0, poseMs: t3 - t2, detected: out.filter((o) => o.detectedAgo === 0).length, tracked: out.length };

    this.prevGray?.delete();
    this.prevGray = gray;
    return out.sort((a, b) => a.id - b.id);
  }

  /**
   * The mat's pose, from the corner codes tracked EXACTLY like cards (detection, optical flow between detections, one-euro corners,
   * confirmation, per-code pose): each visible code says where the mat is, from its own pose and its known place on the mat.
   *  - the mat's normal is the consensus of the codes' normals (a code whose pose flipped is outvoted and left out);
   *  - its in-plane direction comes from the line between two codes when two are seen (a long baseline: far steadier than one small
   *    code), otherwise from the codes' own orientation;
   *  - its origin is the weighted mean of what each code says.
   * No extra solve: nothing here can throw, and with one code in view the mat is still placed.
   */
  private solveMat(out: Track[]): MatPose | null {
    const mat = this.opts.mat!;
    const all = out.filter((t) => mat.corners[t.id] && t.detectedAgo <= 8 && t.t[2] > 0 && finite(t.R, t.t, [t.reprojPx]));
    // a code under a hand is no longer detected and its corners are carried by optical flow, which the hand drags along: when other
    // codes are still detected, those carried codes are left out instead of pulling the whole mat with them
    const fresh = all.filter((t) => t.detectedAgo <= 2);
    const seen = fresh.length ? fresh : all;
    if (!seen.length) { if (++this.matGone > 20) this.lastMatR = null; return null; }
    this.matGone = 0;
    this.measureSpan(seen);
    this.measureTurns(seen);
    const half = { x: this.span.x / 2, y: this.span.y / 2 };
    const centre = (id: number) => { const c = mat.corners[id]; return [c === 'TL' || c === 'BL' ? -half.x : half.x, c === 'TL' || c === 'TR' ? half.y : -half.y, 0]; };
    const col = (R: number[], j: number) => [R[j], R[3 + j], R[6 + j]];
    const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const weight = (t: Track) => (t.detectedAgo === 0 ? 1 : 0.6) / (0.5 + t.reprojPx);

    // 1. the normal: weighted consensus, then drop codes more than 12 degrees off it (a flipped pose) when others agree
    let use = seen;
    const consensus = (list: Track[]) => unit(list.reduce((n, t) => { const z = col(t.R, 2); const w = weight(t); return [n[0] + z[0] * w, n[1] + z[1] * w, n[2] + z[2] * w]; }, [0, 0, 0]));
    let Z = consensus(use);
    if (use.length >= 2) {
      const ok = use.filter((t) => dot(col(t.R, 2), Z) > Math.cos((12 * Math.PI) / 180));
      if (ok.length && ok.length < use.length) { use = ok; Z = consensus(use); }
      else if (!ok.length) { use = [use.reduce((a, b) => (a.reprojPx <= b.reprojPx ? a : b))]; Z = col(use[0].R, 2); }
    }
    // 2. the mat's x axis: from code to code when a left and a right code are both seen, else from the codes' own axes (turn undone)
    const by = new Map(use.map((t) => [mat.corners[t.id], t]));
    const pair = (l: 'TL' | 'BL', r: 'TR' | 'BR') => (by.get(l) && by.get(r) ? by.get(r)!.t.map((v, i) => v - by.get(l)!.t[i]) : null);
    let X = [0, 0, 0];
    for (const d of [pair('TL', 'TR'), pair('BL', 'BR')]) if (d) { const u = unit(d); X = X.map((v, i) => v + u[i]); }
    if (Math.hypot(X[0], X[1], X[2]) < 1e-6) {
      for (const t of use) {
        const k = this.matTurn.get(t.id) ?? 0, a = (-k * Math.PI) / 2; // the code's x axis, turned back to the mat's
        const cx = col(t.R, 0), cy = col(t.R, 1), w = weight(t);
        X = X.map((v, i) => v + (Math.cos(a) * cx[i] + Math.sin(a) * cy[i]) * w);
      }
    }
    X = unit(X.map((v, i) => v - dot(X, Z) * Z[i])); // in the plane
    const Y = cross(Z, X);
    const R = [X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]];
    // 3. the origin: each code's centre minus its offset on the mat, weighted; with three or more, one that disagrees by over 1.5 cm
    //    with the median (a half-covered code, a bad pose) is left out
    const origin = (t: Track) => { const c = centre(t.id); return [0, 1, 2].map((i) => t.t[i] - (R[i * 3] * c[0] + R[i * 3 + 1] * c[1])); };
    let O = use.map((t) => ({ t, o: origin(t) }));
    if (O.length >= 3) {
      const med = [0, 1, 2].map((i) => { const v = O.map((x) => x.o[i]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; });
      const keep = O.filter((x) => Math.hypot(x.o[0] - med[0], x.o[1] - med[1], x.o[2] - med[2]) < 1.5);
      if (keep.length >= 2) O = keep;
    }
    let tw = 0; const T = [0, 0, 0];
    for (const { t, o } of O) { const w = weight(t); for (let i = 0; i < 3; i++) T[i] += o[i] * w; tw += w; }
    use = O.map((x) => x.t);
    const tv = T.map((v) => v / tw) as [number, number, number];
    if (!finite(R, tv) || !(tv[2] > 0)) return null;
    this.lastMatR = R;
    const reprojPx = Math.min(...use.map((t) => t.reprojPx));
    return { R, t: tv, reprojPx, markers: use.length, ids: use.map((t) => t.id), span: { ...this.span, settled: this.spanSettled } };
  }

  /**
   * Which way is each corner code turned on the mat? Its own pose gives its x axis; the mat's axes come from the last mat pose, or (before
   * there is one) from the directions between the codes. The quarter turn is adopted after three agreeing frames, so one bad pose cannot
   * flip it.
   */
  private turnVotes = new Map<number, { k: number; n: number }>();
  private measureTurns(seen: Track[]) {
    const corners = this.opts.mat!.corners;
    let X: number[] | null = null, Y: number[] | null = null;
    if (this.lastMatR) { const R = this.lastMatR; X = [R[0], R[3], R[6]]; Y = [R[1], R[4], R[7]]; }
    else {
      const by = new Map(seen.map((t) => [corners[t.id], t]));
      const dir = (a?: Track, b?: Track) => (a && b ? b.t.map((v, i) => v - a.t[i]) : null);
      const sum = (u: (number[] | null)[]) => { const v = [0, 0, 0]; let n = 0; for (const w of u) if (w) { const l = Math.hypot(...w) || 1; w.forEach((x, i) => { v[i] += x / l; }); n++; } return n ? v : null; };
      // the plane's normal: the codes' own z axes (into the table in OpenCV's marker frame is -z; only the sign convention matters below)
      const Z = sum(seen.map((t) => [t.R[2], t.R[5], t.R[8]]))!;
      X = sum([dir(by.get('TL'), by.get('TR')), dir(by.get('BL'), by.get('BR'))]);
      Y = sum([dir(by.get('BL'), by.get('TL')), dir(by.get('BR'), by.get('TR'))]);
      // camera y points down the picture while the mat's y points to its top: the direction BL -> TL is the mat's +y already
      if (!X && Y) X = [Y[1] * Z[2] - Y[2] * Z[1], Y[2] * Z[0] - Y[0] * Z[2], Y[0] * Z[1] - Y[1] * Z[0]];
      if (X && !Y) Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]];
    }
    if (!X || !Y) return;
    for (const t of seen) {
      if (t.detectedAgo !== 0) continue;
      const a = [t.R[0], t.R[3], t.R[6]];
      const ang = Math.atan2(a[0] * Y[0] + a[1] * Y[1] + a[2] * Y[2], a[0] * X[0] + a[1] * X[1] + a[2] * X[2]);
      const k = ((Math.round(ang / (Math.PI / 2)) % 4) + 4) % 4;
      const v = this.turnVotes.get(t.id);
      const n = v && v.k === k ? v.n + 1 : 1;
      this.turnVotes.set(t.id, { k, n });
      if (n >= 3 && this.matTurn.get(t.id) !== k) this.matTurn.set(t.id, k);
    }
  }

  /**
   * How big is the mat? Each marker's own pose says where its centre is in the camera frame (that needs no knowledge of the mat), so the
   * distance between two corner codes on the same side is a direct measurement. The median of many is trusted, and approached in steps.
   */
  private measureSpan(seen: Track[]) {
    const corners = this.opts.mat!.corners;
    const by = new Map(seen.map((t) => [corners[t.id], t]));
    const d = (a: Track, b: Track) => Math.hypot(a.t[0] - b.t[0], a.t[1] - b.t[1], a.t[2] - b.t[2]);
    const push = (k: 'x' | 'y', v: number) => { if (!(v > 3 && v < 400)) return; const a = this.spanSamples[k]; a.push(v); if (a.length > 40) a.shift(); };
    for (const [p, q] of [['TL', 'TR'], ['BL', 'BR']] as const) if (by.get(p) && by.get(q) && by.get(p)!.detectedAgo === 0 && by.get(q)!.detectedAgo === 0) push('x', d(by.get(p)!, by.get(q)!));
    for (const [p, q] of [['TL', 'BL'], ['TR', 'BR']] as const) if (by.get(p) && by.get(q) && by.get(p)!.detectedAgo === 0 && by.get(q)!.detectedAgo === 0) push('y', d(by.get(p)!, by.get(q)!));
    const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return { m: s[Math.floor(s.length / 2)], iqr: (s[Math.floor(s.length * 0.75)] - s[Math.floor(s.length * 0.25)]) / s[Math.floor(s.length / 2)] }; };
    for (const k of ['x', 'y'] as const) {
      const a = this.spanSamples[k];
      if (a.length < 6) continue;
      const { m, iqr } = med(a);
      if (iqr > 0.12) continue; // too noisy to trust yet
      if (Math.abs(m / this.span[k] - 1) > 0.01) this.span[k] = this.spanSettled ? this.span[k] * 0.7 + m * 0.3 : m; // (the last pose still seeds the next solve)
      if (a.length >= 12 && iqr < 0.08) this.spanSettled = this.spanSettled || (this.spanSamples.x.length >= 6 && this.spanSamples.y.length >= 6);
    }
  }

  /** feed the focal estimator with this frame's fresh detections and adopt its answer once it is steady */
  private calibrate(out: Track[]) {
    const cx = this.size[0] / 2, cy = this.size[1] / 2;
    const mat = this.opts.mat;
    if (mat) {
      // the mat: when all four corner codes are seen, the big quad through their outer corners is a far better target than any one small code
      const by = new Map(out.filter((t) => mat.corners[t.id] && t.detectedAgo === 0 && !t.fromFlow).map((t) => [mat.corners[t.id], t]));
      if (by.size === 4) {
        const outer = (c: 'TL' | 'TR' | 'BR' | 'BL', i: number) => { const t = by.get(c)!; return t.corners[(i + (this.matTurn.get(t.id) ?? 0)) % 4]; };
        const q = [outer('TL', 0), outer('TR', 1), outer('BR', 2), outer('BL', 3)];
        const f = focalFromCard(q, cx, cy, this.span.x + by.get('TL')!.size, this.span.y + by.get('TL')!.size);
        this.est.add(f);
        if (f) { this.keep.push(q); if (this.keep.length > 40) this.keep.shift(); }
      }
    } else for (const t of out) {
      if (t.detectedAgo !== 0 || t.fromFlow) continue;
      const f = focalFromCard(t.corners, cx, cy, t.size);
      this.est.add(f);
      if (f) { this.keep.push(t.corners.map((p) => [p[0], p[1]] as Pt)); if (this.keep.length > 40) this.keep.shift(); }
    }
    if (this.frame % 8 !== 0) return;
    const first = !this.fCal;
    const r = this.est.result(first ? 12 : 24);
    if (!r || r.spread > (first ? 0.25 : 0.4)) return;
    const base = this.fCal ?? this.f;
    if (Math.abs(r.f / base - 1) < 0.01) return; // close enough: avoid needless jitter
    // the first answer is taken at once (nothing has settled on screen yet); later ones in steps so the models do not jump
    const polished = this.polish(r.f);
    this.fCal = first ? polished : base * 0.5 + polished * 0.5;
    this.size = [0, 0]; // re-derive K on the next frame
  }

  /** Closed-form estimates are a little biased by corner noise: pick the focal near it that explains the stored views best. */
  private polish(f0: number): number {
    if (this.keep.length < 8 || this.opts.mat) return f0; // (the mat's quad is a rectangle: the closed-form estimate is used as is)
    const cv = this.cv;
    let best = f0, bestE = Infinity;
    const rvec = new cv.Mat(), tvec = new cv.Mat();
    for (let k = -8; k <= 8; k++) {
      const f = f0 * (1 + k * 0.006);
      const K = cv.matFromArray(3, 3, cv.CV_64F, [f, 0, this.size[0] / 2, 0, f, this.size[1] / 2, 0, 0, 1]);
      let e = 0, n = 0;
      for (const c of this.keep) {
        const img = cv.matFromArray(4, 1, cv.CV_32FC2, c.flat());
        if (cv.solvePnP(this.obj, img, K, this.dist, rvec, tvec, false, cv.SOLVEPNP_IPPE_SQUARE)) {
          const R = rodrigues([rvec.data64F[0], rvec.data64F[1], rvec.data64F[2]]), t = [tvec.data64F[0], tvec.data64F[1], tvec.data64F[2]];
          const h = this.opts.markerCm / 2;
          ([[-h, h], [h, h], [h, -h], [-h, -h]] as Pt[]).forEach(([x, y], i) => {
            const X = R[0] * x + R[1] * y + t[0], Y = R[3] * x + R[4] * y + t[1], Z = R[6] * x + R[7] * y + t[2];
            e += (f * X / Z + this.size[0] / 2 - c[i][0]) ** 2 + (f * Y / Z + this.size[1] / 2 - c[i][1]) ** 2; n++;
          });
        }
        img.delete();
      }
      K.delete();
      if (n && e / n < bestE) { bestE = e / n; best = f; }
    }
    rvec.delete(); tvec.delete();
    return best;
  }

  private flow(gray: any, dt: number) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const cv = this.cv;
    if (!this.prevGray || !this.states.size) return;
    const ids = [...this.states.keys()].filter((i) => this.states.get(i)!.hits >= 2);
    if (!ids.length) return;
    const flat: number[] = [];
    for (const id of ids) for (const p of this.states.get(id)!.corners) flat.push(p[0], p[1]);
    const prev = cv.matFromArray(flat.length / 2, 1, cv.CV_32FC2, flat);
    const next = new cv.Mat(), status = new cv.Mat(), err = new cv.Mat();
    const crit = new cv.TermCriteria(cv.TermCriteria_EPS + cv.TermCriteria_COUNT, 20, 0.03);
    cv.calcOpticalFlowPyrLK(this.prevGray, gray, prev, next, status, err, new cv.Size(21, 21), 3, crit);
    ids.forEach((id, i) => {
      const s = this.states.get(id)!;
      const pts: Pt[] = [];
      let ok = true;
      for (let k = 0; k < 4; k++) {
        const j = i * 4 + k;
        if (!status.data[j] || err.data32F[j] > 30) ok = false;
        pts.push([next.data32F[j * 2], next.data32F[j * 2 + 1]]);
      }
      if (ok && finite(pts.flat()) && convex(pts)) {
        const a0 = quadArea(s.corners), a1 = quadArea(pts);
        if (a1 > a0 * 0.5 && a1 < a0 * 2) {
          s.corners = pts.map((p, k) => [s.filters[k * 2].filter(p[0], dt), s.filters[k * 2 + 1].filter(p[1], dt)] as Pt);
          if (!finite(s.corners.flat())) { for (const f of s.filters) f.reset(); s.corners = pts; }
          s.fromFlow = true;
          return;
        }
      }
      // flow lost it: ask for a detection now, keep the last corners until it confirms or the grace period ends
      this.lostFlow = true;
    });
    prev.delete(); next.delete(); status.delete(); err.delete();
  }

  private detect(gray: any, dt: number) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const cv = this.cv;
    const { width: w, height: h } = { width: gray.cols, height: gray.rows };
    const scale = Math.min(1, this.opts.detectWidth / w);
    let g = gray;
    if (scale < 1) { g = new cv.Mat(); cv.resize(gray, g, new cv.Size(Math.round(w * scale), Math.round(h * scale)), 0, 0, cv.INTER_AREA); }
    const corners = new cv.MatVector(), ids = new cv.Mat(), rej = new cv.MatVector();
    this.detector.detectMarkers(g, corners, ids, rej);
    for (let i = 0; i < corners.size(); i++) { // (an empty result still reports ids.rows = 1)
      const id = ids.data32S[i];
      if (id > (this.opts.maxIds ?? 49)) continue;
      const c = corners.get(i);
      const raw: Pt[] = [];
      for (let k = 0; k < 4; k++) raw.push([c.data32F[k * 2] / scale, c.data32F[k * 2 + 1] / scale]);
      c.delete();
      let s = this.states.get(id);
      if (!s) {
        s = { corners: raw, filters: Array.from({ length: 8 }, () => new OneEuro()), rvec: null, tvec: null, lastDetect: this.frame, lastSeen: this.frame, hits: 1, R: [], t: [0, 0, 0], reproj: 0, fromFlow: false, size: this.sizeOf(id) };
        s.corners = raw.map((p, k) => [s!.filters[k * 2].filter(p[0], dt), s!.filters[k * 2 + 1].filter(p[1], dt)] as Pt);
        if (!finite(s.corners.flat())) { for (const f of s.filters) f.reset(); s.corners = raw.map((p) => [p[0], p[1]] as Pt); }
        this.states.set(id, s);
      } else {
        s.corners = raw.map((p, k) => [s!.filters[k * 2].filter(p[0], dt), s!.filters[k * 2 + 1].filter(p[1], dt)] as Pt);
        if (!finite(s.corners.flat())) { for (const f of s.filters) f.reset(); s.corners = raw.map((p) => [p[0], p[1]] as Pt); }
      }
      s.lastDetect = this.frame; s.lastSeen = this.frame; s.fromFlow = false; s.hits++;
    }
    if (g !== gray) g.delete();
    corners.delete(); ids.delete(); rej.delete();
  }

  private solve(s: State): boolean {
    const cv = this.cv;
    const img = cv.matFromArray(4, 1, cv.CV_32FC2, s.corners.flat());
    const rvec = new cv.Mat(), tvec = new cv.Mat();
    let ok = false;
    try {
      if (s.rvec && s.tvec) {
        // start from the previous pose: the planar solution cannot flip between frames
        rvec.create(3, 1, cv.CV_64F); tvec.create(3, 1, cv.CV_64F);
        for (let i = 0; i < 3; i++) { rvec.data64F[i] = s.rvec[i]; tvec.data64F[i] = s.tvec[i]; }
        ok = cv.solvePnP(this.objFor(s.size), img, this.K, this.dist, rvec, tvec, true, cv.SOLVEPNP_ITERATIVE);
      }
      if (!ok) ok = cv.solvePnP(this.objFor(s.size), img, this.K, this.dist, rvec, tvec, false, cv.SOLVEPNP_IPPE_SQUARE);
      if (ok) {
        const rv = [rvec.data64F[0], rvec.data64F[1], rvec.data64F[2]];
        const tv = [tvec.data64F[0], tvec.data64F[1], tvec.data64F[2]];
        const R = rodrigues(rv);
        let err = this.reproj(R, tv, s.corners, s.size);
        // a flipped planar solution shows up as a worse reprojection: retry from scratch
        if (err > 2.5 || tv[2] <= 0) {
          const ok2 = cv.solvePnP(this.objFor(s.size), img, this.K, this.dist, rvec, tvec, false, cv.SOLVEPNP_IPPE_SQUARE);
          if (ok2) {
            const rv2 = [rvec.data64F[0], rvec.data64F[1], rvec.data64F[2]], tv2 = [tvec.data64F[0], tvec.data64F[1], tvec.data64F[2]];
            const R2 = rodrigues(rv2), e2 = this.reproj(R2, tv2, s.corners, s.size);
            if (e2 < err && tv2[2] > 0 && finite(R2, tv2, [e2])) { s.rvec = rv2; s.tvec = tv2; s.R = R2; s.t = tv2 as [number, number, number]; s.reproj = e2; return true; }
          }
        }
        // (written so NaN fails it: a comparison with NaN is always false)
        if (!finite(R, tv, [err]) || !(tv[2] > 0 && tv[2] < 1000) || !(err <= 12)) { s.rvec = null; s.tvec = null; return false; }
        s.rvec = rv; s.tvec = tv; s.R = R; s.t = tv as [number, number, number]; s.reproj = err;
        return true;
      }
    } finally { img.delete(); rvec.delete(); tvec.delete(); }
    return false;
  }

  private reproj(R: number[], t: number[], corners: Pt[], size = this.opts.markerCm): number {
    const h = size / 2;
    const obj = [[-h, h], [h, h], [h, -h], [-h, -h]];
    let e = 0;
    obj.forEach(([x, y], i) => {
      const X = R[0] * x + R[1] * y + t[0], Y = R[3] * x + R[4] * y + t[1], Z = R[6] * x + R[7] * y + t[2];
      const u = (this.f * X) / Z + this.size[0] / 2, v = (this.f * Y) / Z + this.size[1] / 2;
      e += Math.hypot(u - corners[i][0], v - corners[i][1]);
    });
    return e / 4;
  }
}

/** Rodrigues vector -> row-major rotation matrix. */
export function rodrigues(r: number[]): number[] {
  const th = Math.hypot(r[0], r[1], r[2]);
  if (th < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const x = r[0] / th, y = r[1] / th, z = r[2] / th, c = Math.cos(th), s = Math.sin(th), C = 1 - c;
  return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
}
