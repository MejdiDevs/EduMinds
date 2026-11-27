import { useEffect } from 'react';
import { Icon } from '../../design/icons';
import { Button, Item, ScreenHeader, Segmented, Switch } from '../../design/ui';
import { useApp, type Quality } from '../store';
import { go } from '../router';
import { PLAN_INFO } from '../plans';
import { initials } from './Account';
import { applyUpdate, clearOfflineCache, refreshOfflineStatus, requestOffline } from '../../pwa/register';

export function SettingsScreen() {
  const s = useApp();
  useEffect(() => { void refreshOfflineStatus(); }, []);
  return (
    <>
      <ScreenHeader title="Réglages" />
      <button className="profile-row grain" onClick={() => go('/compte')}>
        <span className={`avatar${s.user ? '' : ' avatar--guest'}`}>{s.user ? initials(s.user.name) : <Icon name="user" size={22} />}</span>
        <span className="grow"><b>{s.user ? s.user.name : 'Invité'}</b><span className="muted small" style={{ display: 'block' }}>{s.user ? s.user.email : 'Se connecter pour garder sa progression'}</span></span>
        <Icon name="next" size={18} />
      </button>

      <section className="section">
        <div className="section-label">Abonnement</div>
        <div className="group">
          <Item icon={<Icon name="star" size={20} />} tone="amber" title={`Offre ${PLAN_INFO[s.plan].name}`} sub={s.plan === 'free' ? 'Mode VR et outils enseignant' : 'Gérer mon offre'} chevron onClick={() => go('/pro')} />
        </div>
      </section>

      <section className="section">
        <div className="section-label">Caméra</div>
        <div className="group group--plain">
          <Item title="Champ de vision automatique" sub="Mesuré à partir du tapis, pendant que vous travaillez" end={<Switch label="Automatique" checked={s.autoFov} onChange={(autoFov) => s.set({ autoFov })} />} />
          {!s.autoFov && (
            <div className="setting">
              <div className="setting__head"><span className="item__title">Champ de vision</span><span className="num muted">{s.fov}°</span></div>
              <input className="slider" type="range" min={45} max={100} value={s.fov} onChange={(e) => s.set({ fov: Number(e.target.value) })} aria-label="Champ de vision" />
              <p className="small muted">À ajuster si les composants paraissent étirés. La plupart des téléphones : 60° à 75°.</p>
            </div>
          )}
          <div className="setting">
            <span className="item__title">Précision</span>
            <Segmented<Quality> label="Précision" value={s.quality} onChange={(quality) => s.set({ quality })} options={[{ value: 'fast', label: 'Rapide' }, { value: 'balanced', label: 'Équilibrée' }, { value: 'precise', label: 'Précise' }]} />
            <p className="small muted">« Rapide » ménage la batterie, « Précise » lit mieux le tapis de loin.</p>
          </div>
          <Item title="Étiquettes des composants" end={<Switch label="Étiquettes" checked={s.labels} onChange={(labels) => s.set({ labels })} />} />
        </div>
      </section>

      <section className="section">
        <div className="section-label">Hors ligne</div>
        <div className="group">
          <Item icon={<Icon name={s.offlineReady ? 'check' : 'download'} size={20} />} tone={s.offlineReady ? 'sky' : 'amber'} title={s.offlineReady ? 'Disponible sans connexion' : 'Télécharger pour le hors ligne'} sub="Le moteur de vision pèse environ 13 Mo." onClick={s.offlineReady ? () => void clearOfflineCache().then(() => s.say('Cache vidé')) : () => void requestOffline()} end={s.offlineReady ? <span className="small">Vider</span> : undefined} chevron={!s.offlineReady} />
          {s.updateReady && <Item icon={<Icon name="refresh" size={20} />} tone="navy" title="Mise à jour disponible" end={<Button size="sm" onClick={applyUpdate}>Installer</Button>} />}
        </div>
      </section>

      <section className="section">
        <div className="section-label">Application</div>
        <div className="group">
          {s.installEvent && !s.installed && <Item icon={<Icon name="download" size={20} />} tone="navy" title="Installer EduMinds" chevron onClick={() => (s.installEvent as unknown as { prompt: () => void }).prompt()} />}
          {s.installed && <Item icon={<Icon name="check" size={20} />} tone="sky" title="Application installée" />}
          <Item icon={<Icon name="print" size={20} />} tone="sky" title="Imprimer le tapis" sub="Le repère de votre atelier" chevron onClick={() => go('/tapis')} />
          <Item title="Revoir la présentation" chevron onClick={() => s.set({ onboarded: false })} />
          <Item title="Mode diagnostic" sub="Envoie l’état du suivi au développeur, pour trouver un problème" end={<Switch label="Mode diagnostic" checked={s.diag} onChange={(diag) => s.set({ diag })} />} />
        </div>
      </section>

      <div className="group"><Item danger title="Effacer ma progression" onClick={() => { s.resetProgress(); s.say('Progression effacée'); }} /></div>
      <p className="footer-note">EduMinds · v{__APP_VERSION__}</p>
    </>
  );
}
