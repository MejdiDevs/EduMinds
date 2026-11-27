/**
 * What the pointer (a pinching hand, a finger or a mouse) does on the workbench:
 *   pinch / press a card   -> pick it up (it lifts off the mat) and carry it, magnetised to the terminals it comes near
 *   release                -> put it down; over the bin (or off the bench) it is thrown away
 *   quick tap on a card    -> a switch or a button toggles; any other card turns 90 degrees on a second tap
 *   pinch a tray part      -> a new card appears under the pointer, already picked up
 *   pinch a terminal       -> a wire is drawn from it; release on another terminal to connect the two (release elsewhere: no wire;
 *                             starting from a terminal that already has wires and releasing on nothing removes them)
 * The pointer is in screen pixels; it is turned into a point ON THE MAT by casting a ray through the camera and meeting the mat's plane.
 */
import { CARD_BY_MARKER } from '../ar/cards';
import { flatCard, terminalPoints } from '../ar/circuit';
import { live } from '../ar/arStore';
import { matPoseNow, matState, relink, useBench, clampToWork, workArea } from './bench';

export interface PointerEvt { kind: 'down' | 'move' | 'up'; sx: number; sy: number; source: 'touch' | 'hand'; /** element under a touch event (hand events are looked up) */ el?: Element | null }

const TOGGLE: Record<number, number> = { 7: 8, 8: 7, 27: 28, 28: 27 };
const GRAB_CM = 3.4, SNAP_CM = 2.4, LIFT_CM = 1.3, TAP_MS = 320, TAP_CM = 0.9, DOUBLE_MS = 480;
/** how close (bench units, a card is 4.5) the pinch must be to a terminal to take it, and to drop a wire on one */
const PORT_CM = 1.4, PORT_DROP_CM = 2.2;

/** the wire being drawn (bench units), for the 3D preview */
export const wireDraft: { current: { from: string; ax: number; az: number; bx: number; bz: number } | null } = { current: null };

/** every terminal on the bench right now, in bench units */
function benchTerminals() {
  return terminalPoints(useBench.getState().cards.map((c) => flatCard(c.markerId, c.x, c.z, c.angle, 0)));
}
function terminalAt(p: { x: number; z: number }, radius: number, notCard?: number) {
  let best: { key: string; cardId: number; x: number; z: number; d: number } | null = null;
  for (const t of benchTerminals()) {
    if (t.cardId === notCard) continue;
    const d = Math.hypot(t.p[0] - p.x, t.p[1] - p.z);
    if (d <= radius && (!best || d < best.d)) best = { key: t.key, cardId: t.cardId, x: t.p[0], z: t.p[1], d };
  }
  return best;
}

/** the screen pixel -> the point on the mat (cm, mat frame: x right, z toward the user), or null when the ray misses the mat's plane */
export function screenToMat(sx: number, sy: number, rect: DOMRect | null): { x: number; z: number } | null {
  const fr = live.frame, M = matPoseNow();
  if (!fr || !M || !rect) return null;
  const u = ((sx - rect.left) / rect.width) * fr.w, v = ((sy - rect.top) / rect.height) * fr.h;
  const d = [(u - fr.w / 2) / fr.f, (v - fr.h / 2) / fr.f, 1];
  const n = [M.R[2], M.R[5], M.R[8]]; // the mat's normal in camera axes
  const den = n[0] * d[0] + n[1] * d[1] + n[2] * d[2];
  if (Math.abs(den) < 1e-4) return null;
  const s = (n[0] * M.t[0] + n[1] * M.t[1] + n[2] * M.t[2]) / den;
  if (s <= 0) return null;
  const P = [d[0] * s - M.t[0], d[1] * s - M.t[1], d[2] * s - M.t[2]];
  const x = M.R[0] * P[0] + M.R[3] * P[1] + M.R[6] * P[2], yUp = M.R[1] * P[0] + M.R[4] * P[1] + M.R[7] * P[2];
  const k = matState.scale || 1; // back to the bench's own units (a card is 4.5 wide whatever the mat's size)
  return { x: x / k, z: -yUp / k };
}

/** Pull a dragged card onto the nearest terminal of another card when they come within SNAP_CM, so cards meet edge to edge. */
export function magnet(uid: number, x: number, z: number): { x: number; z: number; snapped: boolean } {
  const { cards } = useBench.getState();
  const me = cards.find((c) => c.uid === uid);
  if (!me) return { x, z, snapped: false };
  const mine = terminalPoints([flatCard(me.markerId, x, z, me.angle, 0)]);
  const others = terminalPoints(cards.filter((c) => c.uid !== uid && c.markerId !== me.markerId).map((c) => flatCard(c.markerId, c.x, c.z, c.angle, 0)));
  let best: { d: number; dx: number; dz: number } | null = null;
  for (const a of mine) for (const b of others) {
    const dx = b.p[0] - a.p[0], dz = b.p[1] - a.p[1], d = Math.hypot(dx, dz);
    if (d < SNAP_CM && (!best || d < best.d)) best = { d, dx, dz };
  }
  return best ? { x: x + best.dx, z: z + best.dz, snapped: true } : { x, z, snapped: false };
}

export class BenchController {
  private rectOf: () => DOMRect | null;
  private grab: { uid: number; ox: number; oz: number; at: number; startX: number; startZ: number; moved: number } | null = null;
  private lastTap: { uid: number; at: number } | null = null;
  private wireFrom: { key: string; cardId: number } | null = null;
  /** latest pointer, for the on-screen cursor */
  pointer: { sx: number; sy: number; down: boolean; source: 'touch' | 'hand' } | null = null;
  onHaptic: () => void = () => navigator.vibrate?.(12);
  onSnap: () => void = () => navigator.vibrate?.(8);
  /** a part was taken from the shelf */
  onSpawn: () => void = () => undefined;

  constructor(rectOf: () => DOMRect | null) { this.rectOf = rectOf; }

  private cardAt(p: { x: number; z: number }) {
    let best: { uid: number; d: number } | null = null;
    for (const c of useBench.getState().cards) { // later cards are drawn on top, so they win a tie
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d <= GRAB_CM && (!best || d <= best.d)) best = { uid: c.uid, d };
    }
    return best?.uid ?? null;
  }

  /** put a part from the tray on the bench (or take the one that is already there) and pick it up */
  spawn(markerId: number, sx: number, sy: number) {
    const b = useBench.getState();
    const p = screenToMat(sx, sy, this.rectOf()) ?? { x: 0, z: 0 };
    const at = clampToWork(p.x, p.z);
    let uid = b.cards.find((c) => c.markerId === markerId)?.uid;
    if (uid === undefined) uid = b.add(markerId, at.x, at.z, 0);
    else b.update(uid, { x: at.x, z: at.z });
    b.select(uid); b.hold(uid);
    this.grab = { uid, ox: 0, oz: 0, at: performance.now(), startX: at.x, startZ: at.z, moved: 99 };
    this.onHaptic();
    this.onSpawn();
    relink();
  }

  handle(e: PointerEvt) {
    this.pointer = { sx: e.sx, sy: e.sy, down: e.kind !== 'up', source: e.source };
    const b = useBench.getState();
    const target = e.el ?? (e.sx >= 0 ? document.elementFromPoint(e.sx, e.sy) : null);

    if (e.kind === 'down') {
      const spawn = target?.closest?.('[data-spawn]') as HTMLElement | null;
      if (spawn) { this.spawn(Number(spawn.dataset.spawn), e.sx, e.sy); return; }
      if (e.source === 'hand') { // a pinch on a button presses it
        const ui = target?.closest?.('button,[data-action]') as HTMLElement | null;
        if (ui) { ui.click(); this.onHaptic(); return; }
      } else if (target?.closest?.('[data-hud]')) return; // touches on the interface are plain clicks
      const p = screenToMat(e.sx, e.sy, this.rectOf());
      if (!p) return;
      const port = terminalAt(p, PORT_CM);
      if (port) { // a terminal: start a wire
        wireDraft.current = { from: port.key, ax: port.x, az: port.z, bx: p.x, bz: p.z };
        live.hoverPort = null;
        this.wireFrom = { key: port.key, cardId: port.cardId };
        this.onHaptic();
        return;
      }
      const uid = this.cardAt(p);
      if (uid === null) { b.select(null); return; }
      const c = b.cards.find((q) => q.uid === uid)!;
      // bring it to the top of the stack and pick it up
      b.select(uid); b.hold(uid);
      this.grab = { uid, ox: c.x - p.x, oz: c.z - p.z, at: performance.now(), startX: c.x, startZ: c.z, moved: 0 };
      this.onHaptic();
      return;
    }

    if (e.kind === 'move') {
      if (this.wireFrom && wireDraft.current) {
        const p = screenToMat(e.sx, e.sy, this.rectOf());
        if (p) {
          const near = terminalAt(p, PORT_DROP_CM, this.wireFrom.cardId);
          if (near && near.key !== live.wireTarget) this.onSnap();
          live.wireTarget = near?.key ?? null;
          wireDraft.current = { ...wireDraft.current, bx: near?.x ?? p.x, bz: near?.z ?? p.z };
        }
        return;
      }
      const g = this.grab;
      if (!g) { // just moving the hand: show which terminal a pinch would take
        const p = e.source === 'hand' ? screenToMat(e.sx, e.sy, this.rectOf()) : null;
        live.hoverPort = p ? terminalAt(p, PORT_CM)?.key ?? null : null;
        return;
      }
      const p = screenToMat(e.sx, e.sy, this.rectOf());
      if (!p) return;
      const t = clampToWork(p.x + g.ox, p.z + g.oz);
      const m = magnet(g.uid, t.x, t.z);
      g.moved = Math.max(g.moved, Math.hypot(t.x - g.startX, t.z - g.startZ));
      const prev = b.cards.find((c) => c.uid === g.uid);
      b.update(g.uid, { x: m.x, z: m.z });
      if (m.snapped && prev && (Math.abs(prev.x - m.x) > 0.05 || Math.abs(prev.z - m.z) > 0.05)) this.onSnap();
      relink();
      return;
    }

    // up
    if (e.sx < 0) live.hoverPort = null;
    if (this.wireFrom) {
      const from = this.wireFrom; this.wireFrom = null; wireDraft.current = null; live.wireTarget = null;
      const p = e.sx >= 0 ? screenToMat(e.sx, e.sy, this.rectOf()) : null;
      const to = p ? terminalAt(p, PORT_DROP_CM, from.cardId) : null;
      if (to) { b.addWire(from.key, to.key); this.onSnap(); }
      else if (p && b.wires.some((w) => w.a === from.key || w.b === from.key)) {
        // pulled away from a wired terminal and released on nothing: its wires are taken off
        const at = terminalAt(p, PORT_CM);
        if (!at || at.key !== from.key) { b.removeWiresAt(from.key); this.onHaptic(); }
      }
      relink();
      return;
    }
    const g = this.grab; this.grab = null; b.hold(null);
    if (!g) return;
    const c = b.cards.find((q) => q.uid === g.uid);
    if (!c) return;
    const tap = performance.now() - g.at < TAP_MS && g.moved < TAP_CM;
    const overBin = e.sx >= 0 && !!(e.el ?? document.elementFromPoint(e.sx, e.sy))?.closest?.('[data-trash]');
    const p = e.sx >= 0 ? screenToMat(e.sx, e.sy, this.rectOf()) : null;
    const W = workArea();
    const offBench = !!p && (Math.abs(p.x) > W.x + 9 || Math.abs(p.z) > W.z + 9);
    if (overBin || offBench) {
      for (const t of terminalPoints([flatCard(c.markerId, c.x, c.z, c.angle, 0)])) b.removeWiresAt(t.key);
      b.remove(g.uid); this.onHaptic(); relink(); return;
    }
    if (tap) {
      if (TOGGLE[c.markerId]) { b.update(c.uid, { markerId: TOGGLE[c.markerId] }); this.onHaptic(); this.lastTap = null; }
      else if (this.lastTap && this.lastTap.uid === c.uid && performance.now() - this.lastTap.at < DOUBLE_MS) { this.rotate(c.uid); this.lastTap = null; }
      else this.lastTap = { uid: c.uid, at: performance.now() };
    }
    relink();
  }

  rotate(uid: number) {
    const c = useBench.getState().cards.find((q) => q.uid === uid);
    if (!c) return;
    const a = (c.angle + Math.PI / 2) % (Math.PI * 2);
    const m = magnet(uid, c.x, c.z); // keep touching what it touched
    useBench.getState().update(uid, { angle: a, x: m.x, z: m.z });
    this.onHaptic();
    relink();
  }
}

/** how a card is called in the tray */
export const cardLabel = (id: number) => CARD_BY_MARKER.get(id)?.label ?? String(id);
