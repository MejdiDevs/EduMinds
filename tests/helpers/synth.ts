/** Renders cards into camera frames with OpenCV (perspective warp, motion blur, noise) and keeps the ground truth. */
import type { Cv } from '../../src/vision/cv';
import type { FrameLike } from '../../src/vision/core';

export const W = 1280, H = 720;
export let HFOV = 66;
export let F = (W / 2) / Math.tan((HFOV * Math.PI) / 360);
/** the true field of view of the synthetic camera (the vision core is told 66 unless a test says otherwise) */
export const setHfov = (deg: number) => { HFOV = deg; F = (W / 2) / Math.tan((deg * Math.PI) / 360); };
export const CARD = 4.5, MARK = 3.6;

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };

export interface Cam { pos: V3; target: V3 }
export interface SynthCard { id: number; x: number; z: number; angle: number; /** side of the card box in cm (default 4.5); the black square is 80 % of it */ size?: number }

/** world -> camera (OpenCV axes) rows. */
export function camRows(cam: Cam): { R: V3[]; p: V3 } {
  const z = norm(sub(cam.target, cam.pos));
  const x = norm(cross(z, [0, 1, 0]));
  const y = cross(z, x);
  return { R: [x, y, z], p: cam.pos };
}
export function toCam(cam: Cam, w: V3): V3 {
  const { R, p } = camRows(cam);
  const d = sub(w, p);
  return [R[0][0] * d[0] + R[0][1] * d[1] + R[0][2] * d[2], R[1][0] * d[0] + R[1][1] * d[1] + R[1][2] * d[2], R[2][0] * d[0] + R[2][1] * d[1] + R[2][2] * d[2]];
}
export const px = (cam: Cam, w: V3): [number, number] => { const c = toCam(cam, w); return [(F * c[0]) / c[2] + W / 2, (F * c[1]) / c[2] + H / 2]; };

/** card-local (lx right, lz down the card) -> world point on the table */
export const cardWorld = (c: SynthCard, lx: number, lz: number): V3 => {
  const cs = Math.cos(c.angle), sn = Math.sin(c.angle);
  return [c.x + lx * cs - lz * sn, 0, c.z + lx * sn + lz * cs];
};

export function orbitCam(tiltDeg: number, yawDeg: number, dist: number, center: V3 = [0, 0, 0]): Cam {
  const t = (Math.max(tiltDeg, 2) * Math.PI) / 180, y = (yawDeg * Math.PI) / 180;
  return { pos: [center[0] + Math.sin(y) * Math.sin(t) * dist, Math.cos(t) * dist, center[2] + Math.cos(y) * Math.sin(t) * dist], target: center };
}

let seed = 4242;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
export const reseed = (s: number) => { seed = s; };

export class Synth {
  private markers = new Map<number, any>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  constructor(private cv: Cv, private dictName: string) {}

  private cardImage(id: number) {
    const cv = this.cv;
    let m = this.markers.get(id);
    if (m) return m;
    const dict = cv.getPredefinedDictionary(cv[this.dictName]);
    const mk = new cv.Mat();
    dict.generateImageMarker(id, 360, mk, 1);
    const card = new cv.Mat(450, 450, cv.CV_8UC1, new cv.Scalar(255));
    const roi = card.roi(new cv.Rect(45, 45, 360, 360));
    mk.copyTo(roi);
    roi.delete(); mk.delete(); dict.delete();
    this.markers.set(id, card);
    return card;
  }

  /** One frame: cards under `cam`, optional motion blur (pixels, random direction) and sensor noise. */
  render(cards: SynthCard[], cam: Cam, blurPx = 0, noise = 4, blurDir = 0, clutter = 0): FrameLike {
    const cv = this.cv;
    const frame = new cv.Mat(H, W, cv.CV_8UC1, new cv.Scalar(215));
    // clutter: dark rectangles, lines and dots like a real desk (pens, text, shadows), none of them a marker
    for (let i = 0; i < clutter; i++) {
      const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H), w = 8 + Math.floor(rnd() * 70), h = 4 + Math.floor(rnd() * 40), v = Math.floor(rnd() * 90);
      cv.rectangle(frame, new cv.Point(x, y), new cv.Point(x + w, y + h), new cv.Scalar(v), rnd() < 0.5 ? -1 : 2);
      if (rnd() < 0.5) cv.line(frame, new cv.Point(x, y), new cv.Point(x + w * 2, y + h * 3), new cv.Scalar(v), 1 + Math.floor(rnd() * 3));
    }
    for (const c of cards) {
      const img = this.cardImage(c.id);
      const half = (c.size ?? CARD) / 2;
      const dst = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([lx, lz]) => px(cam, cardWorld(c, lx, lz)));
      const srcM = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, 450, 0, 450, 450, 0, 450]);
      const dstM = cv.matFromArray(4, 1, cv.CV_32FC2, dst.flat());
      const Hm = cv.getPerspectiveTransform(srcM, dstM);
      cv.warpPerspective(img, frame, Hm, new cv.Size(W, H), cv.INTER_LINEAR, cv.BORDER_TRANSPARENT);
      srcM.delete(); dstM.delete(); Hm.delete();
    }
    let out = frame;
    if (blurPx > 1) {
      const n = Math.max(3, Math.round(blurPx) | 1);
      const k = cv.Mat.zeros(n, n, cv.CV_32F);
      const cs = Math.cos(blurDir), sn = Math.sin(blurDir);
      for (let i = 0; i < n * 2; i++) { const t = (i / (n * 2 - 1) - 0.5) * (n - 1); k.data32F[Math.round(n / 2 - 0.5 + sn * t) * n + Math.round(n / 2 - 0.5 + cs * t)] = 1; }
      let sum = 0; for (let i = 0; i < n * n; i++) sum += k.data32F[i];
      for (let i = 0; i < n * n; i++) k.data32F[i] /= sum;
      out = new cv.Mat();
      cv.filter2D(frame, out, -1, k);
      k.delete(); frame.delete();
    }
    if (noise > 0) {
      const nz = new cv.Mat(H, W, cv.CV_8SC1);
      // cheap gaussian-ish noise
      for (let i = 0; i < nz.data8S.length; i++) nz.data8S[i] = (rnd() + rnd() + rnd() - 1.5) * noise;
      const tmp = new cv.Mat();
      out.convertTo(tmp, cv.CV_16S); const nz16 = new cv.Mat(); nz.convertTo(nz16, cv.CV_16S);
      cv.add(tmp, nz16, tmp); tmp.convertTo(out, cv.CV_8U);
      tmp.delete(); nz.delete(); nz16.delete();
    }
    const rgba = new cv.Mat();
    cv.cvtColor(out, rgba, cv.COLOR_GRAY2RGBA);
    const data = new Uint8ClampedArray(rgba.data);
    out.delete(); rgba.delete();
    return { data, width: W, height: H };
  }
}
