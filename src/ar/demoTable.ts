/**
 * A synthetic camera for testing without a phone: the real printed mat and card textures on a
 * virtual table, seen through a camera with known intrinsics. The cards can be dragged around.
 * It feeds the same pipeline as the phone camera (it is just another FrameSource), so everything
 * downstream (detection, pose, links, simulation) is exercised for real.
 */
import * as THREE from 'three';
import { loadCv } from '../vision/cv';
import { cardCanvas } from '../vision/markerArt';
import { CARD_CM, CARD_BY_MARKER } from './cards';
import type { FrameSource } from './source';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildDesk, sensorPass } from './deskScene';

export interface DemoCard { markerId: number; x: number; z: number; angle: number; /** side of the printed square in cm (default: a 4.5 cm card); the mat's corner markers are 7.5 */ size?: number }

export const DEMO_SCENES: Record<string, { label: string; cards: DemoCard[] }> = {
  tp1: { label: 'TP1 · boucle LED 1 kΩ', cards: [{ markerId: 1, x: 15, z: 8, angle: 0 }, { markerId: 8, x: 19.5, z: 10.25, angle: 90 }, { markerId: 23, x: 17.25, z: 14.75, angle: 180 }, { markerId: 4, x: 12.75, z: 12.5, angle: 270 }].map(deg) },
  tp1_s1: { label: 'TP1 · étape 1 : l’alimentation', cards: [{ markerId: 1, x: 15, z: 8, angle: 0 }].map(deg) },
  tp1_s2: { label: 'TP1 · étape 2 : boucle ouverte', cards: [{ markerId: 1, x: 15, z: 8, angle: 0 }, { markerId: 8, x: 19.5, z: 10.25, angle: 90 }, { markerId: 4, x: 12.75, z: 12.5, angle: 270 }].map(deg) },
  tp1_220: { label: 'TP1 · 220 Ω (la LED grille)', cards: [{ markerId: 1, x: 15, z: 8, angle: 0 }, { markerId: 8, x: 19.5, z: 10.25, angle: 90 }, { markerId: 22, x: 17.25, z: 14.75, angle: 180 }, { markerId: 4, x: 12.75, z: 12.5, angle: 270 }].map(deg) },
  tp1_open: { label: 'TP1 · interrupteur ouvert', cards: [{ markerId: 1, x: 15, z: 8, angle: 0 }, { markerId: 7, x: 19.5, z: 10.25, angle: 90 }, { markerId: 23, x: 17.25, z: 14.75, angle: 180 }, { markerId: 4, x: 12.75, z: 12.5, angle: 270 }].map(deg) },
  tp3: { label: 'TP3 · fusible + bouton appuyé', cards: [{ markerId: 1, x: 15, z: 8, angle: 0 }, { markerId: 29, x: 19.5, z: 10.25, angle: 90 }, { markerId: 28, x: 17.25, z: 14.75, angle: 180 }, { markerId: 40, x: 12.75, z: 12.5, angle: 270 }].map(deg) },
  tp3_idle: { label: 'TP3 · bouton relâché', cards: [{ markerId: 1, x: 15, z: 8, angle: 0 }, { markerId: 29, x: 19.5, z: 10.25, angle: 90 }, { markerId: 27, x: 17.25, z: 14.75, angle: 180 }, { markerId: 40, x: 12.75, z: 12.5, angle: 270 }].map(deg) },
  tp4: { label: 'TP4 · LED verte', cards: ring([1, 8, 23, 5]) },
  tp4_yellow: { label: 'TP4 · LED jaune', cards: ring([1, 8, 23, 6]) },
  tp4_blue: { label: 'TP4 · LED bleue', cards: ring([1, 8, 23, 9]) },
  tp5: { label: 'TP5 · 9 V et 470 Ω', cards: ring([2, 8, 33, 4]) },
  tp5_100: { label: 'TP5 · 9 V et 100 Ω (la LED grille)', cards: ring([2, 8, 32, 4]) },
  tp6: { label: 'TP6 · ampoule et fusible 200 mA', cards: ring([1, 37, 11, 40]) },
  tp6_short: { label: 'TP6 · court-circuit (le fusible fond)', cards: ring([1, 37, 40, 41]) },
  tp7: { label: 'TP7 · diode dans le sens passant', cards: ring([1, 23, 10, 4]) },
  tp7_rev: { label: 'TP7 · diode retournée', cards: ring([1, 23, 10, 4], { 2: 0 }) },
  mat: { label: 'Le tapis', cards: matMarkers(33, 20.7) },
  'mat-small': { label: 'Petit tapis (A4)', cards: matMarkers(20, 13) },
  'mat-big': { label: 'Grand tapis (bureau)', cards: matMarkers(60, 40) },
  mat_big: { label: 'Un grand tapis', cards: matMarkers(60, 40) },
  empty: { label: 'Table vide', cards: [] },
};
/** The mat's four corner codes (the user's: 24 top-left, 11 top-right, 6 bottom-right, 2 bottom-left) around the middle of the desk. */
function matMarkers(spanX: number, spanY: number): DemoCard[] {
  const cx = 21, cz = 14.85;
  return [[24, -1, -1], [11, 1, -1], [6, 1, 1], [2, -1, 1]].map(([markerId, sx, sy]) => ({ markerId, x: cx + (sx * spanX) / 2, z: cz + (sy * spanY) / 2, angle: 0, size: 7.5 }));
}

/** Four cards in the TP1 square: top, right, bottom, left, turned 0/90/180/270 degrees (override an angle by position). */
function ring(ids: number[], angles: Record<number, number> = {}): DemoCard[] {
  const spots = [[15, 8, 0], [19.5, 10.25, 90], [17.25, 14.75, 180], [12.75, 12.5, 270]];
  return ids.map((markerId, i) => deg({ markerId, x: spots[i][0], z: spots[i][1], angle: angles[i] ?? spots[i][2] }));
}
function deg(c: DemoCard): DemoCard { return { ...c, angle: (c.angle * Math.PI) / 180 }; }

const PAPER = { w: 42, h: 29.7 }; // an A3 sheet of white paper to put the cards on
const DEFAULT_HFOV = 66;

export interface CameraOpts {
  tilt: number;                 // degrees from straight down
  dist: number;                 // cm from the mat centre
  motion: 'still' | 'sway' | 'orbit' | 'shake';
  blur: number;                 // motion blur sub-frames (0 = none)
  /** a hand over the mat (test only): 0 none, 1 it parks over one corner code after another, 2 its forearm covers two codes at once */
  hand?: 0 | 1 | 2;
}
export const defaultCamera = (): CameraOpts => ({ tilt: 37, dist: 41, motion: 'sway', blur: 0 });

export class DemoTable implements FrameSource {
  kind = 'demo' as const;
  /** true field of view of the synthetic camera (test only: ?camfov=) */
  hfov = DEFAULT_HFOV;
  element: HTMLCanvasElement;
  cam: CameraOpts = defaultCamera();
  private gl: HTMLCanvasElement;
  private t0 = performance.now();
  /** virtual time: the camera advances by 1/fps per captured frame instead of by the wall clock (reproducible tests) */
  virtual: { fps: number; stride: number; ms: number } | null = null;
  /** what the camera looks at: the middle of the cards, so a small cluster stays in a narrow portrait frame */
  center: [number, number] = [21, 14.85];
  clock = () => (this.virtual ? this.virtual.ms : performance.now());
  /** a believable desk (wood, paper, props, soft shadows, sensor grain) instead of the flat white test mat */
  realistic = false;
  /** soft far end of the desk (a phone's shallow focus); off for the workbench, whose whole mat must stay sharp */
  dof = true;
  /** the notebook, mug, pencil... (off for the workbench: nothing may hide the mat's corner codes) */
  props = true;
  private frameNo = 0;
  cards = new Map<number, DemoCard>();
  selected: number | null = null;
  onChange: (() => void) | null = null;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private meshes = new Map<number, THREE.Mesh>();
  private textures = new Map<number, THREE.Texture>();
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private raf = 0;
  private dragging: { id: number; dx: number; dz: number } | null = null;
  /** the synthetic hand (built on first use) and the corner points it visits */
  private handMesh: THREE.Group | null = null;
  handStops: [number, number][] = [];

  private W = 1280;
  private H = 720;

  constructor() {
    // follow the screen: a phone held upright gets a portrait camera, like a real one
    const portrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.1;
    if (portrait) { this.W = 720; this.H = 1280; }
    const { W, H } = this;
    this.element = document.createElement('canvas');   // what the "camera" outputs (blur is accumulated here)
    this.element.width = W; this.element.height = H;
    this.gl = document.createElement('canvas');
    this.gl.width = W; this.gl.height = H;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.gl, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setSize(W, H, false);
    this.scene.background = new THREE.Color('#cfd3da');
    const f = (Math.max(W, H) / 2) / Math.tan((this.hfov * Math.PI) / 360);
    this.camera = new THREE.PerspectiveCamera((2 * Math.atan(H / (2 * f)) * 180) / Math.PI, W / H, 1, 400);
    this.scene.add(new THREE.AmbientLight('#ffffff', 2.2));
  }

  /** change the synthetic lens (test only) */
  setHfov(deg: number) { this.hfov = deg; const f = (Math.max(this.W, this.H) / 2) / Math.tan((deg * Math.PI) / 360); this.camera.fov = (2 * Math.atan(this.H / (2 * f)) * 180) / Math.PI; this.camera.updateProjectionMatrix(); }

  size() { return { w: this.W, h: this.H }; }

  private cv: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any

  async init() {
    this.cv = await loadCv();
    if (this.realistic) {
      this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 0.92;
      buildDesk(this.scene, PAPER, this.props);
      // image-based light: gives ceramics, metal and varnish real reflections
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.4; pm.dispose();
      this.scene.children.filter((o) => o instanceof THREE.AmbientLight).forEach((o) => this.scene.remove(o));
    } else {
      const paper = new THREE.Mesh(new THREE.PlaneGeometry(PAPER.w, PAPER.h), new THREE.MeshBasicMaterial({ color: '#f7f7f5' }));
      paper.rotation.x = -Math.PI / 2;
      paper.position.set(PAPER.w / 2, 0, PAPER.h / 2);
      this.scene.add(paper);
    }
    this.loop();
  }

  private textureFor(markerId: number): THREE.CanvasTexture {
    let tex = this.textures.get(markerId) as THREE.CanvasTexture | undefined;
    if (!tex) {
      tex = new THREE.CanvasTexture(cardCanvas(this.cv, markerId));
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      this.textures.set(markerId, tex);
    }
    return tex;
  }

  async add(card: DemoCard) {
    if ((!CARD_BY_MARKER.has(card.markerId) && !card.size) || this.cards.has(card.markerId)) return;
    this.cards.set(card.markerId, { ...card });
    const tex = this.textureFor(card.markerId);
    // a white card slightly bigger than the printed square, like the cut-out token
    const group = new THREE.Mesh(new THREE.PlaneGeometry((card.size ?? CARD_CM) + 0.3, (card.size ?? CARD_CM) + 0.3), this.realistic ? new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.85, side: THREE.DoubleSide }) : new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    // markers stay unlit (the detector needs their contrast) even on the realistic desk
    const face = new THREE.Mesh(new THREE.PlaneGeometry(card.size ?? CARD_CM, card.size ?? CARD_CM), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    if (this.realistic && !card.size) { // card stock has thickness: it throws a real shadow and has an edge
      const slab = new THREE.Mesh(new THREE.BoxGeometry(CARD_CM + 0.3, CARD_CM + 0.3, 0.14), new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.9 }));
      slab.position.z = -0.071; slab.castShadow = true; slab.receiveShadow = true; group.add(slab);
      group.receiveShadow = true; face.receiveShadow = false;
    }
    face.position.z = 0.002;
    group.add(face);
    group.rotation.x = -Math.PI / 2;
    group.position.y = this.realistic ? 0.08 : 0.04;
    this.meshes.set(card.markerId, group);
    this.scene.add(group);
    this.sync(card.markerId);
    this.onChange?.();
  }

  remove(markerId: number) {
    const m = this.meshes.get(markerId);
    if (m) { this.scene.remove(m); this.meshes.delete(markerId); }
    this.cards.delete(markerId);
    if (this.selected === markerId) this.selected = null;
    this.onChange?.();
  }

  async setScene(cards: DemoCard[]) {
    if (cards.length) this.center = [cards.reduce((a, c) => a + c.x, 0) / cards.length, cards.reduce((a, c) => a + c.z, 0) / cards.length];
    for (const id of [...this.cards.keys()]) this.remove(id);
    for (const c of cards) await this.add(c);
  }

  private sync(id: number) {
    const c = this.cards.get(id), m = this.meshes.get(id);
    if (!c || !m) return;
    m.position.x = c.x; m.position.z = c.z;
    // lying flat (x -> +x, texture top -> -z), then spun about the world Y axis so its x axis points at (cos, sin) in (x, z)
    m.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    m.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -c.angle));
  }

  /** Camera pose at time t (seconds) for the chosen motion. Looks at the mat centre from `tilt` degrees off vertical. */
  private poseAt(t: number) {
    const { tilt, dist, motion } = this.cam;
    let yaw = 0, tl = (tilt * Math.PI) / 180, d = dist, sx = 0, sz = 0;
    if (motion === 'sway') { yaw = Math.sin(t * 0.6) * 0.04; sx = Math.sin(t * 0.7) * 0.5; }
    else if (motion === 'orbit') { yaw = Math.sin(t * 0.7) * 0.9; tl += Math.sin(t * 0.5) * 0.25; d += Math.sin(t * 0.4) * 5; }
    else if (motion === 'shake') { yaw = Math.sin(t * 7) * 0.05; tl += Math.sin(t * 9) * 0.04; sx = Math.sin(t * 11) * 0.5; sz = Math.cos(t * 8) * 0.5; }
    const [cx, cz] = this.center;
    return { pos: [cx + sx + Math.sin(yaw) * Math.sin(tl) * d, Math.cos(tl) * d, cz + sz + Math.cos(yaw) * Math.sin(tl) * d] as const, look: [cx, 0, cz] as const };
  }

  beforeCapture = () => {
    if (!this.virtual) return;
    this.virtual.ms += (1000 / this.virtual.fps) * this.virtual.stride;
    this.drawFrame(this.virtual.ms / 1000);
  };

  private loop = () => {
    if (!this.virtual) this.drawFrame((performance.now() - this.t0) / 1000);
    this.raf = requestAnimationFrame(this.loop);
  };

  /** A hand-sized occluder, 8-12 cm above the table: palm, four fingers and a forearm, in a skin tone, casting no light. */
  private buildHand() {
    const skin = new THREE.MeshStandardMaterial({ color: '#c99a7b', roughness: 0.7 });
    const g = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.5, 9), skin); g.add(palm);
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.85, 6, 4, 8), skin); f.rotation.x = Math.PI / 2; f.position.set(-3.2 + i * 2.15, -0.4, -7.6); g.add(f); }
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(3.4, 22, 4, 10), skin); arm.rotation.x = Math.PI / 2; arm.position.set(0, 0.8, 16); g.add(arm);
    this.scene.add(g);
    this.handMesh = g;
  }

  /** where the hand is at time t: it travels between its stops and rests ~1.2 s over each (so a code stays hidden that long) */
  private placeHand(t: number) {
    const mode = this.cam.hand ?? 0;
    if (!mode || !this.handStops.length) { if (this.handMesh) this.handMesh.visible = false; return; }
    if (!this.handMesh) this.buildHand();
    const h = this.handMesh!;
    h.visible = true;
    const per = 2, n = this.handStops.length, k = Math.floor(t / per), u = Math.min(1, ((t / per) % 1) / 0.4);
    const e = u * u * (3 - 2 * u);
    const a = this.handStops[k % n], b = this.handStops[(k + 1) % n];
    const x = a[0] + (b[0] - a[0]) * e, z = a[1] + (b[1] - a[1]) * e;
    // mode 2: the hand comes in flat from the side, so the forearm lies across the second code of the same edge
    h.rotation.y = mode === 2 ? Math.PI / 2 : 0;
    h.position.set(x, 9 + Math.sin(t * 3) * 1.2, z);
  }

  private drawFrame(t: number) {
    const g = this.element.getContext('2d')!;
    const subs = Math.max(1, this.cam.blur);
    const shutter = 1 / 20; // exposure window the blur is integrated over (a phone in dim light)
    for (let i = 0; i < subs; i++) {
      const ti = subs === 1 ? t : t - shutter * (i / (subs - 1));
      const p = this.poseAt(ti);
      this.placeHand(ti);
      this.camera.position.set(...p.pos);
      this.camera.lookAt(...p.look);
      this.renderer.render(this.scene, this.camera);
      g.globalAlpha = 1 / (i + 1);
      g.drawImage(this.gl, 0, 0);
    }
    g.globalAlpha = 1;
    if (this.realistic) sensorPass(g, this.W, this.H, this.frameNo++, this.dof);
  }

  /** Pointer in the frame's own pixel space (0..1 across the displayed frame). */
  private hit(nx: number, ny: number): THREE.Vector3 | null {
    this.raycaster.setFromCamera(new THREE.Vector2(nx * 2 - 1, -(ny * 2 - 1)), this.camera);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.plane, p);
  }

  /** Where a card's centre really is in the frame right now (ground truth for tests), in frame fractions. */
  truth(markerId: number): [number, number] | null {
    const c = this.cards.get(markerId);
    if (!c) return null;
    const v = new THREE.Vector3(c.x, 0.04, c.z).project(this.camera);
    return [v.x * 0.5 + 0.5, -v.y * 0.5 + 0.5];
  }

  pointerDown(nx: number, ny: number) {
    const p = this.hit(nx, ny);
    if (!p) return;
    let best: number | null = null, bd = 3.2;
    for (const c of this.cards.values()) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c.markerId; } }
    this.selected = best;
    this.dragging = best === null ? null : { id: best, dx: this.cards.get(best)!.x - p.x, dz: this.cards.get(best)!.z - p.z };
    this.onChange?.();
  }

  pointerMove(nx: number, ny: number) {
    if (!this.dragging) return;
    const p = this.hit(nx, ny);
    const c = this.cards.get(this.dragging.id);
    if (!p || !c) return;
    c.x = Math.min(PAPER.w - 3, Math.max(3, p.x + this.dragging.dx));
    c.z = Math.min(PAPER.h - 3, Math.max(3, p.z + this.dragging.dz));
    this.sync(c.markerId);
  }

  pointerUp() { this.dragging = null; }

  rotateSelected(deltaDeg: number) {
    const c = this.selected !== null ? this.cards.get(this.selected) : null;
    if (!c) return;
    c.angle += (deltaDeg * Math.PI) / 180;
    this.sync(c.markerId);
  }

  removeSelected() { if (this.selected !== null) this.remove(this.selected); }

  stop() {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}
