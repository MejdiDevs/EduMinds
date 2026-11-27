/** Printable wire (jumper) cards: node scripts/make-wire-cards.mjs  ->  public/print/wire-cards.svg
 *  Same marker style as the EduMinds token sheet (ARUCO_MIP_36h12, 45 mm with the white margin). */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { AR } = createRequire(import.meta.url)('js-aruco2');

const dict = new AR.Dictionary('ARUCO_MIP_36h12');
const VB = dict.markSize - 2 + 4;
const MM = 10; // 1 mm = 10 user units
const inner = (svg) => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
const ids = [40, 41, 42];
const card = 45 * MM, gap = 18 * MM, left = 25 * MM, top = 40 * MM;
const W = left * 2 + ids.length * card + (ids.length - 1) * gap, H = top + card + 60 * MM;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W / MM}mm" height="${H / MM}mm" viewBox="0 0 ${W} ${H}">`;
svg += `<rect width="${W}" height="${H}" fill="white"/>`;
svg += `<text x="${W / 2}" y="${20 * MM}" font-family="Arial" font-size="${5 * MM}" text-anchor="middle" fill="#111">EduMinds · cartes Fil (cavalier) · imprimer à 100 %, découper, coller sur carton</text>`;
ids.forEach((id, i) => {
  const x = left + i * (card + gap);
  svg += `<rect x="${x - MM}" y="${top - MM}" width="${card + 2 * MM}" height="${card + 2 * MM}" fill="none" stroke="#bbb" stroke-width="${0.3 * MM}" stroke-dasharray="${MM} ${0.8 * MM}"/>`;
  svg += `<g shape-rendering="crispEdges" transform="translate(${x} ${top}) scale(${card / VB})">${inner(dict.generateSVG(id))}</g>`;
  svg += `<text x="${x + card / 2}" y="${top + card + 8 * MM}" font-family="Arial" font-size="${3.6 * MM}" text-anchor="middle" fill="#111">Fil · id ${id}</text>`;
  svg += `<text x="${x + card / 2}" y="${top + card + 13 * MM}" font-family="Arial" font-size="${2.8 * MM}" text-anchor="middle" fill="#666">relie deux cartes · le haut du code est le haut de la carte</text>`;
});
svg += '</svg>\n';
writeFileSync(new URL('../public/print/wire-cards.svg', import.meta.url), svg);
console.log('wrote public/print/wire-cards.svg');
