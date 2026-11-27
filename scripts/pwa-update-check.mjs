/** The update flow: a new build appears while the app is open. Needs the preview server on PWA_URL; rebuilds dist/ itself. */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { launch, sleep } from './browser.mjs';

const out = process.argv[2] ?? 'shots';
const base = process.env.PWA_URL ?? 'http://127.0.0.1:5183/';
const { browser, page, errors } = await launch(390, 844);
await page.emulate({ viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130 Mobile Safari/537.36' });
await page.goto(base, { waitUntil: 'load' });
await page.evaluate(() => localStorage.setItem('eduminds.v1', JSON.stringify({ onboarded: true })));
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => navigator.serviceWorker.controller, { timeout: 30000 });
const v1 = await page.evaluate(async () => (await caches.keys()).find((k) => k.startsWith('eduminds-shell-')));
assert.equal(await page.$('.update-bar'), null);
execSync('npm run build --silent', { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore' }); // a new version is published
await sleep(1500);
await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
await page.waitForSelector('.update-bar', { timeout: 30000 });
await page.screenshot({ path: `${out}/pwa-update-bar.png` });
console.log('ok   a new build shows the "Nouvelle version disponible" bar while the old one keeps running');
await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 30000 }), page.click('.update-bar button')]);
await page.waitForFunction(() => navigator.serviceWorker.controller, { timeout: 30000 });
await sleep(1000);
const v2 = await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('eduminds-shell-')));
assert.equal(await page.$('.update-bar'), null);
assert.ok(v2.length === 1 && v2[0] !== v1, `old cache removed: ${v2}`);
console.log(`ok   accepting the update reloads onto the new version and removes the old cache (${v1} -> ${v2[0]})`);
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404|Failed to load resource/i.test(e)).slice(0, 3));
await browser.close();
