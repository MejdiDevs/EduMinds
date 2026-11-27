/**
 * Every screen of the app, in portrait and in landscape, for a look at the whole thing. usage: node scripts/ui-caps.mjs [outdir]
 * (dev server on :5180; set APP_URL for another)
 */
import { mkdirSync } from 'node:fs';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots/ui';
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(390, 844);
const SIZES = { portrait: [390, 844], landscape: [844, 390] };
const SCREENS = [
  ['home', '#/'], ['tp', '#/labs'], ['tp-detail', '#/labs/tp1'], ['reglages', '#/reglages'], ['tapis', '#/tapis'], ['compte', '#/compte'], ['pro', '#/pro'],
];
const seed = () => page.evaluate(() => { localStorage.setItem('eduminds.v1', JSON.stringify({ onboarded: true, welcomed: true, progress: { tp1: ['supply', 'loop'] } })); sessionStorage.setItem('eduminds.splash', '1'); });
await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' }); await seed();
for (const [mode, [w, h]] of Object.entries(SIZES)) {
  await page.setViewport({ width: w, height: h, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  for (const [name, hash] of SCREENS) {
    await page.goto(URL_BASE + hash, { waitUntil: 'networkidle2' }); await seed();
    await page.goto(URL_BASE + hash, { waitUntil: 'networkidle2' });
    await sleep(900);
    await page.screenshot({ path: `${out}/${mode}-${name}.png` });
  }
  // the first-run screens
  await page.evaluate(() => { localStorage.setItem('eduminds.v1', JSON.stringify({ onboarded: false })); sessionStorage.removeItem('eduminds.splash'); });
  await page.goto(URL_BASE + '#/', { waitUntil: 'domcontentloaded' }); await sleep(900);
  await page.screenshot({ path: `${out}/${mode}-splash.png` });
  await sleep(2400);
  await page.screenshot({ path: `${out}/${mode}-onboarding.png` });
  await seed();
}
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 5));
await browser.close();
