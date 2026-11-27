import { memo, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CARD_BY_MARKER, CARD_CM, CARDS, partIdOf, type CardSpec } from './cards';
import { MODELS, PORT_Y, modelKey } from './models';
import { cardPoint, type CardPose } from './circuit';
import { live, poseNow, probe, terminalsNow, useAr } from './arStore';
import { treeFlow } from '../core/flow';
import type { PlacedPart } from '../core/parts';
import type { PartReading, Snapshot } from '../sim/engine';
import { Beads, type BeadSource, type Conductor } from '../scene/Flow';
import { Particles, type FxSource } from '../scene/Particles';
import { Bulb, ButtonBody, Diode, Fuse, Led, Lead, PotBody, Regulator, Resistor, Sensor, SwitchBody } from '../scene/Parts';
import { voltColor } from '../scene/partGeom';
import type { PartGeom } from '../scene/partGeom';

// Scene space = the three.js camera frame (x right, y up, -z forward), with the camera at the origin.
// A card's pose comes from OpenCV (x right, y down, z forward), so every vector is flipped on y and z.
const cvToThree = ([x, y, z]: [number, number, number]) => new THREE.Vector3(x, -y, -z);

/** Card-local (x along the card, y out of the card, z down the card), cm -> scene space. */
function toScene(c: CardPose, lx: number, ly: number, lz: number, out = new THREE.Vector3()) {
  const p = cardPoint(c, lx, ly, lz);
  return out.set(p[0], -p[1], -p[2]);
}

/** Matrix placing a model drawn in card-local axes onto the card. */
export function cardMatrix(c: CardPose, m = new THREE.Matrix4()) {
  const R = c.R;
  const col = (a: number): [number, number, number] => [R[a], R[3 + a], R[6 + a]];
  const x = col(0), y = col(2), zc = col(1); // local x -> marker x, local y (out) -> marker z, local z (down) -> -marker y
  m.set(x[0], y[0], -zc[0], c.t[0], -x[1], -y[1], zc[1], -c.t[1], -x[2], -y[2], zc[2], -c.t[2], 0, 0, 0, 1);
  return m;
}

/** The direction cards stand off the table, in scene space: smoke rises along it, sparks fall against it. */
function sceneUp(out = new THREE.Vector3(0, 1, 0)) {
  const up = new THREE.Vector3();
  let n = 0;
  for (const c of live.cards) { up.add(new THREE.Vector3(c.R[2], -c.R[5], -c.R[8])); n++; }
  return n ? out.copy(up).normalize() : out.set(0, 1, 0);
}

function CameraRig({ eyeX = 0 }: { eyeX?: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useEffect(() => { camera.position.set(eyeX, 0, 0); camera.rotation.set(0, 0, 0); camera.near = 0.3; camera.far = 800; camera.updateMatrixWorld(); }, [camera, eyeX]);
  useFrame(() => {
    probe.frames3d++;
    const fr = live.frame;
    if (!fr) return;
    const fov = (2 * Math.atan(fr.h / (2 * fr.f)) * 180) / Math.PI;
    if (Math.abs(camera.fov - fov) > 1e-6 || Math.abs(camera.aspect - fr.w / fr.h) > 1e-6) { camera.fov = fov; camera.aspect = fr.w / fr.h; camera.updateProjectionMatrix(); }
  });
  return null;
}

export const STATE_TONE: Record<string, 'good' | 'warn' | 'bad' | 'idle'> = {
  on: 'good', powered: 'good', regulating: 'good', closed: 'good', pressed: 'good', ok: 'good', intact: 'good',
  hot: 'warn', reversed: 'warn', underpowered: 'warn', dropout: 'warn',
  burned: 'bad', blown: 'bad', destroyed: 'bad',
};
export const TONE_COLOR = { good: '#5bc0de', warn: '#ec8d1e', bad: '#e5604d', idle: '#8da2bb' } as const;

export const fmtA = (a: number) => (Math.abs(a) < 1e-6 ? '0 mA' : Math.abs(a) < 1 ? `${(a * 1000).toFixed(Math.abs(a) < 0.01 ? 2 : 1)} mA` : `${a.toFixed(1)} A`);
export function readout(spec: CardSpec, r?: PartReading): string {
  if (!r) return '';
  switch (spec.kind) {
    case 'led': return r.state === 'on' ? `allumée · ${fmtA(r.i)}` : r.state === 'burned' ? 'grillée' : r.state === 'reversed' ? 'à l’envers' : 'éteinte';
    case 'diode': return r.state === 'on' ? `passante · ${fmtA(r.i)}` : r.state === 'reversed' ? 'bloquée' : r.state === 'burned' ? 'claquée' : 'bloquée';
    case 'resistor': if (spec.model === 'bulb') return r.state === 'burned' ? 'grillée' : r.p > 0.03 ? `allumée · ${fmtA(r.i)}` : 'éteinte'; return r.state === 'burned' ? 'brûlée' : `${r.v.toFixed(2)} V · ${fmtA(r.i)}${r.state === 'hot' ? ' · chauffe' : ''}`;
    case 'fuse': return r.state === 'blown' ? 'fondu' : fmtA(r.i);
    case 'sensor': return r.state === 'destroyed' ? 'détruit' : `${r.v.toFixed(2)} V${r.state === 'powered' ? ' · ok' : ''}`;
    case 'regulator': return r.state === 'regulating' ? `sortie ${r.v.toFixed(2)} V` : 'décroche';
    case 'switch': case 'button': return r.state === 'closed' || r.state === 'pressed' ? 'passant' : 'ouvert';
    default: return `${r.v.toFixed(2)} V`;
  }
}

const glowTexture = (() => {
  let t: THREE.CanvasTexture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    t = new THREE.CanvasTexture(c);
    return t;
  };
})();

function Glow({ color, size, y }: { color: string; size: number; y: number }) {
  if (size < 0.05) return null;
  return (
    <sprite position={[0, y, 0]} scale={[size, size, 1]}>
      <spriteMaterial map={glowTexture()} color={color} transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

function SupplyModel({ on, tripped }: { on: boolean; tripped: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.7, 0]}>
        <boxGeometry args={[3.6, 1.4, 2.6]} />
        <meshStandardMaterial color="#454b5a" roughness={0.5} metalness={0.25} />
      </mesh>
      <mesh position={[0, 1.42, 0.6]} rotation={[-0.35, 0, 0]}>
        <boxGeometry args={[1.8, 0.05, 0.8]} />
        <meshStandardMaterial color="#0a1a12" emissive={tripped ? '#ff4d5e' : '#17c37b'} emissiveIntensity={on ? 0.9 : 0.15} />
      </mesh>
      {([[-1.4, '#222'], [1.4, '#d33']] as const).map(([x, c]) => (
        <mesh key={x} position={[x, 1.58, -0.2]}>
          <cylinderGeometry args={[0.3, 0.3, 0.36, 18]} />
          <meshStandardMaterial color={c} metalness={0.4} roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

function WireModel() {
  return (
    <group>
      <mesh position={[0, 0.32, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.12, 0.12, 2.4, 10]} />
        <meshStandardMaterial color="#e9a23b" metalness={0.7} roughness={0.35} />
      </mesh>
      {[-1.2, 1.2].map((x) => (
        <mesh key={x} position={[x, 0.32, 0]}>
          <sphereGeometry args={[0.2, 12, 12]} />
          <meshStandardMaterial color="#c9ccd2" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

function PartBody({ spec, r }: { spec: CardSpec; r?: PartReading }) {
  const part = useMemo(() => ({ id: partIdOf(spec), type: spec.kind, col: 0, row: 0, rot: 0, params: spec.params }) as PlacedPart, [spec]);
  const key = modelKey(spec.kind, spec.model);
  const m = MODELS[key];
  const g = useMemo(() => ({ half: spec.kind === 'fuse' ? 0.6 : 0.5 }) as PartGeom, [spec.kind]);
  if (spec.kind === 'supply') return <SupplyModel on={Boolean(r) || true} tripped={false} />;
  if (key === 'wire') return <WireModel />;
  return (
    <group position={[0, m.y, 0]} scale={m.scale}>
      {spec.kind === 'resistor' && key !== 'bulb' && <Resistor part={part} r={r} g={g} />}
      {key === 'bulb' && <Bulb r={r} />}
      {spec.kind === 'led' && <Led r={r} tint={spec.tint} />}
      {spec.kind === 'diode' && <Diode r={r} />}
      {spec.kind === 'fuse' && <Fuse r={r} g={g} />}
      {spec.kind === 'switch' && <SwitchBody part={part} r={r} />}
      {spec.kind === 'button' && <ButtonBody part={part} />}
      {spec.kind === 'pot' && <PotBody part={part} />}
      {spec.kind === 'regulator' && <Regulator />}
      {spec.kind === 'sensor' && <Sensor r={r} />}
    </group>
  );
}

function Leads({ spec }: { spec: CardSpec }) {
  const m = MODELS[modelKey(spec.kind, spec.model)];
  const curves = useMemo(() => spec.terminals.map((t) => {
    const a = m.attach[t.name];
    if (!a) return null;
    const end = new THREE.Vector3(t.x, PORT_Y, t.z);
    const start = new THREE.Vector3(...a);
    const mid = start.clone().lerp(end, 0.5); mid.y = Math.max(start.y, PORT_Y) + 0.12;
    return { name: t.name, curve: new THREE.CatmullRomCurve3([start, mid, end], false, 'catmullrom', 0.3) };
  }).filter(Boolean) as { name: string; curve: THREE.CatmullRomCurve3 }[], [spec, m]);
  return <>{curves.map((c) => <Lead key={c.name} curve={c.curve} radius={0.07} />)}</>;
}

function Ports({ spec }: { spec: CardSpec }) {
  const partId = partIdOf(spec);
  const linked = useAr((s) => s.links);
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    spec.terminals.forEach((term, i) => {
      const g = refs.current[i];
      if (!g) return;
      const key = `pin:${partId}:${term.name}`;
      const isLinked = live.links.some((l) => l.a === key || l.b === key);
      const hot = live.hoverPort === key || live.wireTarget === key; // the hand is on it: a pinch here draws (or ends) a wire
      const k = hot ? 1.9 + 0.15 * Math.sin(t * 10) : isLinked ? 1 : 1 + 0.12 * Math.sin(t * 4 + i);
      g.scale.setScalar(k);
    });
  });
  void linked;
  return (
    <>
      {spec.terminals.map((term, i) => {
        const key = `pin:${partId}:${term.name}`;
        const isLinked = linked.some((l) => l.a === key || l.b === key);
        const pol = spec.polarity?.[term.name];
        const base = pol === '+' ? '#d97706' : pol === '-' ? '#2a3550' : '#f4d6b0';
        return (
          <group key={term.name} ref={(g) => { refs.current[i] = g; }} position={[term.x, 0, term.z]}>
            <mesh position={[0, 0.1, 0]}>
              <cylinderGeometry args={[0.34, 0.34, 0.2, 20]} />
              <meshStandardMaterial color={isLinked ? '#5bc0de' : base} emissive={isLinked ? '#5bc0de' : base} emissiveIntensity={isLinked ? 0.9 : 0.35} />
            </mesh>
            <mesh position={[0, 0.22, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.38, 0.5, 20]} />
              <meshBasicMaterial color={isLinked ? '#5bc0de' : '#ffffff'} transparent opacity={isLinked ? 0.9 : 0.55} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

function CardFrame({ tone }: { tone: keyof typeof TONE_COLOR }) {
  const h = CARD_CM / 2;
  const color = TONE_COLOR[tone];
  return (
    <group position={[0, 0.03, 0]}>
      {[[0, -h, CARD_CM, 0.14], [0, h, CARD_CM, 0.14], [-h, 0, 0.14, CARD_CM], [h, 0, 0.14, CARD_CM]].map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, 0, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial color={color} transparent opacity={0.95} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** A soft dark pool under the part, so it sits ON the card instead of floating over it. */
const shadowTex = (() => {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(0.55, 'rgba(0,0,0,0.22)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
function ContactShadow() {
  return (
    <mesh position={[0, 0.015, 0.1]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
      <planeGeometry args={[7.4, 7.4]} />
      <meshBasicMaterial map={shadowTex} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** A ring that expands once when a card is first recognised: the "I see you" cue. */
function AppearPulse() {
  const ring = useRef<THREE.Mesh>(null);
  const t0 = useRef<number | null>(null);
  useFrame(({ clock: c }) => {
    const m = ring.current;
    if (!m) return;
    if (t0.current === null) t0.current = c.elapsedTime;
    const k = (c.elapsedTime - t0.current) / 0.9;
    if (k >= 1) { m.visible = false; return; }
    const e = 1 - Math.pow(1 - k, 3);
    m.scale.setScalar(0.6 + e * 1.5);
    (m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.85;
  });
  return (
    <mesh ref={ring} position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
      <ringGeometry args={[CARD_CM * 0.62, CARD_CM * 0.7, 48]} />
      <meshBasicMaterial color="#f4d6b0" transparent opacity={0.8} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Everything the AR engine draws for one card: shadow, frame, the part, its leads, the ports and the glows. */
export function CardParts({ spec, r, tone, pulse = false }: { spec: CardSpec; r?: PartReading; tone: keyof typeof TONE_COLOR; pulse?: boolean }) {
  const heat = r?.heat ?? 0;
  return (
    <>
      <ContactShadow />
      {pulse && <AppearPulse />}
      <CardFrame tone={tone} />
      <PartBody spec={spec} r={r} />
      <Leads spec={spec} />
      <Ports spec={spec} />
      {spec.kind === 'led' && r?.state === 'on' && <Glow color={spec.tint ?? '#ff3030'} size={2 + r.brightness * 4} y={1.2} />}
      {spec.model === 'bulb' && r && r.state !== 'burned' && r.p > 0.03 && <Glow color="#ffb060" size={1.5 + Math.min(1, r.p / 0.5) * 4.5} y={1.1} />}
      {spec.kind === 'resistor' && r && r.state !== 'burned' && heat > 0.3 && <Glow color="#ff7a1a" size={heat * 4} y={0.7} />}
      {spec.kind === 'fuse' && r && r.state !== 'blown' && heat > 0.05 && <Glow color="#ffaa33" size={1 + heat * 4} y={0.7} />}
    </>
  );
}

const CardView = memo(function CardView({ markerId }: { markerId: number }) {
  const spec = CARD_BY_MARKER.get(markerId)!;
  const partId = partIdOf(spec);
  const group = useRef<THREE.Group>(null);
  const r = useAr((s) => s.snapshot?.parts[partId]);
  const supply = useAr((s) => s.snapshot?.supply);
  const tone = spec.kind === 'supply' ? (supply?.tripped ? 'bad' : supply?.present && Math.abs(supply.i) > 1e-4 ? 'good' : 'idle') : STATE_TONE[r?.state ?? ''] ?? 'idle';
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const c = live.cards.find((x) => x.markerId === markerId);
    if (!c) { g.visible = false; return; }
    g.visible = true;
    cardMatrix(poseNow(c), g.matrix); // this card's pose, carried to this instant
  });
  return (
    <group ref={group} matrixAutoUpdate={false}>
      <CardParts spec={spec} r={r} tone={tone} pulse />
    </group>
  );
});

function Cards() {
  const ids = useAr((s) => s.cardIds);
  return <>{ids.map((id) => <CardView key={id} markerId={id} />)}</>;
}

/** The virtual wire between two linked terminals. */
const LinkView = memo(function LinkView({ id }: { id: string }) {
  const mesh = useRef<THREE.Mesh>(null);
  const last = useRef('');
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const [ka, kb] = id.split('|');
    const T = terminalsNow();
    const a = T.get(ka), b = T.get(kb);
    if (!a || !b) { m.visible = false; return; }
    m.visible = true;
    const pa = cvToThree(a.p), pb = cvToThree(b.p);
    const up = sceneUp();
    const sig = `${pa.x.toFixed(2)},${pa.y.toFixed(2)},${pa.z.toFixed(2)},${pb.x.toFixed(2)},${pb.y.toFixed(2)},${pb.z.toFixed(2)}`;
    if (sig !== last.current) {
      last.current = sig;
      const mid = pa.clone().lerp(pb, 0.5).addScaledVector(up, 0.35 + pa.distanceTo(pb) * 0.2);
      pa.addScaledVector(up, PORT_Y + 0.05); pb.addScaledVector(up, PORT_Y + 0.05);
      m.geometry.dispose();
      m.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([pa, mid, pb]), 20, 0.1, 6, false);
    }
    const s = useAr.getState();
    if (mat.current) {
      if (s.view === 'voltage' && s.snapshot) {
        const net = s.pinNet[ka];
        mat.current.color.set(voltColor(net == null ? 0 : s.snapshot.netV[net] ?? 0));
      } else mat.current.color.set('#f4d6b0');
    }
  });
  return (
    <mesh ref={mesh} frustumCulled={false} geometry={useMemo(() => new THREE.BufferGeometry(), [])}>
      <meshStandardMaterial ref={mat} color="#f4d6b0" emissive="#d97706" emissiveIntensity={0.3} roughness={0.5} />
    </mesh>
  );
});

function Links() {
  const links = useAr((s) => s.links);
  return <>{links.map((l) => <LinkView key={l.id} id={l.id} />)}</>;
}

/** Currents along the leads and the virtual wires. */
const flowCache = { snap: null as Snapshot | null, key: '', leads: {} as Record<string, number>, links: {} as Record<string, number> };
function readBeads(): BeadSource {
  const s = useAr.getState();
  const snap = s.snapshot;
  if (!snap || snap.version !== s.version || !live.frame) return { conductors: null, running: s.running, speed: s.speed };
  const linkKey = live.links.map((l) => l.id).join(',');
  if (flowCache.snap !== snap || flowCache.key !== linkKey) {
    const inject = new Map<string, number>();
    const leads: Record<string, number> = { ...snap.pinCurrent };
    for (const [k, i] of Object.entries(snap.pinCurrent)) inject.set(k, -i);
    const I = snap.supply.i;
    inject.set('pin:BAT:pos', I); inject.set('pin:BAT:neg', -I);
    leads['pin:BAT:pos'] = -I; leads['pin:BAT:neg'] = I; // current INTO the supply card at each terminal
    flowCache.links = treeFlow(inject, live.links.map((l) => ({ id: l.id, a: l.a, b: l.b }))).edge;
    flowCache.snap = snap; flowCache.key = linkKey; flowCache.leads = leads;
  }
  const out: Conductor[] = [];
  const up = sceneUp();
  const T = terminalsNow();
  for (const l of live.links) {
    const a = T.get(l.a), b = T.get(l.b);
    const i = flowCache.links[l.id] ?? 0;
    if (!a || !b || Math.abs(i) < 2e-5) continue;
    const pa = cvToThree(a.p), pb = cvToThree(b.p);
    const mid = pa.clone().lerp(pb, 0.5).addScaledVector(up, 0.35 + pa.distanceTo(pb) * 0.2);
    pa.addScaledVector(up, PORT_Y + 0.05); pb.addScaledVector(up, PORT_Y + 0.05);
    const curve = new THREE.CatmullRomCurve3([pa, mid, pb]);
    out.push({ key: l.id, curve, length: curve.getLength(), current: i });
  }
  for (const card of live.cards) {
    const c = poseNow(card);
    const spec = CARD_BY_MARKER.get(c.markerId);
    if (!spec) continue;
    const m = MODELS[modelKey(spec.kind, spec.model)];
    const partId = partIdOf(spec);
    for (const t of spec.terminals) {
      const i = flowCache.leads[`pin:${partId}:${t.name}`] ?? 0;
      const a = m.attach[t.name];
      if (!a || Math.abs(i) < 2e-5) continue;
      const end = toScene(c, t.x, PORT_Y, t.z);
      const start = toScene(c, a[0], a[1], a[2]);
      const mid = start.clone().lerp(end, 0.5).addScaledVector(up, 0.12);
      const curve = new THREE.CatmullRomCurve3([end, mid, start]); // terminal -> body: positive = into the part
      out.push({ key: `${c.markerId}:${t.name}`, curve, length: curve.getLength(), current: i });
    }
  }
  return { conductors: out, running: s.running, speed: s.speed };
}

const partToMarker = new Map(CARDS.map((c) => [partIdOf(c), c.markerId]));
const arFx: FxSource = {
  events: () => useAr.getState().fx,
  locate: (id) => {
    const marker = id ? partToMarker.get(id) : partToMarker.get('BAT');
    const c = live.cards.find((x) => x.markerId === (marker ?? 1));
    return c ? toScene(poseNow(c), 0, 1.0, 0) : null;
  },
  smoldering: () => {
    const snap = useAr.getState().snapshot;
    if (!snap) return [];
    return Object.entries(snap.parts).flatMap(([id, r]) => (r.state === 'hot' && r.heat > 0.55 ? [{ id, rate: (r.heat - 0.5) * 18 }] : []));
  },
  running: () => useAr.getState().running,
  speed: () => useAr.getState().speed,
  up: () => sceneUp(),
};

function World() {
  const group = useRef<THREE.Group>(null);
  useFrame(() => { if (group.current) group.current.visible = live.cards.length > 0; });
  return (
    <group ref={group}>
      <Cards />
      <Links />
      <Beads read={readBeads} size={0.11} />
      <Particles source={arFx} scale={2.2} />
    </group>
  );
}

/** Lights follow the camera picture: a dim room gives dim, slightly tinted lighting, a bright one the opposite. */
export function RoomLight() {
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    const { luma, tint } = live.light, k = 0.45 + Math.min(1, luma / 0.55) * 0.85; // 0.45 (dark) .. 1.3 (bright)
    if (hemi.current) { hemi.current.intensity = 1.1 * k; hemi.current.color.setRGB(tint[0], tint[1], tint[2]); }
    if (sun.current) { sun.current.intensity = 1.7 * k; sun.current.color.setRGB(Math.min(1, tint[0] + 0.05), Math.min(1, tint[1] + 0.03), tint[2]); }
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={['#ffffff', '#8a93a8', 1.1]} />
      <directionalLight ref={sun} position={[10, 40, 15]} intensity={1.7} />
    </>
  );
}

export function ArScene({ eye = 0, dpr, extra, onLost }: { eye?: number; dpr?: number | [number, number]; extra?: React.ReactNode; /** the GPU dropped this view's context (the page remounts it) */ onLost?: () => void }) {
  return (
    <Canvas
      className="ar-canvas"
      camera={{ fov: 50, near: 0.2, far: 600 }}
      dpr={dpr ?? [1, 2]}
      gl={{ alpha: true, antialias: true, premultipliedAlpha: true }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); probe.glLost = true; onLost?.(); }, { once: true });
        gl.domElement.addEventListener('webglcontextrestored', () => { probe.glLost = false; });
      }}
    >
      <CameraRig eyeX={eye} />
      <RoomLight />
      {extra}
      <World />
    </Canvas>
  );
}
