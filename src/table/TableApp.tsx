import { useCallback, useEffect, useRef, useState } from 'react';
import { CARDS, CARD_BY_MARKER, type CardSpec } from '../ar/cards';
import { DEMO_SCENES } from '../ar/demoTable';
import { Icon } from '../design/icons';
import { Button, IconButton, Segmented, Switch } from '../design/ui';
import { TableScene, type TableCard, type TableView } from './TableScene';

const GROUPS: { title: string; match: (c: CardSpec) => boolean }[] = [
  { title: 'Alimentation', match: (c) => c.kind === 'supply' },
  { title: 'Résistances', match: (c) => c.kind === 'resistor' && c.model !== 'wire' },
  { title: 'LED et capteurs', match: (c) => ['led', 'sensor', 'regulator', 'pot'].includes(c.kind) },
  { title: 'Interrupteurs, fusible', match: (c) => ['switch', 'button', 'fuse'].includes(c.kind) },
  { title: 'Fils (cavaliers)', match: (c) => c.model === 'wire' },
];
interface Detect { found: number; expected: number; missing: number[]; ms: number }

export function TableApp({ onExit }: { onExit?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<TableScene | null>(null);
  const [, bump] = useState(0);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(true);
  const [detect, setDetect] = useState<Detect | null>(null);
  const refresh = useCallback(() => bump((n) => n + 1), []);

  useEffect(() => {
    const s = new TableScene(host.current!);
    scene.current = s;
    s.onChange = refresh;
    (async () => {
      await s.init();
      await s.setCards(TableScene.saved() ?? DEMO_SCENES.tp1.cards);
      const t: Record<number, string> = {};
      for (const c of CARDS) t[c.markerId] = await s.thumb(c.markerId);
      setThumbs(t);
      if (import.meta.env.DEV) (window as unknown as { __table: unknown }).__table = s;
      refresh();
    })();
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === 'r') s.rotateSelected(90);
      else if (k === 'q') s.rotateSelected(-15);
      else if (k === 'e') s.rotateSelected(15);
      else if (k === 'delete' || k === 'backspace') s.removeSelected();
      else if (k === 'h') setHidden((v) => !v);
      else if (k === '1') s.setView('2d');
      else if (k === '2') s.setView('3d');
      else if (k === 'f') void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
      else if (k === 'escape') s.select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); s.dispose(); scene.current = null; };
  }, [refresh]);

  const s = scene.current;
  const on = new Set(s ? [...s.cards.keys()] : []);
  const sel = s?.selected != null ? CARD_BY_MARKER.get(s.selected) : undefined;
  const view: TableView = s?.view ?? '2d';
  const toggle = (k: 'snap' | 'showPorts' | 'showLinks') => { if (!s) return; s[k] = !s[k]; s.refreshOverlay(); refresh(); };

  return (
    <div className="tb-root">
      <div ref={host} className={`tb-stage${hidden ? ' full' : ''}`} />
      {hidden ? (
        <button className="tb-show icon-btn" onClick={() => setHidden(false)} aria-label="Afficher l’interface (H)"><Icon name="list" /></button>
      ) : (
        <aside className={`tb-panel glass${open ? '' : ' is-closed'}`} aria-label="Outils de la table">
          <header className="tb-head">
            {onExit && <IconButton icon="back" label="Retour" small onClick={onExit} />}
            <div className="grow"><span className="eyebrow">Table de cartes</span><h2>Montrer les cartes à l’écran</h2></div>
            <button className="tb-toggle icon-btn icon-btn--sm" onClick={() => setOpen(!open)} aria-label={open ? 'Réduire' : 'Déplier'}><Icon name="next" size={16} style={{ transform: `rotate(${open ? 90 : -90}deg)` }} /></button>
          </header>
          {open && (
            <div className="tb-body">
              <p className="muted small">Affichez cette page en grand, luminosité au maximum, et pointez la caméra du téléphone vers l’écran.</p>

              <div className="row wrap">
                <Segmented<TableView> label="Vue" value={view} onChange={(v) => s?.setView(v)} options={[{ value: '2d', label: 'Plan 2D' }, { value: '3d', label: 'Vue 3D' }]} />
                {view === '3d' && <Button variant="ghost" size="sm" onClick={() => s?.resetCamera()}>Recentrer</Button>}
              </div>

              <div className="field">
                <label htmlFor="scene">Montage prêt</label>
                <select id="scene" className="tb-select" defaultValue="" onChange={(e) => { if (e.target.value) void s?.setCards(DEMO_SCENES[e.target.value].cards.map((c): TableCard => ({ ...c }))); e.target.value = ''; }}>
                  <option value="" disabled>Choisir…</option>
                  {Object.entries(DEMO_SCENES).map(([id, sc]) => <option key={id} value={id}>{sc.label}</option>)}
                </select>
              </div>

              <section className="tb-sel card card--flat">
                {sel && s?.selected != null ? (
                  <>
                    <div><b>{sel.label}</b><div className="muted small">code {sel.markerId} · {sel.ref}</div></div>
                    <div className="row wrap">
                      <Button variant="secondary" size="sm" onClick={() => s.rotateSelected(-90)}>⟲ 90°</Button>
                      <Button variant="secondary" size="sm" onClick={() => s.rotateSelected(-15)}>−15°</Button>
                      <Button variant="secondary" size="sm" onClick={() => s.rotateSelected(15)}>+15°</Button>
                      <Button variant="secondary" size="sm" onClick={() => s.rotateSelected(90)}>⟳ 90°</Button>
                    </div>
                    <div className="row wrap"><Button variant="ghost" size="sm" onClick={() => s.snapSelected()}>Aimanter au voisin</Button><Button variant="danger" size="sm" onClick={() => s.removeSelected()}>Retirer</Button></div>
                  </>
                ) : <p className="muted small">Cliquez une carte pour la sélectionner. Glissez pour la déplacer ; double-clic ou <kbd>R</kbd> pour la tourner.</p>}
              </section>

              <h3>Ajouter une carte</h3>
              {GROUPS.map((g) => {
                const items = CARDS.filter((c) => g.match(c) && !on.has(c.markerId));
                if (!items.length) return null;
                return (
                  <div key={g.title} className="tb-group"><small className="muted">{g.title}</small>
                    <div className="tb-cards">{items.map((c) => (
                      <button key={c.markerId} className="tb-card" title={`${c.label} (code ${c.markerId})`} onClick={() => void s?.add({ markerId: c.markerId })}>
                        {thumbs[c.markerId] ? <img src={thumbs[c.markerId]} alt="" /> : <span className="ph" />}<span>{c.label}</span>
                      </button>
                    ))}</div>
                  </div>
                );
              })}
              {on.size === CARDS.length && <p className="muted small">Toutes les cartes sont sur la table.</p>}

              <h3>Options</h3>
              <div className="list-row"><span className="grow">Aimanter les bords en glissant</span><Switch label="Aimanter" checked={s?.snap ?? true} onChange={() => toggle('snap')} /></div>
              <div className="list-row"><span className="grow">Montrer les prises</span><Switch label="Prises" checked={s?.showPorts ?? false} onChange={() => toggle('showPorts')} /></div>
              <div className="list-row"><span className="grow">Montrer les liaisons</span><Switch label="Liaisons" checked={s?.showLinks ?? false} onChange={() => toggle('showLinks')} /></div>

              <h3>Lisibilité</h3>
              <Button variant="secondary" icon="target" onClick={() => { if (!s) return; const r = s.detect(); setDetect({ found: r.found.length, expected: r.expected.length, missing: r.missing, ms: r.ms }); }}>Tester la lisibilité des codes</Button>
              {detect && <p className={`tb-detect ${detect.missing.length ? 'bad' : 'ok'}`}>{detect.found}/{detect.expected} codes lisibles ({detect.ms} ms){detect.missing.length ? ` · illisibles : ${detect.missing.join(', ')}. Agrandissez la fenêtre, passez en plein écran ou montez la luminosité.` : ' · le téléphone devrait les lire.'}</p>}

              <div className="row wrap" style={{ marginTop: 8 }}>
                <Button variant="ghost" size="sm" icon="expand" onClick={() => void document.documentElement.requestFullscreen?.()}>Plein écran</Button>
                <Button variant="ghost" size="sm" onClick={() => setHidden(true)}>Masquer l’interface <kbd>H</kbd></Button>
                <Button variant="danger" size="sm" onClick={() => void s?.setCards([])}>Tout retirer</Button>
              </div>
              <p className="muted small">La disposition est conservée sur cet appareil.</p>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
