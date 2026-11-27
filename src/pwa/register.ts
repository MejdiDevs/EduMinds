import { useApp } from '../app/store';

const VENDOR_CACHE = 'eduminds-vendor';
const ENGINE = '/vendor/opencv.js';
let waiting: ServiceWorker | null = null;
let reloading = false;

/** Is the vision engine stored on this device? Then the AR works without a network. */
export async function refreshOfflineStatus() {
  try { useApp.setState({ offlineReady: !!(await caches.match(ENGINE)) }); } catch { /* no cache storage */ }
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return; // a service worker in dev only gets in the way
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      const watch = (w: ServiceWorker | null) => {
        if (!w) return;
        w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) { waiting = w; useApp.setState({ updateReady: true }); }
        });
      };
      if (reg.waiting && navigator.serviceWorker.controller) { waiting = reg.waiting; useApp.setState({ updateReady: true }); }
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      setInterval(() => void reg.update(), 60 * 60 * 1000);
    } catch { /* offline support is an extra, never a blocker */ }
    void refreshOfflineStatus();
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading && waiting) { reloading = true; location.reload(); } });
}

/** The user accepted the new version. */
export function applyUpdate() { waiting?.postMessage('SKIP_WAITING'); }

/** Store the vision engine now (otherwise it is stored the first time the AR starts). */
export async function requestOffline() {
  const say = useApp.getState().say;
  try {
    say('Téléchargement du moteur de vision…');
    const cache = await caches.open(VENDOR_CACHE);
    await cache.add(ENGINE);
    await refreshOfflineStatus();
    say('Prêt : l’application fonctionne sans réseau');
  } catch {
    say('Téléchargement impossible : vérifiez la connexion');
  }
}

export async function clearOfflineCache() {
  try { await caches.delete(VENDOR_CACHE); } catch { /* nothing to clear */ }
  await refreshOfflineStatus();
}
