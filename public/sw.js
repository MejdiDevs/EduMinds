/* EduMinds Lab service worker. The version and the precache list below are filled in at build time (vite.config.ts). */
const VERSION = '__VERSION__';
const SHELL = `eduminds-shell-${VERSION}`; // the app itself: replaced on every release
const VENDOR = 'eduminds-vendor';            // the vision engine (13 MB): kept across releases
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (event) => {
  // no skipWaiting: a new version waits until the user accepts it (see the update bar), so a lab is never reloaded under them
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('eduminds-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => { if (event.data === 'SKIP_WAITING') self.skipWaiting(); });

const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));

async function networkFirst(request, fallbackUrl) {
  try {
    const res = await Promise.race([fetch(request), timeout(4000)]);
    const copy = res.clone();
    if (res.ok) caches.open(SHELL).then((c) => c.put(request, copy));
    return res;
  } catch {
    return (await caches.match(request)) || (await caches.match(fallbackUrl)) || Response.error();
  }
}

async function cacheFirst(request, cacheName) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) { const copy = res.clone(); caches.open(cacheName).then((c) => c.put(request, copy)); }
  return res;
}

async function staleWhileRevalidate(request) {
  const hit = await caches.match(request);
  const net = fetch(request).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(request, copy)); } return res; }).catch(() => null);
  return hit || (await net) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.searchParams.has('ping')) return; // connectivity probe: always the real network, never stored

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, url.pathname.endsWith('table.html') ? '/table.html' : '/index.html'));
  } else if (url.pathname.startsWith('/vendor/')) {
    event.respondWith(cacheFirst(req, VENDOR));
  } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(cacheFirst(req, SHELL));
  } else {
    event.respondWith(staleWhileRevalidate(req));
  }
});
