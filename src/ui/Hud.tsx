import { useMemo } from 'react';
import { E12_OHMS, PART_DEFS, PART_TYPES, type PartType } from '../core/parts';
import { PRESETS } from '../presets';
import { useStore, type ViewMode } from '../store';
import { WIRE_COLORS } from '../core/ops';
import { stripKey } from '../core/connectivity';

const fmtA = (a: number) => {
  const m = Math.abs(a);
  if (m < 1e-6) return '0 A';
  if (m < 1) return `${(a * 1000).toFixed(m < 0.01 ? 2 : 1)} mA`;
  return `${a.toFixed(m < 10 ? 2 : 1)} A`;
};
const fmtV = (v: number) => `${v.toFixed(Math.abs(v) < 10 ? 2 : 1)} V`;
const fmtOhm = (o: number) => (o >= 1000 ? `${o / 1000} kΩ` : `${o} Ω`);

const STATE_FR: Record<string, string> = {
  ok: 'normal', hot: 'chauffe', burned: 'grillé', on: 'allumée', off: 'éteinte', reversed: 'à l’envers',
  intact: 'intact', blown: 'fondu', closed: 'fermé', open: 'ouvert', pressed: 'appuyé', released: 'relâché',
  powered: 'alimenté', underpowered: 'sous-alimenté', destroyed: 'détruit', regulating: 'régule', dropout: 'décroche',
  unplaced: 'non posé', unsolved: 'sans solution',
};
const STATE_TONE: Record<string, string> = {
  burned: 'bad', blown: 'warn', destroyed: 'bad', hot: 'warn', reversed: 'warn', underpowered: 'warn', dropout: 'warn',
  on: 'good', powered: 'good', regulating: 'good', closed: 'good', pressed: 'good', ok: 'good', intact: 'good',
};

function Topbar() {
  const s = useStore();
  return (
    <header className="topbar">
      <div className="brand">EduMinds <span>· breadboard 3D</span></div>
      <label className="field">
        <span>Circuit</span>
        <select value={s.presetId} onChange={(e) => s.loadPreset(e.target.value)}>
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </label>
      <div className="group">
        <button className={s.running ? 'on' : ''} onClick={() => s.setRunning(!s.running)} title="Espace">{s.running ? '❚❚ Pause' : '▶ Lancer'}</button>
        <button onClick={s.resetParts} title="Pièces neuves : fusible, LED, résistance">↺ Pièces neuves</button>
        <button onClick={s.rearmSupply} disabled={!s.snapshot?.supply.tripped}>⏻ Réarmer</button>
      </div>
      <div className="seg" role="group" aria-label="Vitesse">
        {[0.25, 1, 4].map((v) => <button key={v} className={s.speed === v ? 'on' : ''} onClick={() => s.setSpeed(v)}>×{v}</button>)}
      </div>
      <div className="seg" role="group" aria-label="Vue">
        {(['normal', 'voltage', 'connections'] as ViewMode[]).map((v) => (
          <button key={v} className={s.view === v ? 'on' : ''} onClick={() => s.setView(v)}>{v === 'normal' ? 'Normal' : v === 'voltage' ? 'Tension' : 'Connexions'}</button>
        ))}
      </div>
      <div className="group">
        <button onClick={s.undo} disabled={!s.past.length} title="Ctrl+Z">↶</button>
        <button onClick={s.redo} disabled={!s.future.length} title="Ctrl+Y">↷</button>
        <button onClick={s.clear}>Vider</button>
      </div>
    </header>
  );
}

function Palette() {
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  const ohms = tool.kind === 'place' && typeof tool.params.resistance === 'number' ? tool.params.resistance : 1000;
  return (
    <aside className="panel left">
      <h3>Outils</h3>
      <button className={tool.kind === 'select' ? 'tool on' : 'tool'} onClick={() => setTool({ kind: 'select' })}>↖ Sélection <kbd>Esc</kbd></button>
      <button className={tool.kind === 'wire' ? 'tool on' : 'tool'} onClick={() => setTool({ kind: 'wire', from: null })}>〰 Fil <kbd>W</kbd></button>
      <h3>Pièces</h3>
      {PART_TYPES.map((t: PartType) => (
        <button key={t} className={tool.kind === 'place' && tool.type === t ? 'tool on' : 'tool'}
          onClick={() => setTool({ kind: 'place', type: t, rot: 0, params: t === 'resistor' ? { resistance: ohms } : {} })}>
          {PART_DEFS[t].label}
        </button>
      ))}
      {tool.kind === 'place' && tool.type === 'resistor' && (
        <label className="field stack">
          <span>Valeur</span>
          <select value={ohms} onChange={(e) => setTool({ ...tool, params: { resistance: Number(e.target.value) } })}>
            {E12_OHMS.map((o) => <option key={o} value={o}>{fmtOhm(o)}</option>)}
          </select>
        </label>
      )}
      <p className="hint">
        {tool.kind === 'place' && <>Cliquez un trou pour poser. <kbd>R</kbd> tourne la pièce. Vert = valide, rouge = impossible.</>}
        {tool.kind === 'wire' && <>Cliquez une première prise (trou ou borne de l’alimentation), puis la seconde.</>}
        {tool.kind === 'select' && <>Cliquez une pièce. Interrupteur : cliquez-le. Bouton : maintenez. Survolez un trou pour voir tout ce qui lui est relié.</>}
      </p>
    </aside>
  );
}

function Inspector() {
  const selected = useStore((s) => s.selected);
  const layout = useStore((s) => s.layout);
  const snap = useStore((s) => s.snapshot);
  const update = useStore((s) => s.updateParams);
  const remove = useStore((s) => s.removeSelected);
  const rotate = useStore((s) => s.rotateSelected);
  if (!selected) return <section className="card"><h3>Sélection</h3><p className="muted">Rien de sélectionné.</p></section>;
  if (selected.kind === 'wire') {
    const w = layout.wires[selected.id];
    if (!w) return null;
    return (
      <section className="card">
        <h3>Fil {w.id}</h3>
        <p className="muted">{w.a} → {w.b}</p>
        <div className="swatches">
          {WIRE_COLORS.map((c) => (
            <button key={c} className="swatch" style={{ background: c }} aria-label={c} onClick={() => useStore.setState({ layout: { ...layout, wires: { ...layout.wires, [w.id]: { ...w, color: c } } } })} />
          ))}
        </div>
        <button className="danger" onClick={remove}>Supprimer <kbd>Suppr</kbd></button>
      </section>
    );
  }
  const part = layout.parts[selected.id];
  if (!part) return null;
  const r = snap?.parts[part.id];
  const p = part.params;
  return (
    <section className="card">
      <h3>{part.id} <span className="muted">· {PART_DEFS[part.type].label}</span></h3>
      {r && <p><span className={`badge ${STATE_TONE[r.state] ?? ''}`}>{STATE_FR[r.state] ?? r.state}</span></p>}
      {r && (
        <dl className="readout">
          <dt>Tension</dt><dd>{fmtV(r.v)}</dd>
          <dt>Courant</dt><dd>{fmtA(r.i)}</dd>
          <dt>Puissance</dt><dd>{r.p.toFixed(r.p < 1 ? 3 : 2)} W</dd>
          {part.type === 'resistor' && (<><dt>Température</dt><dd>{r.temp.toFixed(0)} °C</dd></>)}
          {(part.type === 'led' || part.type === 'fuse') && (<><dt>Contrainte</dt><dd>{Math.round(r.damage * 100)} %</dd></>)}
        </dl>
      )}
      {part.type === 'resistor' && (
        <label className="field stack"><span>Valeur</span>
          <select value={p.resistance as number} onChange={(e) => update(part.id, { resistance: Number(e.target.value) })}>
            {[...new Set([...E12_OHMS, p.resistance as number])].sort((a, b) => a - b).map((o) => <option key={o} value={o}>{fmtOhm(o)}</option>)}
          </select>
        </label>
      )}
      {part.type === 'pot' && (
        <label className="field stack"><span>Curseur : {Math.round((p.wiper as number) * 100)} %</span>
          <input type="range" min={0.02} max={0.98} step={0.01} value={p.wiper as number} onChange={(e) => update(part.id, { wiper: Number(e.target.value) }, false)} />
        </label>
      )}
      {part.type === 'switch' && <button onClick={() => update(part.id, { closed: !p.closed })}>{p.closed ? 'Ouvrir' : 'Fermer'}</button>}
      {typeof p.span === 'number' && (
        <div className="row">
          <span className="muted">Écart des pattes : {p.span} trous</span>
          <button onClick={() => update(part.id, { span: Math.max(PART_DEFS[part.type].spanParam!.min, (p.span as number) - 1) })}>−</button>
          <button onClick={() => update(part.id, { span: Math.min(PART_DEFS[part.type].spanParam!.max, (p.span as number) + 1) })}>+</button>
        </div>
      )}
      <div className="row">
        <button onClick={rotate}>⟳ Tourner <kbd>R</kbd></button>
        <button className="danger" onClick={remove}>Supprimer <kbd>Suppr</kbd></button>
      </div>
    </section>
  );
}

function Messages() {
  const messages = useStore((s) => s.snapshot?.messages);
  const unique = useMemo(() => {
    const seen = new Set<string>();
    return (messages ?? []).filter((m) => (seen.has(m.text) ? false : (seen.add(m.text), true)));
  }, [messages]);
  return (
    <section className="card">
      <h3>Messages</h3>
      {unique.length === 0 ? <p className="muted">Tout va bien.</p> : (
        <ul className="msgs">{unique.map((m, i) => <li key={i} className={m.severity}>{m.text}</li>)}</ul>
      )}
    </section>
  );
}

function SupplyCard() {
  const sup = useStore((s) => s.snapshot?.supply);
  if (!sup?.present) return <section className="card"><h3>Alimentation 12 V</h3><p className="muted">Reliez les bornes + et − à la plaque avec des fils.</p></section>;
  return (
    <section className="card">
      <h3>Alimentation 12 V</h3>
      <dl className="readout"><dt>Sortie</dt><dd>{sup.tripped ? 'coupée' : fmtV(sup.v)}</dd><dt>Courant</dt><dd>{fmtA(sup.i)}</dd></dl>
    </section>
  );
}

function HoverInfo() {
  const hover = useStore((s) => s.hover);
  const analysis = useStore((s) => s.analysis);
  const snap = useStore((s) => s.snapshot);
  const toast = useStore((s) => s.toast);
  const net = hover ? analysis.netOf(hover) : null;
  const key = hover ? stripKey(hover) : null;
  return (
    <div className="statusbar">
      {toast ? <span className="toast">{toast}</span> : hover ? (
        <span>{hover.replace('bb:', '').replace('sup:', 'borne ')} · {key?.startsWith('bb:rail') ? `rail ${key.slice(8)}` : key?.startsWith('bb:') ? `bande col. ${key.split(':')[1]}` : 'alimentation'}
          {net !== null && snap ? ` · ${fmtV(snap.netV[net] ?? 0)}` : ' · non reliée'}</span>
      ) : <span className="muted">Molette : zoom · glisser : tourner · clic droit : déplacer</span>}
    </div>
  );
}

export function Hud() {
  return (
    <>
      <Topbar />
      <Palette />
      <aside className="panel right">
        <SupplyCard />
        <Inspector />
        <Messages />
      </aside>
      <HoverInfo />
    </>
  );
}
