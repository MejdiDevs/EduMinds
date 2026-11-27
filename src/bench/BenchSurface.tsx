/** The workbench, drawn in the mat's frame: only a soft halo along its edges (and the wire being drawn), nothing over the table or the hand. */
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { cardMatrix } from '../ar/ArScene';
import { matPoseNow, matState } from './bench';
import { probe } from '../ar/arStore';
import { wireDraft } from './controller';

/** a soft glow across a strip: transparent, bright in the middle, transparent (the halo along each edge of the mat) */
const haloTexture = () => {
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, 'rgba(91,192,222,0)'); gr.addColorStop(0.42, 'rgba(91,192,222,0.55)'); gr.addColorStop(0.5, 'rgba(190,240,255,0.95)');
  gr.addColorStop(0.58, 'rgba(91,192,222,0.55)'); gr.addColorStop(1, 'rgba(91,192,222,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
const HALO_CM = 1.4;
const UP = new THREE.Vector3(0, 1, 0);

export function BenchSurface() {
  const group = useRef<THREE.Group>(null);
  const open = useRef(0);
  const border = useRef<(THREE.Mesh | null)[]>([]);
  const halo = useMemo(() => haloTexture(), []);
  const draft = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const M = matPoseNow();
    const show = !!M && (matState.found || matState.misses <= 14);
    open.current += ((show ? 1 : 0) - open.current) * Math.min(1, dt * 6); // the bench "opens" when the mat is found
    probe.open = open.current;
    if (!M || open.current < 0.02) { g.visible = false; probe.surfaceVisible = false; return; }
    g.visible = true; probe.surfaceVisible = true;
    cardMatrix(M, g.matrix); // the mat's own pose (the same convention as a card's)
    // everything is drawn in the mat's own cm, so a mat that measured bigger gives a bigger bench; it grows in when the mat is found
    const k = 0.94 + 0.06 * open.current;
    g.matrix.multiply(new THREE.Matrix4().makeScale(k, 1, k));
    const { w, h } = matState.dims;
    // four glowing strips on the mat's edges (the vertical ones are the same strip turned a quarter); they breathe a little
    const a = 0.75 + 0.25 * Math.sin(performance.now() / 600);
    border.current.forEach((m, i) => {
      if (!m) return; const horiz = i < 2;
      m.position.set(horiz ? 0 : (i === 2 ? -w / 2 : w / 2), 0.05, horiz ? (i === 0 ? -h / 2 : h / 2) : 0);
      m.rotation.set(-Math.PI / 2, 0, horiz ? 0 : Math.PI / 2);
      m.scale.set((horiz ? w : h) + HALO_CM, HALO_CM, 1);
      (m.material as THREE.MeshBasicMaterial).opacity = a * open.current;
    });
    // the wire being drawn: from the pinched terminal to the hand
    const d = draft.current, wd = wireDraft.current;
    if (d) {
      if (!wd) d.visible = false;
      else {
        d.visible = true;
        const s = matState.scale, ax = wd.ax * s, az = wd.az * s, bx = wd.bx * s, bz = wd.bz * s, len = Math.hypot(bx - ax, bz - az);
        d.position.set((ax + bx) / 2, 0.9, (az + bz) / 2);
        if (len > 1e-3) d.quaternion.setFromUnitVectors(UP, new THREE.Vector3((bx - ax) / len, 0, (bz - az) / len));
        d.scale.set(1, Math.max(0.01, len), 1);
      }
    }
  });
  return (
    <group ref={group} matrixAutoUpdate={false}>
      {/* only a halo along the mat's edges: the table, the hand and the parts stay fully visible */}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} ref={(m) => { border.current[i] = m; }} renderOrder={-1}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={halo} transparent opacity={0.9} depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
      <mesh ref={draft} visible={false}>
        <cylinderGeometry args={[0.09, 0.09, 1, 8]} />
        <meshBasicMaterial color="#f2a516" toneMapped={false} />
      </mesh>
    </group>
  );
}
