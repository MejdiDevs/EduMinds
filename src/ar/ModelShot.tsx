/**
 * One card's 3D model exactly as the AR engine draws it (same components, same lights), alone on a transparent background.
 * Hidden page for making images: #/modeles?card=<marker id>&state=<on|off|burned|...>  (not linked from the app)
 */
import { Canvas } from '@react-three/fiber';
import { CardParts, RoomLight, STATE_TONE } from './ArScene';
import { CARD_BY_MARKER } from './cards';
import type { PartReading } from '../sim/engine';
import type { Route } from '../app/router';
import * as THREE from 'three';

/** A believable live reading for a card, so the model shows what it looks like at work. */
function reading(kind: string, model: string | undefined, state: string | null): PartReading {
  const base = { v: 0, i: 0, p: 0, temp: 25, brightness: 0, heat: 0, damage: 0, state: 'ok' };
  if (kind === 'led') return state === 'burned' ? { ...base, state: 'burned' } : state === 'off' ? { ...base, state: 'off' } : { ...base, state: 'on', brightness: 0.55, v: 2, i: 0.011, p: 0.022 };
  if (kind === 'diode') return { ...base, state: state ?? 'on', v: 0.7, i: 0.011 };
  if (model === 'bulb') return state === 'off' ? { ...base, state: 'ok' } : { ...base, state: 'ok', v: 12, i: 0.042, p: 0.5, heat: 0.3 };
  if (kind === 'resistor') return { ...base, state: state ?? 'ok', v: 4, i: 0.004, p: 0.016 };
  if (kind === 'fuse') return state === 'blown' ? { ...base, state: 'blown', heat: 1, damage: 1 } : { ...base, state: 'intact', i: 0.04 };
  if (kind === 'switch') return { ...base, state: 'closed' };
  if (kind === 'button') return { ...base, state: 'pressed' };
  if (kind === 'regulator') return { ...base, state: 'regulating', v: 3.3 };
  if (kind === 'sensor') return { ...base, state: 'powered', v: 3.1 };
  return base;
}

export default function ModelShot({ route }: { route: Route }) {
  const spec = CARD_BY_MARKER.get(Number(route.query.get('card')));
  if (!spec) return <div style={{ padding: 20 }}>card?</div>;
  const r = reading(spec.kind, spec.model, route.query.get('state'));
  const tone = spec.kind === 'supply' ? 'good' : STATE_TONE[r.state] ?? 'idle';
  const wide = ['supply'].includes(spec.kind) ? 1.12 : 1;
  return (
    <div style={{ position: 'fixed', inset: 0, background: route.query.get('bg') === 'cream' ? '#fbf3e6' : 'transparent' }} data-ready="1">
      <Canvas
        camera={{ position: [6.4 * wide, 7.4 * wide, 9.2 * wide], fov: 26, near: 0.5, far: 200 }}
        dpr={2} gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping }}
        onCreated={({ gl, camera }) => { gl.setClearColor(0x000000, 0); camera.lookAt(0, 0.55, 0.15); }}
      >
        <RoomLight />
        <group>
          {/* the paper card the part stands on (in AR the real card is under it) */}
          <mesh position={[0, -0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[4.5, 4.5]} />
            <meshStandardMaterial color="#fbf3e6" roughness={0.9} />
          </mesh>
          <CardParts spec={spec} r={r} tone={tone} />
        </group>
      </Canvas>
    </div>
  );
}
