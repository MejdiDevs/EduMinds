/** Screenshots of the curriculum scenes: node scripts/shots.mjs <outdir> */
import { mkdirSync } from 'node:fs';
import { launch, open, sleep } from './browser.mjs';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch();
const scenes = [
  ['tp1-1k', 'preset=tp1-1k', 1500],
  ['tp1-220-burn', 'preset=tp1-220', 700],
  ['tp1-220-after', 'preset=tp1-220', 3500],
  ['tp1-voltage', 'preset=tp1-1k&view=voltage', 800],
  ['tp1-connections', 'preset=tp1-1k&view=connections', 800],
  ['tp2', 'preset=tp2', 1500],
  ['tp3-idle', 'preset=tp3', 800],
  ['tp3-blown', 'preset=tp3&press=1', 900],
];
for (const [name, q, wait] of scenes) {
  await open(page, '?mode=bench&' + q);
  await sleep(wait);
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log('shot', name);
}
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver/i.test(e)));
await browser.close();
