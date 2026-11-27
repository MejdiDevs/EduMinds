/** Captures every interface of the app (free, pro and teacher), then contact sheets. usage: node scripts/all-screens.mjs [outdir] */
import { mkdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots/all';
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(390, 844);
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const LAND = { width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
await page.setViewport(PHONE);
let n = 0;
const shot = async (name) => { n++; const f = `${String(n).padStart(2, '0')}-${name}`; await page.screenshot({ path: `${out}/${f}.png` }); console.log('shot', f); };
const open = async (hash, wait = 900, q = '') => { await page.goto(`${URL_BASE}${q}#${hash}`, { waitUntil: 'domcontentloaded' }); await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(wait); };
const click = (t, sel = 'button,a') => page.evaluate(([x, s]) => [...document.querySelectorAll(s)].find((b) => b.textContent.trim().startsWith(x))?.click(), [t, sel]);
const clickSel = (sel) => page.evaluate((s) => document.querySelector(s)?.click(), sel);
const scrollTo = async (y) => { await page.evaluate((v) => window.scrollTo(0, v), y); await sleep(450); };
const USER = { name: 'Camille Martin', email: 'camille@lycee.fr', school: 'Lycée Pasteur · 2nde B' };
const CUSTOM = [{ id: 'udemo1', title: 'Éclairer une LED, version classe', summary: 'Montez la boucle et protégez la LED.', objective: 'Appliquer ce que l’on a vu en cours : une LED a besoin d’une résistance en série.', level: 'Débutant', minutes: 20, cards: [1, 8, 23, 4], shared: true, updated: 1, steps: [
  { id: 's1', title: 'Posez les quatre cartes', hint: 'Alimentation, interrupteur, résistance 1 kΩ, LED.', cond: { kind: 'has', cards: [1, 8, 23, 4] } },
  { id: 's2', title: 'Fermez la boucle', hint: 'Bords contre bords.', cond: { kind: 'links', min: 4 } },
  { id: 's3', title: 'La LED doit s’allumer', hint: '', cond: { kind: 'state', card: 4, state: 'on' } }] }];
const profile = (o) => page.evaluate((v) => { localStorage.setItem('eduminds.v1', JSON.stringify(v)); sessionStorage.setItem('eduminds.splash', '1'); }, { onboarded: true, welcomed: true, ...o });
const arWait = async () => {
  await page.waitForFunction(() => window.__ar?.useAr.getState().status === 'running', { timeout: 30000 });
  await page.waitForFunction(() => { const s = window.__ar.useAr.getState(); return s.tracked >= 3 && s.links.length >= 3; }, { timeout: 60000 }).catch(() => {});
  await sleep(2500);
};
const ar = async (q, hash) => { await page.goto(`${URL_BASE}?vt=1&motion=sway&tilt=40&dist=27${q}#${hash}`, { waitUntil: 'domcontentloaded' }); await page.reload({ waitUntil: 'domcontentloaded' }); await arWait(); };

// ---- first launch: splash, intro, then sign in / up ----
await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(1100); await shot('splash');
await sleep(1600); await shot('intro-1'); await click('Continuer'); await sleep(500); await shot('intro-2'); await click('Continuer'); await sleep(500); await shot('intro-3');
await click('Commencer'); await sleep(700); await shot('connexion');
await click('Inscription'); await sleep(300); await shot('inscription'); await click('Classe'); await sleep(300); await shot('code-de-classe');

// ---- free plan ----
await profile({ user: USER, progress: { tp1: ['supply', 'loop', 'on'], tp3: ['supply'] } });
await open('/'); await shot('free-accueil'); await scrollTo(760); await shot('free-accueil-suite'); await scrollTo(1500); await shot('free-accueil-fin');
await open('/labs'); await shot('free-labs'); await scrollTo(700); await shot('free-labs-suite');
await clickSel('.teaser'); await sleep(600); await shot('free-offre-enseignant-feuille');
await open('/labs/tp1'); await shot('free-lab-detail'); await scrollTo(900); await shot('free-lab-detail-suite');
await open('/cards'); await shot('free-cartes');
await open('/reglages'); await shot('free-reglages');
await open('/compte'); await shot('free-compte');
await open('/pro'); await shot('offres'); await scrollTo(650); await shot('offres-suite'); await scrollTo(1500); await shot('offres-fin');
await profile({}); await open('/compte'); await shot('compte-invite');
await profile({ user: USER, progress: { tp1: ['supply', 'loop', 'on'] } });
await open('/ar?lab=tp1'); await shot('free-scanner-avant');
await ar('', '/ar?lab=tp1&demo=tp1'); await shot('free-scanner-direct');
await clickSel('.ar-sheet__peek'); await sleep(500); await shot('free-scanner-mission'); await click('Mesures', '.ar-tabs button'); await sleep(400); await shot('free-scanner-mesures');
await ar('', '/ar?lab=tp1&demo=tp1'); await clickSel('.vr-btn'); await sleep(700); await shot('free-scanner-vr-bloque');

// ---- pro plan ----
await profile({ user: USER, plan: 'pro', progress: { tp1: ['supply', 'loop', 'on'] } });
await open('/'); await shot('pro-accueil');
await open('/compte'); await shot('pro-compte');
await open('/pro'); await shot('pro-offres');
await page.setViewport(LAND);
await ar('', '/ar?lab=tp1&demo=tp1'); await shot('pro-scanner-avant-vr-land');
await clickSel('.vr-btn'); await sleep(3500); await shot('pro-vr-land');
await page.setViewport(PHONE);
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await ar('&vr=1', '/ar?lab=tp1&demo=tp1'); await sleep(1500); await shot('pro-vr-portrait-rotation');

// ---- teacher plan ----
await profile({ user: USER, plan: 'teacher', customLabs: CUSTOM, progress: { tp1: ['supply', 'loop', 'on'] } });
await open('/'); await shot('enseignant-accueil'); await scrollTo(800); await shot('enseignant-accueil-suite');
await open('/enseignant'); await shot('enseignant-espace'); await scrollTo(700); await shot('enseignant-espace-suite');
await open('/labs'); await shot('enseignant-labs'); await scrollTo(650); await shot('enseignant-labs-suite');
await open('/enseignant/nouveau'); await shot('enseignant-editeur-nouveau'); await scrollTo(700); await shot('enseignant-editeur-cartes'); await scrollTo(1500); await shot('enseignant-editeur-etapes');
await open('/enseignant/udemo1'); await shot('enseignant-editeur-modifier'); await scrollTo(1700); await shot('enseignant-editeur-modifier-etapes'); await scrollTo(3000); await shot('enseignant-editeur-bas');
await open('/labs/udemo1'); await shot('enseignant-mon-tp'); await scrollTo(900); await shot('enseignant-mon-tp-suite');
await ar('', '/ar?lab=udemo1&demo=custom'); await shot('enseignant-scanner-mon-tp');
await clickSel('.ar-sheet__peek'); await sleep(500); await shot('enseignant-scanner-mission');
await page.setViewport(LAND); await ar('&vr=1', '/ar?lab=udemo1&demo=custom'); await sleep(2500); await shot('enseignant-vr-land');
await page.setViewport(PHONE);

console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 4));
await browser.close();
execSync(`node scripts/contact-sheet.mjs ${out}`, { stdio: 'inherit' });
