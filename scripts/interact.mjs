/** Scripted UI checks: place, snap, wire, hover highlight, undo, rejection. Run with the dev server up. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launch, open, project, sleep, state } from './browser.mjs';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch();
const click = async (text) => {
  const el = await page.evaluateHandle((t) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(t)), text);
  await el.asElement().click();
};
const hoverHole = async (id) => {
  const [x, y] = await project(page, id);
  await page.mouse.move(x, y);
  await sleep(120);
  return [x, y];
};
const ok = (name) => console.log('ok  ', name);

await open(page, '?mode=bench&preset=empty&speed=1');
let s = await state(page);
assert.equal(s.parts.length, 0);
ok('empty board loads');

// 1. place a resistor by clicking a hole
await click('Résistance');
const [x1, y1] = await hoverHole('bb:b10');
await page.screenshot({ path: `${out}/ghost.png` });
await page.mouse.click(x1, y1);
await sleep(200);
s = await state(page);
assert.deepEqual(s.parts.map((p) => [p.id, p.type, p.col, p.row]), [['R1', 'resistor', 10, 1]]);
ok('click a hole places R1 on b10 (snapped to integer address)');

// 2. a second resistor over an occupied hole is refused
await click('Résistance');
const [x2, y2] = await hoverHole('bb:b14');
await page.mouse.click(x2, y2);
await sleep(200);
s = await state(page);
assert.equal(s.parts.length, 1);
ok('placing over an occupied hole is refused');

// 3. off-board placement is refused
await click('Résistance');
const [x3, y3] = await hoverHole('bb:b29');
await page.mouse.click(x3, y3);
await sleep(200);
assert.equal((await state(page)).parts.length, 1);
ok('placing past the board edge is refused');

// 4. rotate then place across the centre channel
await click('LED rouge');
await page.keyboard.press('r');
const [x4, y4] = await hoverHole('bb:d20');
await page.mouse.click(x4, y4);
await sleep(200);
s = await state(page);
const led = s.parts.find((p) => p.type === 'led');
assert.ok(led && led.rot === 1);
ok('R rotates the part before placing');

// 5. wires: supply + to the + rail, supply - to the - rail, rail to the resistor
await page.keyboard.press('w');
const wire = async (a, b) => {
  const [ax, ay] = await project(page, a);
  const [bx, by] = await project(page, b);
  await page.mouse.move(ax, ay); await sleep(80); await page.mouse.click(ax, ay);
  await page.mouse.move(bx, by); await sleep(80); await page.mouse.click(bx, by);
  await sleep(120);
};
await wire('sup:pos', 'bb:t+3');
await wire('sup:neg', 'bb:t-3');
await wire('bb:t+4', 'bb:a10');
await wire('bb:a14', 'bb:t-4');
s = await state(page);
assert.equal(s.wires.length, 4);
ok('four wires drawn pin-to-pin (supply posts and holes are both sockets)');

// 6. hovering a hole highlights its whole strip (Tinkercad cue)
await page.keyboard.press('Escape');
await hoverHole('bb:c10');
const lit = await page.evaluate(() => {
  const s = window.__edu.store.getState();
  return s.hover;
});
assert.equal(lit, 'bb:c10');
await page.screenshot({ path: `${out}/hover-net.png` });
ok('hover reports the hole under the cursor');

// 7. undo / redo
await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
await sleep(150);
assert.equal((await state(page)).wires.length, 3);
await page.keyboard.down('Control'); await page.keyboard.press('y'); await page.keyboard.up('Control');
await sleep(150);
assert.equal((await state(page)).wires.length, 4);
ok('undo and redo');

// 8. click the raised resistor body to select it, then Delete removes it and its nets
let selId = null;
for (const dy of [-14, -20, -26, -32, -8]) {
  const [rx, ry] = await project(page, 'bb:b12');
  await page.mouse.click(rx, ry + dy);
  await sleep(150);
  const sel = await page.evaluate(() => window.__edu.store.getState().selected);
  if (sel?.kind === 'part') { selId = sel.id; break; }
}
assert.equal(selId, 'R1');
ok('clicking a part selects it');
await page.keyboard.press('Delete');
await sleep(200);
s = await state(page);
assert.equal(s.parts.some((p) => p.id === 'R1'), false);
ok('Delete removes the selected part');

// 9. a TP1 switch toggles when clicked
await open(page, '?mode=bench&preset=tp1-open');
await sleep(300);
let sw = (await state(page)).snap.parts.SW1.state;
assert.equal(sw, 'open');
const [sx, sy] = await project(page, 'bb:c6');
let toggled = false;
for (const dy of [-12, -18, -24, -6, 0]) {
  await page.mouse.click(sx, sy + dy);
  await sleep(250);
  sw = (await state(page)).snap.parts.SW1.state;
  if (sw === 'closed') { toggled = true; break; }
}
assert.ok(toggled, 'switch should close when clicked');
await sleep(600);
assert.equal((await state(page)).snap.parts.LED1.state, 'on');
ok('clicking the switch closes it and the LED lights');

console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)));
await browser.close();
