/**
 * Modified nodal analysis, DC, with piecewise-linear diodes.
 * A line-for-line port of the EduMinds Python engine (services/sim/eduminds/mna.py)
 * so the two can be compared number for number.
 * Nodes are integers 0..n-1, ground is null. Unknowns: [node voltages..., voltage-source currents...].
 */
export type N = number | null;
export interface Conductance { a: N; b: N; g: number }
export interface VSource { p: N; q: N; v: number }
export interface DiodeEl { a: N; c: N; vf: number; ron: number }
export interface Solution {
  nodeV: number[];
  /** current p -> q THROUGH each source; delivered current = -vsrcI */
  vsrcI: number[];
  diodeOn: boolean[];
  /** diode current anode -> cathode */
  diodeI: number[];
}

export class SolverError extends Error {}

export const GMIN = 1e-12;
const MAX_ITER = 50;

function build(n: number, cond: Conductance[], vs: VSource[], diodes: DiodeEl[], on: boolean[]) {
  const m = vs.length;
  const size = n + m;
  const A = Array.from({ length: size }, () => new Float64Array(size));
  const z = new Float64Array(size);
  const stamp = (a: N, b: N, g: number) => {
    if (a !== null) A[a][a] += g;
    if (b !== null) A[b][b] += g;
    if (a !== null && b !== null) { A[a][b] -= g; A[b][a] -= g; }
  };
  for (let i = 0; i < n; i++) A[i][i] += GMIN;
  for (const c of cond) stamp(c.a, c.b, c.g);
  vs.forEach((s, j) => {
    const r = n + j;
    if (s.p !== null) { A[s.p][r] += 1; A[r][s.p] += 1; }
    if (s.q !== null) { A[s.q][r] -= 1; A[r][s.q] -= 1; }
    z[r] = s.v;
  });
  diodes.forEach((d, k) => {
    if (on[k]) {
      const g = 1 / d.ron;
      stamp(d.a, d.c, g);
      if (d.a !== null) z[d.a] += g * d.vf;
      if (d.c !== null) z[d.c] -= g * d.vf;
    } else {
      stamp(d.a, d.c, GMIN);
    }
  });
  return { A, z };
}

/** Gaussian elimination with partial pivoting. Returns null when singular. */
function linsolve(A: Float64Array[], z: Float64Array): Float64Array | null {
  const n = z.length;
  const M = A.map((row, i) => { const r = new Float64Array(n + 1); r.set(row); r[n] = z[i]; return r; });
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-18) return null;
    if (piv !== col) { const t = M[piv]; M[piv] = M[col]; M[col] = t; }
    for (let r = col + 1; r < n; r++) {
      const f = M[r][col] / M[col][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let c = r + 1; c < n; c++) s -= M[r][c] * x[c];
    x[r] = s / M[r][r];
  }
  return x;
}

export function solveDC(n: number, cond: Conductance[], vs: VSource[], diodes: DiodeEl[] = []): Solution {
  const on: boolean[] = diodes.map(() => false);
  for (let iter = 0; iter < MAX_ITER; iter++) {
    const { A, z } = build(n, cond, vs, diodes, on);
    const x = linsolve(A, z);
    if (!x) throw new SolverError('singular matrix');
    let zmax = 0;
    for (const t of z) zmax = Math.max(zmax, Math.abs(t));
    let resid = 0;
    for (let i = 0; i < z.length; i++) {
      let s = -z[i];
      for (let j = 0; j < z.length; j++) s += A[i][j] * x[j];
      resid = Math.max(resid, Math.abs(s));
      if (!Number.isFinite(x[i])) throw new SolverError('no valid solution');
    }
    if (resid > 1e-6 * (1 + zmax)) throw new SolverError('no valid solution');
    const volt = (i: N) => (i === null ? 0 : x[i]);
    let worst = -1, amount = 1e-9;
    diodes.forEach((d, k) => {
      const vd = volt(d.a) - volt(d.c);
      const violation = on[k] ? d.vf - vd : vd - d.vf;
      if (violation > amount) { worst = k; amount = violation; }
    });
    if (worst < 0) {
      const diodeI = diodes.map((d, k) => (on[k] ? (volt(d.a) - volt(d.c) - d.vf) / d.ron : 0));
      return { nodeV: Array.from(x.slice(0, n)), vsrcI: Array.from(x.slice(n)), diodeOn: [...on], diodeI };
    }
    on[worst] = !on[worst];
  }
  throw new SolverError('diode states did not converge');
}
