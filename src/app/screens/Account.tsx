import { useState } from 'react';
import { PartBadge } from '../../design/art';
import { Lockup } from '../../design/Logo';
import { Icon } from '../../design/icons';
import { Button, Item, ScreenHeader, Segmented } from '../../design/ui';
import { allLabs, labProgress } from '../labs';
import { PLAN_INFO } from '../plans';
import { PlanTag } from '../../design/Upsell';
import { back, go } from '../router';
import { useApp } from '../store';

export const initials = (name?: string) => (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';

export function AccountScreen() {
  const user = useApp((s) => s.user);
  const progress = useApp((s) => s.progress);
  const set = useApp((s) => s.set);
  const say = useApp((s) => s.say);
  const steps = Object.values(progress).reduce((n, a) => n + a.length, 0);
  const plan = useApp((s) => s.plan);
  const customLabs = useApp((s) => s.customLabs);
  const labsDone = allLabs(customLabs).filter((l) => l.available && labProgress(l, progress[l.id]) === 1).length;
  const badges = [
    { part: 'led' as const, name: 'Première LED', on: (progress.tp1?.length ?? 0) >= 3 },
    { part: 'resistor' as const, name: 'Bon calcul', on: (progress.tp1?.length ?? 0) >= 4 },
    { part: 'fuse' as const, name: 'Fusible sauvé', on: (progress.tp3?.length ?? 0) >= 4, sky: true },
    { part: 'battery' as const, name: 'Courant fort', on: steps >= 6, sky: true },
  ];
  return (
    <>
      <ScreenHeader title="Compte" back={{ label: 'Retour', onClick: () => back('/') }} />
      <section className="profile grain">
        <div className={`avatar avatar--lg${user ? '' : ' avatar--guest'}`}>{user ? initials(user.name) : <Icon name="user" size={34} />}</div>
        <h2>{user ? user.name : 'Invité'}</h2>
        <p>{user ? user.email : 'Connectez-vous pour garder votre progression.'}</p>
        {user ? <span className="chip chip--warm">{user.school || 'Élève'}</span> : <Button variant="primary" onClick={() => go('/connexion')}>Se connecter</Button>}
      </section>

      <section className="section">
        <div className="section-label">Abonnement</div>
        <div className="group">
          <Item icon={<Icon name="star" size={20} />} tone={plan === 'teacher' ? 'sky' : 'amber'} title={`Offre ${PLAN_INFO[plan].name}`} sub={plan === 'free' ? 'Passez à Pro pour le mode VR' : PLAN_INFO[plan].perks[1]} end={plan === 'free' ? <PlanTag plan="pro">Pro</PlanTag> : undefined} chevron onClick={() => go('/pro')} />
          {plan === 'teacher' && <Item icon={<Icon name="users" size={20} />} tone="sky" title="Espace enseignant" sub="Mes TP et ma classe" chevron onClick={() => go('/enseignant')} />}
        </div>
      </section>

      <div className="stats">
        <div className="stat"><b>{labsDone}</b><span>labs terminés</span></div>
        <div className="stat stat--sky"><b>{steps}</b><span>étapes réussies</span></div>
        <div className="stat stat--amber"><b>{steps * 4}</b><span>minutes</span></div>
      </div>

      <section className="section">
        <div className="section-label">Badges</div>
        <div className="badges">
          {badges.map((b) => (
            <div key={b.name} className={`badge${b.sky ? ' badge--sky' : ''}${b.on ? '' : ' is-locked'}`}>
              <span className="badge__disc"><PartBadge part={b.part} size={44} /></span>{b.name}
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-label">Profil</div>
        <div className="group">
          <Item icon={<Icon name="user" size={20} />} title="Modifier le profil" chevron onClick={() => say('Bientôt disponible')} />
          <Item icon={<Icon name="school" size={20} />} tone="sky" title="Ma classe" sub={user?.school || 'Rejoindre avec un code'} chevron onClick={() => say('Bientôt disponible')} />
          <Item icon={<Icon name="bell" size={20} />} tone="amber" title="Notifications" chevron onClick={() => say('Bientôt disponible')} />
          <Item icon={<Icon name="shield" size={20} />} tone="navy" title="Confidentialité" chevron onClick={() => say('Bientôt disponible')} />
        </div>
      </section>

      <div className="group">
        {user
          ? <Item danger title="Se déconnecter" onClick={() => { set({ user: null }); say('Déconnecté'); }} />
          : <Item title="Se connecter ou créer un compte" chevron onClick={() => go('/connexion')} />}
      </div>
    </>
  );
}

export function AuthScreen({ first = false }: { first?: boolean }) {
  const [mode, setMode] = useState<'in' | 'up' | 'class'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pwd, setPwd] = useState('');
  const [code, setCode] = useState('');
  const set = useApp((s) => s.set);
  const say = useApp((s) => s.say);
  // dummy for now: every button just continues; whatever was typed becomes the profile
  const finish = (signedIn: boolean) => {
    const n = name.trim() || (email.split('@')[0] || '').replace(/[._-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    if (!signedIn) set({ welcomed: true });
    else if (mode === 'class' && code.trim()) set({ welcomed: true, user: { name: 'Élève', email: `classe ${code.trim().toUpperCase()}`, school: `Classe ${code.trim().toUpperCase()}` } });
    else set({ welcomed: true, user: { name: n || 'Élève', email: email || 'eleve@ecole.fr', school: 'Lycée' } });
    if (signedIn) say('Bienvenue !');
    go('/');
  };
  return (
    <div className="auth">
      <header className="auth__top">{first ? <span style={{ width: 44 }} /> : <button className="icon-btn" aria-label="Fermer" onClick={() => back('/')}><Icon name="close" /></button>}<Lockup size={30} /><span style={{ width: 44 }} /></header>
      <h1>{mode === 'in' ? 'Bon retour' : mode === 'up' ? 'Créer un compte' : 'Code de classe'}</h1>
      <p className="muted" style={{ marginTop: -12 }}>{mode === 'class' ? 'Votre enseignant vous a donné un code à 6 caractères.' : 'Gardez vos labs et vos badges sur tous vos appareils.'}</p>
      <Segmented<'in' | 'up' | 'class'> label="Mode" value={mode} onChange={setMode} options={[{ value: 'in', label: 'Connexion' }, { value: 'up', label: 'Inscription' }, { value: 'class', label: 'Classe' }]} />
      <form className="form" onSubmit={(e) => { e.preventDefault(); finish(true); }}>
        {mode === 'up' && <label className="input"><span>Prénom et nom</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Camille Martin" /></label>}
        {mode !== 'class' && <label className="input"><span>Adresse e-mail</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" placeholder="prenom@ecole.fr" /></label>}
        {mode !== 'class' && <label className="input"><span>Mot de passe</span><input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} placeholder="4 caractères minimum" /></label>}
        {mode === 'class' && <label className="input"><span>Code</span><input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" placeholder="K7P2QM" /></label>}
        <Button type="submit" variant="primary" size="lg" block>{mode === 'in' ? 'Se connecter' : mode === 'up' ? 'Créer mon compte' : 'Rejoindre la classe'}</Button>
      </form>
      <div className="divider">ou</div>
      <Button variant="secondary" size="lg" block onClick={() => finish(false)}>Continuer en invité</Button>
      <p className="small muted" style={{ textAlign: 'center' }}>Page de démonstration : les boutons continuent simplement, rien n’est envoyé.</p>
    </div>
  );
}
