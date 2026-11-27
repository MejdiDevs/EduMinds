import { Icon } from '../../design/icons';
import { Button, ActionBar, Chip, Progress, ScreenHeader } from '../../design/ui';
import { PARTS, partImage, shortLabel } from '../../ar/catalog';
import { allLabs, labById, labProgress, type Lab } from '../labs';
import { usePlan } from '../plans';
import { PlanTag } from '../../design/Upsell';
import { back, go } from '../router';
import { useApp } from '../store';

/** a small ring showing how far a TP is; a check when it is done */
export function ProgressRing({ value, size = 44 }: { value: number; size?: number }) {
  const r = (size - 6) / 2, c = 2 * Math.PI * r;
  return (
    <span className="b-ring" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity=".16" strokeWidth="4" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${c * value} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray var(--t-slow) var(--ease)' }} />
      </svg>
      {value >= 1 ? <Icon name="check" size={18} /> : <Icon name="next" size={16} />}
    </span>
  );
}

export function TpCard({ lab: l, compact }: { lab: Lab; compact?: boolean }) {
  const progress = useApp((s) => s.progress);
  const p = labProgress(l, progress[l.id]);
  return (
    <button className={`b-tp${compact ? ' b-tp--compact' : ''}${l.available ? '' : ' is-soon'}`} data-tone={(l.number - 1) % 3} onClick={() => l.available && go(`/labs/${l.id}`)} disabled={!l.available} aria-label={`TP ${l.number} : ${l.title}`}>
      <span className="b-num b-num--lg">{l.number}</span>
      <span className="b-tp__body">
        <b>{l.title}</b>
        {!compact && <span className="b-tp__sum">{l.summary || l.objective}</span>}
        <span className="b-tp__meta">
          {l.available ? <Chip tone={p === 1 ? 'primary' : undefined} icon={p === 1 ? 'check' : undefined}>{p === 1 ? 'Terminé' : `${l.minutes} min`}</Chip> : <Chip tone="warm">Bientôt</Chip>}
          <Chip>{l.level}</Chip>
          {l.custom && <Chip tone="accent">Mon TP</Chip>}
        </span>
      </span>
      {!compact && l.available && <ProgressRing value={p} />}
      {compact && l.available && p > 0 && <span className="b-tp__bar"><i style={{ width: `${Math.round(p * 100)}%` }} /></span>}
    </button>
  );
}

export function Labs() {
  const custom = useApp((s) => s.customLabs);
  const openUpsell = useApp((s) => s.openUpsell);
  const { can } = usePlan();
  const labs = allLabs(custom);
  return (
    <>
      <ScreenHeader title="Travaux pratiques" subtitle="Des missions guidées, vérifiées en direct." />
      <div className="b-list">{labs.map((l) => <TpCard key={l.id} lab={l} />)}</div>
      {can('author')
        ? <button className="b-row" onClick={() => go('/enseignant/nouveau')}><span className="item__ico item__ico--sky"><Icon name="plus" size={20} /></span><span className="grow"><b>Créer un TP</b><span>Vos composants, vos étapes, votre classe.</span></span><Icon name="next" size={18} /></button>
        : <button className="b-row b-row--soft" onClick={() => openUpsell('author')}><span className="item__ico item__ico--amber"><Icon name="edit" size={20} /></span><span className="grow"><b>Créez vos propres TP</b><span>Pour les enseignants.</span></span><PlanTag plan="teacher" /></button>}
    </>
  );
}

export function LabDetail({ id }: { id: string }) {
  const custom = useApp((s) => s.customLabs);
  const lab = labById(id, custom);
  const progress = useApp((s) => s.progress);
  if (!lab) return <div className="empty"><h3>TP introuvable</h3><Button onClick={() => go('/labs')}>Retour aux TP</Button></div>;
  const done = progress[lab.id] ?? [];
  const p = labProgress(lab, done);
  const parts = lab.cards.map((i) => PARTS.find((c) => c.markerId === i)).filter((c): c is NonNullable<typeof c> => !!c);
  const count = done.filter((d) => lab.steps.some((s) => s.id === d)).length;
  return (
    <>
      <ScreenHeader title={lab.title} back={{ label: 'TP', onClick: () => back('/labs') }} subtitle={`TP ${lab.number} · ${lab.level} · ${lab.minutes} min`} />
      <section className="b-brief">
        <p>{lab.objective}</p>
        <div className="row"><div className="grow"><Progress value={p} /></div><span className="b-brief__n num">{count}/{lab.steps.length}</span></div>
      </section>

      <section className="section">
        <div className="section-label">Mission</div>
        <div className="timeline">
          {lab.steps.map((s, i) => {
            const ok = done.includes(s.id);
            return (
              <div key={s.id} className={`tstep${ok ? ' is-done' : ''}`}>
                <span className="tstep__n">{ok ? <Icon name="check" size={18} /> : i + 1}</span>
                <div><h3>{s.title}</h3>{s.hint && <p>{s.hint}</p>}</div>
              </div>
            );
          })}
        </div>
      </section>

      {parts.length > 0 && (
        <section className="section">
          <div className="section-label">Composants</div>
          <div className="b-parts">
            {parts.map((c) => <div key={c.markerId} className="b-part"><img src={partImage(c.markerId)} alt="" draggable={false} loading="lazy" /><span>{shortLabel(c)}</span></div>)}
          </div>
        </section>
      )}

      <ActionBar>
        <Button variant="primary" size="lg" icon="play" onClick={() => go(`/atelier?lab=${lab.id}`)} disabled={!lab.available}>{lab.available ? (p > 0 && p < 1 ? 'Reprendre' : 'Commencer') : 'Bientôt disponible'}</Button>
      </ActionBar>
    </>
  );
}
