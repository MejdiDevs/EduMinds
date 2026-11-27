import { useMemo, useState } from 'react';
import { Icon } from '../design/icons';
import { ArtDefs, LabScene } from '../design/art';
import { Button, Chip, IconButton, Progress } from '../design/ui';
import type { CardPose } from './circuit';
import { CARDS, CARD_BY_MARKER, labelOfPartId, partIdOf } from './cards';
import { DEMO_SCENES, type DemoTable } from './demoTable';
import { STATE_TONE, fmtA, readout } from './ArScene';
import { useAr } from './arStore';
import type { Lab, LabCtx } from '../app/labs';

const nice = (text: string) => text.replace(/\b([A-Z]+[0-9]+)\b/g, (id) => labelOfPartId(id) ?? id);

export type Quality = 'none' | 'slow' | 'stable';
export function trackingQuality(tracked: number, fps: number): Quality {
  if (tracked === 0) return 'none';
  return fps > 0 && fps < 6 ? 'slow' : 'stable';
}

export function StatusPill({ tracked, fps, latencyMs }: { tracked: number; fps: number; latencyMs: number }) {
  const q = trackingQuality(tracked, fps);
  const label = q === 'none' ? 'Cherche les cartes…' : q === 'slow' ? 'Suivi lent' : `${tracked} carte${tracked > 1 ? 's' : ''} suivie${tracked > 1 ? 's' : ''}`;
  return (
    <span className={`ar-pill ar-pill--${q}`} role="status" aria-live="polite" title={`${fps} résultats/s · ${latencyMs} ms par image`}>
      <i className="dot" />{label}
    </span>
  );
}

export function Preflight({ lab, busy, error, onCamera, onDemo, onBack }: { lab?: Lab; busy: boolean; error: string | null; onCamera(): void; onDemo(): void; onBack(): void }) {
  return (
    <div className="ar-pre theme-light">
      <ArtDefs />
      <header className="ar-pre__top"><IconButton icon="back" label="Retour" onClick={onBack} /></header>
      <div className="ar-pre__body">
        <div className="ar-pre__art" aria-hidden="true"><LabScene lab={lab?.id ?? 'tp1'} /></div>
        <span className="eyebrow">{lab ? `TP${lab.number} · ${lab.title}` : 'Mode libre'}</span>
        <h1>Prêt à scanner ?</h1>
        <ul className="ar-pre__checks">
          <li><Icon name="cards" />Cartes posées à plat, codes bien visibles</li>
          <li><Icon name="bolt" />Bien éclairé, sans reflet sur les cartes</li>
          <li><Icon name="target" />Téléphone à 20–40 cm, vous pouvez le bouger</li>
        </ul>
        {error && <div className="ar-error" role="alert"><Icon name="info" /><div><b>La caméra n’a pas démarré.</b><p>{error}</p></div></div>}
        <div className="ar-pre__cta">
          <Button variant="accent" size="lg" icon="scan" onClick={onCamera} disabled={busy}>{busy ? 'Démarrage…' : 'Démarrer la caméra'}</Button>
          <Button variant="secondary" size="lg" icon="play" onClick={onDemo} disabled={busy}>Table de démonstration</Button>
        </div>
        <p className="muted small">L’image de la caméra reste sur votre appareil : rien n’est envoyé.</p>
      </div>
    </div>
  );
}

export function EngineLoading() {
  return (
    <div className="ar-loading" role="status">
      <div className="spinner" />
      <div><b>Chargement du moteur de vision</b><p className="muted small">Une seule fois, environ 13 Mo.</p></div>
    </div>
  );
}

export function CoachMark() {
  return (
    <div className="ar-hint coach" role="status">
      <Icon name="cards" size={22} />
      <div><b>Pointez la caméra vers les cartes</b><p className="muted small">Codes bien visibles et bien éclairés. Bords contre bords pour relier.</p></div>
    </div>
  );
}

type Tab = 'mission' | 'mesures' | 'messages' | 'demo';

export function Sheet({ lab, ctx, doneIds, demo, demoTick, onDemoScene, onDemoAdd, completed, onFinish }: {
  lab?: Lab; ctx: LabCtx; doneIds: string[]; demo: DemoTable | null; demoTick: number; onDemoScene(id: string): void; onDemoAdd(id: number): void; completed: boolean; onFinish(): void;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('mission');
  const snap = useAr((s) => s.snapshot);
  const messages = useMemo(() => {
    const seen = new Set<string>();
    return (snap?.messages ?? []).filter((m) => (seen.has(m.text) ? false : (seen.add(m.text), true)));
  }, [snap?.messages]);
  const alerts = messages.filter((m) => m.severity !== 'info').length;
  const stepsDone = lab ? lab.steps.filter((s) => doneIds.includes(s.id)).length : 0;
  const current = lab?.steps.find((s) => !doneIds.includes(s.id));
  const supply = snap?.supply;
  const tabs: { id: Tab; label: string; badge?: number }[] = [{ id: 'mission', label: lab ? 'Mission' : 'Guide' }, { id: 'mesures', label: 'Mesures' }, { id: 'messages', label: 'Messages', badge: alerts }, ...(demo ? [{ id: 'demo' as Tab, label: 'Démo' }] : [])];

  return (
    <section className={`ar-sheet glass${open ? ' is-open' : ''}`} aria-label="Panneau d’informations">
      <button className="ar-sheet__peek" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="sheet__grab" />
        <span className="ar-sheet__summary">
          {completed ? <><Icon name="trophy" /><b>Mission accomplie</b></> : lab && current ? <><span className="step-badge num">{stepsDone + 1}/{lab.steps.length}</span><b>{current.title}</b></> : <><Icon name="eye" /><b>{lab ? 'Mission' : 'Mode libre'}</b></>}
          <span className="grow" />
          {supply?.present && <Chip tone={supply.tripped ? 'danger' : 'primary'} icon="bolt">{supply.tripped ? 'Coupée' : `${fmtA(supply.i)}`}</Chip>}
          <Icon name={open ? 'next' : 'next'} size={18} style={{ transform: `rotate(${open ? 90 : -90}deg)`, transition: 'transform .22s' }} />
        </span>
      </button>
      {open && (
        <div className="ar-sheet__body">
          <div className="ar-tabs" role="tablist">
            {tabs.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}{t.badge ? <i className="badge">{t.badge}</i> : null}</button>)}
          </div>
          {tab === 'mission' && (lab ? (
            <div className="stack" style={{ gap: 10 }}>
              <Progress value={lab.steps.length ? stepsDone / lab.steps.length : 0} />
              <ol className="steps steps--tight">
                {lab.steps.map((s, i) => {
                  const ok = doneIds.includes(s.id);
                  return <li key={s.id} className={`step${ok ? ' is-done' : ''}${current?.id === s.id ? ' is-current' : ''}`}><span className="step__num">{ok ? <Icon name="check" size={16} /> : i + 1}</span><div><h3>{s.title}</h3>{(current?.id === s.id || ok) && s.hint && <p className="muted small">{s.hint}</p>}</div></li>;
                })}
              </ol>
              {completed && <Button variant="accent" icon="trophy" onClick={onFinish}>Terminer la mission</Button>}
            </div>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              <p>Posez l’alimentation 12 V puis les autres cartes, <b>bords contre bords</b>. Une boucle fermée fait circuler le courant.</p>
              <p className="muted small">Remplacez une carte par une autre pour changer une valeur. Pour une pièce détruite, soulevez sa carte une seconde, ou touchez ↺.</p>
            </div>
          ))}
          {tab === 'mesures' && (
            <div className="meas">
              {supply?.present && <div className="meas__row"><span>{ctx.cards.map((id) => CARD_BY_MARKER.get(id)).find((c) => c?.kind === 'supply')?.label ?? 'Alimentation'}</span><span className="num">{supply.tripped ? 'coupée' : `${supply.v.toFixed(1)} V · ${fmtA(supply.i)}`}</span></div>}
              {ctx.cards.filter((id) => CARD_BY_MARKER.get(id)?.kind !== 'supply').map((id) => {
                const spec = CARD_BY_MARKER.get(id)!;
                const r = snap?.parts[partIdOf(spec)];
                const tone = STATE_TONE[r?.state ?? ''] ?? 'idle';
                return <div key={id} className="meas__row"><span>{spec.label}</span><span className="num"><i className={`tone tone--${tone}`} />{r ? readout(spec, r) || r.state : '—'}</span></div>;
              })}
              {ctx.cards.length === 0 && <p className="muted">Aucune carte suivie pour l’instant.</p>}
            </div>
          )}
          {tab === 'messages' && (messages.length ? <ul className="msgs">{messages.map((m, i) => <li key={i} className={m.severity}>{nice(m.text)}</li>)}</ul> : <p className="muted">Tout va bien : aucun message.</p>)}
          {tab === 'demo' && demo && (
            <div className="stack" style={{ gap: 10 }} data-tick={demoTick}>
              <div className="ar-demo__row">{Object.entries(DEMO_SCENES).map(([id, sc]) => <button key={id} className="btn btn--secondary btn--sm" onClick={() => onDemoScene(id)}>{sc.label}</button>)}</div>
              <div className="ar-demo__row">{CARDS.filter((c) => !demo.cards.has(c.markerId)).map((c) => <button key={c.markerId} className="btn btn--ghost btn--sm" onClick={() => onDemoAdd(c.markerId)}>+ {c.label}</button>)}</div>
              <p className="muted small">Glissez une carte · <kbd>R</kbd> tourne · molette ±15° · <kbd>Suppr</kbd> retire.</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function SideActions({ view, running, tripped, onView, onRun, onNew, onRearm, onSettings }: { view: 'normal' | 'voltage'; running: boolean; tripped: boolean; onView(): void; onRun(): void; onNew(): void; onRearm(): void; onSettings(): void }) {
  return (
    <div className="ar-side">
      <IconButton icon="bolt" label={view === 'voltage' ? 'Vue normale' : 'Vue tension'} on={view === 'voltage'} aria-pressed={view === 'voltage'} onClick={onView} />
      <IconButton icon={running ? 'pause' : 'play'} label={running ? 'Pause' : 'Reprendre'} onClick={onRun} />
      <IconButton icon="refresh" label="Composants neufs" onClick={onNew} />
      {tripped && <IconButton icon="flame" label="Réarmer l’alimentation" on onClick={onRearm} />}
      <IconButton icon="sliders" label="Réglages de la caméra" onClick={onSettings} />
    </div>
  );
}

export type { CardPose };
