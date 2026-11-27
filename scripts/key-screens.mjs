/** The screens that matter most, with the realistic desk in the camera. usage: node scripts/key-screens.mjs [outdir] */
import { mkdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots/key';
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(390, 844);
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const LAND = { width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
await page.setViewport(PHONE);
let n = 0;
const shot = async (name) => { n++; const f = `${String(n).padStart(2, '0')}-${name}`; await page.screenshot({ path: `${out}/${f}.png` }); console.log('shot', f); };
const USER = { name: 'Camille Martin', email: 'camille@lycee.fr', school: 'Lycée Pasteur · 2nde B' };
const profile = (o) => page.evaluate((v) => { localStorage.setItem('eduminds.v1', JSON.stringify(v)); sessionStorage.setItem('eduminds.splash', '1'); }, { onboarded: true, welcomed: true, user: USER, ...o });
const go = async (hash, q = '', wait = 900) => { await page.goto(`${URL_BASE}${q}#${hash}`, { waitUntil: 'domcontentloaded' }); await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(wait); };
const scrollTo = async (y) => { await page.evaluate((v) => window.scrollTo(0, v), y); await sleep(450); };
const click = (t, sel = 'button,a') => page.evaluate(([x, s]) => [...document.querySelectorAll(s)].find((b) => b.textContent.trim().startsWith(x))?.click(), [t, sel]);
const Q = (tilt, dist, motion = 'sway') => `?real=1&vt=1&motion=${motion}&tilt=${tilt}&dist=${dist}`;
const settle = async (check, ms = 3000) => { await page.waitForFunction(check, { timeout: 70000 }).catch(() => {}); await sleep(ms); };
const loopOk = () => { const s = window.__ar?.useAr.getState(); return s && s.links.length === 4; };

await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
await profile({ progress: { tp1: ['supply', 'loop', 'on'], tp3: ['supply'] } });

// home
await go('/'); await shot('accueil-haut');
await scrollTo(640); await shot('accueil-lecon-et-stats');
await scrollTo(1500); await shot('accueil-labs-et-comment-ca-marche');
// learn
await go('/labs'); await shot('labs');
await go('/labs/tp1'); await shot('lecon-tp1'); await scrollTo(900); await shot('lecon-tp1-cartes-a-preparer');
// AR on the realistic desk
await go('/ar?lab=tp1'); await shot('scanner-avant');
await go('/ar?lab=tp1&demo=tp1', Q(42, 26)); await settle(loopOk, 3500); await shot('ar-boucle-fermee-led-allumee');
await go('/ar?lab=tp1&demo=tp1', Q(62, 24, 'orbit')); await settle(loopOk, 6000); await shot('ar-en-mouvement');
await go('/ar?lab=tp1&demo=tp1_220', Q(42, 26)); await settle(() => window.__ar?.useAr.getState().snapshot?.parts?.LED4?.state === 'burned', 2500); await shot('ar-led-grillee');
await page.evaluate(() => document.querySelector('.ar-sheet__peek')?.click()); await sleep(600); await shot('ar-mission');
// cards, plans, teacher, VR
await go('/cards'); await shot('cartes-a-imprimer');
await go('/pro'); await shot('offres');
await profile({ plan: 'teacher', customLabs: [], progress: { tp1: ['supply', 'loop', 'on'] } });
await go('/enseignant/nouveau'); await scrollTo(330); await shot('enseignant-creer-un-tp');
await profile({ plan: 'pro', progress: { tp1: ['supply', 'loop', 'on'] } });
await page.setViewport(LAND);
await go('/ar?lab=tp1&demo=tp1', Q(42, 26) + '&vr=1'); await settle(loopOk, 3500); await shot('vr-ecran-partage-land');
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 4));
await browser.close();
execSync(`node scripts/contact-sheet.mjs ${out}`, { stdio: 'inherit' });
