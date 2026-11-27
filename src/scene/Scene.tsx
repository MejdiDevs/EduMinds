import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { socketWorld } from '../core/geometry';
import { OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { useStore } from '../store';
import { Breadboard } from './Breadboard';
import { Flow } from './Flow';
import { Ghost, Parts } from './Parts';
import { Particles } from './Particles';
import { Supply } from './Supply';
import { WirePreview, Wires } from './Wires';

/** Dev only: lets scripted tests find a hole on screen. */
function DevHooks() {
  const { camera, size } = useThree();
  if (import.meta.env.DEV) {
    const w = window as unknown as { __edu?: Record<string, unknown> };
    w.__edu = {
      ...(w.__edu ?? {}),
      project: (id: string) => {
        const p = socketWorld(id);
        if (!p) return null;
        const v = new THREE.Vector3(...p).project(camera);
        return [(v.x * 0.5 + 0.5) * size.width, (-v.y * 0.5 + 0.5) * size.height];
      },
    };
  }
  return null;
}

export function Scene() {
  const cursor = useStore((s) => (s.tool.kind === 'select' ? 'default' : 'crosshair'));
  return (
    <Canvas
      camera={{ position: [-0.5, 10.2, 6.2], fov: 38, near: 0.1, far: 200 }}
      dpr={[1, 2]}
      gl={{ antialias: true }}
      style={{ cursor }}
      onPointerMissed={() => { const s = useStore.getState(); if (s.tool.kind === 'select') s.select(null); }}
    >
      <color attach="background" args={['#0a0f1d']} />
      <hemisphereLight args={['#bcd0ff', '#1a1f33', 0.9]} />
      <directionalLight position={[6, 14, 8]} intensity={1.6} />
      <directionalLight position={[-8, 6, -4]} intensity={0.4} color="#8fb0ff" />
      <mesh position={[0, -0.92, 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color="#10162a" roughness={1} />
      </mesh>
      <gridHelper args={[80, 80, '#1c2540', '#141b32']} position={[0, -0.9, 2]} />
      <DevHooks />
      <Breadboard />
      <Supply />
      <Parts />
      <Ghost />
      <Wires />
      <WirePreview />
      <Flow />
      <Particles />
      <OrbitControls makeDefault target={[-0.5, 0, -1.9]} enableDamping dampingFactor={0.12} minDistance={5} maxDistance={40} maxPolarAngle={1.5} />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.15} intensity={1.15} radius={0.7} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </Canvas>
  );
}
