import { useState } from 'react';
import { ArtVR } from '../../design/art';
import { Icon } from '../../design/icons';
import { Button, ScreenHeader, Segmented } from '../../design/ui';
import { PLAN_INFO, type Plan } from '../plans';
import { back } from '../router';
import { useApp } from '../store';

const ORDER: Plan[] = ['free', 'pro', 'teacher'];

export function ProScreen() {
  const plan = useApp((s) => s.plan);
  const set = useApp((s) => s.set);
  const say = useApp((s) => s.say);
  const [yearly, setYearly] = useState(true);
  const choose = (p: Plan) => { set({ plan: p }); say(p === 'free' ? 'Offre Gratuit' : `Bienvenue dans ${PLAN_INFO[p].name} !`); back('/'); };
  return (
    <>
      <ScreenHeader title="Offres" back={{ label: 'Retour', onClick: () => back('/') }} />
      <section className="prohero grain">
        <div className="prohero__art"><ArtVR /></div>
        <h2>Passez à la vitesse supérieure</h2>
        <p>Le VR en écran partagé, et pour les enseignants, vos propres TP.</p>
      </section>

      <Segmented<'m' | 'y'> label="Facturation" value={yearly ? 'y' : 'm'} onChange={(v) => setYearly(v === 'y')} options={[{ value: 'm', label: 'Mensuel' }, { value: 'y', label: 'Annuel · −2 mois' }]} />

      <div className="plans">
        {ORDER.map((p) => {
          const info = PLAN_INFO[p], current = plan === p;
          return (
            <article key={p} className={`plan plan--${p}${current ? ' is-current' : ''}`}>
              {p === 'pro' && <span className="plan__flag">Populaire</span>}
              <header>
                <div><h3>{info.name}</h3><span className="muted small">{info.tag}</span></div>
                <div className="plan__price"><b>{p === 'free' ? '0 €' : yearly ? info.yearly : info.price}</b><span>{p === 'free' ? 'pour toujours' : yearly ? 'par an' : 'par mois'}</span></div>
              </header>
              <ul>{info.perks.map((k) => <li key={k}><Icon name="check" size={18} />{k}</li>)}</ul>
              {current ? <Button variant="secondary" block disabled>Offre actuelle</Button>
                : <Button variant={p === 'free' ? 'secondary' : 'primary'} block onClick={() => choose(p)}>{p === 'free' ? 'Revenir à Gratuit' : `Choisir ${info.name}`}</Button>}
            </article>
          );
        })}
      </div>
      <p className="footer-note">Page de démonstration : aucun paiement n’est demandé, le choix s’applique à cet appareil.</p>
    </>
  );
}
