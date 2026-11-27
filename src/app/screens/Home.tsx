import { Icon } from '../../design/icons';
import { BrandLogo } from '../../design/Logo';
import { Button, Chip } from '../../design/ui';
import { allLabs, labProgress } from '../labs';
import { usePlan } from '../plans';
import { PlanTag } from '../../design/Upsell';
import { ArtVR } from '../../design/art';
import { go } from '../router';
import { useApp } from '../store';
import { initials } from './Account';
import { ProgressRing, TpCard } from './Labs';

export function Home() {
  const progress = useApp((s) => s.progress);
  const user = useApp((s) => s.user);
  const install = useApp((s) => s.installEvent);
  const installed = useApp((s) => s.installed);
  const dismissed = useApp((s) => s.installDismissed);
  const set = useApp((s) => s.set);
  const online = useApp((s) => s.online);
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !installed;
  const custom = useApp((s) => s.customLabs);
  const nudgeAt = useApp((s) => s.proNudgeAt);
  const { plan, isFree } = usePlan();
  const labs = allLabs(custom);
  const available = labs.filter((l) => l.available);
  const showNudge = isFree && Date.now() - nudgeAt > 7 * 864e5;
  const next = available.find((l) => labProgress(l, progress[l.id]) < 1) ?? available[0];
  const np = next ? labProgress(next, progress[next.id]) : 0;

  return (
    <>
      <header className="b-top">
        <BrandLogo variant="horizontal" height={40} />
        <span className="row">
          {!online && <Chip tone="accent" icon="offline">Hors ligne</Chip>}
          {plan !== 'free' && <PlanTag plan={plan} />}
          <button className={`avatar${user ? '' : ' avatar--guest'}`} aria-label="Compte" onClick={() => go('/compte')}>{user ? initials(user.name) : <Icon name="user" size={22} />}</button>
        </span>
      </header>

      <section className="b-hero">
        <img className="b-hero__mark" src="/brand/logo-icon-navy.svg" alt="" aria-hidden="true" draggable={false} />
        <span className="b-hero__eyebrow">Atelier virtuel</span>
        <div className="b-hero__text">
          <h1>Vos circuits,<br /><em>en réalité augmentée.</em></h1>
          <p>Posez le tapis, pincez un composant, regardez le courant circuler.</p>
        </div>
        <div className="b-hero__cta">
          <Button variant="primary" size="lg" icon="cube" onClick={() => go('/atelier')}>Ouvrir l’atelier</Button>
          <button className="b-link" onClick={() => go('/tapis')}>Imprimer le tapis</button>
        </div>
      </section>

      {next && (
        <button className="b-resume" onClick={() => go(`/labs/${next.id}`)} aria-label={`${np > 0 ? 'Reprendre' : 'Commencer'} : ${next.title}`}>
          <span className="b-num">{next.number}</span>
          <span className="b-resume__body"><span className="b-resume__tag">{np > 0 ? 'Reprendre' : 'Prochain TP'}</span><b>{next.title}</b><span>{next.minutes} min · {next.level}</span></span>
          <ProgressRing value={np} />
        </button>
      )}

      <section className="section">
        <div className="b-sechead"><h2>Travaux pratiques</h2><a href="#/labs">Tout voir</a></div>
        <div className="b-rail">{labs.map((l) => <TpCard key={l.id} lab={l} compact />)}</div>
      </section>

      {plan === 'teacher' && (
        <button className="b-row" onClick={() => go('/enseignant')}>
          <span className="item__ico item__ico--navy"><Icon name="users" size={20} /></span>
          <span className="grow"><b>Espace enseignant</b><span>{custom.length ? `${custom.length} TP créé${custom.length > 1 ? 's' : ''}` : 'Créez votre premier TP'}</span></span>
          <Icon name="next" size={18} />
        </button>
      )}
      {showNudge && (
        <div className="b-row b-row--soft" role="group" aria-label="Offre Pro">
          <button className="b-row__main" onClick={() => go('/pro')}>
            <span className="b-row__art"><ArtVR /></span>
            <span className="grow"><b>Essayez le mode VR</b><span>Le circuit en relief, avec Pro.</span></span>
          </button>
          <button className="b-row__x" aria-label="Plus tard" onClick={() => set({ proNudgeAt: Date.now() })}><Icon name="close" size={16} /></button>
        </div>
      )}
      {install && !installed && !dismissed && (
        <div className="b-row b-row--soft">
          <span className="item__ico item__ico--navy"><Icon name="download" size={20} /></span>
          <div className="grow"><b>Installer l’application</b><span>Plein écran, et sans connexion.</span></div>
          <Button size="sm" onClick={() => (install as unknown as { prompt: () => void }).prompt()}>Installer</Button>
        </div>
      )}
      {ios && !dismissed && (
        <div className="b-row b-row--soft">
          <span className="item__ico item__ico--navy"><Icon name="download" size={20} /></span>
          <div className="grow"><b>Installer sur iPhone</b><span>Partager, puis « Sur l’écran d’accueil ».</span></div>
          <button className="icon-btn icon-btn--sm" aria-label="Masquer" onClick={() => set({ installDismissed: true })}><Icon name="close" size={16} /></button>
        </div>
      )}
    </>
  );
}
