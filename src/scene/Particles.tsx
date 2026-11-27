import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SUPPLY_WORLD } from '../core/geometry';
import { useStore, type FxEvent } from '../store';
import { partCenter } from './partGeom';

const N = 1600;

class Pool {
  pos = new Float32Array(N * 3);
  vel = new Float32Array(N * 3);
  life = new Float32Array(N);
  max = new Float32Array(N);
  size = new Float32Array(N);
  size1 = new Float32Array(N);
  alpha = new Float32Array(N);
  alpha0 = new Float32Array(N);
  col = new Float32Array(N * 3);
  buoy = new Float32Array(N);
  cursor = 0;
  geo = new THREE.BufferGeometry();
  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
    this.pos.fill(0);
  }
  emit(p: THREE.Vector3, v: THREE.Vector3, life: number, size0: number, size1: number, alpha: number, rgb: [number, number, number], buoy: number) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % N;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.life[i] = this.max[i] = life;
    this.size[i] = size0; this.size1[i] = size1;
    this.alpha0[i] = alpha;
    this.col.set(rgb, i * 3);
    this.buoy[i] = buoy;
  }
  update(dt: number, up: THREE.Vector3) {
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const t = 1 - Math.max(0, this.life[i]) / this.max[i];
      this.vel[i * 3] += up.x * this.buoy[i] * dt;
      this.vel[i * 3 + 1] += up.y * this.buoy[i] * dt;
      this.vel[i * 3 + 2] += up.z * this.buoy[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = this.alpha0[i] * (t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88);
      this.size[i] = THREE.MathUtils.lerp(this.size[i], this.size1[i], Math.min(1, dt * 1.6));
    }
    for (const k of ['position', 'aSize', 'aAlpha', 'aColor']) (this.geo.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
  }
}

const vertex = /* glsl */ `
  attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
  varying float vAlpha; varying vec3 vColor;
  void main() {
    vAlpha = aAlpha; vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * 420.0 / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const fragment = /* glsl */ `
  varying float vAlpha; varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.05, d) * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor, a);
  }`;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const UP_Y = new THREE.Vector3(0, 1, 0);

export interface FxSource {
  events(): FxEvent[];
  /** Where a part is (world), or null; no id = the supply. */
  locate(partId?: string): THREE.Vector3 | null;
  /** Parts that are currently overheating: smoke rate per second (0..~18). */
  smoldering(): { id: string; rate: number }[];
  running(): boolean;
  speed(): number;
  /** direction that is "up" in this scene (smoke rises along it); default +y */
  up?(): THREE.Vector3;
}

/** Breadboard source. */
export const breadboardFx: FxSource = {
  events: () => useStore.getState().fx,
  locate: (id) => {
    if (!id) return new THREE.Vector3(SUPPLY_WORLD.center[0], 1.4, SUPPLY_WORLD.center[2]);
    const p = useStore.getState().layout.parts[id];
    return p ? partCenter(p) : null;
  },
  smoldering: () => {
    const s = useStore.getState();
    if (!s.snapshot || s.snapshot.version !== s.version) return [];
    return Object.values(s.layout.parts).flatMap((part) => {
      const r = s.snapshot!.parts[part.id];
      return r && part.type === 'resistor' && r.state === 'hot' && r.heat > 0.55 ? [{ id: part.id, rate: (r.heat - 0.5) * 18 }] : [];
    });
  },
  running: () => useStore.getState().running,
  speed: () => useStore.getState().speed,
};

/** Smoke, sparks and flashes. Driven only by simulation events and part state. */
export function Particles({ source = breadboardFx, scale = 1 }: { source?: FxSource; scale?: number }) {
  const smoke = useMemo(() => new Pool(), []);
  const sparks = useMemo(() => new Pool(), []);
  const seen = useRef(new Set<number>());
  const smoking = useRef(new Map<string, { until: number; rate: number }>());
  const flash = useRef<THREE.PointLight>(null);
  const flashState = useRef({ at: -10, strength: 0, pos: new THREE.Vector3() });
  const tmpP = useMemo(() => new THREE.Vector3(), []);
  const tmpV = useMemo(() => new THREE.Vector3(), []);
  const tmpJ = useMemo(() => new THREE.Vector3(), []);
  const curUp = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const clock = useRef(0);

  useEffect(() => () => { smoke.geo.dispose(); sparks.geo.dispose(); }, [smoke, sparks]);

  const puff = (origin: THREE.Vector3, n: number, dark = 0.18) => {
    for (let i = 0; i < n; i++) {
      tmpP.copy(origin).addScaledVector(curUp, 0.1 * scale).add(tmpJ.set(rnd(-0.12, 0.12), rnd(-0.12, 0.12), rnd(-0.12, 0.12)).multiplyScalar(scale));
      tmpV.set(rnd(-0.12, 0.12), rnd(-0.12, 0.12), rnd(-0.12, 0.12)).addScaledVector(curUp, rnd(0.35, 0.8)).multiplyScalar(scale);
      const g = dark + Math.random() * 0.12;
      smoke.emit(tmpP, tmpV, rnd(2.2, 4.2), 0.5 * scale, rnd(2.2, 3.4) * scale, rnd(0.25, 0.5), [g, g, g * 1.02], 0.05 * scale);
    }
  };
  const burst = (origin: THREE.Vector3, n: number, power = 3) => {
    for (let i = 0; i < n; i++) {
      tmpP.copy(origin);
      tmpV.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).addScaledVector(curUp, rnd(0.6, 1.6)).normalize().multiplyScalar(rnd(0.5, 1) * power * scale);
      sparks.emit(tmpP, tmpV, rnd(0.25, 0.7), 0.16 * scale, 0.05 * scale, 1, [1.0, rnd(0.5, 0.85), 0.2], -6 * scale);
    }
  };

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    clock.current += dt;
    curUp.copy(source.up ? source.up() : UP_Y);
    // one-shot events
    for (const ev of source.events()) {
      if (seen.current.has(ev.id)) continue;
      seen.current.add(ev.id);
      const at = source.locate(ev.partId);
      if (!at) continue;
      flashState.current = { at: clock.current, strength: ev.type === 'fuse_blown' ? 9 : ev.type === 'supply_tripped' ? 6 : 5, pos: at.clone().setY(at.y + 0.3 * scale) };
      switch (ev.type) {
        case 'fuse_blown': burst(at, 46, 3.4); puff(at, 18, 0.08); smoking.current.set(ev.partId!, { until: clock.current + 5, rate: 14 }); break;
        case 'led_burned': burst(at, 16, 2.2); puff(at, 10); smoking.current.set(ev.partId!, { until: clock.current + 5, rate: 9 }); break;
        case 'resistor_burned': burst(at, 8, 1.6); puff(at, 26, 0.1); smoking.current.set(ev.partId!, { until: clock.current + 9, rate: 16 }); break;
        case 'sensor_destroyed': burst(at, 10, 1.8); puff(at, 20, 0.12); smoking.current.set(ev.partId!, { until: clock.current + 6, rate: 12 }); break;
        case 'supply_tripped': burst(at, 24, 2.6); break;
      }
    }
    if (seen.current.size > 200) seen.current.clear();
    // continuous smoke: overheating parts, and the lingering wisp after a failure
    if (source.running()) {
      const rates = new Map<string, number>();
      for (const sm of source.smoldering()) rates.set(sm.id, sm.rate);
      for (const [id, st] of smoking.current) {
        if (st.until > clock.current) rates.set(id, Math.max(rates.get(id) ?? 0, st.rate * Math.min(1, st.until - clock.current)));
      }
      for (const [id, rate] of rates) {
        const at = source.locate(id);
        if (at && Math.random() < rate * dt * source.speed()) puff(at, 1);
      }
    }
    // flash light
    const f = flash.current;
    if (f) {
      const age = clock.current - flashState.current.at;
      f.intensity = Math.max(0, flashState.current.strength * Math.exp(-age * 7));
      f.position.copy(flashState.current.pos);
    }
    const upv = source.up ? source.up() : UP_Y;
    smoke.update(dt, upv);
    sparks.update(dt, upv);
  });

  return (
    <>
      <pointLight ref={flash} color="#ffb060" intensity={0} distance={9} decay={1.6} />
      <points geometry={smoke.geo} frustumCulled={false} renderOrder={5}>
        <shaderMaterial vertexShader={vertex} fragmentShader={fragment} transparent depthWrite={false} />
      </points>
      <points geometry={sparks.geo} frustumCulled={false} renderOrder={6}>
        <shaderMaterial vertexShader={vertex} fragmentShader={fragment} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </points>
    </>
  );
}
