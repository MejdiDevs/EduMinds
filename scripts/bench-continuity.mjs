/**
 * Does the workbench stay locked to the mat, every frame? The real page, the real vision worker and the demo camera, under the
 * conditions a hand-held phone meets: sway, orbit, shake, motion blur, 10 fps, and a hand covering corner codes while it pinches.
 *
 * Per rendered frame it records whether the bench is up and how far the drawn mat corners are from where the corner codes really
 * are in the picture (pixels), and the frame-to-frame jump of that error (a jump is what the eye sees as a pop).
 * usage: node scripts/bench-continuity.mjs [outdir]    (CONDS="sway,orbit-blur" to run some; SECONDS=12 per condition)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots/continuity';
mkdirSync(out, { recursive: true });
const SECS = Number(process.env.SECONDS ?? 12);
const ALL = {
  'still':            { motion: 'still', vt: 1 },
  'sway':             { motion: 'sway', vt: 1 },
  'shake':            { motion: 'shake', vt: 1 },
  'orbit':            { motion: 'orbit', vt: 1 },
  'orbit-blur':       { motion: 'orbit', vt: 1, blur: 4 },
  'orbit-10fps':      { motion: 'orbit', vt: 3 },
  'orbit-10fps-blur': { motion: 'orbit', vt: 3, blur: 4, tilt: 50 },
  'hand-1-code':      { motion: 'sway', vt: 1, hand: 1 },
  'hand-2-codes':     { motion: 'sway', vt: 1, hand: 2 },
  'hand-orbit-10fps': { motion: 'orbit', vt: 3, hand: 1 },
  // the phone on a stand: a still camera, a hand moving over the mat and covering codes
  'stand-hand-1':     { motion: 'still', vt: 1, hand: 1 },
  'stand-hand-2':     { motion: 'still', vt: 1, hand: 2 },
};
const pick = process.env.CONDS ? process.env.CONDS.split(',') : Object.keys(ALL);

const { browser, page, errors } = await launch(844, 390);
await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.setItem('eduminds.v1', JSON.stringify({ onboarded: true, welcomed: true })); localStorage.removeItem('eduminds.bench.v1'); sessionStorage.setItem('eduminds.splash', '1'); });

const rows = [];
for (const name of pick) {
  const c = ALL[name];
  const q = new URLSearchParams({ real: '1', vt: String(c.vt), motion: c.motion, tilt: String(c.tilt ?? 34), dist: '56', blur: String(c.blur ?? 0), hand: String(c.hand ?? 0) });
  await page.goto(`${URL_BASE}?${q}#/atelier?demo=1&scene=mat`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const t0 = Date.now();
  while (!(await page.evaluate(() => window.__bench?.matState.found && window.__bench.matState.spanSettled && window.__bench.matState.locked !== false).catch(() => false))) {
    if (Date.now() - t0 > 120000) break;
    await sleep(200);
  }
  const firstLock = (Date.now() - t0) / 1000;
  // sample every rendered frame for SECS seconds of wall time
  const r = await page.evaluate(async (secs) => {
    const b = window.__bench, src = b.source();
    const ids = { 24: [-1, -1], 11: [1, -1], 6: [1, 1], 2: [-1, 1] };
    const frames = [];
    const end = performance.now() + secs * 1000;
    let prevErr = null;
    while (performance.now() < end) {
      await new Promise((res) => requestAnimationFrame(res));
      const m = b.matState, rect = document.querySelector('.ar-bg')?.getBoundingClientRect();
      const f = { found: m.found, markers: m.markers, err: null, jump: 0 };
      if (m.found && rect) {
        let e = 0, n = 0;
        for (const [id, [sx, sz]] of Object.entries(ids)) {
          const tr = src.truth(Number(id)); if (!tr) continue;
          const p = b.project((sx * m.span.x) / 2 / m.scale, (sz * m.span.y) / 2 / m.scale); if (!p) continue;
          e += Math.hypot(p[0] - (rect.left + tr[0] * rect.width), p[1] - (rect.top + tr[1] * rect.height)); n++;
        }
        if (n) { f.err = e / n; if (prevErr !== null) f.jump = Math.abs(f.err - prevErr); prevErr = f.err; }
      } else prevErr = null;
      frames.push(f);
    }
    return frames;
  }, SECS);
  const lockedAtEnd = await page.evaluate(() => window.__bench.matState.locked);
  await page.screenshot({ path: `${out}/${name}.png` });
  const errs = r.filter((f) => f.err !== null).map((f) => f.err).sort((a, b) => a - b);
  const pct = (p) => (errs.length ? errs[Math.min(errs.length - 1, Math.floor(p * errs.length))] : NaN);
  const row = {
    name, firstLock: +firstLock.toFixed(1), frames: r.length,
    up: +(100 * r.filter((f) => f.found).length / r.length).toFixed(2),
    drops: r.reduce((n, f, i) => n + (i && r[i - 1].found && !f.found ? 1 : 0), 0),
    minCodes: Math.min(...r.map((f) => f.markers)),
    errMed: +pct(0.5).toFixed(1), errP95: +pct(0.95).toFixed(1), errMax: +(errs.at(-1) ?? NaN).toFixed(1),
    jumpMax: +Math.max(...r.map((f) => f.jump)).toFixed(1),
  };
  rows.push(row);
  console.log(`${name.padEnd(18)} lock ${String(row.firstLock).padStart(4)} s · locked ${lockedAtEnd} · up ${String(row.up).padStart(6)} % · drops ${row.drops} · codes>=${row.minCodes} · err px med ${row.errMed} p95 ${row.errP95} max ${row.errMax} · jump max ${row.jumpMax} (${row.frames} frames)`);
}
writeFileSync(`${out}/continuity.json`, JSON.stringify(rows, null, 2));
if (errors.length) console.log('page errors:', errors.slice(0, 5));
await browser.close();
