import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

export interface Route { path: string[]; query: URLSearchParams }

function read(): Route {
  const raw = location.hash.replace(/^#\/?/, '');
  const [p, q = ''] = raw.split('?');
  return { path: p.split('/').filter(Boolean), query: new URLSearchParams(q) };
}

/** Old links (`?src=demo`, `?mode=bench`, `#/etabli`) still land on the right screen. */
export function legacyRedirect() {
  if (location.hash.startsWith('#/etabli')) { location.replace(location.hash.replace('#/etabli', '#/atelier')); return; }
  if (location.hash) return;
  const q = new URLSearchParams(location.search);
  if (q.get('mode') === 'bench') location.hash = '#/bench';
  else if (q.has('src')) location.hash = '#/ar';
}

const TABS = new Set(['', 'labs', 'atelier', 'reglages']);
/** which way a navigation goes, for the transition: deeper (forward), shallower (back), or sideways between the tabs */
function direction(a: Route, b: Route): 'forward' | 'back' | 'tab' {
  const ha = a.path[0] ?? '', hb = b.path[0] ?? '';
  if (TABS.has(ha) && TABS.has(hb) && a.path.length <= 1 && b.path.length <= 1) return 'tab';
  if (b.path.length > a.path.length) return 'forward';
  if (b.path.length < a.path.length) return 'back';
  return ha === hb ? 'tab' : 'forward';
}

const canTransition = () => typeof document !== 'undefined' && 'startViewTransition' in document && !matchMedia('(prefers-reduced-motion: reduce)').matches;
if (canTransition()) document.documentElement.classList.add('vt');

export function useRoute(): Route {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    let cur = read();
    const on = () => {
      const next = read();
      document.documentElement.dataset.nav = direction(cur, next);
      cur = next;
      if (canTransition()) (document as unknown as { startViewTransition(cb: () => void): unknown }).startViewTransition(() => flushSync(() => setRoute(next)));
      else setRoute(next);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const go = (to: string) => { location.hash = to.startsWith('#') ? to : `#${to}`; };
export const back = (fallback = '/') => { if (history.length > 1) history.back(); else go(fallback); };
