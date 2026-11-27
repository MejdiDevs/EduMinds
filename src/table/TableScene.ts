/**
 * A table you look at on a screen: the printed EduMinds mat and the code cards, in a 2D plan or a
 * 3D view. Drag cards, rotate, add, remove. Nothing here is part of the AR app: its job is to give
 * a phone camera real markers to look at.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CARD_BY_MARKER, CARD_CM } from '../ar/cards';
import { computeLinks, flatCard, terminalPoints, type Link, type TerminalPoint } from '../ar/circuit';
import { loadCv, type Cv } from '../vision/cv';
import { VisionCore, defaultVisionOpts } from '../vision/core';
import { VISION } from '../vision/config';
import { cardCanvas } from '../vision/markerArt';

const MAT_CM = { w: 42, h: 29.7 }; // an A3 sheet of paper

export interface TableCard { markerId: number; x: number; z: number; angle: number } // cm on the mat, radians
export type TableView = '2d' | '3d';

const STORE_KEY = 'eduminds-table-v1';
// Fine alignment only: a straight edge-to-edge chain lands exactly. A 90-degree corner of a pinwheel keeps its
// terminals 2.25 cm apart on purpose, so it is left to the 3 cm link range instead.
const SNAP_CM = 1.3;

export class TableScene {
  cards = new Map<number, TableCard>();
  selected: number | null = null;
  view: TableView = '2d';
  snap = true;
  showPorts = false;
  showLinks = false;
  onChange: (() => void) | null = null;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private persp = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
  private controls: OrbitControls;
  private meshes = new Map<number, THREE.Group>();
  private overlay = new THREE.Group();
  private textures = new Map<number, THREE.CanvasTexture>();
  private thumbs = new Map<number, string>();
  private cv: Cv | null = null;
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private drag: { id: number; dx: number; dz: number } | null = null;
  private raf = 0;
  private ro: ResizeObserver;
  private disposeFns: (() => void)[] = [];

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color('#efe3cf');
    this.scene.add(new THREE.AmbientLight('#ffffff', 2.4), this.overlay);
    this.persp.position.set(21, 36, 14.85 + 30);
    this.controls = new OrbitControls(this.persp, this.renderer.domElement);
    this.controls.target.set(21, 0, 14.85);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = 1.45;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 120;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.bindPointer();
    this.resize();
  }

  get camera(): THREE.Camera { return this.view === '2d' ? this.ortho : this.persp; }

  async init() {
    this.cv = await loadCv();
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(MAT_CM.w, MAT_CM.h), new THREE.MeshBasicMaterial({ color: '#f7f7f5' }));
    paper.rotation.x = -Math.PI / 2;
    paper.position.set(MAT_CM.w / 2, 0, MAT_CM.h / 2);
    this.scene.add(paper);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(MAT_CM.w + 1.2, MAT_CM.h + 1.2), new THREE.MeshBasicMaterial({ color: '#0a0d16' }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(MAT_CM.w / 2, -0.05, MAT_CM.h / 2);
    this.scene.add(shadow);
    this.loop();
  }

  // ---- cards ---------------------------------------------------------------------------------

  private async textureFor(id: number): Promise<THREE.CanvasTexture> {
    const cached = this.textures.get(id);
    if (cached) return cached;
    const c = cardCanvas(this.cv!, id);
    this.thumbs.set(id, c.toDataURL('image/png'));
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true;
    this.textures.set(id, tex);
    return tex;
  }

  /** Card face as a small PNG for the palette. */
  async thumb(id: number): Promise<string> { await this.textureFor(id); return this.thumbs.get(id)!; }

  private freeSpot(): { x: number; z: number } {
    for (let r = 0; r < 12; r++) {
      for (let c = 0; c < 8; c++) {
        const x = 10.5 + c * 5.4, z = 9 + r * 5.4;
        if (z > MAT_CM.h - 5 || x > MAT_CM.w - 8) continue;
        if (![...this.cards.values()].some((k) => Math.hypot(k.x - x, k.z - z) < 5)) return { x, z };
      }
    }
    return { x: 21, z: 15 };
  }

  async add(card: Partial<TableCard> & { markerId: number }, silent = false) {
    if (!CARD_BY_MARKER.has(card.markerId) || this.cards.has(card.markerId)) return;
    const spot = this.freeSpot();
    const full: TableCard = { markerId: card.markerId, x: card.x ?? spot.x, z: card.z ?? spot.z, angle: card.angle ?? 0 };
    this.cards.set(full.markerId, full);
    const tex = await this.textureFor(full.markerId);
    const g = new THREE.Group();
    const back = new THREE.Mesh(new THREE.PlaneGeometry(CARD_CM + 0.3, CARD_CM + 0.3), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(CARD_CM, CARD_CM), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.z = 0.004;
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(CARD_CM + 0.9, CARD_CM + 0.9), new THREE.MeshBasicMaterial({ color: '#3dd9ff', transparent: true, opacity: 0.9 }));
    ring.position.z = -0.004; ring.name = 'ring'; ring.visible = false;
    g.add(ring, back, face);
    g.position.y = 0.05;
    this.meshes.set(full.markerId, g);
    this.scene.add(g);
    this.sync(full.markerId);
    this.refreshOverlay();
    if (!silent) { this.save(); this.onChange?.(); }
  }

  remove(id: number) {
    const g = this.meshes.get(id);
    if (g) { this.scene.remove(g); this.meshes.delete(id); }
    this.cards.delete(id);
    if (this.selected === id) this.selected = null;
    this.refreshOverlay();
    this.save();
    this.onChange?.();
  }

  async setCards(list: TableCard[]) {
    for (const id of [...this.cards.keys()]) { const g = this.meshes.get(id); if (g) this.scene.remove(g); this.meshes.delete(id); this.cards.delete(id); }
    this.selected = null;
    for (const c of list) await this.add(c, true);
    this.refreshOverlay();
    this.save();
    this.onChange?.();
  }

  private sync(id: number) {
    const c = this.cards.get(id), g = this.meshes.get(id);
    if (!c || !g) return;
    g.position.x = c.x; g.position.z = c.z;
    // flat on the table (x -> +x, texture top -> -z), then spun about the world Y axis
    g.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -c.angle));
    g.getObjectByName('ring')!.visible = this.selected === id;
  }

  private syncAll() { for (const id of this.cards.keys()) this.sync(id); }

  // ---- terminals, links, overlay ----------------------------------------------------------------

  terminals(): TerminalPoint[] {
    return terminalPoints([...this.cards.values()].map((c) => flatCard(c.markerId, c.x, c.z, c.angle)));
  }
  links(): Link[] { return computeLinks(this.terminals()); }

  refreshOverlay() {
    for (const o of [...this.overlay.children]) { this.overlay.remove(o); (o as THREE.Mesh).geometry?.dispose(); }
    if (!this.showPorts && !this.showLinks) return;
    const pts = this.terminals();
    const links = this.showLinks ? this.links() : [];
    const linked = new Set(links.flatMap((l) => [l.a, l.b]));
    if (this.showPorts) {
      for (const t of pts) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.38, 20), new THREE.MeshBasicMaterial({ color: linked.has(t.key) ? '#3ddc97' : '#ff9f1c' }));
        m.rotation.x = -Math.PI / 2; m.position.set(t.p[0], 0.12, t.p[1]);
        this.overlay.add(m);
      }
    }
    const byKey = new Map(pts.map((t) => [t.key, t]));
    for (const l of links) {
      const a = byKey.get(l.a), b = byKey.get(l.b);
      if (!a || !b) continue;
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.p[0], 0.14, a.p[1]), new THREE.Vector3(b.p[0], 0.14, b.p[1])]);
      this.overlay.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#3ddc97' })));
    }
  }

  // ---- view ---------------------------------------------------------------------------------------

  setView(v: TableView) {
    this.view = v;
    this.controls.enabled = v === '3d';
    this.resize();
    this.onChange?.();
  }

  resetCamera() {
    this.persp.position.set(21, 36, 14.85 + 30);
    this.controls.target.set(21, 0, 14.85);
    this.controls.update();
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    const aspect = w / h;
    // 2D plan: fit the whole mat with a small margin, mat top at the top of the screen
    const margin = 1.04;
    const halfH = Math.max((MAT_CM.h / 2) * margin, (MAT_CM.w / 2) * margin / aspect);
    this.ortho.left = -halfH * aspect; this.ortho.right = halfH * aspect; this.ortho.top = halfH; this.ortho.bottom = -halfH;
    this.ortho.position.set(MAT_CM.w / 2, 60, MAT_CM.h / 2);
    this.ortho.up.set(0, 0, -1);
    this.ortho.lookAt(MAT_CM.w / 2, 0, MAT_CM.h / 2);
    this.ortho.updateProjectionMatrix();
    this.persp.aspect = aspect;
    this.persp.updateProjectionMatrix();
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    if (this.view === '3d') this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  // ---- pointer ---------------------------------------------------------------------------------------

  private pick(clientX: number, clientY: number): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1)), this.camera);
    return this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
  }

  private cardAt(p: THREE.Vector3): number | null {
    let best: number | null = null, bd = Infinity;
    for (const c of this.cards.values()) {
      const dx = p.x - c.x, dz = p.z - c.z;
      const cs = Math.cos(c.angle), sn = Math.sin(c.angle);
      const lx = dx * cs + dz * sn, lz = -dx * sn + dz * cs; // card-local
      if (Math.abs(lx) <= CARD_CM / 2 + 0.2 && Math.abs(lz) <= CARD_CM / 2 + 0.2) {
        const d = Math.hypot(dx, dz);
        if (d < bd) { bd = d; best = c.markerId; }
      }
    }
    return best;
  }

  private bindPointer() {
    const el = this.renderer.domElement;
    const down = (e: PointerEvent) => {
      const p = this.pick(e.clientX, e.clientY);
      const id = p ? this.cardAt(p) : null;
      const prev = this.selected;
      this.selected = id;
      if (id !== null && p) {
        const c = this.cards.get(id)!;
        this.drag = { id, dx: c.x - p.x, dz: c.z - p.z };
        this.controls.enabled = false;
        el.setPointerCapture(e.pointerId);
        el.style.cursor = 'grabbing';
      }
      if (prev !== this.selected) { this.syncAll(); this.onChange?.(); }
    };
    const move = (e: PointerEvent) => {
      if (!this.drag) {
        const p = this.pick(e.clientX, e.clientY);
        el.style.cursor = p && this.cardAt(p) !== null ? 'grab' : 'default';
        return;
      }
      const p = this.pick(e.clientX, e.clientY);
      const c = this.cards.get(this.drag.id);
      if (!p || !c) return;
      c.x = Math.min(MAT_CM.w + 4, Math.max(-4, p.x + this.drag.dx));
      c.z = Math.min(MAT_CM.h + 4, Math.max(-4, p.z + this.drag.dz));
      if (this.snap) this.snapCard(c);
      this.sync(c.markerId);
      this.refreshOverlay();
    };
    const up = (e: PointerEvent) => {
      if (!this.drag) return;
      this.drag = null;
      this.controls.enabled = this.view === '3d';
      el.style.cursor = 'grab';
      try { el.releasePointerCapture(e.pointerId); } catch { /* already released */ }
      this.save();
      this.onChange?.();
    };
    const dbl = (e: MouseEvent) => {
      const p = this.pick(e.clientX, e.clientY);
      const id = p ? this.cardAt(p) : null;
      if (id !== null) { this.selected = id; this.rotateSelected(90); }
    };
    const wheel = (e: WheelEvent) => {
      if (this.view === '3d' || this.selected === null) return;
      const p = this.pick(e.clientX, e.clientY);
      if (p && this.cardAt(p) === this.selected) { e.preventDefault(); this.rotateSelected(e.deltaY > 0 ? 15 : -15); }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('dblclick', dbl);
    el.addEventListener('wheel', wheel, { passive: false });
    this.disposeFns.push(() => {
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up); el.removeEventListener('dblclick', dbl); el.removeEventListener('wheel', wheel);
    });
  }

  /** Nudge a dragged card so a terminal that is almost on another card's terminal lands exactly on it. */
  private snapCard(c: TableCard) {
    const others = this.terminals().filter((t) => t.cardId !== c.markerId);
    const mine = this.terminals().filter((t) => t.cardId === c.markerId);
    let best: { dx: number; dz: number; d: number } | null = null;
    for (const a of mine) for (const b of others) {
      const d = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]);
      if (d < SNAP_CM && (!best || d < best.d)) best = { dx: b.p[0] - a.p[0], dz: b.p[1] - a.p[1], d };
    }
    if (best) { c.x += best.dx; c.z += best.dz; }
  }

  rotateSelected(deg: number) {
    const c = this.selected !== null ? this.cards.get(this.selected) : null;
    if (!c) return;
    c.angle += (deg * Math.PI) / 180;
    this.sync(c.markerId);
    this.refreshOverlay();
    this.save();
    this.onChange?.();
  }

  removeSelected() { if (this.selected !== null) this.remove(this.selected); }

  select(id: number | null) { this.selected = id; this.syncAll(); this.onChange?.(); }

  /** Put the selected card's terminal on a neighbour's if one is close (the "Aimanter" button, for touch). */
  snapSelected() {
    const c = this.selected !== null ? this.cards.get(this.selected) : null;
    if (!c) return;
    this.snapCard(c);
    this.sync(c.markerId); this.refreshOverlay(); this.save(); this.onChange?.();
  }

  // ---- detection self-check ------------------------------------------------------------------------

  /** Render what a phone would see (this screen, 1280 px wide) and run the same vision core the AR app uses on it. */
  detect(width = 1280): { found: number[]; expected: number[]; missing: number[]; ms: number } {
    const src = this.renderer.domElement;
    this.renderer.render(this.scene, this.camera);
    const w = Math.min(width, src.width), h = Math.round((w * src.height) / src.width);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(src, 0, 0, w, h);
    const img = g.getImageData(0, 0, w, h);
    const core = new VisionCore(this.cv!, { ...defaultVisionOpts(), dictionary: VISION.dictionary, markerCm: VISION.markerCm });
    const t0 = performance.now();
    const found = core.process({ data: img.data, width: w, height: h }, 0).map((t) => t.id).sort((a, b) => a - b);
    const ms = Math.round(performance.now() - t0);
    core.reset();
    const expected = [...this.cards.keys()].sort((a, b) => a - b);
    return { found, expected, missing: expected.filter((i) => !found.includes(i)), ms };
  }

  // ---- persistence --------------------------------------------------------------------------------

  serialize(): TableCard[] { return [...this.cards.values()].map((c) => ({ ...c })); }
  private save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(this.serialize())); } catch { /* private mode */ } }
  static saved(): TableCard[] | null {
    try { const raw = localStorage.getItem(STORE_KEY); return raw ? (JSON.parse(raw) as TableCard[]) : null; } catch { return null; }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    for (const f of this.disposeFns) f();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
