/** One image per card of its 3D model, as the AR engine draws it. usage: node scripts/model-shots.mjs [outdir]  -> transparent PNGs + a contact sheet */
import { mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { launch, sleep, URL_BASE } from './browser.mjs';

const thumbs = process.argv.includes('--thumbs'); // small icons for the workbench tray: public/parts/<id>.png
const out = thumbs ? 'public/parts' : (process.argv[2] ?? 'shots/models');
if (!thumbs) rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const vite = await createServer({ configFile: false, root: process.cwd(), logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
let CARDS, cardFile;
try { ({ CARDS, cardFile } = await vite.ssrLoadModule('/src/ar/cards.ts')); } finally { await vite.close(); }
const cards = [...CARDS].sort((a, b) => a.markerId - b.markerId).filter((c) => thumbs || !(c.model === 'wire' && c.markerId !== 40)); // the three wire cards look the same

const SIDE = thumbs ? 200 : 560;
const { browser, page, errors } = await launch(SIDE, SIDE);
await page.setViewport({ width: SIDE, height: SIDE, deviceScaleFactor: thumbs ? 1 : 2 });
const files = [];
for (const c of cards) {
  await page.goto(`${URL_BASE}#/modeles?card=${c.markerId}`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('canvas', { timeout: 20000 });
  await sleep(1300);
  const name = thumbs ? `${c.markerId}.png` : `${cardFile(c)}.png`;
  await page.screenshot({ path: `${out}/${name}`, omitBackground: true });
  files.push([name, c.label]); console.log('model', name);
}
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 4));
if (thumbs) { console.log(`${files.length} thumbs in ${out}`); await browser.close(); process.exit(0); }
// contact sheet on the app's cream
const sheet = await browser.newPage();
const cell = (n, l) => `<figure style="margin:0;text-align:center"><img src="data:image/png;base64,${readFileSync(`${out}/${n}`).toString('base64')}" style="width:250px;display:block"><figcaption style="font:600 14px system-ui;color:#0b132b;margin-top:-6px">${l}</figcaption></figure>`;
const per = 12;
for (let k = 0; k * per < files.length; k++) {
  await sheet.setViewport({ width: 1100, height: 900 });
  await sheet.setContent(`<body style="margin:0;padding:28px;background:radial-gradient(520px 320px at 100% 0%,rgba(244,214,176,.6),transparent 70%),#fdf8ef;display:grid;grid-template-columns:repeat(4,250px);gap:18px 22px;width:max-content">${files.slice(k * per, (k + 1) * per).map(([n, l]) => cell(n, l)).join('')}</body>`);
  await sleep(500);
  await (await sheet.$('body')).screenshot({ path: `${out}/_planche-${k + 1}.png` });
}
await browser.close();
