/** AR checks through the synthetic camera: detection, linking, dragging cards, failures. Dev server must be up. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(1400, 800);
const ok = (n) => console.log('ok  ', n);
const st = () => page.evaluate(() => {
  const s = window.__ar.useAr.getState();
  return { mat: s.tracked > 0, cards: s.cardIds, links: s.links.length, parts: s.snapshot?.parts ?? {}, supply: s.snapshot?.supply, msgs: s.snapshot?.messages.map((m) => m.text) ?? [], v: s.version, sv: s.snapshot?.version };
});
const until = async (fn, label, ms = 15000) => {
  const t0 = Date.now();
  for (;;) {
    const s = await st();
    if (fn(s)) return s;
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${label}\n${JSON.stringify(s)}`);
    await sleep(200);
  }
};
const drag = async (id, dx, dz) => {
  const c = await page.evaluate((i) => { const d = window.__ar.demo(); const k = d.cards.get(i); return { x: k.x, z: k.z }; }, id);
  // the card's position on screen now, and where it will be after the move (table cm -> frame fraction through the demo camera)
  const pts = await page.evaluate((a, b, c2, d2) => { const d = window.__ar.demo(); const V = d.camera.position.constructor; const r = document.querySelector('.ar-frame').getBoundingClientRect(); const pr = (x, z) => { const v = new V(x, 0.04, z).project(d.camera); return [r.left + (v.x * 0.5 + 0.5) * r.width, r.top + (-v.y * 0.5 + 0.5) * r.height]; }; return [pr(a, b), pr(c2, d2)]; }, c.x, c.z, c.x + dx, c.z + dz);
  const [[sx, sy], [ex, ey]] = pts;
  await page.mouse.move(sx, sy); await page.mouse.down();
  for (let k = 1; k <= 12; k++) { await page.mouse.move(sx + ((ex - sx) * k) / 12, sy + ((ey - sy) * k) / 12); await sleep(40); }
  await page.mouse.up();
};

await page.goto(`${URL_BASE}?src=demo&scene=tp1&vt=1&motion=sway`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__ar, { timeout: 20000 });
let s = await until((x) => x.mat && x.cards.length === 4 && x.links === 4 && x.parts.LED4?.state === 'on', 'TP1 loop lit');
assert.ok(Math.abs(s.parts.LED4.i - 0.00999) < 2e-4);
ok(`the mat and four cards are detected from the camera image, 4 terminal links form, LED on at ${(s.parts.LED4.i * 1000).toFixed(2)} mA`);

await drag(23, 9, 0); // slide the resistor card away
s = await until((x) => x.links < 4 && x.parts.LED4?.state === 'off', 'loop open after dragging a card');
ok('dragging the resistor card away opens the loop: links drop and the LED goes dark');

await drag(23, -9, 0); // and back
s = await until((x) => x.links === 4 && x.parts.LED4?.state === 'on', 'loop closed again');
ok('bringing it back re-links the cards and the LED lights again');

await page.evaluate(() => { const d = window.__ar.demo(); d.selected = 4; d.rotateSelected(90); });
s = await until((x) => x.parts.LED4?.state !== 'on', 'LED turned');
ok('turning the LED card 90 degrees breaks its connections');
await page.evaluate(() => window.__ar.demo().rotateSelected(-90));
await until((x) => x.parts.LED4?.state === 'on', 'LED back');
ok('turning it back restores the circuit');

await page.screenshot({ path: `${out}/ar-interact-lit.png` });

// swap the 1 kΩ for the 220 Ω card: the LED burns
await page.evaluate(() => { const d = window.__ar.demo(); const c = d.cards.get(23); d.remove(23); return d.add({ markerId: 22, x: c.x, z: c.z, angle: c.angle }); });
s = await until((x) => x.parts.LED4?.state === 'burned', 'LED burned with 220 ohm');
assert.ok(s.msgs.some((m) => m.includes('LED')));
ok('replacing the 1 kΩ card by the 220 Ω card burns the LED and says why');

// lifting the burned LED card away for a moment and putting it back is a new component
const led = await page.evaluate(() => { const d = window.__ar.demo(); const c = { ...d.cards.get(4) }; d.remove(4); return c; });
await until((x) => !x.cards.includes(4), 'LED card gone', 12000);
const r = await page.evaluate(() => { const d = window.__ar.demo(); const c = { ...d.cards.get(22) }; d.remove(22); return c; });
await until((x) => !x.cards.includes(22), '220 ohm card gone', 12000);
await page.evaluate((c) => window.__ar.demo().add({ markerId: 23, x: c.x, z: c.z, angle: c.angle }), r);
await page.evaluate((c) => window.__ar.demo().add(c), led);
s = await until((x) => x.cards.includes(4) && x.cards.includes(23) && x.parts.LED4?.state === 'on', 'fresh LED with 1k', 20000);
ok('lifting the burned LED card away and putting it back gives a new LED, which lights with the 1 kΩ card');

console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)));
await browser.close();
