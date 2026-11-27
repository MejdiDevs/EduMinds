/**
 * The printable PDF of the cards: a guide page, an index of the cards, then the A4 sheets with cut marks.
 * Run `npm run cards:pdf` (it refreshes the SVGs first). Output: cards/eduminds-cartes.pdf
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const vite = await createServer({ configFile: false, root, logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
let CARDS, cardFile;
try { ({ CARDS, cardFile } = await vite.ssrLoadModule('/src/ar/cards.ts')); } finally { await vite.close(); }

const cards = [...CARDS].sort((a, b) => a.markerId - b.markerId);
const pages = Math.ceil(cards.length / 12);
const sheet = (i) => readFileSync(join(root, 'cards', `feuille-${i}.svg`), 'utf8');
const cardSvg = (c) => readFileSync(join(root, 'cards', `${cardFile(c)}.svg`), 'utf8');
const logo = readFileSync(join(root, 'public/icons/icon.svg'), 'utf8').replace('<svg ', '<svg width="44" height="44" ');
const NAVY = '#0b132b', STEEL = '#3a506b', AMBER = '#d97706', CREAM = '#fdf8ef';

// the wordmark, drawn from the same strokes as in the app (src/design/Logo.tsx)
const GL = { e: ['M0 12H24A12 12 0 1 0 20.5 20.5', 24], d: ['M12 0A12 12 0 1 0 12 24A12 12 0 1 0 12 0M24 -14V24', 24], u: ['M0 0V12A12 12 0 0 0 24 12M24 0V24', 24], m: ['M0 0V24M0 9A9 9 0 0 1 18 9V24M18 9A9 9 0 0 1 36 9V24', 36], i: ['M0 0V24', 0], n: ['M0 0V24M0 12A12 12 0 0 1 24 12V24', 24], s: ['M21 5.5C18 1 4 0 4 7C4 14 21 10.5 21 17.5C21 25 6 24 3 19', 24] };
let wx = 0; const wm = [...'eduminds'].map((ch) => { const at = wx; wx += GL[ch][1] + 10; return { ch, at, d: GL[ch][0] }; });
const wordmark = `<svg height="30" viewBox="-4 -22 ${wx + 4} 52" style="overflow:visible"><g fill="none" stroke="${NAVY}" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round">${wm.map((g) => `<path d="${g.d}" transform="translate(${g.at} 0)"/>`).join('')}</g>${wm.filter((g) => g.ch === 'i').map((g) => `<circle cx="${g.at}" cy="-12" r="4.8" fill="${AMBER}"/>`).join('')}</svg>`;

const css = `
@page { size: A4; margin: 0 }
* { box-sizing: border-box; }
html, body { margin: 0; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: ${NAVY}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 210mm; height: 297mm; page-break-after: always; position: relative; overflow: hidden; }
.page:last-child { page-break-after: auto; }
.page svg.sheet { width: 210mm; height: 297mm; display: block; }
.guide { background: radial-gradient(140mm 100mm at 100% 0%, rgba(255,190,90,.35), transparent 70%), radial-gradient(120mm 90mm at 0% 60%, rgba(91,192,222,.14), transparent 70%), ${CREAM}; padding: 16mm 18mm; }
.brand { display: flex; align-items: center; gap: 4mm; }
h1 { font-size: 27pt; line-height: 1.05; margin: 14mm 0 2mm; letter-spacing: -.02em; }
.lead { font-size: 12pt; color: ${STEEL}; margin: 0 0 9mm; }
.steps { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; }
.step { background: #fff; border-radius: 4mm; padding: 5mm 5mm 5mm 5mm; box-shadow: 0 0 0 .25mm rgba(58,80,107,.12), 0 1.5mm 3mm -1mm rgba(120,80,20,.25); display: grid; grid-template-columns: 11mm 1fr; gap: 3.5mm; }
.n { width: 11mm; height: 11mm; border-radius: 50%; background: ${AMBER}; color: #fff; font-weight: 700; font-size: 14pt; display: grid; place-items: center; box-shadow: 0 1mm 2.5mm rgba(217,119,6,.45); }
.step b { font-size: 12pt; display: block; margin-bottom: 1mm; } .step p { margin: 0; font-size: 9.6pt; line-height: 1.35; color: ${STEEL}; }
.anatomy { margin-top: 9mm; display: grid; grid-template-columns: 70mm 1fr; gap: 10mm; align-items: center; background: #fff; border-radius: 4mm; padding: 7mm; box-shadow: 0 0 0 .25mm rgba(58,80,107,.12), 0 1.5mm 3mm -1mm rgba(120,80,20,.25); }
.anatomy svg { width: 51mm; height: 63mm; filter: drop-shadow(0 2mm 3mm rgba(60,30,0,.3)); justify-self: center; display: block; }
.anatomy ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 4mm; } .anatomy li { font-size: 10pt; color: ${STEEL}; line-height: 1.3; } .anatomy li b { color: ${NAVY}; display: block; font-size: 11pt; }
.dot { display: inline-block; width: 3mm; height: 3mm; border-radius: 50%; margin-right: 2mm; vertical-align: -.4mm; }
.tip { margin-top: 7mm; font-size: 9.6pt; color: ${STEEL}; background: rgba(244,214,176,.5); border-radius: 3mm; padding: 4mm 5mm; }
.index { padding: 14mm 16mm; background: ${CREAM}; }
.index h2 { font-size: 18pt; margin: 0 0 1mm; letter-spacing: -.01em; } .index p { margin: 0 0 5mm; font-size: 9.6pt; color: ${STEEL}; }
table { width: 100%; border-collapse: collapse; font-size: 8.6pt; } th { text-align: left; font-size: 7.4pt; text-transform: uppercase; letter-spacing: .06em; color: ${STEEL}; padding: 0 2mm 2mm; }
td { padding: 1.6mm 2mm; border-top: .2mm solid rgba(58,80,107,.18); vertical-align: middle; } td.c { font-weight: 700; width: 12mm; font-variant-numeric: tabular-nums; } td.n2 { font-weight: 600; width: 46mm; } td.t { width: 22mm; color: ${STEEL}; }
.sw { display: inline-block; width: 2.6mm; height: 2.6mm; border-radius: 50%; margin-right: 2mm; vertical-align: -.3mm; }
`;

const anatomyCard = cardSvg(cards.find((c) => c.markerId === 4)).replace('<svg ', '<svg ');
const guide = `<section class="page guide">
  <div class="brand">${logo}${wordmark}</div>
  <h1>Vos cartes,<br>prêtes à poser.</h1>
  <p class="lead">Imprimez, découpez, posez : le téléphone fait le reste.</p>
  <div class="steps">
    <div class="step"><span class="n">1</span><div><b>Imprimer</b><p>À <b style="display:inline">100 %</b> (taille réelle), papier mat de préférence. Vérifiez la barre de 5 cm en bas de chaque feuille.</p></div></div>
    <div class="step"><span class="n">2</span><div><b>Découper</b><p>Suivez les repères aux coins : chaque carte mesure 51 × 63 mm. Le pointillé est la ligne de coupe.</p></div></div>
    <div class="step"><span class="n">3</span><div><b>Coller (facultatif)</b><p>Sur du carton fin, pour que les cartes restent bien à plat sous la caméra.</p></div></div>
    <div class="step"><span class="n">4</span><div><b>Poser</b><p>À plat, bord contre bord, rond contre rond. Pointez le téléphone : le circuit s’allume.</p></div></div>
  </div>
  <div class="anatomy">
    ${anatomyCard}
    <ul>
      <li><b>Le code, au centre</b>C’est ce que la caméra lit. Le carré blanc mesure 45 mm : gardez-le propre, sans pli ni reflet.</li>
      <li><b><span class="dot" style="background:${AMBER}"></span>Les ronds : les prises</b>Deux cartes se relient quand leurs ronds se touchent. Orange : le +, bleu nuit : le −.</li>
      <li><b>Le nom et la couleur</b>Le nom de la pièce en bas, sa famille en haut. La couleur du filet est celle de la pièce (une LED verte est verte).</li>
    </ul>
  </div>
  <div class="tip">Astuce : tournez une carte de 90° pour tourner le circuit. Une diode ou une LED retournée de 180° ne laisse plus passer le courant.</div>
</section>`;

const colorOf = (c) => c.tint ?? ({ supply: AMBER, led: '#e5604d', diode: NAVY, resistor: '#b8863d', fuse: '#b45f05', switch: '#1d7f9e', button: '#1d7f9e', pot: '#1d7f9e', regulator: '#1d7f9e', sensor: '#1d7f9e' }[c.model === 'wire' ? 'x' : c.kind] ?? STEEL);
const index = `<section class="page index">
  <h2>Toutes les cartes</h2><p>${cards.length} cartes sur ${pages} feuilles. Le code est ce que la caméra reconnaît.</p>
  <table><thead><tr><th>Code</th><th>Carte</th><th>Sert à</th><th>TP</th></tr></thead><tbody>
  ${cards.map((c) => `<tr><td class="c">${c.markerId}</td><td class="n2"><span class="sw" style="background:${colorOf(c)}"></span>${c.label}</td><td>${c.purpose}</td><td class="t">${c.labs.length ? c.labs.map((l) => `TP${l}`).join(' · ') : '—'}</td></tr>`).join('')}
  </tbody></table></section>`;

const html = `<!doctype html><meta charset="utf-8"><style>${css}</style>${guide}${index}${Array.from({ length: pages }, (_, i) => `<section class="page">${sheet(i + 1).replace('<svg ', '<svg class="sheet" ')}</section>`).join('')}`;
writeFileSync(join('/tmp', 'eduminds-cartes.html'), html);

const { browser, page } = await launch(900, 1200);
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({ path: join(root, 'cards', 'eduminds-cartes.pdf'), width: '210mm', height: '297mm', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, preferCSSPageSize: true });
// the mat: one A3 landscape page
const matSvg = readFileSync(join(root, 'cards', 'tapis-a3.svg'), 'utf8');
await page.setContent(`<!doctype html><meta charset="utf-8"><style>@page{size:420mm 297mm;margin:0}html,body{margin:0}svg{width:420mm;height:297mm;display:block}</style>${matSvg}`, { waitUntil: 'load' });
await page.pdf({ path: join(root, 'cards', 'tapis-a3.pdf'), width: '420mm', height: '297mm', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, preferCSSPageSize: true });
// the corner codes on their own, one A4 page each, for a mat of any size
const cornerDir = join(root, 'cards', 'coins-tapis');
const cornerSheets = readdirSync(cornerDir).filter((f) => f.endsWith('.svg')).sort((a, b) => ['haut-gauche', 'haut-droite', 'bas-gauche', 'bas-droite'].findIndex((k) => a.includes(k)) - ['haut-gauche', 'haut-droite', 'bas-gauche', 'bas-droite'].findIndex((k) => b.includes(k)));
await page.setContent(`<!doctype html><meta charset="utf-8"><style>@page{size:210mm 297mm;margin:0}html,body{margin:0}svg{width:210mm;height:297mm;display:block;break-after:page}</style>${cornerSheets.map((f) => readFileSync(join(cornerDir, f), 'utf8')).join('')}`, { waitUntil: 'load' });
await page.pdf({ path: join(cornerDir, 'coins-tapis.pdf'), width: '210mm', height: '297mm', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, preferCSSPageSize: true });
await browser.close();
// the app offers the mat for download: keep its copy in public/tapis in step
mkdirSync(join(root, 'public', 'tapis'), { recursive: true });
for (const [from, to] of [['cards/tapis-a3.pdf', 'tapis-a3.pdf'], ['cards/tapis-a3.svg', 'tapis-a3.svg'], ['cards/coins-tapis/coins-tapis.pdf', 'coins-tapis.pdf']]) copyFileSync(join(root, from), join(root, 'public', 'tapis', to));
console.log(`cards/eduminds-cartes.pdf: ${2 + pages} pages; tapis-a3.pdf; coins-tapis/coins-tapis.pdf: ${cornerSheets.length} pages`);
