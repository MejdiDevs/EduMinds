import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { Icon, type IconName } from '../design/icons';
import { ActionSlot, Button } from '../design/ui';
import { AppIcon } from '../design/Logo';
import { usePresence } from '../design/motion';
import { applyUpdate } from '../pwa/register';
import { legacyRedirect, useRoute } from './router';
import { useApp } from './store';
import { Home } from './screens/Home';
import { Labs, LabDetail } from './screens/Labs';
import { MatScreen } from './screens/Mat';
import { SettingsScreen } from './screens/Settings';
import { Onboarding } from './screens/Onboarding';
import { AccountScreen, AuthScreen } from './screens/Account';
import { ArtDefs } from '../design/art';
import { Splash } from '../design/Splash';
import { UpsellSheet } from '../design/Upsell';
import { ProScreen } from './screens/Pro';
import { LabEditor, TeacherHome } from './screens/Teacher';

// heavy screens (3D, camera, vision) load on demand
const ArScreen = lazy(() => import('../ar/ArScreen'));
const TableScreen = lazy(() => import('../table/TableScreen'));
const BenchScreen = lazy(() => import('../ui/BenchScreen'));
const ModelShot = lazy(() => import('../ar/ModelShot'));
const Workbench = lazy(() => import('../bench/BenchScreen'));

const TABS: { to: string; match: string; label: string; icon: IconName; main?: boolean }[] = [
  { to: '/', match: '', label: 'Accueil', icon: 'home' },
  { to: '/labs', match: 'labs', label: 'TP', icon: 'lab' },
  { to: '/atelier', match: 'atelier', label: 'Atelier', icon: 'cube', main: true },
  { to: '/reglages', match: 'reglages', label: 'Réglages', icon: 'sliders' },
];

function TabBar({ active, hidden }: { active: string; hidden: boolean }) {
  const i = Math.max(0, TABS.findIndex((t) => t.match === active));
  return (
    <nav className={`tabbar${hidden ? ' is-hidden' : ''}`} aria-label="Navigation principale" aria-hidden={hidden || undefined}>
      <span className="tabbar__brand"><AppIcon size={38} /></span>
      <div className="tabbar__in" style={{ ['--i' as string]: i }}>
        <span className="tabbar__pill" aria-hidden="true" />
        {TABS.map((t) => (
          <a key={t.to} href={`#${t.to}`} tabIndex={hidden ? -1 : undefined} className={`tab${active === t.match ? ' is-active' : ''}${t.main ? ' tab--main' : ''}`} aria-current={active === t.match ? 'page' : undefined}>
            <Icon name={t.icon} size={25} />
            <span className="tab__label">{t.label}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}

const Loading = () => <div className="boot"><div className="spinner" aria-label="Chargement" /></div>;

function setChrome(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#0B132B');
}

const splashSeen = () => { try { return sessionStorage.getItem('eduminds.splash') === '1'; } catch { return false; } };

export function Shell() {
  const [splash, setSplash] = useState(() => !splashSeen());
  const endSplash = useCallback(() => { try { sessionStorage.setItem('eduminds.splash', '1'); } catch { /* ignore */ } setSplash(false); }, []);
  const route = useRoute();
  const onboarded = useApp((s) => s.onboarded);
  const welcomed = useApp((s) => s.welcomed);
  const toast = useApp((s) => s.toast);
  const updateReady = useApp((s) => s.updateReady);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const scroller = useRef<HTMLElement>(null);
  const positions = useRef(new Map<string, number>());
  const lastToast = useRef('');
  if (toast) lastToast.current = toast;
  const toastP = usePresence(!!toast), updateP = usePresence(updateReady);
  useEffect(() => { legacyRedirect(); }, []);

  const head = route.path[0] ?? '';
  const immersive = head === 'ar' || head === 'table' || head === 'bench' || head === 'modeles' || head === 'atelier';
  const detail = (head === 'labs' && !!route.path[1]) || (head === 'enseignant' && !!route.path[1]) || head === 'compte' || head === 'pro' || head === 'tapis';
  const key = `${head}/${route.path[1] ?? ''}`;
  useEffect(() => { setChrome(false); }, [immersive, head]);
  // each screen starts at the top; going back returns to where you were
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = document.documentElement.dataset.nav === 'back' ? positions.current.get(key) ?? 0 : 0;
  }, [key]);

  const art = <ArtDefs />;
  if (splash && !immersive) return <>{art}<Splash onDone={endSplash} /></>;
  if (!onboarded && !immersive) return <>{art}<Onboarding /></>;
  if (!welcomed && !immersive) return <>{art}<AuthScreen first /></>;

  let screen: ReactElement;
  switch (head) {
    case 'labs': screen = route.path[1] ? <LabDetail id={route.path[1]} /> : <Labs />; break;
    case 'tapis': screen = <MatScreen />; break;
    case 'reglages': screen = <SettingsScreen />; break;
    case 'compte': screen = <AccountScreen />; break;
    case 'pro': screen = <ProScreen />; break;
    case 'enseignant': screen = !route.path[1] ? <TeacherHome /> : <LabEditor id={route.path[1] === 'nouveau' ? undefined : route.path[1]} key={route.path[1]} />; break;
    case 'connexion': return <>{art}<AuthScreen /></>;
    case 'ar': return <><Suspense fallback={<Loading />}><ArScreen route={route} /></Suspense><UpsellSheet /></>;
    case 'table': return <Suspense fallback={<Loading />}><TableScreen /></Suspense>;
    case 'atelier': return <><Suspense fallback={<Loading />}><Workbench route={route} /></Suspense><UpsellSheet /></>;
    case 'modeles': return <Suspense fallback={<Loading />}><ModelShot route={route} /></Suspense>;
    case 'bench': return <Suspense fallback={<Loading />}><BenchScreen /></Suspense>;
    default: screen = <Home />;
  }
  return (
    <div className="app">
      {art}
      <ActionSlot.Provider value={slot}>
        <div className="frame">
          <div className="content">
            <main id="main" className="scroll" ref={scroller} onScroll={(e) => positions.current.set(key, e.currentTarget.scrollTop)}>
              <div className="page" key={key}>{screen}</div>
            </main>
            <div className="actionbar-slot" ref={setSlot} />
          </div>
          <TabBar active={head} hidden={detail} />
          {updateP.mounted && <div className="update-bar" data-state={updateP.state} role="alert"><Icon name="refresh" size={18} /><span>Nouvelle version disponible</span><Button size="sm" onClick={applyUpdate}>Mettre à jour</Button></div>}
          {toastP.mounted && <div className="toast" data-state={toastP.state} role="status">{lastToast.current}</div>}
        </div>
        <UpsellSheet />
      </ActionSlot.Provider>
    </div>
  );
}
