import { memo, useMemo } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { socketWorld } from '../core/geometry';
import type { Wire } from '../core/connectivity';
import { useStore } from '../store';
import { voltColor, wireCurve } from './partGeom';

const WireView = memo(function WireView({ wire }: { wire: Wire }) {
  const selected = useStore((s) => s.selected?.kind === 'wire' && s.selected.id === wire.id);
  const view = useStore((s) => s.view);
  const volt = useStore((s) => {
    if (s.view !== 'voltage') return null;
    const n = s.analysis.netOf(wire.a);
    return n === null ? 0 : s.snapshot?.netV[n] ?? 0;
  });
  const hot = useStore((s) => {
    const f = s.snapshot?.supply.i ?? 0; // coarse: a wire carrying a short-circuit current glows
    return Math.abs(f) > 3 ? Math.min(1, Math.abs(f) / 40) : 0;
  });
  const curve = useMemo(() => wireCurve(wire), [wire]);
  const geo = useMemo(() => (curve ? new THREE.TubeGeometry(curve, 48, 0.045, 8, false) : null), [curve]);
  if (!geo) return null;
  const color = view === 'voltage' && volt !== null ? voltColor(volt) : wire.color;
  const select = (e: ThreeEvent<MouseEvent>) => {
    const s = useStore.getState();
    if (s.tool.kind !== 'select') return;
    e.stopPropagation();
    s.select({ kind: 'wire', id: wire.id });
  };
  return (
    <mesh geometry={geo} onClick={select}>
      <meshStandardMaterial color={color} roughness={0.5} emissive={selected ? '#38d9ff' : '#ff4a1a'} emissiveIntensity={selected ? 0.8 : hot * 2.5} />
    </mesh>
  );
});

export function Wires() {
  const wires = useStore((s) => s.layout.wires);
  return <>{Object.values(wires).map((w) => <WireView key={w.id} wire={w} />)}</>;
}

/** Rubber band from the first clicked socket to the one under the cursor. */
export function WirePreview() {
  const tool = useStore((s) => s.tool);
  const hover = useStore((s) => s.hover);
  const geo = useMemo(() => {
    if (tool.kind !== 'wire' || !tool.from || !hover || hover === tool.from) return null;
    const c = wireCurve({ a: tool.from, b: hover });
    return c ? new THREE.TubeGeometry(c, 32, 0.035, 6, false) : null;
  }, [tool, hover]);
  if (tool.kind === 'wire' && tool.from) {
    const p = socketWorld(tool.from);
    return (
      <>
        {p && (
          <mesh position={[p[0], p[1] + 0.05, p[2]]}>
            <sphereGeometry args={[0.1, 12, 12]} />
            <meshBasicMaterial color="#3dd9ff" toneMapped={false} />
          </mesh>
        )}
        {geo && (
          <mesh geometry={geo}>
            <meshBasicMaterial color="#3dd9ff" transparent opacity={0.6} toneMapped={false} />
          </mesh>
        )}
      </>
    );
  }
  return null;
}
