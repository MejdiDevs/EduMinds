import { CatmullRomCurve3, Vector3 } from 'three';
import { holeWorld, socketWorld, type SocketId } from '../core/geometry';
import { pinHoles, type PlacedPart, type PartType } from '../core/parts';
import type { Wire } from '../core/connectivity';

export const BODY_Y: Record<PartType, number> = {
  resistor: 0.42, fuse: 0.46, led: 0.5, diode: 0.4, switch: 0.3, button: 0.3, pot: 0.3, regulator: 0.3, sensor: 0.28,
};
const AXIAL: PartType[] = ['resistor', 'fuse'];
const AXIAL_HALF: Partial<Record<PartType, number>> = { resistor: 0.5, fuse: 0.6 };

export interface PartGeom {
  pins: { name: string; hole: Vector3 }[];
  center: Vector3;
  axis: Vector3;
  length: number;
  angle: number; // rotation about Y so local +x follows the pin axis
  axial: boolean;
  half: number;
  bodyY: number;
  attach: Vector3[];
}

export function partGeom(part: PlacedPart): PartGeom | null {
  const holes = pinHoles(part);
  if (holes.some((h) => h.hole === null)) return null;
  const pins = holes.map((h) => ({ name: h.pin, hole: new Vector3(...holeWorld(h.hole!)) }));
  const first = pins[0].hole, last = pins[pins.length - 1].hole;
  const center = first.clone().add(last).multiplyScalar(0.5);
  const axisV = last.clone().sub(first);
  const length = axisV.length();
  const axis = length > 1e-6 ? axisV.clone().divideScalar(length) : new Vector3(1, 0, 0);
  const angle = Math.atan2(-axis.z, axis.x);
  const axial = AXIAL.includes(part.type);
  const bodyY = BODY_Y[part.type];
  const half = axial ? Math.max(0.16, Math.min(AXIAL_HALF[part.type] ?? 0.5, length / 2 - 0.12)) : 0;
  const attach = pins.map((p, i) => {
    if (!axial) return new Vector3(p.hole.x, bodyY - 0.12, p.hole.z);
    const sign = i === 0 ? -1 : 1;
    return new Vector3(center.x + axis.x * half * sign, bodyY, center.z + axis.z * half * sign);
  });
  return { pins, center, axis, length, angle, axial, half, bodyY, attach };
}

/** A lead goes down into the hole, up, then to the body. */
export function leadCurve(hole: Vector3, attach: Vector3): CatmullRomCurve3 {
  const up = new Vector3(hole.x, 0.16, hole.z);
  const mid = new Vector3((hole.x + attach.x) / 2, Math.max(attach.y, 0.16) + 0.02, (hole.z + attach.z) / 2);
  const pts = [new Vector3(hole.x, -0.28, hole.z), up];
  if (Math.hypot(attach.x - hole.x, attach.z - hole.z) > 0.05) pts.push(mid);
  pts.push(attach);
  return new CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
}

export function wirePoints(w: Pick<Wire, 'a' | 'b'>): { a: Vector3; b: Vector3 } | null {
  const a = socketWorld(w.a), b = socketWorld(w.b);
  if (!a || !b) return null;
  return { a: new Vector3(...a), b: new Vector3(...b) };
}

export function wireCurve(w: Pick<Wire, 'a' | 'b'>): CatmullRomCurve3 | null {
  const p = wirePoints(w);
  if (!p) return null;
  const { a, b } = p;
  const dist = a.distanceTo(b);
  const arc = 0.55 + dist * 0.12;
  const bury = (v: Vector3, id: SocketId) => (id.startsWith('bb:') ? new Vector3(v.x, -0.26, v.z) : v.clone());
  const aa = bury(a, w.a), bb = bury(b, w.b);
  const topA = a.clone().setY(Math.max(a.y, 0) + 0.2);
  const topB = b.clone().setY(Math.max(b.y, 0) + 0.2);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  mid.y = Math.max(a.y, b.y) + arc;
  const q1 = topA.clone().lerp(mid, 0.5); q1.y = Math.max(topA.y, mid.y * 0.8);
  const q2 = topB.clone().lerp(mid, 0.5); q2.y = Math.max(topB.y, mid.y * 0.8);
  return new CatmullRomCurve3([aa, topA, q1, mid, q2, topB, bb], false, 'catmullrom', 0.35);
}

export const partCenter = (part: PlacedPart): Vector3 | null => {
  const g = partGeom(part);
  return g ? g.center.clone().setY(g.bodyY) : null;
};

export function voltColor(v: number): string {
  const t = Math.min(1, Math.max(0, v / 12));
  const h = (1 - t) * 0.62;
  return `hsl(${Math.round(h * 360)}, 90%, 52%)`;
}
