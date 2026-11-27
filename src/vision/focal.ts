/**
 * Self-calibration of the focal length from the cards themselves.
 * A square seen in perspective gives a homography H = K [r1 r2 t]; r1 and r2 are orthonormal, which pins down f
 * when the principal point is the image centre. Tilted views carry the signal (a flat-on view carries none), so each
 * detection contributes one estimate when the card is tilted enough, and the median of many is trusted.
 */
type Pt = [number, number];

/** Homography mapping the square (+-h) to the image points (centred on the principal point), 4-point DLT, h33 = 1. */
export function squareHomography(img: Pt[], h: number, hy = h): number[] | null {
  const obj: Pt[] = [[-h, hy], [h, hy], [h, -hy], [-h, -hy]];
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = obj[i], [u, v] = img[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  // Gaussian elimination with partial pivoting on the 8x8 system
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const k = A[r][c] / A[c][c];
      for (let j = c; j < 9; j++) A[r][j] -= k * A[c][j];
    }
  }
  return [...A.map((row, i) => row[8] / row[i]), 1];
}

/** One focal estimate (pixels) from a card's four corners, or null if the view is too frontal or inconsistent. */
export function focalFromCard(corners: Pt[], cx: number, cy: number, markerCm: number, markerCmY = markerCm): number | null {
  const Hm = squareHomography(corners.map((p) => [p[0] - cx, p[1] - cy] as Pt), markerCm / 2, markerCmY / 2);
  if (!Hm) return null;
  const [h11, h12, , h21, h22, , h31, h32] = Hm;
  // 1/f^2 = u solves  u*p1 + q1 = 0  (orthogonal) and  u*p2 + q2 = 0  (equal length): least squares over both
  const p1 = h11 * h12 + h21 * h22, p2 = h11 * h11 + h21 * h21 - h12 * h12 - h22 * h22;
  const q1 = h31 * h32, q2 = h31 * h31 - h32 * h32;
  const strength = Math.hypot(q1, q2) * 1e6; // how far from frontal (a frontal card has h31 = h32 = 0 and no information)
  const den = p1 * p1 + p2 * p2;
  if (strength < 2 || den < 1e-18) return null;
  const u = -(p1 * q1 + p2 * q2) / den;
  if (!(u > 0)) return null;
  const resid = Math.hypot(u * p1 + q1, u * p2 + q2) / Math.hypot(q1, q2); // inconsistent equations = noisy view
  if (resid > 0.25) return null;
  return 1 / Math.sqrt(u);
}

/** Collects estimates and reports a robust focal once there are enough of them. */
export class FocalEstimator {
  private est: number[] = [];
  constructor(private maxKeep = 90) {}
  add(f: number | null) { if (f && isFinite(f)) { this.est.push(f); if (this.est.length > this.maxKeep) this.est.shift(); } }
  reset() { this.est = []; }
  get count() { return this.est.length; }
  /** median and spread (IQR / median) */
  result(min = 24): { f: number; spread: number } | null {
    if (this.est.length < min) return null;
    const s = [...this.est].sort((x, y) => x - y);
    const q = (p: number) => s[Math.floor(p * (s.length - 1))];
    return { f: q(0.5), spread: (q(0.75) - q(0.25)) / q(0.5) };
  }
}
