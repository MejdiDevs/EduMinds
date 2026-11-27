/**
 * The virtual workbench (landscape): show the printed mat, a bench opens on it with every component, and you build with
 * your hands (pinch) or your finger. Same cards, same circuit, same simulation as the physical version.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArScene } from '../ar/ArScene';
import { CardLabels } from '../ar/ArScreen';
import { DEMO_SCENES, DemoTable } from '../ar/demoTable';
import { live, probe, simControl, startArSim, useAr } from '../ar/arStore';
import { startLoop } from '../ar/loop';
import { lockCamera, startCamera, unlockCamera, type FrameSource } from '../ar/source';
import { Icon } from '../design/icons';
import { Button, IconButton } from '../design/ui';
import { CATEGORIES, partsOf, partImage, shortLabel, type Cat } from '../ar/catalog';
import { RotatePrompt } from '../design/Rotate';
import { BrandLogo } from '../design/Logo';
import { usePresence } from '../design/motion';
import { completeLab } from '../app/labProgress';
import { labById, type LabCtx } from '../app/labs';
import { back, type Route } from '../app/router';
import { useApp } from '../app/store';
import { BenchSurface } from './BenchSurface';
import { clampToWork, matPoseNow, matState, relink, relockMat, resetBench, resetMat, restoreBench, syncLive, useBench } from './bench';
import { BenchController, wireDraft } from './controller';
import { HandTracker } from './hands';
import './bench.css';

/** the bench ideally looks at the mat from 12 to 60 degrees off vertical */
const TILT_OK: [number, number] = [12, 60];

export default function BenchScreen({ route }: { route: Route }) {
  const labId = route.query.get('lab') ?? undefined;
  const customLabs = useApp((s) => s.customLabs);
  const lab = labId ? labById(labId, customLabs) : undefined;
  const search = new URLSearchParams(location.search);
  const demoParam = route.query.get('demo') ?? search.get('demo');

  const settings = useApp();
  const ar = useAr();
  const cards = useBench((s) => s.cards);
  const selected = useBench((s) => s.selected);
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const loopRef = useRef<ReturnType<typeof startLoop> | null>(null);
  const sourceRef = useRef<FrameSource | null>(null);
  const demoRef = useRef<DemoTable | null>(null);
  const handsRef = useRef<HandTracker | null>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  /** focus/exposure locked on the mat (so a hand above it cannot make the camera refocus) */
  const lockRef = useRef<'off' | 'locking' | 'on'>('off');
  const wiringRef = useRef<'port' | 'drawing' | 'drop' | null>(null);
  const [sceneKey, setSceneKey] = useState(0);
  const lostRef = useRef(0);
  const diagRef = useRef<HTMLDivElement>(null);
  const frames = useRef({ n: 0, at: 0, fps: 0 });
  const [wiring, setWiring] = useState<'port' | 'drawing' | 'drop' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hands, setHands] = useState<'off' | 'loading' | 'on' | 'failed'>('off');
  const [ui, setUi] = useState({ found: false, locked: false, tilt: 0, markers: 0, hint: 'search' as 'search' | 'ok' | 'back' | 'tilt-low' | 'tilt-high' | 'lost' });
  const [openCat, setOpenCat] = useState<Cat | null>(null);
  const [menu, setMenu] = useState(false);
  const held = useBench((s) => s.held);
  const wireCount = useBench((s) => s.wires.length);
  const binRef = useRef<HTMLDivElement>(null);

  const controller = useMemo(() => {
    const c = new BenchController(() => frameRef.current?.getBoundingClientRect() ?? null);
    c.onSpawn = () => setOpenCat(null); // the shelf folds away as soon as a part is taken, so the mat is clear to place it
    return c;
  }, []);
  const running = ar.status === 'running';

  /* ----- sources ----- */
  const begin = useCallback((source: FrameSource) => {
    sourceRef.current = source;
    startArSim();
    resetMat();
    loopRef.current = startLoop(source, { detectWidth: 960, hfov: useApp.getState().fov, auto: useApp.getState().autoFov, bench: true });
    // after the loop has started (it clears the list of drawn parts): bring back the parts from last time and draw them
    resetBench(); restoreBench(); relink();
    useAr.getState().set({ status: 'running', sourceKind: source.kind, error: null });
    setError(null);
  }, []);

  const startCam = useCallback(async () => {
    useAr.getState().set({ status: 'starting' });
    try {
      requestLandscape();
      const source = await startCamera(videoRef.current!);
      await new Promise((r) => setTimeout(r, 150));
      begin(source);
      // hands: the pinch. Loaded after the bench is up; if it cannot start, touch still works.
      setHands('loading');
      const t = new HandTracker(videoRef.current!, (nx, ny) => { const r = frameRef.current?.getBoundingClientRect(); return r ? { sx: r.left + nx * r.width, sy: r.top + ny * r.height } : null; },
        (e) => { if (e.kind === 'lost') return; controller.handle({ kind: e.kind, sx: e.sx, sy: e.sy, source: 'hand' }); });
      handsRef.current = t;
      t.start().then(() => setHands('on')).catch(() => setHands('failed'));
    } catch (e) {
      const err = e as DOMException;
      const msg = err.name === 'NotAllowedError' ? 'L’accès à la caméra est refusé. Autorisez-la dans les réglages du navigateur, puis réessayez.' : err.name === 'NotFoundError' ? 'Aucune caméra n’a été trouvée. Essayez le tapis de démonstration.' : (err.message || String(e));
      setError(msg);
      useAr.getState().set({ status: 'error', error: msg });
    }
  }, [begin, controller]);

  const startDemo = useCallback(async () => {
    useAr.getState().set({ status: 'starting' });
    requestLandscape();
    const table = new DemoTable();
    table.realistic = search.get('real') ? search.get('real') !== '0' : !search.get('vt');
    table.dof = false; table.props = false;
    if (search.get('camfov')) table.setHfov(Number(search.get('camfov')));
    table.cam = { tilt: Number(search.get('tilt') ?? 34), dist: Number(search.get('dist') ?? 56), motion: (search.get('motion') as 'still' | 'sway' | 'orbit' | 'shake') ?? 'sway', blur: Number(search.get('blur') ?? 0), hand: Number(search.get('hand') ?? 0) as 0 | 1 | 2 };
    if (search.get('vt')) table.virtual = { fps: 30, stride: Number(search.get('vt')) || 1, ms: 0 };
    await table.init();
    demoRef.current = table;
    frameRef.current?.prepend(table.element);
    table.element.className = 'ar-bg';
    await table.setScene(DEMO_SCENES[search.get('scene') ?? route.query.get('scene') ?? 'mat']?.cards ?? DEMO_SCENES.mat.cards);
    // the test hand visits the corner codes (?hand=2: only the left ones, its forearm then lies over the right ones too)
    table.handStops = [...table.cards.values()].filter((c) => (table.cam.hand === 2 ? c.x < table.center[0] : true)).map((c) => [c.x, c.z]);
    begin(table);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [begin]);

  const stop = useCallback(() => {
    handsRef.current?.stop(); handsRef.current = null;
    loopRef.current?.stop(); loopRef.current = null;
    const src = sourceRef.current;
    if (src) { src.stop(); if (src.kind === 'demo') (src as DemoTable).element.remove(); }
    sourceRef.current = null; demoRef.current = null;
    resetMat();
    useAr.getState().set({ status: 'idle', sourceKind: null });
  }, []);

  useEffect(() => {
    if (demoParam) void startDemo();
    return () => { handsRef.current?.stop(); loopRef.current?.stop(); sourceRef.current?.stop(); useAr.getState().set({ status: 'idle', sourceKind: null }); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (settings.autoFov) loopRef.current?.setAuto(true); else loopRef.current?.setFov(settings.fov); }, [settings.fov, settings.autoFov, ar.status]);

  // test hook (dev builds only): lets scripts drive the workbench the way a hand or finger would
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __bench: unknown }).__bench = {
      useBench, matState, controller, useAr, source: () => sourceRef.current,
      /** a stand-in hand (21 landmarks in picture fractions, or null): exercises everything a real hand does except the model */
      fakeHand: (lm: { x: number; y: number }[] | null) => {
        const f = (handsRef.current ?? { ready: true, ms: 0, cursor: null, landmarks: null, stop() { /* stub */ } }) as unknown as HandTracker;
        f.landmarks = lm; handsRef.current = f;
      },
      /** a point of the bench (its own units) -> screen pixels */
      project: (x: number, z: number) => {
        const fr = live.frame, M = matPoseNow(), r = frameRef.current?.getBoundingClientRect();
        if (!fr || !M || !r) return null;
        const k = matState.scale, X = [x * k, -z * k, 0];
        const P = [0, 1, 2].map((i) => M.R[i * 3] * X[0] + M.R[i * 3 + 1] * X[1] + M.R[i * 3 + 2] * X[2] + M.t[i]);
        return [r.left + ((fr.f * P[0]) / P[2] + fr.w / 2) / fr.w * r.width, r.top + ((fr.f * P[1]) / P[2] + fr.h / 2) / fr.h * r.height];
      },
    };
  }, [controller]);

  /* ----- every animation frame: cards from the mat's pose; lift; cursor; guidance ----- */
  useEffect(() => {
    let raf = 0, last = 0, lastUi = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (t - (last || t)) / 1000); last = t;
      // the held card rises off the mat, a dropped one settles back
      const b = useBench.getState();
      for (const c of b.cards) {
        const target = b.held === c.uid ? 1.3 : 0;
        if (Math.abs(c.lift - target) > 0.01) b.update(c.uid, { lift: c.lift + (target - c.lift) * Math.min(1, dt * 14) });
      }
      syncLive();
      // the bin lights up when the carried part is over it
      const bin = binRef.current, hc = handsRef.current?.cursor ?? (controller.pointer?.down ? controller.pointer : null);
      if (bin && hc) { const r = bin.getBoundingClientRect(); bin.classList.toggle('is-hot', hc.sx >= r.left && hc.sx <= r.right && hc.sy >= r.top && hc.sy <= r.bottom); }
      // the cursor: the hand's pinch point or the finger
      const el = cursorRef.current;
      const h = handsRef.current?.cursor, p = controller.pointer;
      if (el) {
        const c = h ?? (p && p.source === 'touch' && p.down ? { sx: p.sx, sy: p.sy, pinching: true } : null);
        if (c) { el.style.display = 'block'; el.style.transform = `translate(${c.sx}px, ${c.sy}px)`; el.classList.toggle('is-down', c.pinching); el.classList.toggle('is-port', !!live.hoverPort || !!wireDraft.current); } else el.style.display = 'none';
        if (!h) live.hoverPort = null;
      }
      const wiring = wireDraft.current ? (live.wireTarget ? 'drop' : 'drawing') : live.hoverPort ? 'port' : null;
      if (wiring !== wiringRef.current) { wiringRef.current = wiring; setWiring(wiring); }
      const fr2 = frames.current; fr2.n++;
      if (t - fr2.at > 1000) { fr2.fps = Math.round((fr2.n * 1000) / (t - fr2.at)); fr2.n = 0; fr2.at = t; }
      if (t - lastUi > 200) { // guidance changes a few times a second, not every frame
        lastUi = t;
        // diagnostics: what a screenshot from the phone needs to show
        if (diagRef.current) {
          const a = useAr.getState(), hd = handsRef.current;
          diagRef.current.textContent = `codes ${matState.markers}/4 · ratés ${matState.misses} · vision ${a.fps}/s ${a.latencyMs} ms · écran ${fr2.fps}/s · main ${hd ? (hd.ready ? Math.round(hd.ms) + ' ms' : '…') : 'off'}${hd?.landmarks ? ' ✋' : ''} · 3D perdu ${lostRef.current} · verrou ${lockRef.current}`;
        }
        // lock the camera on the mat once it is seen well; give the camera back its autofocus if the mat is gone for long (moved away)
        const v = videoRef.current;
        if (v && sourceRef.current?.kind === 'camera') {
          if (lockRef.current === 'off' && matState.found && matState.markers >= 2 && matState.misses === 0) { lockRef.current = 'locking'; void lockCamera(v).then(() => { lockRef.current = 'on'; }); }
          else if (lockRef.current === 'on' && matState.misses > 150) { lockRef.current = 'off'; void unlockCamera(v); }
        }
        const M = matPoseNow();
        let hint: typeof ui.hint = 'search';
        if (matState.found && M) {
          hint = matState.markers < 3 ? 'back' : matState.tiltDeg < TILT_OK[0] ? 'tilt-low' : matState.tiltDeg > TILT_OK[1] ? 'tilt-high' : 'ok';
          if (matState.misses > 4) hint = 'lost';
        } else if (M) hint = 'lost';
        setUi((u) => (u.found === matState.found && u.locked === matState.locked && u.hint === hint && Math.abs(u.tilt - matState.tiltDeg) < 1 && u.markers === matState.markers ? u : { found: matState.found, locked: matState.locked, tilt: Math.round(matState.tiltDeg), markers: matState.markers, hint }));
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [controller]);

  /* ----- phone diagnostics: twice a second, what the tracking and the 3D layer are doing (to the dev/preview server only) ----- */
  useEffect(() => {
    if (!settings.diag) return;
    const onErr = (e: ErrorEvent | PromiseRejectionEvent) => { probe.errors.push(String('message' in e ? e.message : (e as PromiseRejectionEvent).reason).slice(0, 200)); if (probe.errors.length > 10) probe.errors.shift(); };
    window.addEventListener('error', onErr); window.addEventListener('unhandledrejection', onErr);
    let last3d = 0;
    const id = setInterval(() => {
      if (!sourceRef.current) return;
      const m = matState, P = m.pose, a = useAr.getState(), hd = handsRef.current, fr = frameRef.current?.getBoundingClientRect();
      const r = (v: number) => Math.round(v * 100) / 100;
      const rep = {
        src: sourceRef.current.kind, found: m.found, locked: m.locked, calib: r(m.calibrating), codes: m.markers, misses: m.misses, reproj: r(m.reprojPx), tilt: Math.round(m.tiltDeg),
        pose: P ? { t: P.t.map(r), n: [P.R[2], P.R[5], P.R[8]].map(r), finite: [...P.R, ...P.t].every(Number.isFinite) } : null,
        span: [r(m.span.x), r(m.span.y)], scale: r(m.scale), dims: [r(m.dims.w), r(m.dims.h)],
        frame: live.frame ? { w: live.frame.w, h: live.frame.h, f: r(live.frame.f) } : null, fps: a.fps, lat: a.latencyMs,
        surface: probe.surfaceVisible, open: r(probe.open), glLost: probe.glLost, frames3d: probe.frames3d - last3d, sceneKey, lost3d: lostRef.current,
        parts: live.cards.length, ids: a.cardIds.length, hand: hd ? { ready: hd.ready, ms: Math.round(hd.ms), seen: !!hd.landmarks } : null,         lock: lockRef.current, screen: [innerWidth, innerHeight], frameRect: fr ? [Math.round(fr.left), Math.round(fr.top), Math.round(fr.width), Math.round(fr.height)] : null,
        errors: probe.errors.splice(0),
      };
      last3d = probe.frames3d;
      try { void fetch('/__diag', { method: 'POST', body: JSON.stringify(rep), keepalive: true }).catch(() => undefined); } catch { /* ignore */ }
    }, 500);
    return () => { clearInterval(id); window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onErr); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneKey, settings.diag]);

  /* ----- touch / mouse: with the camera, parts are moved by the pinching hand only; touch drags work on the demo table (and ?touch=1) ----- */
  useEffect(() => {
    const allowed = () => sourceRef.current?.kind === 'demo' || search.get('touch') === '1';
    const down = (e: PointerEvent) => { if (allowed()) controller.handle({ kind: 'down', sx: e.clientX, sy: e.clientY, source: 'touch', el: e.target as Element }); };
    const move = (e: PointerEvent) => { if (allowed() && (e.buttons || e.pointerType === 'touch')) controller.handle({ kind: 'move', sx: e.clientX, sy: e.clientY, source: 'touch', el: e.target as Element }); };
    const up = (e: PointerEvent) => { if (allowed()) controller.handle({ kind: 'up', sx: e.clientX, sy: e.clientY, source: 'touch', el: document.elementFromPoint(e.clientX, e.clientY) }); };
    window.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, [controller]);

  /* ----- lab progress, as in the AR view ----- */
  const ctx: LabCtx = useMemo(() => ({ cards: ar.cardIds, links: ar.links.length, snapshot: ar.snapshot }), [ar.cardIds, ar.links, ar.snapshot]);
  const doneIds = settings.progress[lab?.id ?? ''] ?? [];
  useEffect(() => { if (lab && running && ar.snapshot && ar.snapshot.version === ar.version) completeLab(lab, ctx, doneIds); }, [ctx, lab, running, ar.version, doneIds]);
  const step = lab?.steps.find((s) => !doneIds.includes(s.id));

  const leave = () => { exitFullscreen(); stop(); back(lab ? `/labs/${lab.id}` : '/'); };
  const supply = ar.snapshot?.supply;
  const rotateSel = () => { if (selected !== null) controller.rotate(selected); };
  const removeSel = () => { if (selected !== null) { useBench.getState().remove(selected); relink(); } };
  const clearAll = () => { useBench.getState().clear(); relink(); };
  const frameAspect = (sourceRef.current?.size().w ?? 16) / (sourceRef.current?.size().h ?? 9);
  const onBench = new Set(cards.map((c) => c.markerId));

  const selPres = usePresence(running && ui.locked && selected !== null && held === null, 220);
  const binPres = usePresence(running && held !== null, 220);
  const flyPres = usePresence(openCat !== null, 260);
  const menuPres = usePresence(menu, 220);
  const lastCat = useRef<Cat>('source');
  if (openCat) lastCat.current = openCat;
  const calibrating = ui.found && !ui.locked;
  const pill = !ui.found ? null : calibrating ? { tone: 'warn', text: 'Calage du tapis… ne bougez pas', spin: true } : null;
  const hint = !ui.locked ? '' : wiring === 'port' ? 'Pincez cette prise pour tirer un fil' : wiring === 'drawing' ? 'Amenez le fil sur une autre prise' : wiring === 'drop' ? 'Relâchez pour relier les deux prises'
    : hands === 'failed' ? 'Le suivi de la main n’a pas démarré' : openCat || held !== null ? '' : cards.length === 0 ? 'Choisissez un composant à gauche, puis pincez-le' : wireCount === 0 ? 'Pincez une prise (le rond) pour tirer un fil' : '';
  const lastHint = useRef('');
  if (hint) lastHint.current = hint;
  const hintPres = usePresence(!!hint, 200);
  const menuDo = (f: () => void) => () => { setMenu(false); f(); };

  return (
    <div className="bench-root" data-theme-fixed>
      <div className="ar-stage">
        <div ref={frameRef} className="ar-frame" style={{ aspectRatio: String(frameAspect), ['--aspect' as string]: frameAspect }}>
          <video ref={videoRef} className="ar-bg" playsInline muted autoPlay style={{ display: ar.sourceKind === 'camera' ? 'block' : 'none' }} />
          {running && <ArScene key={sceneKey} extra={<BenchSurface />} onLost={() => { lostRef.current++; setTimeout(() => setSceneKey((k) => k + 1), 300); }} />}
          {running && ui.found && settings.labels && <CardLabels ids={ar.cardIds} />}
        </div>
      </div>

      {!running && (
        <div className="ax-intro theme-light">
          <header><button className="ax-round ax-round--light" aria-label="Retour" onClick={() => back(lab ? `/labs/${lab.id}` : '/')}><Icon name="back" /></button><BrandLogo variant="horizontal" height={28} /><span style={{ width: 44 }} /></header>
          <div className="ax-intro__body">
            <div className="ax-intro__copy">
              <h1>Prêt à construire ?</h1>
              <p>Un atelier complet, sur votre table. Il n’y a rien d’autre à préparer que le tapis.</p>
            </div>
            <div className="ax-intro__side">
              <ol className="b-steps">
                <li><b>1</b><span><strong>Posez votre tapis</strong> à plat, bien éclairé. <a href="#/tapis">Pas encore de tapis ?</a></span></li>
                <li><b>2</b><span><strong>Tenez le téléphone en paysage</strong>, ou calez-le sur un support, pour voir les quatre coins.</span></li>
                <li><b>3</b><span><strong>Pincez</strong> un composant devant la caméra et relâchez-le sur le tapis.</span></li>
              </ol>
              {error && <div className="ar-error" role="alert"><Icon name="info" /><div><b>La caméra n’a pas démarré.</b><p>{error}</p></div></div>}
              <div className="ax-intro__cta">
                <Button variant="primary" size="lg" icon="scan" onClick={startCam} disabled={ar.status === 'starting'}>{ar.status === 'starting' ? 'Démarrage…' : 'Démarrer la caméra'}</Button>
                <button className="b-link b-link--dark" onClick={() => void startDemo()} disabled={ar.status === 'starting'}>Voir une démonstration</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {running && (
        <>
          <header className="ax-top" data-hud>
            <button className="ax-round" aria-label="Quitter l’atelier" onClick={leave}><Icon name="close" /></button>
            <div className="ax-mid">
              {pill && <div className={`ax-pill ax-pill--${pill.tone}`} role="status" aria-live="polite" key={pill.text}>{pill.spin && <i className="ax-spin" />}{pill.text}</div>}
              {step && ui.locked && <div className="ax-step" key={step.id}><b>{(lab?.steps.indexOf(step) ?? 0) + 1}/{lab?.steps.length}</b><span>{step.title}</span></div>}
            </div>
            {supply?.present && !supply.tripped && ui.locked && <span className="ax-chip"><Icon name="bolt" size={14} />{`${Math.abs(supply.i * 1000) < 1000 ? (supply.i * 1000).toFixed(1) + ' mA' : supply.i.toFixed(2) + ' A'}`}</span>}
          </header>

          {!ui.found && (
            <div className="ax-find" role="status" data-hud>
              <div className="ax-find__frame"><i /><i /><i /><i /></div>
              <b>Montrez le tapis en entier</b>
              <span>Les quatre carrés noirs doivent être dans l’image.</span>
            </div>
          )}

          <nav className="ax-rail" data-hud aria-label="Composants">
            {CATEGORIES.map((c) => (
              <button key={c.cat} data-cat={c.cat} className={openCat === c.cat ? 'is-on' : ''} aria-pressed={openCat === c.cat} aria-label={c.label} onClick={() => setOpenCat((o) => (o === c.cat ? null : c.cat))}>
                <Icon name={c.icon} size={24} /><span>{c.label}</span>
              </button>
            ))}
            <button className={`ax-more${menu ? ' is-on' : ''}`} aria-label="Plus d’actions" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><Icon name="more" size={22} /><span>Plus</span></button>
          </nav>

          {flyPres.mounted && (
            <section className="ax-fly" data-state={flyPres.state} data-hud aria-label={CATEGORIES.find((c) => c.cat === lastCat.current)?.label}>
              <div className="ax-fly__grid" key={lastCat.current}>
                {partsOf(lastCat.current, lab?.cards ?? []).map((c, i) => (
                  <button key={c.markerId} className={`ax-part${onBench.has(c.markerId) ? ' is-used' : ''}`} style={{ ['--i' as string]: i }} data-spawn={c.markerId} aria-label={c.label}>
                    <img src={partImage(c.markerId)} alt="" draggable={false} /><span>{shortLabel(c)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {selPres.mounted && (
            <div className="ax-sel" data-state={selPres.state} data-hud>
              <button onClick={rotateSel}><Icon name="rotate" size={20} />Tourner</button>
              <span className="ax-sel__sep" />
              <button className="is-danger" onClick={removeSel}><Icon name="trash" size={20} />Supprimer</button>
            </div>
          )}
          {binPres.mounted && <div ref={binRef} className="ax-bin" data-state={binPres.state} data-trash data-hud aria-label="Corbeille : relâchez la pièce ici pour la supprimer"><Icon name="trash" size={30} /><span>Relâcher ici</span></div>}

          {hintPres.mounted && <div className="ax-hint" data-state={hintPres.state}>{lastHint.current}</div>}

          {menuPres.mounted && (
            <>
              <div className="ax-scrim" data-state={menuPres.state} onClick={() => setMenu(false)} />
              <div className="ax-menu" data-state={menuPres.state} data-hud role="menu">
                <button role="menuitem" onClick={menuDo(() => { relockMat(); setUi((u) => ({ ...u })); })}><Icon name="target" size={20} />Recaler le tapis</button>
                <button role="menuitem" onClick={menuDo(simControl.newParts)}><Icon name="flame" size={20} />Composants neufs</button>
                <button role="menuitem" onClick={menuDo(clearAll)}><Icon name="trash" size={20} />Tout effacer</button>
                <span className="ax-menu__sep" />
                <button role="menuitem" className="is-danger" onClick={menuDo(leave)}><Icon name="close" size={20} />Quitter l’atelier</button>
              </div>
            </>
          )}

          <div ref={cursorRef} className="bench-cursor" aria-hidden="true" />
          {settings.diag && <div ref={diagRef} className="bench-diag" aria-hidden="true" />}
          <RotatePrompt onLeave={leave} />
        </>
      )}
    </div>
  );
}

function requestLandscape() {
  try { void document.documentElement.requestFullscreen?.()?.catch?.(() => {}); void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => {}); } catch { /* best effort */ }
}
function exitFullscreen() {
  try { if (document.fullscreenElement) void document.exitFullscreen(); (screen.orientation as unknown as { unlock?: () => void }).unlock?.(); } catch { /* best effort */ }
}
void clampToWork;
