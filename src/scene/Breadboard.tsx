import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { COLS, PITCH, RAILS, RAIL_LEN, ROWS, BOARD_HALF, holeWorld, holePitchXZ, nearestHole, parseHole, holeId, type HoleRef } from '../core/geometry';
import { allStripKeys, holesInSameNet, holesOfStrip, stripKey } from '../core/connectivity';
import { useStore } from '../store';
import { voltColor } from './partGeom';

const allHoles = (): HoleRef[] => {
  const out: HoleRef[] = [];
  for (let c = 1; c <= COLS; c++) for (let r = 0; r < 10; r++) out.push({ kind: 'term', col: c, row: r });
  for (const rail of RAILS) for (let i = 1; i <= RAIL_LEN; i++) out.push({ kind: 'rail', rail, idx: i });
  return out;
};

function labelTexture(text: string, color = '#59606e') {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = color; g.font = 'bold 40px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 32, 34);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

function Labels() {
  const items = useMemo(() => {
    const list: { text: string; pos: [number, number, number] }[] = [];
    for (const c of [1, 5, 10, 15, 20, 25, 30]) {
      const [x] = holePitchXZ({ kind: 'term', col: c, row: 4 });
      list.push({ text: String(c), pos: [x * PITCH, 0.003, 0] });
    }
    ROWS.forEach((r, i) => {
      const [x, z] = holePitchXZ({ kind: 'term', col: 1, row: i });
      list.push({ text: r, pos: [(x - 1.5) * PITCH, 0.003, z * PITCH] });
    });
    return list;
  }, []);
  const textures = useMemo(() => new Map(items.map((i) => [i.text, labelTexture(i.text)])), [items]);
  return (
    <group>
      {items.map((it, i) => (
        <mesh key={i} position={it.pos} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.34, 0.34]} />
          <meshBasicMaterial map={textures.get(it.text)} transparent depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Instanced dark squares for every hole. */
function Holes() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const holes = useMemo(allHoles, []);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const d = new THREE.Object3D();
    holes.forEach((h, i) => {
      const [x, , z] = holeWorld(h);
      d.position.set(x, 0.006, z);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [holes]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, holes.length]}>
      <boxGeometry args={[0.1, 0.012, 0.1]} />
      <meshStandardMaterial color="#15171c" roughness={0.9} />
    </instancedMesh>
  );
}

/** Strip tint: nets (connections view) or node voltage (voltage view). Imperative, no React churn. */
function StripOverlay() {
  const strips = useMemo(() => allStripKeys().filter((k) => !k.startsWith('sup:')).map((key) => {
    const holes = holesOfStrip(key).map((id) => holeWorld(parseHole(id)!));
    const xs = holes.map((h) => h[0]), zs = holes.map((h) => h[2]);
    const minX = Math.min(...xs) - 0.12, maxX = Math.max(...xs) + 0.12, minZ = Math.min(...zs) - 0.12, maxZ = Math.max(...zs) + 0.12;
    return { key, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ };
  }), []);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const acc = useRef(0);
  useFrame((_, dt) => {
    acc.current += dt;
    if (acc.current < 0.08) return;
    acc.current = 0;
    const s = useStore.getState();
    strips.forEach((st, i) => {
      const mesh = refs.current[i];
      if (!mesh) return;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      const net = s.analysis.netOfKey.get(st.key);
      if (s.view === 'normal' || net === undefined) { mat.opacity = 0; return; }
      if (s.view === 'voltage') {
        mat.color.set(voltColor(s.snapshot?.netV[net] ?? 0));
        mat.opacity = 0.55;
      } else {
        mat.color.setHSL(((net * 0.137) % 1), 0.8, 0.55);
        mat.opacity = 0.5;
      }
    });
  });
  return (
    <group>
      {strips.map((st, i) => (
        <mesh key={st.key} ref={(m) => { refs.current[i] = m; }} position={[st.cx, 0.004, st.cz]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[st.w, st.d]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Tinkercad cue: hovering a hole lights every hole it is joined to. */
function NetHighlight() {
  const hover = useStore((s) => s.hover);
  const analysis = useStore((s) => s.analysis);
  const layout = useStore((s) => s.layout);
  const holes = useMemo(() => {
    if (!hover || !parseHole(hover)) return [];
    return holesInSameNet(layout, analysis, hover);
  }, [hover, analysis, layout]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const d = new THREE.Object3D();
    holes.forEach((id, i) => {
      const [x, , z] = holeWorld(parseHole(id)!);
      d.position.set(x, 0.02, z);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    });
    m.count = holes.length;
    m.instanceMatrix.needsUpdate = true;
  }, [holes]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, 120]} frustumCulled={false}>
      <cylinderGeometry args={[0.085, 0.085, 0.02, 14]} />
      <meshBasicMaterial color="#3dd9ff" toneMapped={false} />
    </instancedMesh>
  );
}

function HoverRing() {
  const hover = useStore((s) => s.hover);
  const h = hover ? parseHole(hover) : null;
  if (!h) return null;
  const [x, , z] = holeWorld(h);
  return (
    <mesh position={[x, 0.03, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.1, 0.15, 24]} />
      <meshBasicMaterial color="#ffffff" toneMapped={false} />
    </mesh>
  );
}

export function Breadboard() {
  const setHover = useStore((s) => s.setHover);
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const h = nearestHole(e.point.x, e.point.z);
    setHover(h ? holeId(h) : null);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    const s = useStore.getState();
    const h = nearestHole(e.point.x, e.point.z);
    if (s.tool.kind === 'select') { s.select(null); return; }
    if (!h) return;
    if (s.tool.kind === 'place') {
      if (h.kind === 'term') s.placeAt(h.col, h.row);
      else s.say('Les pièces se posent sur la zone centrale, les rails sont pour les fils.');
    } else if (s.tool.kind === 'wire') s.wireClick(holeId(h));
  };
  const w = BOARD_HALF.x * 2 + 0.2, d = BOARD_HALF.z * 2 + 0.1;
  return (
    <group>
      <mesh position={[0, -0.45, 0]} receiveShadow>
        <boxGeometry args={[w, 0.9, d]} />
        <meshStandardMaterial color="#ebe6d6" roughness={0.7} />
      </mesh>
      {/* centre channel */}
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w - 0.3, 1.1 * PITCH]} />
        <meshStandardMaterial color="#c9c3af" roughness={0.9} />
      </mesh>
      {/* rail stripes: red for +, blue for − */}
      {([['t+', -9.2], ['t-', -6.8], ['b-', 6.8], ['b+', 9.2]] as const).map(([r, z]) => (
        <mesh key={r} position={[0, 0.0025, z * PITCH]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[27 * PITCH, 0.02]} />
          <meshBasicMaterial color={r.endsWith('+') ? '#d33' : '#27c'} />
        </mesh>
      ))}
      <Holes />
      <Labels />
      <StripOverlay />
      <NetHighlight />
      <HoverRing />
      {/* invisible pick plane */}
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} onPointerMove={onMove} onPointerLeave={() => setHover(null)} onClick={onClick}>
        <planeGeometry args={[w + 1, d + 1]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

export { stripKey };
