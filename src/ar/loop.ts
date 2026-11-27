/**
 * Live loop: camera frame -> vision worker (detect + optical flow + per-card pose) -> card poses -> terminal links ->
 * circuit -> simulation worker. Frames are captured as fast as the vision worker can take them; rendering is separate
 * and runs at display rate from the latest poses.
 */
import { CARD_BY_MARKER } from './cards';
import { buildCircuit, circuitSignature, computeLinks, terminalPoints, type CardPose } from './circuit';
import { clock, live, pushCircuit, useAr } from './arStore';
import type { FrameSource } from './source';
import { VISION } from '../vision/config';
import { VisionClient } from '../vision/client';
import { rodrigues } from '../vision/core';
import { feedMat } from '../bench/bench';
import { matVisionOpts } from '../bench/mat';

const mulT = (A: number[], B: number[]) => { // A * B^T (3x3, row-major)
  const o = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += A[i * 3 + k] * B[j * 3 + k];
  return o;
};
/** rotation matrix -> axis * angle */
function logRot(R: number[]): [number, number, number] {
  const c = Math.min(1, Math.max(-1, (R[0] + R[4] + R[8] - 1) / 2)), th = Math.acos(c);
  if (th < 1e-6) return [0, 0, 0];
  const k = th / (2 * Math.sin(th));
  return [(R[7] - R[5]) * k, (R[2] - R[6]) * k, (R[3] - R[1]) * k];
}

const CAPTURE_WIDTH = 1280;

/** Average brightness and colour of the picture (sparse sample), smoothed: drives the virtual lights. */
function sampleLight(img: ImageData) {
  const d = img.data, step = 4 * 61; // a prime stride walks the whole frame
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += step) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  if (!n) return;
  r /= n * 255; g /= n * 255; b /= n * 255;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b, m = Math.max(r, g, b, 1e-3);
  const L = live.light, k = 0.08;
  L.luma += (luma - L.luma) * k;
  // colour cast, kept gentle: a fifth of the way from neutral toward the scene's balance
  const tint = [r / m, g / m, b / m];
  for (let i = 0; i < 3; i++) L.tint[i] += (1 + (tint[i] - 1) * 0.5 - L.tint[i]) * k;
}

export function startLoop(source: FrameSource, opts: { detectWidth?: number; hfov?: number; auto?: boolean; /** workbench mode: track the mat instead of cards */ bench?: boolean } = {}) {
  const client = new VisionClient({ dictionary: VISION.dictionary, markerCm: VISION.markerCm, detectWidth: opts.detectWidth ?? 960, hfovDeg: opts.hfov ?? 66, autoFocal: opts.auto ?? true, ...(opts.bench ? matVisionOpts() : {}) });
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  let raf = 0, alive = true, prevLinks = new Set<string>(), lastSig = '';
  const linkMiss = new Map<string, number>(); // consecutive results a link was out of range: it only breaks after a few
  let count = 0, since = performance.now();
  const prev = new Map<number, CardPose>();
  const sent = new Map<number, number>(); // frame id -> capture time on the source's clock (ms)
  clock.now = source.clock ? () => source.clock!() : () => performance.now();

  const clear = () => {
    live.cards = []; live.terminals = []; live.terminalByKey = new Map(); live.links = [];
    pushCircuit(buildCircuit([], [], 0));
  };
  clear();
  useAr.getState().set({ status: 'running', engineReady: false, cardIds: [], links: [], tracked: 0 });
  client.onReady = () => useAr.getState().set({ engineReady: true });

  client.onResult = (r) => {
    const frameAt = sent.get(r.frameId) ?? clock.now(); // when the frame was CAPTURED: that is the time of the measurement
    sent.delete(r.frameId);
    for (const k of sent.keys()) if (k < r.frameId - 8) sent.delete(k);
    const now = performance.now();
    if (opts.bench) { // the workbench: only the mat is tracked here; virtual cards are placed by the user (src/bench)
      live.frame = { w: canvas.width, h: canvas.height, f: r.focal };
      feedMat(r.mat, frameAt);
      live.at = now;
      const st = useAr.getState(), patch: Partial<ReturnType<typeof useAr.getState>> = {};
      if (r.calib.hfov !== st.calib.hfov || r.calib.settled !== st.calib.settled || Math.abs(r.calib.samples - st.calib.samples) >= 8) patch.calib = r.calib;
      const lat = Math.round(r.busyMs); if (Math.abs(lat - st.latencyMs) > 3) patch.latencyMs = lat;
      count++; if (now - since > 1000) { patch.fps = Math.round((count * 1000) / (now - since)); count = 0; since = now; }
      if (Object.keys(patch).length) useAr.setState(patch);
      return;
    }
    const cards: CardPose[] = r.tracks.filter((t) => CARD_BY_MARKER.has(t.id)).map((t) => {
      const c: CardPose = { markerId: t.id, R: t.R, t: t.t, visible: t.detectedAgo <= 6, at: frameAt, vT: [0, 0, 0], vW: [0, 0, 0] };
      const p = prev.get(t.id);
      if (p?.at && frameAt - p.at > 5 && frameAt - p.at < 400) {
        const dt = (frameAt - p.at) / 1000, k = 0.6; // smooth the velocity a little: it is differentiated from noisy poses
        const w = logRot(mulT(t.R, p.R));
        c.vT = [0, 1, 2].map((i) => (p.vT?.[i] ?? 0) * (1 - k) + ((t.t[i] - p.t[i]) / dt) * k) as [number, number, number];
        c.vW = [0, 1, 2].map((i) => (p.vW?.[i] ?? 0) * (1 - k) + (w[i] / dt) * k) as [number, number, number];
      }
      return c;
    });
    prev.clear(); for (const c of cards) prev.set(c.markerId, c);
    live.frame = { w: canvas.width, h: canvas.height, f: r.focal };
    if (r.calib.hfov !== useAr.getState().calib.hfov || r.calib.auto !== useAr.getState().calib.auto || r.calib.settled !== useAr.getState().calib.settled || Math.abs(r.calib.samples - useAr.getState().calib.samples) >= 8) useAr.setState({ calib: r.calib });
    live.cards = cards;
    live.at = now;
    live.stats = { detected: r.tracks.filter((t) => t.detectedAgo === 0).length, tracked: r.tracks.length, detectMs: r.stats.detectMs, flowMs: r.stats.flowMs, poseMs: r.stats.poseMs, frameId: r.frameId, perFrame: r.tracks.map((t) => ({ id: t.id, ago: t.detectedAgo, flow: t.fromFlow, err: Math.round(t.reprojPx * 10) / 10 })) };
    const terminals = terminalPoints(cards);
    // a link that just went out of range is held for a few results (blur or a tilted view wobbles the pose) unless its card is gone
    const held = new Set([...linkMiss].filter(([, n]) => n <= 5).map(([id]) => id));
    const links = computeLinks(terminals, prevLinks, held);
    const have = new Set(links.map((l) => l.id));
    for (const id of prevLinks) {
      if (have.has(id)) { linkMiss.delete(id); continue; }
      linkMiss.set(id, (linkMiss.get(id) ?? 0) + 1);
    }
    for (const id of [...linkMiss.keys()]) if (have.has(id) || (linkMiss.get(id) ?? 0) > 5) linkMiss.delete(id);
    if (links.some((l) => !prevLinks.has(l.id))) navigator.vibrate?.(18);
    prevLinks = new Set(links.map((l) => l.id));
    live.terminals = terminals; live.terminalByKey = new Map(terminals.map((t) => [t.key, t])); live.links = links;

    const spec = buildCircuit(cards, links);
    const sig = circuitSignature(spec);
    const ids = cards.map((c) => c.markerId);
    const s = useAr.getState();
    const patch: Partial<ReturnType<typeof useAr.getState>> = {};
    if (sig !== lastSig) { lastSig = sig; pushCircuit(spec); patch.links = links; }
    if (ids.join() !== s.cardIds.join()) patch.cardIds = ids;
    if (s.tracked !== cards.length) patch.tracked = cards.length;
    const lat = Math.round(r.busyMs);
    if (Math.abs(lat - s.latencyMs) > 3) patch.latencyMs = lat;
    count++;
    if (now - since > 1000) { patch.fps = Math.round((count * 1000) / (now - since)); count = 0; since = now; }
    if (Object.keys(patch).length) useAr.setState(patch);
  };

  const tick = (now: number) => {
    if (!alive) return;
    raf = requestAnimationFrame(tick);
    if (!client.canSubmit()) return;
    const { w, h } = source.size();
    if (!w || !h) return;
    const cw = Math.min(CAPTURE_WIDTH, w), ch = Math.round((cw * h) / w);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    source.beforeCapture?.();
    const tCap = clock.now();
    ctx.drawImage(source.element, 0, 0, cw, ch);
    const img = ctx.getImageData(0, 0, cw, ch);
    sampleLight(img);
    const id = client.submit(img, tCap / 1000);
    if (id) sent.set(id, tCap);
  };
  raf = requestAnimationFrame(tick);

  return {
    stop() { alive = false; clock.now = () => performance.now(); cancelAnimationFrame(raf); client.dispose(); clear(); useAr.getState().set({ status: 'idle', cardIds: [], links: [], tracked: 0 }); },
    setFov(deg: number) { client.setFov(deg); },
    setAuto(on: boolean) { client.setAuto(on); },
  };
}
