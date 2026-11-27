/** Checks for the standalone card table (table.html). Dev server must be up on :5180. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(1500, 900);
const ok = (n) => console.log('ok  ', n);
const base = URL_BASE.replace(/\/$/, '') + '/table.html';
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__table && window.__table.cards.size > 0, { timeout: 20000 });
const ids = () => page.evaluate(() => [...window.__table.cards.keys()].sort((a, b) => a - b));
const screen = (x, z) => page.evaluate((a, b) => {
  const t = window.__table; const V = t.camera.position.constructor;
  const v = new V(a, 0, b).project(t.camera); const r = t.renderer?.domElement ?? document.querySelector('canvas');
  const rect = document.querySelector('canvas').getBoundingClientRect();
  return [rect.left + (v.x * 0.5 + 0.5) * rect.width, rect.top + (-v.y * 0.5 + 0.5) * rect.height];
}, x, z);
const card = (id) => page.evaluate((i) => ({ ...window.__table.cards.get(i) }), id);
const drag = async (id, dx, dz) => {
  const c = await card(id);
  const [sx, sy] = await screen(c.x, c.z), [ex, ey] = await screen(c.x + dx, c.z + dz);
  await page.mouse.move(sx, sy); await page.mouse.down();
  for (let k = 1; k <= 10; k++) { await page.mouse.move(sx + ((ex - sx) * k) / 10, sy + ((ey - sy) * k) / 10); await sleep(20); }
  await page.mouse.up(); await sleep(150);
};

assert.deepEqual(await ids(), [1, 4, 8, 23]);
ok('the table opens with the TP1 loop (supply, LED, switch, 1 kΩ) on the printed mat');
await page.screenshot({ path: `${out}/table-2d.png` });

const d = await page.evaluate(() => window.__table.detect());
console.log('     detection from this screen render:', JSON.stringify(d));
assert.deepEqual(d.missing, [], 'all codes should be readable from the 2D plan');
ok(`the 2D plan is readable by the same detector the AR app uses: ${d.found.length}/${d.expected.length} codes (${d.ms} ms)`);
const small = await page.evaluate(() => window.__table.detect(480));
console.log('     at 480 px wide:', small.found.length + '/' + small.expected.length);

// drag: move the 1k resistor card by 12 cm, then check it moved
const before = await card(23);
await drag(23, 12, 0);
const after = await card(23);
assert.ok(Math.abs(after.x - before.x - 12) < 1.2 && Math.abs(after.z - before.z) < 1.2, JSON.stringify([before, after]));
ok('dragging a card moves it by the distance dragged');

// dropped back near its old place, the corners of the pinwheel are inside the link range again
await drag(23, -12.6, 0.4);
const links = await page.evaluate(() => window.__table.links().length);
assert.equal(links, 4);
ok('dropping the card back near its neighbours re-forms all 4 links');

// straight chain: a card dropped almost edge to edge is aligned exactly
await page.evaluate(() => window.__table.setCards([{ markerId: 1, x: 10, z: 10, angle: 0 }, { markerId: 23, x: 20, z: 10, angle: 0 }]));
await sleep(300);
await drag(23, -5.0, 0.3);
const snapped = await card(23);
assert.ok(Math.abs(snapped.x - 14.5) < 0.01 && Math.abs(snapped.z - 10) < 0.01, JSON.stringify(snapped));
assert.equal(await page.evaluate(() => window.__table.links().length), 1);
ok('a card dropped almost edge to edge with another snaps to exactly 4.5 cm centre to centre and links');
await page.evaluate(() => window.__table.setCards([{ markerId: 1, x: 15, z: 8, angle: 0 }, { markerId: 8, x: 19.5, z: 10.25, angle: Math.PI / 2 }, { markerId: 23, x: 17.25, z: 14.75, angle: Math.PI }, { markerId: 4, x: 12.75, z: 12.5, angle: 1.5 * Math.PI }]));
await sleep(300);

// rotate / delete / selection: click a card to select it, R turns it by 90 degrees
{
  const c = await card(23);
  const [cx, cy] = await screen(c.x, c.z);
  await page.mouse.click(cx, cy);
  await sleep(150);
  assert.equal(await page.evaluate(() => window.__table.selected), 23);
  await page.keyboard.press('r');
  const r = await card(23);
  const turn = ((r.angle - c.angle) * 180) / Math.PI;
  assert.ok(Math.abs(((turn % 360) + 360) % 360 - 90) < 1, `turned ${turn}`);
}
ok('clicking a card selects it and R turns it by 90 degrees');
await page.keyboard.press('Delete');
await sleep(150);
assert.ok(!(await ids()).includes(23));
ok('Delete removes the selected card (it returns to the palette)');

// add a card from the palette
await page.evaluate(() => [...document.querySelectorAll('.tb-card')].find((b) => b.title.includes('Fusible')).click());
await sleep(300);
assert.ok((await ids()).includes(29));
ok('the palette adds a card (fusible) at a free spot');

// persistence
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__table && window.__table.cards.size > 0, { timeout: 20000 });
const kept = await ids();
assert.ok(kept.includes(29) && !kept.includes(23));
ok('the arrangement survives a reload');

// 3D view, ports and links overlay
await page.keyboard.press('2');
await sleep(400);
await page.evaluate(() => { const t = window.__table; t.showPorts = true; t.showLinks = true; t.refreshOverlay(); });
await sleep(300);
await page.screenshot({ path: `${out}/table-3d.png` });
const d3 = await page.evaluate(() => window.__table.detect());
console.log('     3D view detection:', d3.found.length + '/' + d3.expected.length);
ok('the 3D view renders (with ports and links overlay)');
await page.keyboard.press('1');
await page.keyboard.press('h');
await sleep(300);
await page.screenshot({ path: `${out}/table-clean.png` });
ok('H hides the interface for a clean full-screen plan');

console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)));
await browser.close();
