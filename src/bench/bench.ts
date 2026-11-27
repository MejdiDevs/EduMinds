/**
 * The virtual workbench: cards that exist only on the phone, anchored to the printed mat.
 *
 * What is kept from the physical-card engine, and why it holds up here:
 *  - the same cards, the same terminals, the same link rules (hysteresis, one nearest partner per terminal), the same circuit and simulation;
 *  - links are decided in the MAT's own coordinates, where nothing jitters: a card does not link or unlink because the camera shook;
 *  - the mat pose is solved from all its corner markers at once, from corners the core already smooths (one-euro per corner, optical
 *    flow between detections), and carried forward by its velocity: exactly the card path of the AR view, with no second filter on the
 *    pose (a second filter made the bench lag behind the phone);
 *  - presence is debounced like the perception layer of the integration branch: found after 3 of 5 results, lost only after a sustained miss,
 *    and the workbench stays put (frozen at the last pose) through a short loss.
 */
import { create } from 'zustand';
import { CARD_BY_MARKER } from '../ar/cards';
import { buildCircuit, circuitSignature, computeLinks, flatCard, terminalPoints, type CardPose, type Link } from '../ar/circuit';
import { clock, live, poseNow, pushCircuit, useAr } from '../ar/arStore';
import type { MatPose } from '../vision/core';
import { finite, rodrigues } from '../vision/core';
import { DEFAULT_SPAN, dimsOf, scaleOf } from './mat';

/* ---------- the cards on the bench ---------- */
export interface VCard { uid: number; markerId: number; x: number; z: number; angle: number; lift: number }
/** a wire the user drew from one terminal to another (terminal keys, as in the circuit: `pin:<part>:<terminal>`) */
export interface VWire { a: string; b: string }
interface BenchState {
  cards: VCard[]; wires: VWire[]; selected: number | null; held: number | null; nextUid: number; rev: number;
  addWire(a: string, b: string): void;
  removeWiresAt(key: string): void;
  add(markerId: number, x: number, z: number, angle?: number): number;
  update(uid: number, p: Partial<VCard>): void;
  remove(uid: number): void;
  clear(): void;
  select(uid: number | null): void;
  hold(uid: number | null): void;
  load(list: { markerId: number; x: number; z: number; angle: number }[]): void;
}
const KEY = 'eduminds.bench.v1', WIRES = 'eduminds.bench.wires.v1';
const save = (cards: VCard[]) => { try { localStorage.setItem(KEY, JSON.stringify(cards.map(({ markerId, x, z, angle }) => ({ markerId, x, z, angle })))); } catch { /* private mode */ } };
const saveWires = (w: VWire[]) => { try { localStorage.setItem(WIRES, JSON.stringify(w)); } catch { /* private mode */ } };
const sameWire = (w: VWire, a: string, b: string) => (w.a === a && w.b === b) || (w.a === b && w.b === a);

export const useBench = create<BenchState>((set, get) => ({
  cards: [], wires: [], selected: null, held: null, nextUid: 1, rev: 0,
  addWire: (a, b) => {
    if (a === b || get().wires.some((w) => sameWire(w, a, b))) return;
    set({ wires: [...get().wires, { a, b }], rev: get().rev + 1 }); saveWires(get().wires);
  },
  removeWiresAt: (key) => { set({ wires: get().wires.filter((w) => w.a !== key && w.b !== key), rev: get().rev + 1 }); saveWires(get().wires); },
  add: (markerId, x, z, angle = 0) => {
    // one physical card per id in the real world; on the bench you may use as many as you like, except the supply (one drives the circuit)
    const uid = get().nextUid;
    set({ cards: [...get().cards, { uid, markerId, x, z, angle, lift: 0 }], nextUid: uid + 1, selected: uid, rev: get().rev + 1 });
    save(get().cards);
    return uid;
  },
  update: (uid, p) => { set({ cards: get().cards.map((c) => (c.uid === uid ? { ...c, ...p } : c)), rev: get().rev + 1 }); if (!('lift' in p) || Object.keys(p).length > 1) save(get().cards); },
  remove: (uid) => { set({ cards: get().cards.filter((c) => c.uid !== uid), selected: get().selected === uid ? null : get().selected, held: get().held === uid ? null : get().held, rev: get().rev + 1 }); save(get().cards); },
  clear: () => { set({ cards: [], wires: [], selected: null, held: null, rev: get().rev + 1 }); save([]); saveWires([]); },
  select: (uid) => set({ selected: uid }),
  hold: (uid) => set({ held: uid }),
  load: (list) => {
    let uid = get().nextUid;
    set({ cards: list.filter((c) => CARD_BY_MARKER.has(c.markerId)).map((c) => ({ ...c, uid: uid++, lift: 0 })), nextUid: uid, rev: get().rev + 1, selected: null, held: null });
  },
}));

export function restoreBench() {
  try { const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]'); if (Array.isArray(raw) && raw.length) useBench.getState().load(raw); } catch { /* ignore */ }
  try { const w = JSON.parse(localStorage.getItem(WIRES) ?? '[]'); if (Array.isArray(w)) useBench.setState({ wires: w.filter((x) => typeof x?.a === 'string' && typeof x?.b === 'string') }); } catch { /* ignore */ }
}

/* ---------- the mat pose: presence, filtering, velocity ---------- */
const mulT = (A: number[], B: number[]) => { const o = new Array<number>(9).fill(0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += A[i * 3 + k] * B[j * 3 + k]; return o; };
const logRot = (R: number[]): [number, number, number] => {
  const c = Math.min(1, Math.max(-1, (R[0] + R[4] + R[8] - 1) / 2)), th = Math.acos(c);
  if (th < 1e-6) return [0, 0, 0];
  const k = th / (2 * Math.sin(th));
  return [(R[7] - R[5]) * k, (R[2] - R[6]) * k, (R[3] - R[1]) * k];
};

export const matState = {
  /** the filtered mat pose (camera frame, cm) with its measurement time and velocity */
  pose: null as CardPose | null,
  found: false,
  /** results in a row without a mat; the bench stays up through a short loss */
  misses: 0,
  recent: [] as boolean[],
  markers: 0,
  reprojPx: 0,
  /** angle between the camera axis and the mat's normal, degrees: 0 = looking straight down at it */
  tiltDeg: 0,
  /** when the mat was last measured (ms on the clock) */
  lastSeen: 0,
  /** measured distance between the corner codes (cm), whether it is settled, the bench size (cm) and the part scale (1 on a 33 cm span) */
  span: { ...DEFAULT_SPAN }, spanSettled: false, dims: dimsOf(DEFAULT_SPAN), scale: 1,
  /** the mat's place is measured once and then locked (it never moves after); progress of that measurement, 0..1 */
  locked: false, calibrating: 0,
};
let lastAt = 0;
/**
 * Found after 3 of 5 results. Once found, the mat is never taken away during the session: when the codes are hidden (a hand over the
 * mat, the phone turned away) the bench holds its last place and picks the tracking up again as soon as any code is back.
 */
const MIN_HITS = 3, WINDOW = 5;
/**
 * The mat is measured ONCE, then locked: the table and the phone do not move after the mat is defined (the user's guarantee), so
 * nothing seen afterwards (a hand over a code, a covered code, a flipped single-code pose) may move it. Measuring: ~1.5 s of results
 * that show the most codes seen; the ones far from the median are thrown out and the rest averaged. `relockMat()` measures again.
 */
const CALIB = { frames: 20, keepCm: 1.0, keepDeg: 2, /** after this long, lock on what was gathered (a hand may keep covering codes) */ maxMs: 3000, minFrames: 6 };
let calibStart = 0;
let calib: { t: number[]; q: number[]; n: number }[] = [];
let locked: { t: number[]; q: number[] } | null = null;
let bestCount = 0;
let lastQ: number[] | null = null;
const toQ = (R: number[]): number[] => {
  const t = R[0] + R[4] + R[8];
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [s / 4, (R[7] - R[5]) / s, (R[2] - R[6]) / s, (R[3] - R[1]) / s]; }
  if (R[0] > R[4] && R[0] > R[8]) { const s = Math.sqrt(1 + R[0] - R[4] - R[8]) * 2; return [(R[7] - R[5]) / s, s / 4, (R[1] + R[3]) / s, (R[2] + R[6]) / s]; }
  if (R[4] > R[8]) { const s = Math.sqrt(1 + R[4] - R[0] - R[8]) * 2; return [(R[2] - R[6]) / s, (R[1] + R[3]) / s, s / 4, (R[5] + R[7]) / s]; }
  const s = Math.sqrt(1 + R[8] - R[0] - R[4]) * 2; return [(R[3] - R[1]) / s, (R[2] + R[6]) / s, (R[5] + R[7]) / s, s / 4];
};
const fromQ = (q: number[]): number[] => {
  const n = Math.hypot(...q) || 1, [w, x, y, z] = q.map((v) => v / n);
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
};

export function resetMat() {
  matState.pose = null; matState.found = false; matState.misses = 0; matState.recent = []; matState.markers = 0;
  matState.span = { ...DEFAULT_SPAN }; matState.spanSettled = false; matState.dims = dimsOf(DEFAULT_SPAN); matState.scale = 1;
  lastAt = 0; lastQ = null; calib = []; locked = null; bestCount = 0; calibStart = 0; matState.locked = false; matState.calibrating = 0;
}

/** One vision result: the mat pose it measured (or null). */
export function feedMat(m: MatPose | null, at: number) {
  matState.recent.push(!!m); if (matState.recent.length > WINDOW) matState.recent.shift();
  if (!m || !(m.reprojPx <= 15) || !finite(m.R, m.t, [m.span.x, m.span.y])) {
    matState.misses++;
    return;
  }
  matState.misses = 0; matState.markers = m.markers; matState.reprojPx = m.reprojPx; matState.lastSeen = at;
  // the bench is as big as the mat the camera measured; the scale follows gently so the parts do not jump
  if (!locked && m.span.x > 3 && m.span.y > 3) { matState.span = { x: m.span.x, y: m.span.y }; matState.spanSettled = m.span.settled; }
  matState.dims = dimsOf(matState.span);
  // the part scale follows the measured mat only for real changes (a few percent), so parts never breathe with measurement noise
  const sc = scaleOf(matState.span);
  if (locked) matState.scale = sc; // locked: size and parts fixed
  else if (!matState.spanSettled || Math.abs(sc / matState.scale - 1) > 0.04) matState.scale += (sc - matState.scale) * 0.25;
  if (!Number.isFinite(matState.scale)) matState.scale = scaleOf(matState.span);
  if (!matState.found && matState.recent.filter(Boolean).length >= MIN_HITS) matState.found = true;
  let q = toQ(m.R);
  if (lastQ && q[0] * lastQ[0] + q[1] * lastQ[1] + q[2] * lastQ[2] + q[3] * lastQ[3] < 0) q = q.map((v) => -v); // no sign flip
  lastQ = q;
  if (!locked) {
    // measuring: only the results that show the most codes seen so far count (a partial view is less exact)
    if (!calibStart) calibStart = at;
    // the views with the most codes count (one code fewer is accepted: a hand often covers one); a better view restarts the measure
    if (m.markers > bestCount) { bestCount = m.markers; calib = calib.filter((c) => c.n >= bestCount - 1); }
    if (m.markers >= Math.max(1, bestCount - 1)) calib.push({ t: [...m.t], q, n: m.markers });
    matState.calibrating = Math.min(1, calib.length / CALIB.frames);
    const late = at - calibStart > CALIB.maxMs && calib.length >= CALIB.minFrames;
    if (calib.length >= CALIB.frames || late) {
      const med = [0, 1, 2].map((i) => { const v = calib.map((c) => c.t[i]).sort((x, y) => x - y); return v[v.length >> 1]; });
      const ref = calib.reduce((a2, c) => (Math.hypot(...c.t.map((v, i) => v - med[i])) < Math.hypot(...a2.t.map((v, i) => v - med[i])) ? c : a2));
      const near = (c: { t: number[]; q: number[] }) => {
        const d = Math.abs(c.q[0] * ref.q[0] + c.q[1] * ref.q[1] + c.q[2] * ref.q[2] + c.q[3] * ref.q[3]);
        return Math.hypot(...c.t.map((v, i) => v - med[i])) < CALIB.keepCm && (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI < CALIB.keepDeg;
      };
      let keep = calib.filter(near);
      // after the wait the mat is locked whatever the scatter (real cameras are noisier than the test's): on the closest half
      if (late && keep.length < Math.max(3, CALIB.minFrames * 0.6)) keep = [...calib].sort((a, b) => Math.hypot(...a.t.map((v, i) => v - med[i])) - Math.hypot(...b.t.map((v, i) => v - med[i]))).slice(0, Math.max(4, Math.ceil(calib.length / 2)));
      if (keep.length >= Math.min(CALIB.frames * 0.6, late ? 3 : Infinity)) {
        const t = [0, 1, 2].map((i) => keep.reduce((acc, c) => acc + c.t[i], 0) / keep.length);
        const qs = keep.map((c) => (c.q[0] * ref.q[0] + c.q[1] * ref.q[1] + c.q[2] * ref.q[2] + c.q[3] * ref.q[3] < 0 ? c.q.map((v) => -v) : c.q));
        const qa = [0, 1, 2, 3].map((i) => qs.reduce((acc, c) => acc + c[i], 0));
        const n = Math.hypot(...qa);
        locked = { t, q: qa.map((v) => v / n) };
        matState.locked = true; matState.calibrating = 1;
      } else calib = calib.slice(-Math.floor(CALIB.frames / 2)); // too scattered (the view was moving): keep measuring
      if (locked) calibStart = 0;
    }
  }
  // until it is locked the bench shows the latest measurement; once locked, only the locked pose
  const src = locked ?? { t: [...m.t], q };
  const t = [...src.t] as [number, number, number];
  let R = fromQ(src.q);
  if (!finite(R, t)) { locked = null; calib = []; R = [...m.R]; t.splice(0, 3, ...m.t); }
  const pose: CardPose = { markerId: 0, R, t, visible: true, at, vT: [0, 0, 0], vW: [0, 0, 0] };
  lastAt = at;
  matState.pose = pose;
  matState.tiltDeg = (Math.acos(Math.min(1, Math.abs(R[8]))) * 180) / Math.PI;
}

/** measure the mat's place again (after the phone or the mat was moved); the bench keeps showing until the new place is locked */
export function relockMat() { calib = []; locked = null; bestCount = 0; calibStart = 0; matState.locked = false; matState.calibrating = 0; }

/** the mat where it is right now (last measurement carried forward by its velocity, at most 0.15 s) */
export const matPoseNow = (now = clock.now()): CardPose | null => (matState.pose ? poseNow(matState.pose, now) : null);

/* ---------- virtual card -> camera pose ---------- */
/**
 * Camera-frame pose of a card on the mat at (x, z), turned by `angle`, lifted `lift` off it. Positions are in the bench's own units
 * (a card is 4.5 wide); `scale` makes them cm on THIS mat, and the pose's rotation columns carry the same scale, so models, leads,
 * ports and labels all grow with a bigger mat.
 */
export function cardOnMat(M: CardPose, v: { markerId: number; x: number; z: number; angle: number; lift?: number }, scale = matState.scale): CardPose {
  const c = Math.cos(v.angle), s = Math.sin(v.angle);
  // the card's marker x axis points (cos, sin) in the mat's (x, z); in the mat's marker frame (x right, y up) that is (cos, -sin)
  const Rz = [c, s, 0, -s, c, 0, 0, 0, 1];
  const R = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) R[i * 3 + j] += M.R[i * 3 + k] * Rz[k * 3 + j] * scale;
  const p = [v.x * scale, -v.z * scale, (v.lift ?? 0) * scale];
  const t = [0, 1, 2].map((i) => M.R[i * 3] * p[0] + M.R[i * 3 + 1] * p[1] + M.R[i * 3 + 2] * p[2] + M.t[i]) as [number, number, number];
  return { markerId: v.markerId, R, t, visible: true };
}

/* ---------- links and circuit, decided in the mat's own coordinates ---------- */
let prevLinks = new Set<string>();
let lastSig = '';
let lastRev = -1;

/** Recompute the links (and push the circuit when it changed) from the cards' positions on the mat. */
export function relink() {
  const { cards, wires, rev } = useBench.getState();
  if (rev === lastRev) return;
  lastRev = rev;
  // only one card per id takes part in the circuit (the engine names parts by id); the first one placed wins
  const seen = new Set<number>();
  const used = cards.filter((c) => (seen.has(c.markerId) ? false : (seen.add(c.markerId), true)));
  const flat = used.map((c) => flatCard(c.markerId, c.x, c.z, c.angle, 0));
  const terms = terminalPoints(flat);
  const touching: Link[] = computeLinks(terms, prevLinks);
  prevLinks = new Set(touching.map((l) => l.id));
  // the drawn wires join their two terminals wherever the parts are (a wire to a part that left the bench does nothing)
  const have = new Set(terms.map((t) => t.key));
  const drawn: Link[] = wires.filter((w) => have.has(w.a) && have.has(w.b)).map((w) => ({ id: w.a < w.b ? `${w.a}|${w.b}` : `${w.b}|${w.a}`, a: w.a, b: w.b }));
  const links = [...touching, ...drawn.filter((d) => !touching.some((t) => t.id === d.id))];
  live.links = links;
  const spec = buildCircuit(flat, links);
  const sig = circuitSignature(spec);
  const ids = used.map((c) => c.markerId);
  const st = useAr.getState();
  const patch: Partial<ReturnType<typeof useAr.getState>> = {};
  if (sig !== lastSig) { lastSig = sig; pushCircuit(spec); patch.links = links; }
  if (ids.join() !== st.cardIds.join()) patch.cardIds = ids;
  if (st.tracked !== ids.length) patch.tracked = ids.length;
  if (Object.keys(patch).length) useAr.setState(patch);
}

/** Every animation frame: the cards' camera-frame poses from the mat's pose of this instant. */
export function syncLive(now = clock.now()) {
  const M = matPoseNow(now);
  const { cards } = useBench.getState();
  const seen = new Set<number>();
  const used = cards.filter((c) => (seen.has(c.markerId) ? false : (seen.add(c.markerId), true)));
  live.cards = M ? used.map((c) => cardOnMat(M, c)) : [];
  live.at = performance.now();
}

export function resetBench() {
  prevLinks = new Set(); lastSig = ''; lastRev = -1;
  live.cards = []; live.terminals = []; live.terminalByKey = new Map(); live.links = [];
  pushCircuit(buildCircuit([], [], 0));
  useAr.setState({ cardIds: [], links: [], tracked: 0 });
}

/** where cards may be put, in the bench's own units: the whole bench top minus a rim */
export const workArea = () => ({ x: matState.dims.w / 2 / matState.scale - 2.6, z: matState.dims.h / 2 / matState.scale - 2.6 });
export const clampToWork = (x: number, z: number) => { const W = workArea(); return { x: Math.max(-W.x, Math.min(W.x, x)), z: Math.max(-W.z, Math.min(W.z, z)) }; };
export { rodrigues };
