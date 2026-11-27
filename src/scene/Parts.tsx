import { memo, useMemo } from 'react';
import { Edges } from '@react-three/drei';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { PART_DEFS, pinHoles, type PlacedPart } from '../core/parts';
import { canPlace } from '../core/connectivity';
import { holeId, holeWorld } from '../core/geometry';
import type { PartReading } from '../sim/engine';
import { useStore } from '../store';
import { leadCurve, partGeom, type PartGeom } from './partGeom';

const BAND = ['#101010', '#6d3b1d', '#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#9e9e9e', '#fafafa'];
function bands(ohms: number): string[] {
  if (ohms <= 0) return [BAND[0], BAND[0], BAND[0]];
  let exp = Math.floor(Math.log10(ohms)) - 1;
  let sig = Math.round(ohms / 10 ** exp);
  if (sig >= 100) { sig = Math.round(sig / 10); exp += 1; }
  return [BAND[Math.floor(sig / 10)], BAND[sig % 10], BAND[Math.min(9, Math.max(0, exp))]];
}

export const METAL = { color: '#c9ccd2', metalness: 0.9, roughness: 0.28 } as const;

export function Lead({ curve, radius = 0.028, color = '#cfd2d8' }: { curve: THREE.CatmullRomCurve3; radius?: number; color?: string }) {
  const geo = useMemo(() => new THREE.TubeGeometry(curve, 20, radius, 6, false), [curve, radius]);
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial color={color} metalness={0.9} roughness={0.3} />
    </mesh>
  );
}

const heatGlow = (heat: number) => Math.max(0, heat - 0.35) * 3.6;

export function Resistor({ part, r, g }: { part: PlacedPart; r?: PartReading; g: PartGeom }) {
  const ohms = part.params.resistance as number;
  const burned = r?.state === 'burned';
  const heat = r?.heat ?? 0;
  const bc = useMemo(() => bands(ohms), [ohms]);
  const bodyLen = g.half * 2;
  const body = burned ? '#1c1612' : new THREE.Color('#d8b78a').lerp(new THREE.Color('#5a3a22'), Math.min(1, heat * 0.8)).getStyle();
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <capsuleGeometry args={[0.17, bodyLen - 0.34, 6, 18]} />
        <meshStandardMaterial color={body} roughness={0.7} emissive="#ff3a00" emissiveIntensity={burned ? 0 : heatGlow(heat)} />
      </mesh>
      {!burned && [-0.28, -0.1, 0.08, 0.3].map((x, i) => {
        const c = i < 3 ? bc[i] : '#b08d2b';
        const px = (x / 0.6) * (bodyLen / 2) * 0.62;
        return (
          <mesh key={i} position={[px, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.176, 0.176, 0.045, 18]} />
            <meshStandardMaterial color={c} roughness={0.6} />
          </mesh>
        );
      })}
    </group>
  );
}

export function Led({ r, tint = '#ff3b3b' }: { r?: PartReading; tint?: string }) {
  const burned = r?.state === 'burned';
  const b = r?.brightness ?? 0;
  const base = burned ? '#2a1d1d' : tint;
  const rim = burned ? '#2a2020' : new THREE.Color(tint).multiplyScalar(0.72).getStyle();
  return (
    <group>
      <mesh position={[0, -0.02, 0]}>
        <cylinderGeometry args={[0.3, 0.3, 0.08, 20]} />
        <meshStandardMaterial color={rim} transparent opacity={0.85} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.17, 0]}>
        <cylinderGeometry args={[0.25, 0.25, 0.3, 20]} />
        <meshStandardMaterial color={base} transparent opacity={burned ? 0.95 : 0.78} roughness={0.15} emissive={tint} emissiveIntensity={burned ? 0 : b * 3.4} />
      </mesh>
      <mesh position={[0, 0.32, 0]}>
        <sphereGeometry args={[0.25, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={base} transparent opacity={burned ? 0.95 : 0.78} roughness={0.15} emissive={tint} emissiveIntensity={burned ? 0 : b * 3.4} />
      </mesh>
      {b > 0.05 && <pointLight position={[0, 0.4, 0]} color={tint} intensity={b * 1.2} distance={3} decay={2} />}
    </group>
  );
}

/** A rectifier diode: black body, a silver band on the cathode side. */
export function Diode({ r }: { r?: PartReading }) {
  const burned = r?.state === 'burned';
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.16, 0.16, 0.62, 20]} />
        <meshStandardMaterial color={burned ? '#241a14' : '#1b1b20'} roughness={0.45} />
      </mesh>
      <mesh position={[0.22, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.168, 0.168, 0.1, 20]} />
        <meshStandardMaterial color="#d6d9de" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
  );
}

/** A filament bulb: it glows with the power it receives (`r.p`, watts). */
export function Bulb({ r }: { r?: PartReading }) {
  const burned = r?.state === 'burned';
  const k = burned ? 0 : Math.min(1, Math.max(0, (r?.p ?? 0) / 0.5));
  return (
    <group>
      <mesh position={[0, -0.02, 0]}>
        <cylinderGeometry args={[0.2, 0.2, 0.12, 20]} />
        <meshStandardMaterial color="#9aa0aa" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.25, 0]}>
        <sphereGeometry args={[0.3, 24, 18]} />
        <meshPhysicalMaterial color={burned ? '#2a2a2a' : '#fff6dc'} transparent opacity={burned ? 0.8 : 0.35} roughness={0.05} clearcoat={1} emissive="#ffb347" emissiveIntensity={k * 1.6} />
      </mesh>
      <mesh position={[0, 0.2, 0]}>
        <torusGeometry args={[0.07, 0.012, 8, 16, Math.PI * 1.6]} />
        <meshStandardMaterial color={burned ? '#222' : '#ffd9a0'} emissive="#ff9a3a" emissiveIntensity={k * 3} />
      </mesh>
      {k > 0.04 && <pointLight position={[0, 0.3, 0]} color="#ffb060" intensity={k * 1.6} distance={4} decay={2} />}
    </group>
  );
}

export function Fuse({ r, g }: { r?: PartReading; g: PartGeom }) {
  const blown = r?.state === 'blown';
  const heat = r?.heat ?? 0;
  const len = g.half * 2;
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.2, 0.2, len - 0.2, 20]} />
        <meshStandardMaterial color={blown ? '#15110f' : '#e8f1f2'} transparent opacity={blown ? 0.9 : 0.32} roughness={0.1} metalness={0.1} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (len / 2 - 0.05), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.215, 0.215, 0.2, 20]} />
          <meshStandardMaterial {...METAL} color="#b87333" />
        </mesh>
      ))}
      {blown ? (
        [-1, 1].map((s) => (
          <mesh key={s} position={[s * (len / 4), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.012, 0.012, len / 2 - 0.3, 6]} />
            <meshStandardMaterial color="#2a2a2a" />
          </mesh>
        ))
      ) : (
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.014, 0.014, len - 0.3, 6]} />
          <meshStandardMaterial color="#d9d9d9" emissive="#ff8a1f" emissiveIntensity={Math.max(0, heat - 0.05) * 5} />
        </mesh>
      )}
    </group>
  );
}

export function SwitchBody({ part, r }: { part: PlacedPart; r?: PartReading }) {
  const closed = Boolean(part.params.closed);
  const toggle = (e: ThreeEvent<MouseEvent>) => {
    const s = useStore.getState();
    if (s.tool.kind !== 'select') return;
    e.stopPropagation();
    s.select({ kind: 'part', id: part.id });
    s.updateParams(part.id, { closed: !closed });
  };
  return (
    <group onClick={toggle}>
      <mesh>
        <boxGeometry args={[0.95, 0.3, 0.5]} />
        <meshStandardMaterial color="#26282e" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.2, 0]} rotation={[0, 0, closed ? -0.45 : 0.45]}>
        <boxGeometry args={[0.1, 0.3, 0.14]} />
        <meshStandardMaterial color={closed ? '#3ddc97' : '#cfd2d8'} emissive={closed ? '#3ddc97' : '#000'} emissiveIntensity={closed ? 0.6 : 0} />
      </mesh>
      <mesh position={[0, 0.16, 0.2]}>
        <sphereGeometry args={[0.05, 8, 8]} />
        <meshBasicMaterial color={r?.state === 'closed' ? '#3ddc97' : '#444'} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function ButtonBody({ part }: { part: PlacedPart }) {
  const pressed = Boolean(part.params.pressed);
  const set = (v: boolean) => (e: ThreeEvent<PointerEvent>) => {
    const s = useStore.getState();
    if (s.tool.kind !== 'select') return;
    e.stopPropagation();
    if (v) s.select({ kind: 'part', id: part.id });
    s.updateParams(part.id, { pressed: v }, false);
  };
  return (
    <group>
      <mesh>
        <boxGeometry args={[0.7, 0.3, 0.7]} />
        <meshStandardMaterial color="#26282e" roughness={0.6} />
      </mesh>
      <mesh position={[0, pressed ? 0.17 : 0.24, 0]} onPointerDown={set(true)} onPointerUp={set(false)} onPointerLeave={(e) => { if (pressed) set(false)(e); }}>
        <cylinderGeometry args={[0.2, 0.2, 0.2, 20]} />
        <meshStandardMaterial color="#e53935" emissive="#e53935" emissiveIntensity={pressed ? 0.7 : 0.1} />
      </mesh>
    </group>
  );
}

export function PotBody({ part }: { part: PlacedPart }) {
  const w = part.params.wiper as number;
  return (
    <group>
      <mesh>
        <boxGeometry args={[0.7, 0.3, 0.7]} />
        <meshStandardMaterial color="#1565c0" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.2, 0]} rotation={[0, -((w - 0.5) * 2 * 2.3), 0]}>
        <cylinderGeometry args={[0.2, 0.2, 0.14, 24]} />
        <meshStandardMaterial {...METAL} />
        <mesh position={[0.1, 0.075, 0]}>
          <boxGeometry args={[0.2, 0.02, 0.04]} />
          <meshStandardMaterial color="#222" />
        </mesh>
      </mesh>
    </group>
  );
}

export function Regulator() {
  return (
    <group>
      <mesh>
        <boxGeometry args={[0.7, 0.42, 0.3]} />
        <meshStandardMaterial color="#1a1c20" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.34, -0.1]}>
        <boxGeometry args={[0.7, 0.28, 0.04]} />
        <meshStandardMaterial {...METAL} />
      </mesh>
    </group>
  );
}

export function Sensor({ r }: { r?: PartReading }) {
  const dead = r?.state === 'destroyed';
  const on = r?.state === 'powered';
  return (
    <group>
      <mesh>
        <boxGeometry args={[0.55, 0.05, 0.9]} />
        <meshStandardMaterial color={dead ? '#1d1a14' : '#1b7a3a'} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.12, -0.12]}>
        <cylinderGeometry args={[0.18, 0.18, 0.18, 18]} />
        <meshStandardMaterial color={dead ? '#111' : '#2c3138'} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.04, 0.3]}>
        <sphereGeometry args={[0.05, 8, 8]} />
        <meshBasicMaterial color={on ? '#3ddc97' : dead ? '#000' : '#333'} toneMapped={false} />
      </mesh>
    </group>
  );
}

export const PartView = memo(function PartView({ part }: { part: PlacedPart }) {
  const r = useStore((s) => s.snapshot?.parts[part.id]);
  const selected = useStore((s) => s.selected?.kind === 'part' && s.selected.id === part.id);
  const g = useMemo(() => partGeom(part), [part]);
  if (!g) return null;
  const select = (e: ThreeEvent<MouseEvent>) => {
    const s = useStore.getState();
    if (s.tool.kind !== 'select') return;
    e.stopPropagation();
    s.select({ kind: 'part', id: part.id });
  };
  return (
    <group>
      {g.pins.map((p, i) => (
        <Lead key={p.name} curve={leadCurve(p.hole, g.attach[i])} />
      ))}
      <group position={[g.center.x, g.bodyY, g.center.z]} rotation={[0, g.angle, 0]} onClick={select}>
        {part.type === 'resistor' && <Resistor part={part} r={r} g={g} />}
        {part.type === 'fuse' && <Fuse r={r} g={g} />}
        {part.type === 'switch' && <SwitchBody part={part} r={r} />}
        {part.type === 'button' && <ButtonBody part={part} />}
        {part.type === 'pot' && <PotBody part={part} />}
        {part.type === 'regulator' && <Regulator />}
        {part.type === 'sensor' && <Sensor r={r} />}
        {part.type === 'led' && (
          <group position={[0, 0, 0]} rotation={[0, -g.angle, 0]}>
            <Led r={r} />
          </group>
        )}
        {selected && (
          <mesh>
            <boxGeometry args={[Math.max(g.length, 0.6) + 0.7, 0.9, 1.0]} />
            <meshBasicMaterial visible={false} />
            <Edges color="#38d9ff" />
          </mesh>
        )}
      </group>
    </group>
  );
});

export function Parts() {
  const parts = useStore((s) => s.layout.parts);
  return <>{Object.values(parts).map((p) => <PartView key={p.id} part={p} />)}</>;
}

/** Snap preview: the part under the cursor with every pin hole marked valid or not. */
export function Ghost() {
  const tool = useStore((s) => s.tool);
  const hover = useStore((s) => s.hover);
  const layout = useStore((s) => s.layout);
  const h = hover ? /^bb:([a-j])(\d+)$/.exec(hover) : null;
  const ghost = useMemo<PlacedPart | null>(() => {
    if (tool.kind !== 'place' || !h) return null;
    return { id: '__ghost', type: tool.type, col: Number(h[2]), row: 'abcdefghij'.indexOf(h[1]), rot: tool.rot, params: { ...PART_DEFS[tool.type].defaults, ...tool.params } };
  }, [tool, hover]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ghost) return null;
  const verdict = canPlace(layout, ghost);
  const holes = pinHoles(ghost);
  const g = partGeom(ghost);
  const color = verdict.ok ? '#3ddc97' : '#ff4d5e';
  return (
    <group>
      {holes.map((ph) => {
        if (!ph.hole) return null;
        const [x, , z] = holeWorld(ph.hole);
        return (
          <mesh key={ph.pin} position={[x, 0.04, z]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.11, 0.2, 20]} />
            <meshBasicMaterial color={color} toneMapped={false} />
          </mesh>
        );
      })}
      {g && (
        <group position={[g.center.x, g.bodyY, g.center.z]} rotation={[0, g.angle, 0]}>
          <mesh>
            <boxGeometry args={[Math.max(g.length, 0.5) + 0.3, 0.4, 0.6]} />
            <meshBasicMaterial color={color} transparent opacity={0.28} depthWrite={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

export { holeId };
