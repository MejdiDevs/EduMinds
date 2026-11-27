/**
 * The workbench on the real pipeline: the demo camera sees the printed mat (the four corner codes), the worker finds it, the bench opens,
 * and a "finger" (mouse) or a "hand" (pinch events) builds the TP1 circuit from the tray. usage: node scripts/bench-interact.mjs [outdir]
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots/bench';
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(844, 390);
await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.setItem('eduminds.v1', JSON.stringify({ onboarded: true, welcomed: true })); localStorage.removeItem('eduminds.bench.v1'); sessionStorage.setItem('eduminds.splash', '1'); });
const SCENE = process.env.SCENE ?? 'mat';
await page.goto(`${URL_BASE}?real=1&vt=1&motion=sway&tilt=34&dist=${process.env.DIST ?? 56}#/atelier?demo=1&scene=${SCENE}`, { waitUntil: 'domcontentloaded' });
await page.reload({ waitUntil: 'domcontentloaded' });
const ok = (m) => console.log('ok  ', m);
const until = async (fn, label, ms = 60000, arg) => { const t0 = Date.now(); for (;;) { const v = await page.evaluate(fn, arg).catch(() => null); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout: ' + label + ' ' + JSON.stringify(await state())); await sleep(250); } };
const state = () => page.evaluate(() => { const b = window.__bench; if (!b) return null; const s = b.useAr.getState(); return { found: b.matState.found, markers: b.matState.markers, scale: +b.matState.scale.toFixed(2), span: [b.matState.span.x, b.matState.span.y].map((v) => +v.toFixed(1)), cards: b.useBench.getState().cards.map((c) => [c.markerId, +c.x.toFixed(1), +c.z.toFixed(1), +(c.angle * 180 / Math.PI).toFixed(0)]), links: s.links.length, led: s.snapshot?.parts?.LED4?.state, ma: s.snapshot?.parts?.LED4?.i }; });
const proj = (x, z) => page.evaluate(([a, b]) => window.__bench.project(a, b), [x, z]);
const drag = async (from, to, steps = 14) => { await page.mouse.move(from[0], from[1]); await page.mouse.down(); for (let k = 1; k <= steps; k++) { await page.mouse.move(from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps); await sleep(30); } await page.mouse.up(); await sleep(250); };
const tray = async (id, tab) => { if (tab) { await page.evaluate((t) => [...document.querySelectorAll('.bench-tabs button')].find((b) => b.textContent.trim() === t)?.click(), tab); await sleep(250); } return page.evaluate((i) => { const el = document.querySelector(`[data-spawn="${i}"]`); el?.scrollIntoView({ block: 'nearest' }); const r = el?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, id); };
const tap = async (p) => { await page.mouse.move(p[0], p[1]); await page.mouse.down(); await sleep(60); await page.mouse.up(); await sleep(120); };

await until(() => window.__bench?.matState.found, 'the mat is found');
let s = await state(); ok(`the mat is found by the real vision worker: ${s.markers} codes in view, span ${s.span.join(' x ')} cm, parts scale ${s.scale}`);
await until(() => window.__bench.matState.markers === 4 && window.__bench.matState.spanSettled, 'all four codes + span settled', 40000);
await sleep(800);
await page.screenshot({ path: `${out}/10-bench-open-${SCENE}.png` });
// the bench is the codes' rectangle; the parts keep a usable size (1.7 to 2.7 of a 4.5 cm card, 2.1 on A3) whatever the mat
const SPAN = { mat: [33, 20.7], 'mat-small': [20, 13], 'mat-big': [60, 40] }[SCENE];
s = await state(); assert.ok(Math.abs(s.span[0] / SPAN[0] - 1) < 0.05 && Math.abs(s.span[1] / SPAN[1] - 1) < 0.05, `span measured ${s.span} vs ${SPAN}`);
const want = Math.max(1.7, Math.min(2.7, 2.1 * Math.min(SPAN[0] / 33, SPAN[1] / 20.7)));
await until((w) => Math.abs(window.__bench.matState.scale - w) < 0.03, 'part scale settles', 10000, want);
s = await state(); ok(`the bench opened at the measured size (span ${s.span.join(' x ')} cm, bench ${(s.span[0] + 6).toFixed(1)} x ${(s.span[1] + 6).toFixed(1)} cm), parts at ${s.scale}x`);
if (SCENE !== 'mat') { console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 4)); await browser.close(); process.exit(0); }

// build the TP1 circuit by dragging from the tray (the supply is the first tab)
const ring = [[1, 'Sources', -2.25, -3.4, 0], [8, 'Commandes', 2.25, -1.15, 1], [23, 'Résistances', 0, 3.35, 2], [4, 'Lumière', -4.5, 1.1, 3]];
for (const [id, tab, x, z, turns] of ring) {
  const from = await tray(id, tab); assert.ok(from, `tray item ${id}`);
  const to = await proj(x - 6, z + 4); // dropped away from its final place, then moved there
  await drag(from, to);
  const c = (await state()).cards.find((q) => q[0] === id);
  if (!c) await page.screenshot({ path: `${out}/fail-drop-${id}.png` });
  assert.ok(c, `card ${id} is on the bench (dropped at ${to.map(Math.round)} over ${await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className + (e.closest('[data-trash]') ? ' [bin]' : '') : 'nothing'; }, to)})`);
  const at = await proj(c[1], c[2]);
  await drag(at, await proj(x, z));
  // the part just dropped is the chosen one: turn it with the rotate button (a tap on a switch toggles it, so double-tap cannot turn a switch)
  for (let k = 0; k < turns; k++) { await page.click('[aria-label="Tourner la pièce choisie"]'); await sleep(250); }
  ok(`  ${id} placed: ${JSON.stringify((await state()).cards.find((q) => q[0] === id))}`);
}
s = await state();
ok(`four parts dragged out of the tray and placed: ${JSON.stringify(s.cards)}`);
await until(() => window.__bench.useAr.getState().links.length === 4 && window.__bench.useAr.getState().snapshot?.parts?.LED4?.state === 'on', 'loop closed, LED on', 40000);
s = await state(); ok(`the cards link edge to edge (${s.links} links) and the LED is ${s.led} at ${(s.ma * 1000).toFixed(2)} mA`);
await sleep(600); await page.screenshot({ path: `${out}/11-bench-circuit.png` });

// move the resistor away: the loop opens; back: it closes
const rc = s.cards.find((q) => q[0] === 23);
await drag(await proj(rc[1], rc[2]), await proj(rc[1] + 3, rc[2] + 7));
await until(() => window.__bench.useAr.getState().links.length < 4, 'loop opens');
ok('dragging the resistor away opens the loop');
await drag(await proj(rc[1] + 3, rc[2] + 7), await proj(rc[1] + 0.3, rc[2] - 0.2));
await until(() => window.__bench.useAr.getState().links.length === 4 && window.__bench.useAr.getState().snapshot?.parts?.LED4?.state === 'on', 'loop closes again');
ok('bringing it back (the magnet pulls it in) closes the loop again');

// tap the switch: it toggles; tap again
const sw = (await state()).cards.find((q) => q[0] === 8 || q[0] === 7);
await tap(await proj(sw[1], sw[2])); await sleep(500);
assert.equal((await state()).cards.find((q) => q[1] === sw[1])[0], 7); ok('a quick tap on the switch opens it');
await until(() => window.__bench.useAr.getState().snapshot?.parts?.LED4?.state === 'off', 'led off');
await tap(await proj(sw[1], sw[2])); await sleep(500);
await until(() => window.__bench.useAr.getState().snapshot?.parts?.LED4?.state === 'on', 'led on again'); ok('and closes it again: the LED follows');

// double tap on a part that is not a switch: it turns a quarter
const rs = (await state()).cards.find((q) => q[0] === 23);
await tap(await proj(rs[1], rs[2])); await sleep(120); await tap(await proj(rs[1], rs[2])); await sleep(400);
const rs2 = (await state()).cards.find((q) => q[0] === 23);
assert.equal((rs2[3] - rs[3] + 360) % 360, 90, `double tap turns the resistor (${rs[3]} -> ${rs2[3]})`); ok('a double tap turns a part a quarter');
await page.click('[aria-label="Tourner la pièce choisie"]'); await sleep(150); await page.click('[aria-label="Tourner la pièce choisie"]'); await sleep(150); await page.click('[aria-label="Tourner la pièce choisie"]'); await sleep(400);
await until(() => window.__bench.useAr.getState().snapshot?.parts?.LED4?.state === 'on', 'led on after turning back');

// the hand: pinch events on a tray part, carried over the mat, released
const from = await tray(5, 'Lumière'); assert.ok(from);
await page.evaluate(([x, y]) => window.__bench.controller.handle({ kind: 'down', sx: x, sy: y, source: 'hand' }), from);
const dst = await proj(8, -5);
for (let k = 1; k <= 12; k++) { await page.evaluate(([x, y]) => window.__bench.controller.handle({ kind: 'move', sx: x, sy: y, source: 'hand' }), [from[0] + ((dst[0] - from[0]) * k) / 12, from[1] + ((dst[1] - from[1]) * k) / 12]); await sleep(30); }
assert.ok((await state()).cards.some((q) => q[0] === 5), 'green LED picked up by the pinch');
await page.screenshot({ path: `${out}/12-bench-pinch-carry.png` });
await page.evaluate(([x, y]) => window.__bench.controller.handle({ kind: 'up', sx: x, sy: y, source: 'hand' }), dst);
await sleep(300);
const g = (await state()).cards.find((q) => q[0] === 5); assert.ok(Math.abs(g[1] - 8) < 3 && Math.abs(g[2] + 5) < 3, 'dropped where it was released');
ok(`a pinch picks a part out of the tray, carries it over the mat and drops it at (${g[1]}, ${g[2]})`);

// the bin: pinch the green LED and release it over the bin
const bin = await page.evaluate(() => { const r = document.querySelector('[data-trash]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
await page.evaluate(([x, y]) => window.__bench.controller.handle({ kind: 'down', sx: x, sy: y, source: 'hand' }), await proj(g[1], g[2]));
await page.evaluate(([x, y]) => window.__bench.controller.handle({ kind: 'move', sx: x, sy: y, source: 'hand' }), bin);
await page.evaluate(([x, y]) => window.__bench.controller.handle({ kind: 'up', sx: x, sy: y, source: 'hand' }), bin);
await sleep(300); assert.ok(!(await state()).cards.some((q) => q[0] === 5)); ok('released over the bin, the part is thrown away');
await page.screenshot({ path: `${out}/13-bench-final.png` });
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 4));
await browser.close();
