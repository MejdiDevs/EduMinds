/**
 * Wires drawn by pinching, on the real page and the real vision worker: three parts are pinched out of the tray and set down APART
 * (no terminals touching), then connected only by pinching one terminal and releasing on another. The LED must light; taking a wire off
 * must put it out. usage: node scripts/bench-wires.mjs [outdir]
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots/bench';
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(844, 390);
await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.setItem('eduminds.v1', JSON.stringify({ onboarded: true, welcomed: true })); localStorage.removeItem('eduminds.bench.v1'); localStorage.removeItem('eduminds.bench.wires.v1'); sessionStorage.setItem('eduminds.splash', '1'); });
await page.goto(`${URL_BASE}?real=1&vt=1&motion=sway&tilt=34&dist=56#/atelier?demo=1&scene=mat`, { waitUntil: 'domcontentloaded' });
await page.reload({ waitUntil: 'domcontentloaded' });
const ok = (m) => console.log('ok  ', m);
const until = async (fn, label, ms = 60000) => { const t0 = Date.now(); for (;;) { if (await page.evaluate(fn).catch(() => false)) return; if (Date.now() - t0 > ms) throw new Error('timeout: ' + label); await sleep(250); } };
const proj = (x, z) => page.evaluate(([a, b]) => window.__bench.project(a, b), [x, z]);
const hand = (kind, p) => page.evaluate(([k, x, y]) => window.__bench.controller.handle({ kind: k, sx: x, sy: y, source: 'hand' }), [kind, p[0], p[1]]);
const pinchDrag = async (from, to, steps = 10) => {
  await hand('down', from);
  for (let k = 1; k <= steps; k++) { await hand('move', [from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps]); await sleep(25); }
  await hand('up', to); await sleep(200);
};
const tray = async (id, tab) => {
  await page.evaluate((t) => [...document.querySelectorAll('.bench-tabs button')].find((b) => b.textContent.trim() === t)?.click(), tab); await sleep(250);
  return page.evaluate((i) => { const el = document.querySelector(`[data-spawn="${i}"]`); el?.scrollIntoView({ block: 'nearest' }); const r = el?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, id);
};
const led = () => page.evaluate(() => window.__bench.useAr.getState().snapshot?.parts?.LED4?.state);

await until(() => window.__bench?.matState.found && window.__bench.matState.spanSettled, 'mat found');
ok('mat found');
// three parts, well apart: supply left, resistor middle, LED right
for (const [id, tab, x, z] of [[1, 'Sources', -9, -4], [23, 'Résistances', 0, -6], [4, 'Lumière', 8, 3]]) {
  await pinchDrag(await tray(id, tab), await proj(x, z));
  assert.ok(await page.evaluate((i) => window.__bench.useBench.getState().cards.some((c) => c.markerId === i), id), `part ${id} pinched onto the bench`);
}
assert.equal(await page.evaluate(() => window.__bench.useAr.getState().links.length), 0, 'nothing touches yet');
ok('three parts pinched out of the tray and set down apart: no links');

const term = (id, name) => page.evaluate(([i, n]) => { const c = window.__bench.useBench.getState().cards.find((q) => q.markerId === i); const dx = n === 'neg' || n === 'a' || n === 'anode' ? -2.25 : 2.25; return [c.x + dx * Math.cos(c.angle), c.z + dx * Math.sin(c.angle)]; }, [id, name]);
const wire = async (a, b) => { const p = await term(...a), q = await term(...b); await pinchDrag(await proj(p[0], p[1]), await proj(q[0], q[1]), 12); };
await wire([1, 'pos'], [23, 'a']);
await wire([23, 'b'], [4, 'anode']);
await page.screenshot({ path: `${out}/20-wires-drawing.png` });
await wire([4, 'cathode'], [1, 'neg']);
const n = await page.evaluate(() => window.__bench.useBench.getState().wires.length);
assert.equal(n, 3, `three wires drawn (${n})`);
await until(() => window.__bench.useAr.getState().snapshot?.parts?.LED4?.state === 'on', 'LED on through the wires', 30000);
ok(`three wires pinched from terminal to terminal: the LED is ${await led()}`);
await sleep(600); await page.screenshot({ path: `${out}/21-wires-circuit.png` });

// pull the last wire off: pinch the LED's cathode and release on nothing
const c = await term(4, 'cathode');
await pinchDrag(await proj(c[0], c[1]), await proj(c[0] + 4, c[1] + 6));
await until(() => window.__bench.useAr.getState().snapshot?.parts?.LED4?.state !== 'on', 'LED off after unwiring', 30000);
ok(`pinching a wired terminal and releasing on nothing removes its wire: LED ${await led()}`);
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 4));
await browser.close();
