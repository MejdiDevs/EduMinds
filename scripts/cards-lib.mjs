/**
 * Builds the `cards/` folder from the card catalogue (src/ar/cards.ts): one printable SVG per card and A4 sheets with cut marks.
 * Deterministic, so a test can compare it with the folder. `npm run cards` rewrites the folder; `npm run cards:pdf` also makes the PDF.
 *
 * A card is 51 x 63 mm, in the look of the app: cream paper, navy ink, one accent colour, the code in the middle.
 * The code square is exactly 45 mm (marker + its white margin), as in the AR app, and sits in the exact centre of the card,
 * so the geometry the app assumes holds. Round "ports" on the edges show where a card connects.
 */
import { readFileSync } from 'node:fs';
import { CARDS, cardFile } from '../src/ar/cards.ts';
import { loadCv } from '../src/vision/cv.ts';
import { cardSvgInner } from '../src/vision/markerArt.ts';
import { CORNER_LABEL, MARKER_CM, MAT_CORNERS } from '../src/bench/mat.ts';

let cv;

export const CARD_W = 51, CARD_H = 63, CODE = 45;
const CODE_X = (CARD_W - CODE) / 2, CODE_Y = (CARD_H - CODE) / 2;
const NAVY = '#0b132b', STEEL = '#3a506b', SAND = '#f4d6b0', CREAM = '#fbf3e6', AMBER = '#d97706', SKY = '#1d7f9e';
const FONT = `'Helvetica Neue', Helvetica, Arial, sans-serif`;

/** per kind: label on the top band, accent colour, and a 24-unit line icon */
const KIND = {
  supply: { tag: 'SOURCE', color: AMBER, icon: 'M4 8h13v8H4zM17 10.5h3v3h-3M7 10v4M10 10v4' },
  led: { tag: 'LED', color: '#e5604d', icon: 'M7 6v12l9-6-9-6zM17 6v12M18 8l3-3M19 11l3-3' },
  diode: { tag: 'DIODE', color: NAVY, icon: 'M2 12h6M16 12h6M8 7v10l8-5-8-5zM16 7v10' },
  bulb: { tag: 'AMPOULE', color: '#f2a516', icon: 'M9 17h6M10 20h4M12 3a6 6 0 0 0-3 11v3h6v-3a6 6 0 0 0-3-11' },
  resistor: { tag: 'RÉSISTANCE', color: '#b8863d', icon: 'M2 12h4l2-5 3 10 3-10 3 10 2-5h3' },
  fuse: { tag: 'FUSIBLE', color: '#b45f05', icon: 'M2 12h5M17 12h5M7 8h10v8H7zM7 12c2-3 3-3 5 0s3 3 5 0' },
  switch: { tag: 'INTERRUPTEUR', color: SKY, icon: 'M3 16h5M16 16h5M8 16l7-7' },
  button: { tag: 'BOUTON', color: SKY, icon: 'M5 17h14M8 17v-3h8v3M12 14V9M9 9h6' },
  pot: { tag: 'POTENTIOMÈTRE', color: SKY, icon: 'M2 14h4l2-4 3 8 3-8 3 8 2-4h3M12 3v7M10 7l2 3 2-3' },
  regulator: { tag: 'RÉGULATEUR', color: SKY, icon: 'M5 6h14v10H5zM8 16v4M12 16v4M16 16v4' },
  sensor: { tag: 'CAPTEUR', color: SKY, icon: 'M12 4v8M8 8l4 4 4-4M5 17c2-2 4-2 7 0s5 2 7 0' },
  wire: { tag: 'FIL', color: STEEL, icon: 'M3 12c3-6 6 6 9 0s6 6 9 0' },
};
const kindOf = (c) => (c.model === 'wire' ? 'wire' : c.model === 'bulb' ? 'bulb' : c.kind);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** a port: a round tab on the edge where this card's terminal is (the app puts terminals at the middle of the code's edges) */
function ports(c, accent) {
  const at = { L: [0, CARD_H / 2], R: [CARD_W, CARD_H / 2], T: [CARD_W / 2, 0], B: [CARD_W / 2, CARD_H] };
  const sides = new Set();
  for (const t of c.terminals) sides.add(t.z < -1 ? 'T' : t.z > 1 ? 'B' : t.x < 0 ? 'L' : 'R');
  let g = '';
  for (const side of ['L', 'R', 'T', 'B']) {
    if (!sides.has(side)) continue;
    const t = c.terminals.find((q) => (side === 'T' ? q.z < -1 : side === 'B' ? q.z > 1 : side === 'L' ? q.z === 0 && q.x < 0 : q.z === 0 && q.x > 0));
    const pol = t && c.polarity?.[t.name];
    const fill = pol === '+' ? AMBER : pol === '-' ? NAVY : accent;
    const [x, y] = at[side];
    g += `<circle cx="${x}" cy="${y}" r="2.1" fill="${fill}"/><circle cx="${x}" cy="${y}" r="0.7" fill="${CREAM}"/>`;
    if (pol) { // a tiny + or - next to the port
      const dx = side === 'L' ? 4.6 : side === 'R' ? -4.6 : 0, dy = side === 'T' ? 4.6 : side === 'B' ? -4.6 : 0;
      g += pol === '+'
        ? `<path d="M${x + dx - 0.9} ${y + dy}h1.8M${x + dx} ${y + dy - 0.9}v1.8" stroke="${AMBER}" stroke-width="0.45" stroke-linecap="round"/>`
        : `<path d="M${x + dx - 0.9} ${y + dy}h1.8" stroke="${NAVY}" stroke-width="0.45" stroke-linecap="round"/>`;
    }
  }
  return g;
}

/** One card, in a CARD_W x CARD_H box (mm). */
function cardArt(c) {
  const k = KIND[kindOf(c)];
  const accent = c.tint ?? k.color;
  const name = c.label;
  const fs = Math.min(3.7, 43 / (name.length * 0.56));
  const tagFs = k.tag.length > 9 ? 1.85 : 2.1;
  let g = `<rect width="${CARD_W}" height="${CARD_H}" fill="${CREAM}"/>`;
  g += `<rect x="0" y="0" width="${CARD_W}" height="1.1" fill="${accent}"/>`; // accent edge
  g += `<g transform="translate(3.2 2.6) scale(0.2)" fill="none" stroke="${NAVY}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${k.icon}"/></g>`;
  g += `<text x="9.4" y="5.55" font-size="${tagFs}" font-weight="700" letter-spacing="0.28" font-family="${FONT}" fill="${STEEL}">${esc(k.tag)}</text>`;
  g += `<circle cx="${CARD_W - 4.2}" cy="4.3" r="1.5" fill="${accent}"/>`;
  g += `<g transform="translate(${CODE_X} ${CODE_Y})" shape-rendering="crispEdges">${cardSvgInner(cv, c.markerId)}</g>`; // the code: centre of attention
  g += `<text x="${CARD_W / 2}" y="${CARD_H - 5.1}" font-size="${fs.toFixed(2)}" font-weight="700" font-family="${FONT}" text-anchor="middle" fill="${NAVY}">${esc(name)}</text>`;
  g += `<rect x="${CARD_W / 2 - 4.5}" y="${CARD_H - 3.2}" width="9" height="0.8" rx="0.4" fill="${accent}"/>`;
  g += ports(c, accent);
  return g;
}

const cardSvg = (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}mm" height="${CARD_H}mm" viewBox="0 0 ${CARD_W} ${CARD_H}"><title>${esc(c.label)} (code ${c.markerId})</title>${cardArt(c)}</svg>\n`;

/* ---------- A4 sheets: 3 x 4 cards, cut marks, a 5 cm scale bar to check the print size ---------- */
const PER_PAGE = 12, COLS = 3, GAP_X = 6, GAP_Y = 4.5;
const GRID_W = COLS * CARD_W + (COLS - 1) * GAP_X, GRID_H = 4 * CARD_H + 3 * GAP_Y;
const GX = (210 - GRID_W) / 2, GY = (297 - GRID_H) / 2 + 2;

function cutMarks(x, y) {
  const o = 1.2, l = 3.2, s = 'stroke="#222" stroke-width="0.18"';
  let g = '';
  for (const [cx, cy, sx, sy] of [[x, y, -1, -1], [x + CARD_W, y, 1, -1], [x, y + CARD_H, -1, 1], [x + CARD_W, y + CARD_H, 1, 1]]) {
    g += `<path d="M${cx + sx * o} ${cy}h${sx * l}M${cx} ${cy + sy * o}v${sy * l}" ${s}/>`;
  }
  return g;
}

function sheetSvg(cards, page, pages) {
  let g = `<rect width="210" height="297" fill="#fff"/>`;
  g += `<text x="${GX}" y="${GY - 6.5}" font-size="3.4" font-weight="700" font-family="${FONT}" fill="${NAVY}">EduMinds · cartes</text>`;
  g += `<text x="${210 - GX}" y="${GY - 6.5}" font-size="2.6" font-family="${FONT}" text-anchor="end" fill="${STEEL}">page ${page} / ${pages} · découper sur les repères</text>`;
  cards.forEach((c, i) => {
    const x = GX + (i % COLS) * (CARD_W + GAP_X), y = GY + Math.floor(i / COLS) * (CARD_H + GAP_Y);
    g += `<g transform="translate(${x} ${y})">${cardArt(c)}</g>`;
    g += `<rect x="${x}" y="${y}" width="${CARD_W}" height="${CARD_H}" fill="none" stroke="#9aa3ad" stroke-width="0.2" stroke-dasharray="1.2 0.9"/>`; // cut line
    g += cutMarks(x, y);
  });
  // scale bar: if it does not measure 50 mm, the page was printed scaled
  const by = 297 - 10;
  g += `<path d="M${GX} ${by}h50M${GX} ${by - 1.2}v2.4M${GX + 50} ${by - 1.2}v2.4M${GX + 25} ${by - 0.8}v1.6" stroke="${NAVY}" stroke-width="0.25"/>`;
  g += `<text x="${GX + 53}" y="${by + 1}" font-size="2.5" font-family="${FONT}" fill="${STEEL}">cette barre doit mesurer 5 cm : imprimer à 100 % (taille réelle), sans ajuster à la page</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">${g}</svg>\n`;
}

/* ---------- the mat: four corner codes (src/bench/mat.ts) for the virtual workbench ---------- */
const MAT_W = 420, MAT_H = 297, MAT_INSET = 45, MAT_BOX = MARKER_CM * 10 / 0.8; // mm; marker box = black square + its white margin (80 %)
const UPPER = { TL: 'HAUT GAUCHE', TR: 'HAUT DROITE', BL: 'BAS GAUCHE', BR: 'BAS DROITE' };
const CORNER_ORDER = ['TL', 'TR', 'BL', 'BR'];
export const matCorners = () => CORNER_ORDER.map((corner) => ({ corner, id: Number(Object.keys(MAT_CORNERS).find((k) => MAT_CORNERS[k] === corner)) }));
const cornerFile = ({ corner, id }) => `coin-${CORNER_LABEL[corner].replace(' ', '-')}-code-${id}.svg`;
/** a code, upright, its box centred on (cx, cy) mm */
const codeAt = (id, cx, cy) => `<g transform="translate(${cx - MAT_BOX / 2} ${cy - MAT_BOX / 2}) scale(${MAT_BOX / 45})" shape-rendering="crispEdges">${cardSvgInner(cv, id)}</g>`;
const upArrow = (x, y, s = 1) => `<path d="M${x} ${y}l${-4 * s} ${6 * s}h${2.6 * s}v${7 * s}h${2.8 * s}v${-7 * s}h${2.6 * s}z" fill="${AMBER}"/>`;

/** the brand's horizontal logo (public/brand), `w` mm wide and centred on (cx, cy) */
function brandLogo(cx, cy, w) {
  const svg = readFileSync(new URL('../public/brand/logo-horizontal-color.svg', import.meta.url), 'utf8');
  const [vx, vy, vw, vh] = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  const k = w / vw, body = svg.match(/<path\b[^>]*?\/>/g).join('');
  return `<g transform="translate(${cx - w / 2} ${cy - (vh * k) / 2}) scale(${k}) translate(${-vx} ${-vy})">${body}</g>`;
}

function matSvg() {
  let g = `<rect width="${MAT_W}" height="${MAT_H}" fill="#fff"/>`;
  for (const { corner, id } of matCorners()) {
    const left = corner[1] === 'L', top = corner[0] === 'T';
    const cx = left ? MAT_INSET : MAT_W - MAT_INSET, cy = top ? MAT_INSET : MAT_H - MAT_INSET;
    g += codeAt(id, cx, cy);
    // the label sits beside the code, toward the middle of the mat, never on its white margin
    const ly = top ? cy + MAT_BOX / 2 + 7 : cy - MAT_BOX / 2 - 9;
    g += `<text x="${cx}" y="${ly}" font-size="4.6" font-weight="700" font-family="${FONT}" text-anchor="middle" fill="${NAVY}">${UPPER[corner]}</text>`;
    g += `<text x="${cx}" y="${ly + 5}" font-size="3.4" font-family="${FONT}" text-anchor="middle" fill="${STEEL}">code ${id}</text>`;
  }
  // the work area, drawn clear of the codes: anything crossing a code (or its white margin) breaks it for the camera
  const IN = MAT_INSET + MAT_BOX / 2 + 4;
  g += `<rect x="${IN}" y="${MAT_INSET - MAT_BOX / 2}" width="${MAT_W - 2 * IN}" height="${MAT_H - 2 * (MAT_INSET - MAT_BOX / 2)}" rx="6" fill="none" stroke="#e9c595" stroke-width="0.6" stroke-dasharray="3 2.4"/>`;
  g += upArrow(MAT_W / 2, MAT_H / 2 - 42, 1.4) + `<text x="${MAT_W / 2}" y="${MAT_H / 2 - 18}" font-size="4" font-weight="700" font-family="${FONT}" text-anchor="middle" fill="${AMBER}">HAUT DU TAPIS</text>`;
  g += brandLogo(MAT_W / 2, MAT_H / 2 - 12, 150);
  g += `<text x="${MAT_W / 2}" y="${MAT_H / 2 + 8}" font-size="5" font-family="${FONT}" text-anchor="middle" fill="${STEEL}">Posez ce tapis à plat, bien éclairé. Gardez les quatre repères noirs visibles par la caméra.</text>`;
  g += `<text x="${MAT_W / 2}" y="${MAT_H / 2 + 16}" font-size="4" font-family="${FONT}" text-anchor="middle" fill="${STEEL}">Imprimer en A3 à 100 % (taille réelle) : chaque repère doit mesurer ${MARKER_CM} cm. Le reste du tapis reste libre.</text>`;
  // scale bar
  const bx = MAT_W / 2 - 50, by = MAT_H - 30;
  g += `<path d="M${bx} ${by}h100M${bx} ${by - 2}v4M${bx + 100} ${by - 2}v4" stroke="${NAVY}" stroke-width="0.4"/><text x="${MAT_W / 2}" y="${by + 6}" font-size="3.6" font-family="${FONT}" text-anchor="middle" fill="${STEEL}">10 cm : vérifiez l’impression</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${MAT_W}mm" height="${MAT_H}mm" viewBox="0 0 ${MAT_W} ${MAT_H}"><title>Tapis EduMinds A3 (repères ${matCorners().map((c) => c.id).join(', ')})</title>${g}</svg>\n`;
}

/** One A4 sheet per corner code, for a mat of any size: print the four, put each at its corner of the table, arrows toward the top. */
function cornerSheetSvg({ corner, id }) {
  const W = 210, H = 297, cx = W / 2, cy = 150;
  const left = corner[1] === 'L', top = corner[0] === 'T';
  let g = `<rect width="${W}" height="${H}" fill="#fff"/>`;
  g += `<text x="${cx}" y="30" font-size="6" font-weight="700" letter-spacing="1" font-family="${FONT}" text-anchor="middle" fill="${STEEL}">TAPIS EDUMINDS · REPÈRE DE COIN</text>`;
  g += `<text x="${cx}" y="50" font-size="15" font-weight="800" font-family="${FONT}" text-anchor="middle" fill="${NAVY}">COIN ${UPPER[corner]}</text>`;
  g += `<text x="${cx}" y="62" font-size="7" font-family="${FONT}" text-anchor="middle" fill="${AMBER}" font-weight="700">code ${id}</text>`;
  // where this sheet goes: a small mat with its corner filled
  const mx = cx - 18, my = 70, mw = 36, mh = 24;
  g += `<rect x="${mx}" y="${my}" width="${mw}" height="${mh}" rx="2" fill="${CREAM}" stroke="${NAVY}" stroke-width="0.5"/>`;
  g += `<rect x="${left ? mx + 1.5 : mx + mw - 9.5}" y="${top ? my + 1.5 : my + mh - 9.5}" width="8" height="8" fill="${NAVY}"/>`;
  g += codeAt(id, cx, cy);
  g += upArrow(cx, cy + MAT_BOX / 2 + 10) + `<text x="${cx}" y="${cy + MAT_BOX / 2 + 30}" font-size="5" font-weight="700" font-family="${FONT}" text-anchor="middle" fill="${AMBER}">VERS LE HAUT DU TAPIS</text>`;
  g += `<text x="${cx}" y="${H - 52}" font-size="4.2" font-family="${FONT}" text-anchor="middle" fill="${NAVY}">Posez cette feuille au coin ${CORNER_LABEL[corner]} de votre plan de travail, la flèche vers le haut du tapis.</text>`;
  g += `<text x="${cx}" y="${H - 45}" font-size="4.2" font-family="${FONT}" text-anchor="middle" fill="${NAVY}">Les quatre coins forment un rectangle : l’atelier prend sa taille (une feuille A3, un bureau…).</text>`;
  g += `<text x="${cx}" y="${H - 38}" font-size="3.6" font-family="${FONT}" text-anchor="middle" fill="${STEEL}">Ne pas tourner le code. Imprimer à 100 % : le carré noir doit mesurer ${MARKER_CM} cm.</text>`;
  const by = H - 18;
  g += `<path d="M${cx - 25} ${by}h50M${cx - 25} ${by - 1.2}v2.4M${cx + 25} ${by - 1.2}v2.4" stroke="${NAVY}" stroke-width="0.3"/><text x="${cx}" y="${by + 6}" font-size="3" font-family="${FONT}" text-anchor="middle" fill="${STEEL}">cette barre doit mesurer 5 cm</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}"><title>Coin ${CORNER_LABEL[corner]} (code ${id})</title>${g}</svg>\n`;
}

/** Every file of the folder: path relative to `cards/` -> content. */
export async function buildCardsFolder() {
  cv = await loadCv();
  const files = new Map();
  const cards = [...CARDS].sort((a, b) => a.markerId - b.markerId);
  for (const c of cards) files.set(`${cardFile(c)}.svg`, cardSvg(c));
  const pages = Math.ceil(cards.length / PER_PAGE);
  for (let p = 0; p < pages; p++) files.set(`feuille-${p + 1}.svg`, sheetSvg(cards.slice(p * PER_PAGE, (p + 1) * PER_PAGE), p + 1, pages));
  files.set('tapis-a3.svg', matSvg());
  const corners = matCorners();
  for (const c of corners) files.set(`coins-tapis/${cornerFile(c)}`, cornerSheetSvg(c));
  files.set('coins-tapis/README.md', `# Coins du tapis

Généré par \`npm run cards\` depuis \`src/bench/mat.ts\`. Ces quatre codes ne servent **qu'aux coins du tapis** de l'atelier :
les composants, eux, sont entièrement numériques (on les tire du plateau de l'application).

| Coin | Code | Feuille |
|---|---:|---|
${corners.map((c) => `| ${UPPER[c.corner].toLowerCase()} | **${c.id}** | [${cornerFile(c)}](${cornerFile(c)}) |`).join('\n')}

- **Imprimer à 100 %** : chaque carré noir mesure ${MARKER_CM} cm (vérifiez la barre de 5 cm).
- **Ne pas tourner les codes** : la flèche de chaque feuille pointe vers le haut du tapis. Un code tourné fausse la mesure du tapis.
- **La taille est libre** : posez les quatre feuilles en rectangle, sur une feuille A3 ou sur tout un bureau. L'application mesure l'écart
  entre les codes et l'atelier prend cette taille ; les pièces grandissent avec lui.
- Le tapis A3 tout prêt ([../tapis-a3.svg](../tapis-a3.svg), \`tapis-a3.pdf\`) porte déjà les quatre codes à leur place.
- PDF des quatre feuilles (A4) : \`coins-tapis.pdf\` (\`npm run cards:pdf\`).
`);
  files.set('README.md', `# Cartes

Généré par \`npm run cards\` depuis \`src/ar/cards.ts\` : ne pas modifier à la main (\`npm test\` échoue si ce dossier est périmé).
Le PDF prêt à imprimer est \`eduminds-cartes.pdf\` (\`npm run cards:pdf\`).

**Imprimer à 100 %** (taille réelle), papier mat de préférence. **Découper sur les repères** : chaque carte mesure 51 × 63 mm. Le carré blanc du code mesure exactement 45 mm et se trouve au centre : c'est ce que la caméra lit. Les ronds sur les bords sont les « prises » : on rapproche deux cartes bord contre bord, prise contre prise.

| Code | Carte | À quoi elle sert |
|---:|---|---|
${cards.map((c) => `| ${c.markerId} | [${c.label}](${cardFile(c)}.svg) | ${c.purpose} |`).join('\n')}

**Le tapis** ([tapis-a3.svg](tapis-a3.svg), PDF A3 : \`tapis-a3.pdf\`) sert à l'atelier : A3 à 100 %, les quatre repères mesurent ${MARKER_CM} cm. Ses codes de coin, une feuille A4 par coin pour un tapis de n'importe quelle taille : [coins-tapis/](coins-tapis/README.md) (${matCorners().map((c) => `${CORNER_LABEL[c.corner]} ${c.id}`).join(', ')}).

Feuilles : ${Array.from({ length: pages }, (_, i) => `[${i + 1}](feuille-${i + 1}.svg)`).join(', ')}
`);
  return files;
}
