import type { ThreeEvent } from '@react-three/fiber';
import { SUPPLY_WORLD } from '../core/geometry';
import { useStore } from '../store';

function Post({ id, color, position }: { id: 'sup:pos' | 'sup:neg'; color: string; position: [number, number, number] }) {
  const hovered = useStore((s) => s.hover === id);
  const wiring = useStore((s) => s.tool.kind === 'wire');
  const click = (e: ThreeEvent<MouseEvent>) => {
    const s = useStore.getState();
    if (s.tool.kind !== 'wire') return;
    e.stopPropagation();
    s.wireClick(id);
  };
  return (
    <group position={position}>
      <mesh position={[0, -0.25, 0]}>
        <cylinderGeometry args={[0.28, 0.32, 0.5, 20]} />
        <meshStandardMaterial color="#2a2d34" />
      </mesh>
      <mesh
        position={[0, 0.05, 0]}
        onPointerOver={(e) => { e.stopPropagation(); useStore.getState().setHover(id); }}
        onPointerOut={() => useStore.getState().setHover(null)}
        onClick={click}
      >
        <cylinderGeometry args={[0.2, 0.2, 0.28, 20]} />
        <meshStandardMaterial color={color} emissive={hovered && wiring ? '#3dd9ff' : color} emissiveIntensity={hovered && wiring ? 1.2 : 0.18} metalness={0.4} roughness={0.35} />
      </mesh>
    </group>
  );
}

export function Supply() {
  const snap = useStore((s) => s.snapshot?.supply);
  const [cx, , cz] = SUPPLY_WORLD.center;
  const status = snap?.tripped ? '#ff4d5e' : snap?.present && Math.abs(snap.i) > 1e-4 ? '#3ddc97' : '#6b7280';
  return (
    <group>
      <mesh position={[cx, 0.55 - 0.45, cz]}>
        <boxGeometry args={[6.4, 2.2, 3.0]} />
        <meshStandardMaterial color="#4a5060" roughness={0.5} metalness={0.25} />
      </mesh>
      <mesh position={[cx, 1.21, cz + 0.9]} rotation={[0.5, 0, 0]}>
        <boxGeometry args={[2.2, 0.04, 0.9]} />
        <meshStandardMaterial color="#0a1a12" emissive="#17c37b" emissiveIntensity={snap?.tripped ? 0.1 : 0.5} />
      </mesh>
      <mesh position={[cx + 2.3, 1.22, cz + 1.2]}>
        <sphereGeometry args={[0.12, 12, 12]} />
        <meshBasicMaterial color={status} toneMapped={false} />
      </mesh>
      <Post id="sup:pos" color="#d33" position={SUPPLY_WORLD.pos} />
      <Post id="sup:neg" color="#222" position={SUPPLY_WORLD.neg} />
    </group>
  );
}
