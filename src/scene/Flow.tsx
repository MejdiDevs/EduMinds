import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { computeFlow } from '../core/flow';
import { pinSocket, type PlacedPart } from '../core/parts';
import { useStore } from '../store';
import { leadCurve, partGeom, wireCurve } from './partGeom';
import type { Snapshot } from '../sim/engine';

const MAX_BEADS = 1400;
const MIN_I = 2e-5;

export interface Conductor { key: string; curve: THREE.CatmullRomCurve3; length: number; current: number }

const wireCache = new Map<string, THREE.CatmullRomCurve3>();
const leadCache = new WeakMap<PlacedPart, THREE.CatmullRomCurve3[]>();

function wireCurveCached(a: string, b: string) {
  const k = `${a}>${b}`;
  let c = wireCache.get(k);
  if (!c) { c = wireCurve({ a, b })!; wireCache.set(k, c); if (wireCache.size > 400) wireCache.clear(); }
  return c;
}

function leadCurves(part: PlacedPart) {
  let l = leadCache.get(part);
  if (!l) {
    const g = partGeom(part);
    l = g ? g.pins.map((p, i) => leadCurve(p.hole, g.attach[i])) : [];
    leadCache.set(part, l);
  }
  return l;
}

export interface BeadSource {
  /** Conductors with their current; null while nothing valid is available. */
  conductors: Conductor[] | null;
  running: boolean;
  speed: number;
}

/** Current beads: speed scales with |I|, direction with its sign, brightness with its size. */
export function Beads({ read, size = 0.07 }: { read: () => BeadSource; size?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const phases = useRef(new Map<string, number>());
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const point = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m) return;
    const src = read();
    if (!src.conductors) { m.count = 0; return; }
    const step = src.running ? Math.min(dt, 0.1) * src.speed : 0;
    let n = 0;
    for (const c of src.conductors) {
      const mag = Math.abs(c.current);
      if (mag < MIN_I || c.length < 1e-4) continue;
      const speed = Math.min(9, 0.9 + 9 * Math.sqrt(mag));      // cm/s along the conductor
      const beads = Math.max(1, Math.min(26, Math.round(c.length * 2.6)));
      const phase = ((phases.current.get(c.key) ?? Math.random()) + Math.sign(c.current) * speed * step / c.length + 1) % 1;
      phases.current.set(c.key, phase);
      const glow = 1.4 + Math.min(3.2, mag * 45);
      for (let k = 0; k < beads && n < MAX_BEADS; k++) {
        const u = (phase + k / beads) % 1;
        c.curve.getPointAt(u, point);
        dummy.position.copy(point);
        dummy.scale.setScalar(0.55 + Math.min(0.9, mag * 14));
        dummy.updateMatrix();
        m.setMatrixAt(n, dummy.matrix);
        color.setRGB(1.0 * glow, 0.78 * glow, 0.25 * glow);
        m.setColorAt(n, color);
        n++;
      }
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, MAX_BEADS]} frustumCulled={false}>
      <sphereGeometry args={[size, 8, 8]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

/** Breadboard: wires and part leads. */
export function Flow() {
  const last = useRef<{ snap: Snapshot | null; list: Conductor[] }>({ snap: null, list: [] });
  const read = (): BeadSource => {
    const s = useStore.getState();
    const snap = s.snapshot;
    if (!snap || snap.version !== s.version) return { conductors: null, running: s.running, speed: s.speed };
    if (last.current.snap !== snap) {
      const f = computeFlow(s.layout, s.analysis, snap.pinCurrent, snap.supply.i);
      const list: Conductor[] = [];
      for (const w of Object.values(s.layout.wires)) {
        const i = f.wire[w.id] ?? 0;
        if (Math.abs(i) < MIN_I) continue;
        const curve = wireCurveCached(w.a, w.b);
        list.push({ key: w.id, curve, length: curve.getLength(), current: i });
      }
      for (const part of Object.values(s.layout.parts)) {
        const g = partGeom(part);
        const curves = leadCurves(part);
        curves.forEach((curve, idx) => {
          const i = g ? f.lead[pinSocket(part.id, g.pins[idx].name)] ?? 0 : 0;
          if (Math.abs(i) < MIN_I) return;
          list.push({ key: `${part.id}:${idx}`, curve, length: curve.getLength(), current: i });
        });
      }
      last.current = { snap, list };
    }
    return { conductors: last.current.list, running: s.running, speed: s.speed };
  };
  return <Beads read={read} />;
}
