/**
 * A believable desk for the demo camera: oak boards, a sheet of paper, a notebook, a pencil, a mug, a ruler,
 * soft window light with real shadows, and a post pass that adds what a phone sensor adds (grain, vignette, a warm cast).
 * Only used for the demo camera; the cards on it are the real printed card textures.
 */
import * as THREE from 'three';

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** Oak boards: planks with their own tone, long grain lines, dark seams, a few knots. */
export function woodTexture(): THREE.CanvasTexture {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!, r = rng(7);
  const plankH = 170;
  for (let y = 0, i = 0; y < S; y += plankH, i++) {
    const tone = 0.9 + r() * 0.2;
    const base = g.createLinearGradient(0, y, 0, y + plankH);
    base.addColorStop(0, `rgb(${Math.round(176 * tone)},${Math.round(130 * tone)},${Math.round(84 * tone)})`);
    base.addColorStop(1, `rgb(${Math.round(160 * tone)},${Math.round(116 * tone)},${Math.round(74 * tone)})`);
    g.fillStyle = base; g.fillRect(0, y, S, plankH);
    for (let k = 0; k < 90; k++) { // grain
      const gy = y + r() * plankH, len = 160 + r() * 520, x0 = r() * S;
      g.strokeStyle = r() > 0.5 ? `rgba(70,40,15,${0.05 + r() * 0.1})` : `rgba(255,225,180,${0.04 + r() * 0.07})`;
      g.lineWidth = 0.6 + r() * 1.8; g.beginPath(); g.moveTo(x0, gy);
      for (let t = 0; t <= len; t += 40) g.lineTo(x0 + t, gy + Math.sin((x0 + t) * 0.012 + k) * (1.5 + r() * 1.5));
      g.stroke();
    }
    if (r() > 0.45) { // a knot
      const kx = r() * S, ky = y + plankH * (0.3 + r() * 0.4);
      for (let q = 5; q > 0; q--) { g.strokeStyle = `rgba(80,45,18,${0.12 + q * 0.04})`; g.lineWidth = 2; g.beginPath(); g.ellipse(kx, ky, q * 9, q * 4.5, 0, 0, Math.PI * 2); g.stroke(); }
    }
    g.fillStyle = 'rgba(45,25,10,0.65)'; g.fillRect(0, y, S, 2.5); // seam
    g.fillStyle = 'rgba(255,235,200,0.18)'; g.fillRect(0, y + 2.5, S, 1.5);
    const sx = r() * S; g.fillStyle = 'rgba(45,25,10,0.55)'; g.fillRect(sx, y, 2, plankH); // end joint
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function paperTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 360;
  const g = c.getContext('2d')!, r = rng(11);
  g.fillStyle = '#f6f3ec'; g.fillRect(0, 0, 512, 360);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '120,100,70' : '255,255,255'},${r() * 0.05})`; g.fillRect(r() * 512, r() * 360, 1 + r() * 2, 1 + r() * 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function rulerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e8d7a8'; g.fillRect(0, 0, 1024, 64);
  g.fillStyle = '#4a3a1c'; g.font = 'bold 15px sans-serif';
  for (let i = 0; i <= 60; i++) { const x = 12 + i * 16.4; const h = i % 10 === 0 ? 26 : i % 5 === 0 ? 18 : 11; g.fillRect(x, 0, 1.6, h); if (i % 10 === 0 && i) g.fillText(String(i / 10), x - 5, 44); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const std = (color: string | number, rough = 0.6, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const shadowed = <T extends THREE.Object3D>(o: T): T => { o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

function mug(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.2, 8.6, 40, 1, true), new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.25, side: THREE.DoubleSide }));
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), std('#f3efe6', 0.25)); bottom.rotation.x = -Math.PI / 2; bottom.position.y = -4.3;
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(3.45, 40), std('#3a2212', 0.2)); coffee.rotation.x = -Math.PI / 2; coffee.position.y = 3.2;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.55, 12, 28, Math.PI), std('#f3efe6', 0.25)); handle.position.set(3.5, 0, 0); handle.rotation.z = -Math.PI / 2;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(3.63, 3.37, 1.6, 40, 1, true), new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.4, side: THREE.DoubleSide })); band.position.y = 0.6;
  g.add(body, bottom, coffee, handle, band); g.position.y = 4.3; return shadowed(g);
}
function pencil(): THREE.Group {
  // a hexagonal pencil lying along +x, point toward +x. (cone and cylinder axes are +y: both are turned about z by -90 degrees)
  const g = new THREE.Group();
  const R = 0.42, L = 15, tip = 1.9;
  const paint = std('#e8b923', 0.42);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 6), paint); body.rotation.z = -Math.PI / 2;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.01, R * 1.01, 1.2, 6), std('#1c2541', 0.45)); stripe.rotation.z = -Math.PI / 2; stripe.position.x = L / 2 - 3.2;
  const wood = new THREE.Mesh(new THREE.ConeGeometry(R * 0.97, tip, 6), std('#e9cba0', 0.85)); wood.rotation.z = -Math.PI / 2; wood.position.x = L / 2 + tip / 2 - 0.02;
  const lead = new THREE.Mesh(new THREE.ConeGeometry(R * 0.3, 0.7, 12), std('#2b2b2e', 0.35)); lead.rotation.z = -Math.PI / 2; lead.position.x = L / 2 + tip + 0.3;
  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.04, R * 1.04, 1.3, 16), std('#b9bdc4', 0.28, 0.9)); ferrule.rotation.z = -Math.PI / 2; ferrule.position.x = -L / 2 - 0.6;
  const eraser = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.95, R * 0.95, 1.0, 16), std('#e0614f', 0.85)); eraser.rotation.z = -Math.PI / 2; eraser.position.x = -L / 2 - 1.75;
  g.add(body, stripe, wood, lead, ferrule, eraser); g.position.y = R * 0.87; g.rotation.x = 0.0; return shadowed(g);
}

function breadboardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 660; c.height = 220;
  const g = c.getContext('2d')!;
  g.fillStyle = '#efeadc'; g.fillRect(0, 0, 660, 220);
  g.fillStyle = '#d9d3c0'; g.fillRect(0, 100, 660, 20); // centre channel
  for (const [y, col] of [[10, '#d9462f'], [24, '#2a5db0'], [186, '#d9462f'], [200, '#2a5db0']] as const) { g.fillStyle = col; g.fillRect(14, y, 632, 2); }
  g.fillStyle = '#3b3a36';
  for (let x = 20; x < 640; x += 12) { for (const y of [38, 50, 62, 74, 86, 128, 140, 152, 164, 176]) g.fillRect(x, y, 5, 5); if (x % 60 < 12) for (const y of [14, 28, 190, 204]) g.fillRect(x, y - 2, 5, 5); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function breadboard(): THREE.Mesh {
  const mats = [std('#e6e0d0', 0.6), std('#e6e0d0', 0.6), new THREE.MeshStandardMaterial({ map: breadboardTexture(), roughness: 0.55 }), std('#bdb7a6', 0.7), std('#e6e0d0', 0.6), std('#e6e0d0', 0.6)];
  const m = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.9, 5.5), mats); m.position.y = 0.45; return shadowed(m);
}
function looseResistor(): THREE.Group {
  const g = new THREE.Group();
  const lead = std('#aeb4bb', 0.3, 0.9);
  const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 5.2, 8), lead); wire.rotation.z = Math.PI / 2;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 2.2, 20), std('#d9b57e', 0.55)); body.rotation.z = Math.PI / 2;
  g.add(wire, body);
  [[-0.65, '#7a3f17'], [-0.25, '#15141a'], [0.15, '#c8442f'], [0.7, '#d6a21e']].forEach(([x, c]) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.375, 0.2, 20), std(c as string, 0.5)); b.rotation.z = Math.PI / 2; b.position.x = x as number; g.add(b); });
  g.position.y = 0.37; return shadowed(g);
}
function looseLed(): THREE.Group {
  const g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.28 * 2, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#d8402b', roughness: 0.15, transmission: 0, clearcoat: 1 }));
  const bodyC = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.9, 24), new THREE.MeshPhysicalMaterial({ color: '#d8402b', roughness: 0.2, clearcoat: 1 })); bodyC.position.y = -0.45;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.14, 24), std('#b83423', 0.4)); rim.position.y = -0.95;
  const lead = std('#aeb4bb', 0.3, 0.9);
  const l1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 8), lead); l1.position.set(-0.25, -2.7, 0);
  const l2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.0, 8), lead); l2.position.set(0.25, -2.5, 0);
  g.add(dome, bodyC, rim, l1, l2); g.rotation.z = Math.PI / 2 + 0.2; g.position.y = 0.72; return shadowed(g);
}
function jumper(): THREE.Mesh {
  const pts = [[0, 0.12, 0], [3, 0.12, 1.2], [6, 0.12, -0.8], [9.5, 0.12, 0.6], [12, 0.12, 2.4]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.14, 8), std('#e5604d', 0.45)); return shadowed(m);
}
function notebook(): THREE.Group {
  const g = new THREE.Group();
  const cover = new THREE.Mesh(new THREE.BoxGeometry(15, 0.5, 21), std('#1c2541', 0.7));
  const pages = new THREE.Mesh(new THREE.BoxGeometry(14.3, 1.1, 20.4), std('#f4efe2', 0.9)); pages.position.set(0.3, 0.7, 0);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.9, 21.1), std('#d97706', 0.6)); band.position.set(5.6, 0.9, 0);
  g.add(cover, pages, band); g.position.y = 0.25; return shadowed(g);
}
function ruler(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(30, 0.18, 3.2), [std('#e8d7a8'), std('#e8d7a8'), new THREE.MeshStandardMaterial({ map: rulerTexture(), roughness: 0.5 }), std('#e8d7a8'), std('#e8d7a8'), std('#e8d7a8')]);
  m.position.y = 0.09; return shadowed(m);
}

/** Everything but the cards. `paper` is the A3 sheet's size in cm (its corner is the origin). */
export function buildDesk(scene: THREE.Scene, paper: { w: number; h: number }, props = true) {
  const tex = woodTexture(); tex.repeat.set(6, 6);
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.8, roughness: 0.5 }));
  desk.rotation.x = -Math.PI / 2; desk.position.set(paper.w / 2, -0.02, paper.h / 2); desk.receiveShadow = true; scene.add(desk);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(paper.w, paper.h), new THREE.MeshStandardMaterial({ map: paperTexture(), roughness: 0.92, emissive: '#ffffff', emissiveIntensity: 0.035 }));
  sheet.rotation.x = -Math.PI / 2; sheet.position.set(paper.w / 2, 0.01, paper.h / 2); sheet.receiveShadow = true; scene.add(sheet);
  const propList: [THREE.Object3D, number, number, number][] = [
    [notebook(), 36, 17, 0.22], [mug(), 3, -9, 0], [pencil(), 13, 21.6, 0.16], [ruler(), 21, paper.h + 7, -0.04],
    [breadboard(), 30, 2.6, 0.06], [looseResistor(), 27, 19.2, 0.5], [looseResistor(), 24.6, 22.4, -0.35], [looseLed(), 6, 18.6, 0.3], [jumper(), 28, 9.5, 0.4],
  ];
  for (const [o, x, z, rot] of (props ? propList : [])) { o.position.x = x; o.position.z = z; o.rotation.y = rot; scene.add(o); }

  // light: a window on the left throwing soft shadows, a warm desk lamp, and a cool sky fill
  scene.add(new THREE.HemisphereLight('#dfe9ff', '#8a6a48', 1.05));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(-30, 70, 50); sun.target.position.set(paper.w / 2, 0, paper.h / 2);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 40, bottom: -40, near: 10, far: 200 });
  scene.add(sun, sun.target);
  const lamp = new THREE.PointLight('#ffb870', 1500, 160, 2); lamp.position.set(paper.w + 18, 38, 6); scene.add(lamp);
  scene.background = new THREE.Color('#3a2a1c');
}

let noiseCanvas: HTMLCanvasElement | null = null;
/** What a phone sensor and lens add on top of a clean render: vignette, a warm cast, grain that changes every frame. */
let dofCanvas: HTMLCanvasElement | null = null;
/** A phone's shallow depth of field: the far end of the desk (top of the picture) and the very near edge go soft. */
function depthOfField(g: CanvasRenderingContext2D, W: number, H: number) {
  if (!('filter' in g)) return; // not supported everywhere (Safari): skip rather than fake it
  if (!dofCanvas || dofCanvas.width !== W || dofCanvas.height !== H) { dofCanvas = document.createElement('canvas'); dofCanvas.width = W; dofCanvas.height = H; }
  const t = dofCanvas.getContext('2d')!;
  t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, W, H);
  t.filter = `blur(${Math.max(2, W / 150)}px)`; t.drawImage(g.canvas, 0, 0); t.filter = 'none';
  const m = t.createLinearGradient(0, 0, 0, H);
  m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.24, 'rgba(0,0,0,0.85)'); m.addColorStop(0.4, 'rgba(0,0,0,0)'); m.addColorStop(0.9, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,0.6)');
  t.globalCompositeOperation = 'destination-in'; t.fillStyle = m; t.fillRect(0, 0, W, H);
  g.drawImage(dofCanvas, 0, 0);
}

export function sensorPass(g: CanvasRenderingContext2D, W: number, H: number, frame: number, dof = true) {
  if (dof) depthOfField(g, W, H);
  g.save();
  const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.38)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'rgba(255,196,120,0.10)'; g.fillRect(0, 0, W, H);
  if (!noiseCanvas) {
    noiseCanvas = document.createElement('canvas'); noiseCanvas.width = noiseCanvas.height = 256;
    const n = noiseCanvas.getContext('2d')!, d = n.createImageData(256, 256), r = rng(3);
    for (let i = 0; i < d.data.length; i += 4) { const x = 110 + r() * 36; d.data[i] = d.data[i + 1] = d.data[i + 2] = x; d.data[i + 3] = 255; }
    n.putImageData(d, 0, 0);
  }
  g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.55;
  const ox = (frame * 37) % 256, oy = (frame * 61) % 256;
  g.translate(-ox, -oy);
  g.fillStyle = g.createPattern(noiseCanvas, 'repeat')!; g.fillRect(0, 0, W + 256, H + 256);
  g.restore();
}
