/** Captures of the redesigned AR screen on the real pipeline (phone + desktop), including the lab mission flow. */
import { mkdirSync } from 'node:fs';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(1400, 900);
const phone = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const desk = { width: 1400, height: 900, deviceScaleFactor: 1 };
const shot = async (name) => { await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const state = () => page.evaluate(() => { const s = window.__ar?.useAr.getState(); return s ? { tracked: s.tracked, links: s.links.length, led: s.snapshot?.parts?.LED4?.state, fuse: s.snapshot?.parts?.F29?.state } : null; });
const until = async (fn, label, ms = 60000) => { const t0 = Date.now(); for (;;) { const s = await state(); if (s && fn(s)) return s; if (Date.now() - t0 > ms) throw new Error('timeout ' + label + ' ' + JSON.stringify(s)); await sleep(300); } };

// onboarding (fresh profile)
await page.setViewport(phone);
await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'domcontentloaded' });
await sleep(900); await shot('ui-onboarding-1');
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Continuer')).click()); await sleep(500); await shot('ui-onboarding-2');
await page.evaluate(() => localStorage.setItem('eduminds.v1', JSON.stringify({ onboarded: true, welcomed: true })));

// pre-flight (phone)
await page.goto(`${URL_BASE}#/ar?lab=tp1`, { waitUntil: 'domcontentloaded' });
await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(900); await shot('ui-ar-preflight-phone');

// live, TP1 mission, phone
await page.goto(`${URL_BASE}?vt=1&motion=sway&tilt=40#/ar?lab=tp1&demo=tp1`, { waitUntil: 'domcontentloaded' });
await page.reload({ waitUntil: 'domcontentloaded' });
await until((s) => s.tracked === 4 && s.links === 4 && s.led === 'on', 'TP1 lit');
await sleep(1500); await shot('ui-ar-live-phone');
await page.evaluate(() => document.querySelector('.ar-sheet__peek').click()); await sleep(500); await shot('ui-ar-mission-phone');
await page.evaluate(() => [...document.querySelectorAll('.ar-tabs button')].find((b) => b.textContent.startsWith('Mesures')).click()); await sleep(400); await shot('ui-ar-measures-phone');

// desktop
await page.setViewport(desk);
await page.goto(`${URL_BASE}?vt=1&motion=orbit&tilt=45#/ar?lab=tp1&demo=tp1`, { waitUntil: 'domcontentloaded' });
await page.reload({ waitUntil: 'domcontentloaded' });
await until((s) => s.tracked === 4 && s.links === 4 && s.led === 'on', 'TP1 lit desktop');
await sleep(1200); await page.evaluate(() => document.querySelector('.ar-sheet__peek').click()); await sleep(400); await shot('ui-ar-live-desktop');

// TP3: the fuse blows and the mission completes
await page.setViewport(phone);
await page.goto(`${URL_BASE}?vt=1&motion=sway&tilt=40#/ar?lab=tp3&demo=tp3`, { waitUntil: 'domcontentloaded' });
await page.reload({ waitUntil: 'domcontentloaded' });
await until((s) => s.fuse === 'blown', 'fuse blown');
await sleep(2500); await page.evaluate(() => document.querySelector('.ar-sheet__peek').click()); await sleep(600); await shot('ui-ar-tp3-phone');
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 4));
await browser.close();
