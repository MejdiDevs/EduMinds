/** Screenshots of the app screens at phone and desktop size. usage: node scripts/app-caps.mjs <outdir> [route ...] */
import { mkdirSync } from 'node:fs';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots';
const routes = process.argv.slice(3).length ? process.argv.slice(3) : ['/', '/labs', '/labs/tp1', '/cards', '/reglages'];
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(1400, 900);
await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.setItem('eduminds.v1', JSON.stringify({ onboarded: true, welcomed: true })));
for (const [name, vp] of [['phone', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }], ['desktop', { width: 1400, height: 900, deviceScaleFactor: 1 }]]) {
  await page.setViewport(vp);
  for (const r of routes) {
    await page.goto(`${URL_BASE}#${r}`, { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await sleep(900);
    const file = `${out}/${name}-${r.replace(/\W+/g, '_') || 'home'}.png`;
    await page.screenshot({ path: file });
    console.log('shot', file.split('/').pop());
  }
}
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 4));
await browser.close();
