/**
 * Tests the ACTUAL AR pipeline (real detector, tracker, circuit, simulation, renderer) fed by a synthetic camera that
 * tilts, moves and blurs. Reports how long the circuit stays alive and how far the overlay is from the truth, and
 * saves captures. usage: node scripts/pipeline-caps.mjs <outdir> [label] "<tilt,motion,blur>;<tilt,motion,blur>…"
 */
import { mkdirSync } from 'node:fs';
import { launch, sleep, URL_BASE } from './browser.mjs';

const out = process.argv[2] ?? 'shots';
const label = process.argv[3] ?? 'run';
const conds = (process.argv[4] ?? '37,still,0;60,still,0;72,still,0;37,orbit,0;37,shake,6')
  .split(';').map((c) => { const [tilt, motion, blur, dist] = c.split(','); return { tilt: Number(tilt), motion, blur: Number(blur), dist: Number(dist ?? 41) }; });
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await launch(1400, 800);
const rows = [];
for (const c of conds) {
  await page.goto(`${URL_BASE}?src=demo&scene=tp1&tilt=${c.tilt}&motion=${c.motion}&blur=${c.blur}&dist=${c.dist}&vt=${process.env.VT ?? 1}${process.env.CAMFOV ? '&camfov=' + process.env.CAMFOV : ''}${process.env.FOV ? '&fov=' + process.env.FOV : ''}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ar?.useAr.getState().status === 'running', { timeout: 30000 });
  await sleep(4000); // let it settle
  console.log('running', JSON.stringify(c));
  const samples = [];
  const N = Number(process.env.N ?? 16);
  for (let i = 0; i < N; i++) {
    samples.push(await page.evaluate(() => {
      const a = window.__ar, s = a.useAr.getState(), d = a.demo();
      const errs = [];
      const r = document.querySelector('.ar-frame').getBoundingClientRect();
      for (const id of [1, 4, 8, 23]) {
        const t = d.truth(id), p = a.project(id, 0, 0, 0);
        if (t && p) errs.push(Math.hypot(p[0] - t[0], (p[1] - t[1]) * (r.height / r.width)) * 1280);
      }
      return { mat: true, hfov: s.calib.hfov, cards: s.cardIds.length, links: s.links.length, led: s.snapshot?.parts?.LED4?.state, errs };
    }));
    await sleep(300);
  }
  const alive = samples.filter((x) => x.mat && x.cards === 4 && x.links === 4 && x.led === 'on').length / N;
  const seen = samples.reduce((n, x) => n + x.cards, 0) / (N * 4);
  const errs = samples.flatMap((x) => x.errs);
  const err = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : NaN;
  const name = `${label}-vt${process.env.VT ?? 1}-tilt${c.tilt}-d${c.dist}-${c.motion}${c.blur ? '-blur' + c.blur : ''}`;
  await page.screenshot({ path: `${out}/${name}.png` });
  rows.push({ ...c, alive: Math.round(alive * 100), cardsSeen: Math.round(seen * 100), overlayErrPx: Number.isFinite(err) ? Math.round(err) : null, hfovEstimate: samples.at(-1).hfov, shot: name });
  console.log(JSON.stringify(rows.at(-1)));
}
console.log('errors:', errors.filter((e) => !/GPU stall|swiftshader|GL Driver|404/i.test(e)).slice(0, 3));
await browser.close();
