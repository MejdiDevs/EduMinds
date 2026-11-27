/**
 * The TP1 lesson played through the real AR pipeline on a believable desk, as screenshots:
 * lesson page, pre-scan, then the codes on the table step by step (one card, open loop, closed loop with the LED on,
 * the 220 ohm card that burns the LED), the mission sheet and the readings. usage: node scripts/lesson-caps.mjs [outdir]
 */
import { mkdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots/lesson';
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(390, 844);
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
let n = 0;
const shot = async (name) => { n++; const f = `${String(n).padStart(2, '0')}-${name}`; await page.screenshot({ path: `${out}/${f}.png` }); console.log('shot', f); };
const click = (t, sel = 'button,a') => page.evaluate(([x, s]) => [...document.querySelectorAll(s)].find((b) => b.textContent.trim().startsWith(x))?.click(), [t, sel]);
await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.setItem('eduminds.v1', JSON.stringify({ onboarded: true, welcomed: true, user: { name: 'Camille Martin', email: 'camille@lycee.fr', school: 'Lycée Pasteur · 2nde B' }, progress: {} })); sessionStorage.setItem('eduminds.splash', '1'); });

const go = async (hash, q = '') => { await page.goto(`${URL_BASE}${q}#${hash}`, { waitUntil: 'domcontentloaded' }); await page.reload({ waitUntil: 'domcontentloaded' }); };
await go('/labs/tp1'); await sleep(900); await shot('la-lecon');
await go('/ar?lab=tp1'); await sleep(900); await shot('avant-de-scanner');

const Q = (tilt, dist, motion = 'sway') => `?real=1&vt=1&motion=${motion}&tilt=${tilt}&dist=${dist}`;
const settle = async (check, ms = 3000) => { await page.waitForFunction(check, { timeout: 70000 }).catch(() => {}); await sleep(ms); };
const state = () => page.evaluate(() => { const s = window.__ar.useAr.getState(); return { cards: s.cardIds.length, links: s.links.length, led: s.snapshot?.parts?.LED4?.state, ma: s.snapshot?.parts?.LED4?.i }; });

// each scene is a real moment of the lesson; progress is kept between them like in the app
await go('/ar?lab=tp1&demo=tp1_s1', Q(42, 24)); await settle(() => window.__ar?.useAr.getState().tracked >= 1);
console.log('étape 1', JSON.stringify(await state())); await shot('etape-1-alimentation');
await go('/ar?lab=tp1&demo=tp1_s2', Q(42, 25)); await settle(() => window.__ar?.useAr.getState().tracked >= 3);
console.log('étape 2', JSON.stringify(await state())); await shot('etape-2-boucle-ouverte');
await go('/ar?lab=tp1&demo=tp1', Q(42, 26)); await settle(() => { const s = window.__ar?.useAr.getState(); return s && s.links.length === 4 && s.snapshot?.parts?.LED4?.state === 'on'; }, 3500);
console.log('étape 3', JSON.stringify(await state())); await shot('etape-3-led-allumee');
await go('/ar?lab=tp1&demo=tp1', Q(62, 24, 'orbit')); await settle(() => { const s = window.__ar?.useAr.getState(); return s && s.links.length === 4; }, 6000); await shot('en-mouvement-vue-rasante');
await go('/ar?lab=tp1&demo=tp1', Q(8, 30, 'still')); await settle(() => { const s = window.__ar?.useAr.getState(); return s && s.links.length === 4; }, 3500); await shot('vue-du-dessus');
await go('/ar?lab=tp1&demo=tp1_220', Q(42, 26)); await settle(() => window.__ar?.useAr.getState().snapshot?.parts?.LED4?.state === 'burned', 2500);
console.log('étape 4', JSON.stringify(await state())); await shot('etape-4-led-grillee');
await page.evaluate(() => document.querySelector('.ar-sheet__peek')?.click()); await sleep(600); await shot('feuille-mission');
await click('Messages', '.ar-tabs button'); await sleep(400); await shot('feuille-messages');
await go('/ar?lab=tp1&demo=tp1', Q(42, 26)); await settle(() => { const s = window.__ar?.useAr.getState(); return s && s.links.length === 4; }, 3000);
await page.evaluate(() => document.querySelector('.ar-sheet__peek')?.click()); await sleep(500); await click('Mesures', '.ar-tabs button'); await sleep(400); await shot('feuille-mesures');
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 4));
await browser.close();
execSync(`node scripts/contact-sheet.mjs ${out}`, { stdio: 'inherit' });
