import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArScene, STATE_TONE, TONE_COLOR, readout } from './ArScene';
import { CARD_BY_MARKER, partIdOf } from './cards';
import { cardPoint } from './circuit';
import { DEMO_SCENES, DemoTable } from './demoTable';
import { live, poseNow, simControl, startArSim, useAr } from './arStore';
import { startLoop } from './loop';
import { startCamera, type FrameSource } from './source';
import { CoachMark, EngineLoading, Preflight, SideActions, Sheet, StatusPill } from './ArHud';
import { Icon } from '../design/icons';
import { IconButton, Switch } from '../design/ui';
import { QUALITY_WIDTH, useApp } from '../app/store';
import { allLabs, labById, type LabCtx } from '../app/labs';
import { VrStage } from './Vr';
import { PlanTag } from '../design/Upsell';
import { usePlan } from '../app/plans';
import { back, go, type Route } from '../app/router';
import './ar.css';

/** One label per card, projected with the same focal length as the 3D scene, nudged apart when cards are close. */
export function CardLabels({ ids, eye = 0, vr = false }: { ids: number[]; eye?: number; vr?: boolean }) {
  const refs = useRef(new Map<number, HTMLDivElement>());
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const fr = live.frame;
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      const items: { el: HTMLDivElement; box: { x0: number; x1: number; y0: number; y1: number } }[] = [];
      for (const id of ids) {
        const el = refs.current.get(id);
        const c = live.cards.find((q) => q.markerId === id);
        if (!el) continue;
        if (!c || !fr) { el.style.display = 'none'; continue; }
        // the label must clear the card AND the model standing on it: project the box they fill and stay outside it
        const pose = poseNow(c);
        let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, n = 0, ok = true;
        for (const [lx, lz] of [[-2.25, -2.25], [2.25, -2.25], [2.25, 2.25], [-2.25, 2.25]]) {
          for (const hgt of [0, MODEL_TOP_CM]) {
            const Q = cardPoint(pose, lx, hgt, lz);
            Q[0] -= eye; // seen from this eye's camera (VR); 0 otherwise
            if (Q[2] <= 1) { ok = false; continue; }
            const u = (fr.f * Q[0]) / Q[2] + fr.w / 2, v = (fr.f * Q[1]) / Q[2] + fr.h / 2;
            minY = Math.min(minY, v); maxY = Math.max(maxY, v); minX = Math.min(minX, u); maxX = Math.max(maxX, u); n++;
          }
        }
        if (!ok || !n) { el.style.display = 'none'; continue; }
        el.style.display = 'flex';
        // how big the card is on screen decides how much label fits: small cards get the value only
        const A = cardPoint(pose, -2.25, 0, 0), B = cardPoint(pose, 2.25, 0, 0);
        const sizePx = Math.abs((fr.f * A[0]) / A[2] - (fr.f * B[0]) / B[2]) * ((el.parentElement?.clientWidth ?? fr.w) / fr.w);
        el.classList.toggle('compact', sizePx < 80);
        items.push({ el, box: { x0: minX / fr.w, x1: maxX / fr.w, y0: minY / fr.h, y1: maxY / fr.h } });
      }
      const host = items[0]?.el.parentElement;
      const W = host?.clientWidth ?? 1, H = host?.clientHeight ?? 1;
      // Each label goes on the side of its card that is free: preferably away from the middle of the circuit, and never
      // over another card or its model, or over another label. Boxes are in pixels from here on.
      const boxes = items.map((it) => ({ x0: it.box.x0 * W, x1: it.box.x1 * W, y0: it.box.y0 * H, y1: it.box.y1 * H }));
      const cx = boxes.reduce((t, b) => t + (b.x0 + b.x1) / 2, 0) / (boxes.length || 1), cyc = boxes.reduce((t, b) => t + (b.y0 + b.y1) / 2, 0) / (boxes.length || 1);
      const hits = (r: { x0: number; x1: number; y0: number; y1: number }, skip: number) =>
        boxes.some((b, j) => j !== skip && r.x0 < b.x1 - 4 && r.x1 > b.x0 + 4 && r.y0 < b.y1 - 4 && r.y1 > b.y0 + 4) ||
        placed.some((o) => r.x0 < o.x + o.w / 2 + 3 && r.x1 > o.x - o.w / 2 - 3 && r.y0 < o.y + o.h / 2 + 3 && r.y1 > o.y - o.h / 2 - 3);
      const order = items.map((_, i) => i).sort((i, j) => (boxes[i].y0 - boxes[j].y0)); // top-most first
      const GAP = 10;
      const rect = host?.getBoundingClientRect();
      // the picture is cropped to fill the screen: only the visible part counts (and the top bar and the bottom sheet stay clear)
      const clip = vr ? host?.closest('.vr-eye')?.getBoundingClientRect() : undefined; // in VR the visible part is this eye
      const cl = clip?.left ?? 0, cr = clip?.right ?? innerWidth, ct = clip?.top ?? 0, cb = clip?.bottom ?? innerHeight;
      const vis = vr
        ? { l: Math.max(6, cl - (rect?.left ?? 0) + 8), r: Math.min(W - 6, cr - (rect?.left ?? 0) - 8), t: Math.max(6, ct - (rect?.top ?? 0) + 8), b: Math.min(H - 6, cb - (rect?.top ?? 0) - 56) }
        : { l: Math.max(6, -(rect?.left ?? 0) + 6), r: Math.min(W - 6, innerWidth - (rect?.left ?? 0) - 64), t: Math.max(6, -(rect?.top ?? 0) + 72), b: Math.min(H - 6, innerHeight - (rect?.top ?? 0) - 140) };
      for (const i of order) {
        const it = items[i], b = boxes[i], w = it.el.offsetWidth, h = it.el.offsetHeight;
        const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
        const out = [mx - cx, my - cyc]; // away from the middle
        type Side = 'up' | 'down' | 'left' | 'right';
        const sides: Side[] = Math.abs(out[1]) * 1.2 >= Math.abs(out[0]) ? [out[1] < 0 ? 'up' : 'down', out[1] < 0 ? 'down' : 'up', out[0] < 0 ? 'left' : 'right', out[0] < 0 ? 'right' : 'left'] : [out[0] < 0 ? 'left' : 'right', out[1] < 0 ? 'up' : 'down', out[1] < 0 ? 'down' : 'up', out[0] < 0 ? 'right' : 'left'];
        let best: { x: number; y: number } | null = null;
        for (const reach of [0, 1, 2]) { // 0 = hugging the box, then further out
          for (const side of sides) {
            const d = GAP + reach * (h + 6);
            const lx = side === 'left' ? b.x0 - d - w / 2 : side === 'right' ? b.x1 + d + w / 2 : mx;
            const ly = side === 'up' ? b.y0 - d - h / 2 : side === 'down' ? b.y1 + d + h / 2 : my;
            const r = { x0: lx - w / 2, x1: lx + w / 2, y0: ly - h / 2, y1: ly + h / 2 };
            if (r.x0 < vis.l || r.x1 > vis.r || r.y0 < vis.t || r.y1 > vis.b) continue;
            if (!hits(r, i)) { best = { x: lx, y: ly }; break; }
          }
          if (best) break;
        }
        if (!best) { it.el.style.display = 'none'; continue; } // no free spot: leave it out rather than cover something
        placed.push({ x: best.x, y: best.y, w, h });
        it.el.style.transform = 'translate(-50%, -50%)';
        it.el.style.left = `${best.x}px`; it.el.style.top = `${best.y}px`;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ids, eye, vr]);
  return <>{ids.map((id) => <CardLabel key={id} markerId={id} setRef={(el) => { if (el) refs.current.set(id, el); else refs.current.delete(id); }} />)}</>;
}

/** how far above its card the tallest model reaches (cm): labels stay clear of it */
const MODEL_TOP_CM = 5;

function CardLabel({ markerId, setRef }: { markerId: number; setRef(el: HTMLDivElement | null): void }) {
  const spec = CARD_BY_MARKER.get(markerId)!;
  const partId = partIdOf(spec);
  const r = useAr((s) => s.snapshot?.parts[partId]);
  const supply = useAr((s) => s.snapshot?.supply);
  const tone = spec.kind === 'supply' ? (supply?.tripped ? 'bad' : supply?.present && Math.abs(supply.i) > 1e-4 ? 'good' : 'idle') : STATE_TONE[r?.state ?? ''] ?? 'idle';
  const text = spec.kind === 'supply' ? (supply?.tripped ? 'coupée' : supply?.present ? `${spec.params.voltage} V · ${Math.abs(supply.i) < 1 ? (supply.i * 1000).toFixed(1) + ' mA' : supply.i.toFixed(1) + ' A'}` : '') : readout(spec, r);
  return (
    <div ref={setRef} className={`ar-label${text ? ' has-val' : ''}`} style={{ borderColor: TONE_COLOR[tone], display: 'none' }}>
      <b>{spec.label}</b>
      {text && <span className="num">{text}</span>}
    </div>
  );
}

/** Lay a custom TP's cards out in a loose grid on the demo table (touching edges, so they can link). */
const gridScene = (ids: number[]) => ids.map((markerId, i) => ({ markerId, x: 13 + (i % 3) * 4.6, z: 9 + Math.floor(i / 3) * 4.6, angle: 0 }));

export default function ArScreen({ route }: { route: Route }) {
  const search = new URLSearchParams(location.search);
  const labId = route.query.get('lab') ?? undefined;
  const customLabs = useApp((st) => st.customLabs);
  const lab = labId ? labById(labId, customLabs) : undefined;
  const demoParam = route.query.get('demo') ?? (search.get('src') === 'demo' ? search.get('scene') ?? 'tp1' : null);

  const settings = useApp();
  const ar = useAr();
  const { can } = usePlan();
  const [vr, setVr] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const demoRef = useRef<DemoTable | null>(null);
  const loopRef = useRef<{ stop(): void; setFov(d: number): void; setAuto(on: boolean): void } | null>(null);
  const sourceRef = useRef<FrameSource | null>(null);
  const [aspect, setAspect] = useState(16 / 9);
  const [error, setError] = useState<string | null>(null);
  const [demoTick, setDemoTick] = useState(0);
  const [quick, setQuick] = useState(false);
  const [celebrated, setCelebrated] = useState(false);

  useEffect(() => {
    startArSim();
    if (import.meta.env.DEV) {
      (window as unknown as { __ar: unknown }).__ar = {
        useAr, live, demo: () => demoRef.current,
        project: (markerId: number, lx = 0, ly = 0, lz = 0) => {
          const c = live.cards.find((x) => x.markerId === markerId);
          if (!c || !live.frame) return null;
          const P = cardPoint(poseNow(c), lx, ly, lz);
          if (P[2] <= 0) return null;
          return [((live.frame.f * P[0]) / P[2] + live.frame.w / 2) / live.frame.w, ((live.frame.f * P[1]) / P[2] + live.frame.h / 2) / live.frame.h];
        },
      };
    }
  }, []);

  const begin = useCallback((source: FrameSource) => {
    sourceRef.current = source;
    const { w, h } = source.size();
    if (w && h) setAspect(w / h);
    const det = Number(search.get('det')) || QUALITY_WIDTH[useApp.getState().quality];
    loopRef.current = startLoop(source, { detectWidth: det, hfov: Number(search.get('fov')) || useApp.getState().fov, auto: useApp.getState().autoFov && !search.get('fov') });
    useAr.getState().set({ status: 'running', sourceKind: source.kind, error: null });
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startCam = useCallback(async () => {
    useAr.getState().set({ status: 'starting' });
    setError(null);
    try {
      const source = await startCamera(videoRef.current!);
      await new Promise((r) => setTimeout(r, 150));
      begin(source);
    } catch (e) {
      const err = e as DOMException;
      const msg = err.name === 'NotAllowedError' ? 'L’accès à la caméra est refusé. Autorisez-la dans les réglages du navigateur (icône à gauche de l’adresse), puis réessayez.'
        : err.name === 'NotFoundError' ? 'Aucune caméra n’a été trouvée sur cet appareil. Essayez la table de démonstration.'
        : err.name === 'NotReadableError' ? 'La caméra est utilisée par une autre application. Fermez-la puis réessayez.'
        : (err.message || String(e));
      setError(msg);
      useAr.getState().set({ status: 'error', error: msg });
    }
  }, [begin]);

  const startDemo = useCallback(async (scene = 'tp1') => {
    useAr.getState().set({ status: 'starting' });
    const table = new DemoTable();
    // a real-looking desk for people; the flat mat stays for the reproducible tests (virtual time) unless ?real=1
    table.realistic = search.get('real') ? search.get('real') !== '0' : !search.get('vt');
    if (search.get('camfov')) table.setHfov(Number(search.get('camfov')));
    const portrait = window.innerHeight > window.innerWidth * 1.1;
    table.cam = { tilt: Number(search.get('tilt') ?? 37), dist: Number(search.get('dist') ?? (portrait ? 28 : 41)), motion: (search.get('motion') as 'still' | 'sway' | 'orbit' | 'shake') ?? 'sway', blur: Number(search.get('blur') ?? 0) };
    if (search.get('vt')) table.virtual = { fps: 30, stride: Number(search.get('vt')) || 1, ms: 0 };
    await table.init();
    table.onChange = () => setDemoTick((t) => t + 1);
    demoRef.current = table;
    frameRef.current?.prepend(table.element);
    table.element.className = 'ar-bg';
    await table.setScene(scene === 'custom' && lab ? gridScene(lab.cards) : (DEMO_SCENES[scene] ?? DEMO_SCENES.tp1).cards);
    begin(table);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [begin]);

  const stop = useCallback(() => {
    loopRef.current?.stop(); loopRef.current = null;
    const src = sourceRef.current;
    if (src) { src.stop(); if (src.kind === 'demo') (src as DemoTable).element.remove(); }
    sourceRef.current = null; demoRef.current = null;
    useAr.getState().set({ status: 'idle', sourceKind: null });
  }, []);

  useEffect(() => {
    if (demoParam) void startDemo(demoParam);
    return () => { loopRef.current?.stop(); sourceRef.current?.stop(); useAr.getState().set({ status: 'idle', sourceKind: null }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // live camera settings
  useEffect(() => { if (settings.autoFov) loopRef.current?.setAuto(true); else loopRef.current?.setFov(settings.fov); }, [settings.fov, settings.autoFov, ar.status]);

  // keyboard for the demo table
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = demoRef.current;
      if (!d) return;
      const t = e.target as HTMLElement | null;
      if (t && ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return;
      if (e.key === 'r' || e.key === 'R') d.rotateSelected(90);
      else if (e.key === 'q') d.rotateSelected(-15);
      else if (e.key === 'e') d.rotateSelected(15);
      else if (e.key === 'Delete' || e.key === 'Backspace') d.removeSelected();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const running = ar.status === 'running';
  const demo = demoRef.current;

  // lab progress: steps are checked against the live circuit, and kept once achieved
  const ctx: LabCtx = useMemo(() => ({ cards: ar.cardIds, links: ar.links.length, snapshot: ar.snapshot }), [ar.cardIds, ar.links, ar.snapshot]);
  const doneIds = settings.progress[lab?.id ?? ''] ?? [];
  useEffect(() => {
    if (!lab || !running || !ar.snapshot || ar.snapshot.version !== ar.version) return;
    for (const s of lab.steps) if (!doneIds.includes(s.id) && s.done(ctx)) useApp.getState().completeStep(lab.id, s.id);
  }, [ctx, lab, running, ar.version, doneIds]);
  const completed = !!lab && lab.steps.every((s) => doneIds.includes(s.id));
  useEffect(() => {
    if (completed && !celebrated) { setCelebrated(true); useApp.getState().say('Mission accomplie !'); }
  }, [completed, celebrated]);

  const leave = () => { exitVr(); stop(); back(lab ? `/labs/${lab.id}` : '/'); };
  // VR is a Pro feature: free users get the upgrade sheet instead
  const enterVr = () => {
    if (!can('vr')) { useApp.getState().openUpsell('vr'); return; }
    setVr(true);
    try { void document.documentElement.requestFullscreen?.(); void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => {}); } catch { /* best effort */ }
  };
  const exitVr = () => {
    setVr(false);
    try { if (document.fullscreenElement) void document.exitFullscreen(); (screen.orientation as unknown as { unlock?: () => void }).unlock?.(); } catch { /* best effort */ }
  };
  // ?vr=1 starts in VR (still Pro only)
  useEffect(() => { if (running && search.get('vr') === '1' && can('vr') && !vr) setVr(true); }, [running]); // eslint-disable-line react-hooks/exhaustive-deps
  const vrStep = lab?.steps.find((st) => !doneIds.includes(st.id));
  const showCoach = running && ar.engineReady && ar.tracked === 0;

  return (
    <div className="ar-root">
      <div className={`ar-stage${vr ? ' is-vr' : ''}`}>
        <div ref={frameRef} className="ar-frame" style={{ aspectRatio: String(aspect), ['--aspect' as string]: aspect }}>
          <video ref={videoRef} className="ar-bg" playsInline muted autoPlay style={{ display: ar.sourceKind === 'camera' ? 'block' : 'none' }} />
          {running && !vr && <ArScene />}
          {running && !vr && settings.labels && <CardLabels ids={ar.cardIds} />}
          {demo && running && !vr && (
            <div
              className="ar-drag"
              onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); demo.pointerDown((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }}
              onPointerMove={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); demo.pointerMove((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }}
              onPointerUp={() => demo.pointerUp()}
              onWheel={(e) => demo.rotateSelected(e.deltaY > 0 ? 15 : -15)}
            />
          )}
        </div>
      </div>

      {!running && <Preflight lab={lab} busy={ar.status === 'starting'} error={error} onCamera={startCam} onDemo={() => void startDemo(lab?.demoScene ?? 'tp1')} onBack={() => back(lab ? `/labs/${lab.id}` : '/')} />}

      {running && vr && <VrStage master={ar.sourceKind === 'camera' ? videoRef.current : demo?.element ?? null} aspect={aspect} ids={ar.cardIds} lab={lab} stepTitle={vrStep?.title} stepNo={vrStep ? `${lab!.steps.indexOf(vrStep) + 1}/${lab!.steps.length}` : undefined} onExit={exitVr} />}

      {running && !vr && (
        <>
          <header className="ar-top">
            <IconButton icon="close" label="Quitter le scanner" onClick={leave} />
            <div className="ar-title glass"><span className="eyebrow">{lab ? `TP${lab.number}` : 'Libre'}</span><b>{lab ? lab.title : 'Mode libre'}</b></div>
            <span className="grow" />
            <button className="icon-btn vr-btn" aria-label="Mode VR" onClick={enterVr}><Icon name="vr" />{!can('vr') && <PlanTag plan="pro">PRO</PlanTag>}</button>
            <StatusPill tracked={ar.tracked} fps={ar.fps} latencyMs={ar.latencyMs} />
          </header>

          <SideActions
            view={ar.view} running={ar.running} tripped={!!ar.snapshot?.supply.tripped}
            onView={() => useAr.getState().set({ view: ar.view === 'voltage' ? 'normal' : 'voltage' })}
            onRun={() => simControl.run(!ar.running)} onNew={simControl.newParts} onRearm={simControl.rearm}
            onSettings={() => setQuick(!quick)}
          />

          {quick && (
            <div className="ar-quick glass" role="dialog" aria-label="Réglages de la caméra">
              <div className="row row--between"><b>Champ de vision</b><span className="num muted">{settings.autoFov ? `${ar.calib.hfov || '…'}° auto` : `${settings.fov}°`}</span></div>
              <div className="row row--between"><span className="small muted">{settings.autoFov ? (ar.calib.settled ? 'Mesuré avec vos cartes' : 'Mesure en cours : inclinez un peu le téléphone') : 'Réglé à la main'}</span><Switch label="Automatique" checked={settings.autoFov} onChange={(autoFov) => settings.set({ autoFov })} /></div>
              {!settings.autoFov && <input className="slider" type="range" min={45} max={100} value={settings.fov} onChange={(e) => settings.set({ fov: Number(e.target.value) })} aria-label="Champ de vision" />}
              <button className="btn btn--ghost btn--sm" onClick={() => go('/reglages')}>Tous les réglages</button>
            </div>
          )}

          {!ar.engineReady && <EngineLoading />}
          {showCoach && <CoachMark />}

          <Sheet
            lab={lab} ctx={ctx} doneIds={doneIds} completed={completed}
            demo={demo} demoTick={demoTick}
            onDemoScene={(id) => void demo?.setScene(DEMO_SCENES[id].cards)}
            onDemoAdd={(id) => void demo?.add({ markerId: id, x: 21 + (id % 5) * 1.5 - 3, z: 22 - (id % 3), angle: 0 })}
            onFinish={leave}
          />
        </>
      )}
      {ar.status === 'idle' && !demoParam && <span className="sr-only"><Icon name="cube" /></span>}
    </div>
  );
}
