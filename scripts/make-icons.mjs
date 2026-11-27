/**
 * App icons from the brand sheet's own app icon (public/brand/logo-app-icon.svg): the rounded icon, the full-bleed square iOS and
 * Android masks themselves, and the maskable one with the mark inside the safe zone. usage: node scripts/make-icons.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { launch } from './browser.mjs';

const src = readFileSync('public/brand/logo-app-icon.svg', 'utf8');
const paths = src.match(/<path\b[^>]*?\/>/g);
const mark = paths.slice(1).join('\n');                     // the cap, the brain and the visor, without the rounded square
const [vx, vy, vw, vh] = src.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
const cx = vx + vw / 2, cy = vy + vh / 2, NAVY = 'rgb(10.980225%, 14.509583%, 25.489807%)';
const square = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}"><rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${NAVY}"/><g transform="translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})">${mark}</g></svg>`;

writeFileSync('public/icons/icon.svg', src.replace('role="img" aria-label="EduMinds"', 'aria-hidden="true"'));
const jobs = [
  ['icon-192.png', 192, src], ['icon-512.png', 512, src],
  ['icon-maskable-512.png', 512, square(0.72)],   // Android crops to a circle or squircle: the mark stays inside the central 80 %
  ['apple-touch-icon.png', 180, square(0.9)],      // iOS rounds it itself
  ['favicon-32.png', 32, src],
];
const { browser, page } = await launch(600, 600);
for (const [name, size, svg] of jobs) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${svg.replace('<svg ', '<svg width="100%" height="100%" ')}`);
  await page.screenshot({ path: `public/icons/${name}`, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log(name, size);
}
await browser.close();
