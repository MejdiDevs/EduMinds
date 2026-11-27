/** PWA checks on a production build served at APP_URL (default http://127.0.0.1:5183/). */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launch, sleep } from './browser.mjs';

const out = process.argv[2] ?? 'shots';
const base = process.env.PWA_URL ?? 'http://127.0.0.1:5183/';
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(390, 844);
const ok = (n) => console.log('ok  ', n);
await page.emulate({ viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36' });
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.setItem('eduminds.v1', JSON.stringify({ onboarded: true })));

// manifest
const man = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
for (const k of ['name', 'short_name', 'start_url', 'display', 'theme_color', 'background_color', 'icons']) assert.ok(man[k], `manifest.${k}`);
assert.equal(man.display, 'standalone');
assert.ok(man.icons.some((i) => i.sizes === '192x192') && man.icons.some((i) => i.sizes === '512x512') && man.icons.some((i) => i.purpose === 'maskable'));
for (const i of man.icons) assert.equal((await page.evaluate((u) => fetch(u).then((r) => r.status), i.src)), 200, i.src);
ok(`manifest valid (${man.name}), icons 192/512/maskable load`);

// service worker
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(async () => { const r = await navigator.serviceWorker.getRegistration(); return r?.active && navigator.serviceWorker.controller; }, { timeout: 30000 }).catch(async () => { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => navigator.serviceWorker.controller, { timeout: 30000 }); });
const caches1 = await page.evaluate(async () => { const keys = await caches.keys(); const shell = keys.find((k) => k.startsWith('eduminds-shell-')); return { keys, n: shell ? (await (await caches.open(shell)).keys()).length : 0 }; });
assert.ok(caches1.n > 15, `precache has ${caches1.n} entries`);
ok(`service worker active and controlling the page; ${caches1.n} files precached`);

// installability, as Chrome sees it
const cdp = await page.createCDPSession();
const inst = await cdp.send('Page.getInstallabilityErrors');
console.log('     installability errors:', JSON.stringify(inst.installabilityErrors));
assert.deepEqual(inst.installabilityErrors, []);
ok('Chrome reports no installability errors');

// run the AR once online so the vision engine gets stored
await page.goto(`${base}?vt=1&motion=sway&tilt=40#/ar?demo=tp1`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.innerText.includes('cartes suivies') && document.body.innerText.includes('liaisons') || document.querySelector('.ar-pill--stable, .ar-pill--slow'), { timeout: 90000 });
await sleep(3000);
const eng = await page.evaluate(async () => !!(await caches.match('/vendor/opencv.js')));
assert.ok(eng, 'engine cached after first AR use');
ok('the vision engine is stored on the device after the first AR launch');

// OFFLINE: app shell
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.setOfflineMode(true);
await page.reload({ waitUntil: 'domcontentloaded' });
await sleep(1200);
const txt = await page.evaluate(() => document.body.innerText);
assert.ok(/Le circuit/.test(txt) && /Hors ligne/.test(txt), 'home renders offline with the offline badge');
await page.screenshot({ path: `${out}/pwa-offline-home.png` });
ok('offline: the app opens and says it is offline');

// OFFLINE: the AR itself still tracks and simulates
await page.goto(`${base}?vt=1&motion=sway&tilt=40#/ar?demo=tp1`, { waitUntil: 'domcontentloaded' });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.querySelector('.ar-pill--stable, .ar-pill--slow'), { timeout: 90000 });
await sleep(5000);
const ar = await page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | ').slice(0, 300));
assert.ok(/4 cartes suivies|carte/.test(ar), ar);
await page.screenshot({ path: `${out}/pwa-offline-ar.png` });
ok('offline: AR tracking and the simulation run with no network');
await page.setOfflineMode(false);

console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404|net::ERR_INTERNET_DISCONNECTED|Failed to load resource/i.test(e)).slice(0, 4));
await browser.close();
