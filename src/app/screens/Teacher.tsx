import { useMemo, useState } from 'react';
import { CARDS, CARD_BY_MARKER } from '../../ar/cards';
import { LabScene } from '../../design/art';
import { Icon } from '../../design/icons';
import { Button, EmptyState, Item, ScreenHeader, Segmented } from '../../design/ui';
import { PlanTag } from '../../design/Upsell';
import { allLabs, labProgress, type Cond, type CustomLab, type CustomStep } from '../labs';
import { usePlan } from '../plans';
import { back, go } from '../router';
import { useApp } from '../store';
import { initials } from './Account';

const CLASS_CODE = 'K7P2QM';
const STUDENTS = [['Camille Martin', 100, 4], ['Noah Bernard', 75, 3], ['Inès Lefèvre', 50, 2], ['Yanis Haddad', 25, 1], ['Léa Dubois', 0, 0]] as const;

const STATES: Record<string, [string, string][]> = {
  led: [['on', 'allumée'], ['burned', 'grillée'], ['reversed', 'à l’envers']],
  resistor: [['ok', 'normale'], ['hot', 'chauffe'], ['burned', 'brûlée']],
  fuse: [['intact', 'intact'], ['blown', 'fondu']],
  sensor: [['powered', 'alimenté'], ['destroyed', 'détruit']],
  regulator: [['regulating', 'régule'], ['dropout', 'décroche']],
  switch: [['closed', 'fermé'], ['open', 'ouvert']],
  button: [['pressed', 'appuyé'], ['open', 'relâché']],
};

function Locked() {
  const openUpsell = useApp((s) => s.openUpsell);
  return (
    <>
      <ScreenHeader title="Enseignant" back={{ label: 'Retour', onClick: () => back('/') }} />
      <EmptyState icon="lock" title="Réservé à l’offre Enseignant" action={<Button variant="primary" onClick={() => openUpsell('author')}>Découvrir</Button>}>Créez vos propres TP et suivez votre classe.</EmptyState>
    </>
  );
}

export function TeacherHome() {
  const { can } = usePlan();
  const custom = useApp((s) => s.customLabs);
  const set = useApp((s) => s.set);
  const say = useApp((s) => s.say);
  if (!can('author')) return <Locked />;
  const mine = allLabs(custom).filter((l) => l.custom);
  return (
    <>
      <ScreenHeader title="Espace enseignant" back={{ label: 'Retour', onClick: () => back('/') }} subtitle="Vos TP et votre classe." />
      <section className="classcode grain"><span>Code de classe</span><b>{CLASS_CODE}</b><span>À donner à vos élèves à l’inscription</span></section>

      <section className="section">
        <div className="row row--between"><div className="section-label" style={{ marginBottom: 0 }}>Mes TP</div><PlanTag plan="teacher">Créateur</PlanTag></div>
        <div className="group" style={{ marginTop: 'var(--s2)' }}>
          {mine.length === 0 && <Item icon={<Icon name="lab" size={20} />} tone="sky" title="Aucun TP pour l’instant" sub="Créez le premier en quelques minutes" />}
          {mine.map((l) => {
            const c = custom.find((x) => x.id === l.id)!;
            return <Item key={l.id} icon={<span style={{ fontWeight: 700, fontSize: 13 }}>TP{l.number}</span>} tone="navy" title={l.title} sub={`${l.steps.length} étapes · ${l.cards.length} composants${c.shared ? ' · partagé' : ''}`} chevron onClick={() => go(`/enseignant/${l.id}`)} />;
          })}
          <Item icon={<Icon name="plus" size={20} />} tone="amber" title="Créer un TP" chevron onClick={() => go('/enseignant/nouveau')} />
        </div>
      </section>

      <section className="section">
        <div className="section-label">Élèves · démonstration</div>
        <div className="group">
          {STUDENTS.map(([name, pct, steps]) => (
            <div key={name} className="student">
              <span className="avatar">{initials(name)}</span>
              <span><b style={{ fontWeight: 600 }}>{name}</b><span className="muted small" style={{ display: 'block' }}>{steps} étape{steps > 1 ? 's' : ''} sur 4 · TP1</span></span>
              <span className="pct">{pct} %</span>
            </div>
          ))}
        </div>
        <p className="group-note">Données d’exemple : le suivi réel arrivera avec les comptes.</p>
      </section>
      <div className="group"><Item icon={<Icon name="share" size={20} />} tone="sky" title="Copier le code de classe" onClick={() => { try { void navigator.clipboard?.writeText(CLASS_CODE); } catch { /* ignore */ } say('Code copié'); }} /><Item danger title="Quitter l’offre Enseignant (démo)" onClick={() => { set({ plan: 'free' }); go('/'); }} /></div>
    </>
  );
}

const blank = (): CustomLab => ({ id: `u${Date.now().toString(36)}`, title: '', summary: '', objective: '', level: 'Débutant', minutes: 15, cards: [1], steps: [], shared: false, updated: Date.now() });
const newStep = (): CustomStep => ({ id: `s${Math.random().toString(36).slice(2, 7)}`, title: '', hint: '', cond: { kind: 'has', cards: [] } });

export function LabEditor({ id }: { id?: string }) {
  const { can } = usePlan();
  const custom = useApp((s) => s.customLabs);
  const set = useApp((s) => s.set);
  const say = useApp((s) => s.say);
  const existing = id ? custom.find((c) => c.id === id) : undefined;
  const [d, setD] = useState<CustomLab>(() => existing ?? { ...blank(), steps: [newStep()] });
  const [err, setErr] = useState('');
  const chosen = useMemo(() => d.cards.map((i) => CARD_BY_MARKER.get(i)!).filter(Boolean), [d.cards]);
  if (!can('author')) return <Locked />;

  const patch = (p: Partial<CustomLab>) => setD((x) => ({ ...x, ...p }));
  const patchStep = (i: number, p: Partial<CustomStep>) => setD((x) => ({ ...x, steps: x.steps.map((s, k) => (k === i ? { ...s, ...p } : s)) }));
  const move = (i: number, dir: -1 | 1) => setD((x) => { const s = [...x.steps]; const j = i + dir; if (j < 0 || j >= s.length) return x; [s[i], s[j]] = [s[j], s[i]]; return { ...x, steps: s }; });
  const toggleCard = (m: number) => patch({ cards: d.cards.includes(m) ? d.cards.filter((c) => c !== m) : [...d.cards, m] });
  const setKind = (i: number, kind: Cond['kind']) => patchStep(i, { cond: kind === 'has' ? { kind, cards: [] } : kind === 'links' ? { kind, min: 2 } : { kind, card: d.cards[0] ?? 1, state: STATES[CARD_BY_MARKER.get(d.cards[0] ?? 1)?.kind ?? 'led']?.[0][0] ?? 'on' } });

  const save = (thenTest = false) => {
    if (!d.title.trim()) return setErr('Donnez un titre à votre TP.');
    if (!d.cards.length) return setErr('Choisissez au moins un composant.');
    if (!d.steps.length || d.steps.some((s) => !s.title.trim())) return setErr('Chaque étape a besoin d’un titre.');
    const next = { ...d, title: d.title.trim(), updated: Date.now() };
    set({ customLabs: existing ? custom.map((c) => (c.id === next.id ? next : c)) : [...custom, next] });
    say(existing ? 'TP enregistré' : 'TP créé');
    go(thenTest ? `/ar?lab=${next.id}&demo=custom` : '/enseignant');
  };
  const remove = () => { set({ customLabs: custom.filter((c) => c.id !== d.id) }); say('TP supprimé'); go('/enseignant'); };

  return (
    <>
      <ScreenHeader title={existing ? 'Modifier le TP' : 'Nouveau TP'} back={{ label: 'Annuler', onClick: () => back('/enseignant') }} />
      <div className="editor">
        <section className="section">
          <div className="section-label">Le TP</div>
          <div className="stepedit">
            <label className="input"><span>Titre</span><input value={d.title} onChange={(e) => patch({ title: e.target.value })} placeholder="Ex. Diviseur de tension" /></label>
            <label className="input"><span>Résumé (une phrase)</span><input value={d.summary} onChange={(e) => patch({ summary: e.target.value })} placeholder="Ce que les élèves vont faire" /></label>
            <label className="input"><span>Objectif</span><textarea className="textarea" value={d.objective} onChange={(e) => patch({ objective: e.target.value })} placeholder="Ce qu’ils doivent comprendre à la fin" /></label>
            <div className="field"><span className="small muted" style={{ fontWeight: 600 }}>Niveau</span><Segmented<CustomLab['level']> label="Niveau" value={d.level} onChange={(level) => patch({ level })} options={[{ value: 'Débutant', label: 'Débutant' }, { value: 'Intermédiaire', label: 'Intermédiaire' }]} /></div>
            <div className="row row--between"><span className="item__title">Durée</span><span className="stepper"><button className="icon-btn icon-btn--sm" aria-label="Moins" onClick={() => patch({ minutes: Math.max(5, d.minutes - 5) })}><Icon name="down" size={16} /></button><b>{d.minutes} min</b><button className="icon-btn icon-btn--sm" aria-label="Plus" onClick={() => patch({ minutes: Math.min(90, d.minutes + 5) })}><Icon name="up" size={16} /></button></span></div>
          </div>
        </section>

        <section className="section">
          <div className="section-label">Composants utilisés · {d.cards.length}</div>
          <div className="pick">
            {CARDS.map((c) => <button key={c.markerId} aria-pressed={d.cards.includes(c.markerId)} onClick={() => toggleCard(c.markerId)} aria-label={c.label}><img src={`/parts/${c.markerId}.png`} alt="" loading="lazy" /><span>{c.label}</span></button>)}
          </div>
        </section>

        <section className="section">
          <div className="section-label">Étapes · {d.steps.length}</div>
          <div className="stack">
            {d.steps.map((s, i) => (
              <div key={s.id} className="stepedit">
                <div className="stepedit__head"><b>Étape {i + 1}</b>
                  <button className="icon-btn icon-btn--sm" aria-label="Monter" onClick={() => move(i, -1)} disabled={i === 0}><Icon name="up" size={16} /></button>
                  <button className="icon-btn icon-btn--sm" aria-label="Descendre" onClick={() => move(i, 1)} disabled={i === d.steps.length - 1}><Icon name="down" size={16} /></button>
                  <button className="icon-btn icon-btn--sm" aria-label="Supprimer l’étape" onClick={() => patch({ steps: d.steps.filter((_, k) => k !== i) })}><Icon name="trash" size={16} /></button>
                </div>
                <label className="input"><span>Titre</span><input value={s.title} onChange={(e) => patchStep(i, { title: e.target.value })} placeholder="Ex. Placez la résistance" /></label>
                <label className="input"><span>Indice (facultatif)</span><input value={s.hint} onChange={(e) => patchStep(i, { hint: e.target.value })} placeholder="Une aide pour l’élève" /></label>
                <label className="input"><span>L’étape est réussie quand…</span>
                  <select className="select" value={s.cond.kind} onChange={(e) => setKind(i, e.target.value as Cond['kind'])}>
                    <option value="has">des composants sont placés</option><option value="links">le circuit est relié</option><option value="state">un composant est dans un état</option>
                  </select></label>
                {s.cond.kind === 'has' && <div className="pick">{chosen.map((c) => { const on = (s.cond as Extract<Cond, { kind: 'has' }>).cards.includes(c.markerId); return <button key={c.markerId} aria-pressed={on} onClick={() => patchStep(i, { cond: { kind: 'has', cards: on ? (s.cond as Extract<Cond, { kind: 'has' }>).cards.filter((m) => m !== c.markerId) : [...(s.cond as Extract<Cond, { kind: 'has' }>).cards, c.markerId] } })}><img src={`/parts/${c.markerId}.png`} alt="" /><span>{c.label}</span></button>; })}</div>}
                {s.cond.kind === 'links' && <div className="row row--between"><span>Liaisons minimum</span><span className="stepper"><button className="icon-btn icon-btn--sm" aria-label="Moins" onClick={() => patchStep(i, { cond: { kind: 'links', min: Math.max(1, (s.cond as { min: number }).min - 1) } })}><Icon name="down" size={16} /></button><b>{(s.cond as { min: number }).min}</b><button className="icon-btn icon-btn--sm" aria-label="Plus" onClick={() => patchStep(i, { cond: { kind: 'links', min: Math.min(12, (s.cond as { min: number }).min + 1) } })}><Icon name="up" size={16} /></button></span></div>}
                {s.cond.kind === 'state' && (() => {
                  const cond = s.cond as Extract<Cond, { kind: 'state' }>;
                  const spec = CARD_BY_MARKER.get(cond.card);
                  const opts = STATES[spec?.kind ?? 'led'] ?? STATES.led;
                  return <div className="stack">
                    <select className="select" aria-label="Composant" value={cond.card} onChange={(e) => { const m = Number(e.target.value); patchStep(i, { cond: { kind: 'state', card: m, state: (STATES[CARD_BY_MARKER.get(m)?.kind ?? 'led'] ?? STATES.led)[0][0] } }); }}>{chosen.map((c) => <option key={c.markerId} value={c.markerId}>{c.label}</option>)}</select>
                    <select className="select" aria-label="État" value={cond.state} onChange={(e) => patchStep(i, { cond: { ...cond, state: e.target.value } })}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  </div>;
                })()}
              </div>
            ))}
            <Button variant="secondary" icon="plus" block onClick={() => patch({ steps: [...d.steps, newStep()] })}>Ajouter une étape</Button>
          </div>
        </section>

        <div className="group"><Item icon={<Icon name="users" size={20} />} tone="sky" title="Partager avec ma classe" sub={`Code ${CLASS_CODE}`} end={<label className="switch"><input type="checkbox" role="switch" aria-label="Partager" checked={d.shared} onChange={(e) => patch({ shared: e.target.checked })} /><span /></label>} /></div>
        {err && <p role="alert" className="small" style={{ color: 'var(--danger)', fontWeight: 600 }}>{err}</p>}
        <div className="stack">
          <Button variant="primary" size="lg" block onClick={() => save(false)}>{existing ? 'Enregistrer' : 'Créer le TP'}</Button>
          <Button variant="secondary" block icon="scan" onClick={() => save(true)}>Enregistrer et tester en AR</Button>
          {existing && <Button variant="danger" block onClick={remove}>Supprimer ce TP</Button>}
        </div>
      </div>
    </>
  );
}

export { labProgress, LabScene };
