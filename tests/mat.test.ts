import { beforeAll, describe, expect, it } from 'vitest';
import { loadCv, type Cv } from '../src/vision/cv';
import { VisionCore, defaultVisionOpts } from '../src/vision/core';
import { MARKER_CM, MAT_CORNERS, matVisionOpts, type Corner } from '../src/bench/mat';
import { Synth, orbitCam, reseed, toCam, camRows, type SynthCard } from './helpers/synth';

let cv: Cv;
beforeAll(async () => { cv = await loadCv(); }, 60000);

/** the four corner codes on the table, `sx` x `sy` cm apart (centre to centre), the middle of the four at (CX, CZ) */
const CX = 21, CZ = 14.85;
const ids = Object.keys(MAT_CORNERS).map(Number);
const place = (c: Corner, sx: number, sy: number) => ({ x: CX + (c === 'TL' || c === 'BL' ? -sx / 2 : sx / 2), z: CZ + (c === 'TL' || c === 'TR' ? -sy / 2 : sy / 2) });
let TURN: Record<number, number> = {};
const mat = (sx: number, sy: number, only = ids): SynthCard[] => only.map((id) => ({ id, ...place(MAT_CORNERS[id], sx, sy), angle: TURN[id] ?? 0, size: MARKER_CM / 0.8 }));
const core = () => new VisionCore(cv, { ...defaultVisionOpts(), ...matVisionOpts(), detectEvery: 1 });
const angle = (a: number[], b: number[]) => (Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

function run(sx: number, sy: number, only: number[], tilt: number, dist: number, frames = 14, blur = 0) {
  const synth = new Synth(cv, 'DICT_4X4_50');
  const vc = core();
  reseed(11 + tilt);
  let found = 0, tErr = 0, nErr = 0;
  let cam = orbitCam(tilt, 4, dist, [CX, 0, CZ]);
  for (let f = 0; f < frames; f++) {
    cam = orbitCam(tilt, 4 + f * 0.05, dist, [CX, 0, CZ]); // a slow drift: the filters lag a fast orbit, which the app compensates by prediction
    vc.process(synth.render(mat(sx, sy, only), cam, blur, 4, 0.7), f / 30);
    if (vc.matPose && f >= frames - 4) { found++; const tr = toCam(cam, [CX, 0, CZ]); tErr += Math.hypot(...vc.matPose.t.map((v, i) => v - tr[i]) as [number, number, number]); nErr++; }
  }
  return { found, tErr: nErr ? tErr / nErr : NaN, pose: vc.matPose, cam };
}

describe('the mat pose from its four corner codes (24, 11, 2, 6)', () => {
  it('is found at several tilts: origin within 0.6 cm, normal within 1.5 degrees, span within 3 %', () => {
    for (const tilt of [20, 40, 60]) {
      const r = run(33, 20.7, ids, tilt, 48);
      expect(r.found, `tilt ${tilt}`).toBeGreaterThanOrEqual(3);
      expect(r.tErr, `tilt ${tilt}`).toBeLessThan(0.6);
      const { R } = camRows(r.cam);
      const up = [R[0][1], R[1][1], R[2][1]], n = [r.pose!.R[2], r.pose!.R[5], r.pose!.R[8]];
      expect(Math.min(angle(n, up), angle([-n[0], -n[1], -n[2]], up)), `tilt ${tilt}`).toBeLessThan(1.5);
      expect(Math.abs(r.pose!.span.x / 33 - 1), `span x, tilt ${tilt}`).toBeLessThan(0.03);
      expect(Math.abs(r.pose!.span.y / 20.7 - 1), `span y, tilt ${tilt}`).toBeLessThan(0.03);
    }
  }, 180000);
  it('measures a different mat size: a 60 x 40 cm mat comes out 60 x 40', () => {
    const r = run(60, 40, ids, 40, 85, 16);
    expect(r.found).toBeGreaterThanOrEqual(3);
    expect(Math.abs(r.pose!.span.x / 60 - 1)).toBeLessThan(0.04);
    expect(Math.abs(r.pose!.span.y / 40 - 1)).toBeLessThan(0.04);
    expect(r.tErr).toBeLessThan(1.2);
  }, 120000);
  it('keeps working with two or one corner in view', () => {
    const two = run(33, 20.7, [24, 11], 35, 48), one = run(33, 20.7, [6], 35, 48);
    expect(two.found).toBeGreaterThanOrEqual(3); expect(two.tErr).toBeLessThan(1.5);
    expect(one.found).toBeGreaterThanOrEqual(3); expect(one.tErr).toBeLessThan(3);
  }, 120000);
  it('works when codes are printed or stuck turned (the user\'s own codes: top-left a quarter turn, bottom-left the other way)', () => {
    for (const turn of [{ 24: -Math.PI / 2, 2: Math.PI / 2 } as Record<number, number>, { 24: Math.PI, 11: Math.PI / 2, 2: -Math.PI / 2, 6: Math.PI }]) {
      TURN = turn;
      const r = run(33, 20.7, ids, 35, 48, 16);
      TURN = {};
      expect(r.found).toBeGreaterThanOrEqual(3);
      expect(r.tErr).toBeLessThan(0.8);
      expect(Math.abs(r.pose!.span.x / 33 - 1)).toBeLessThan(0.03);
      expect(Math.abs(r.pose!.span.y / 20.7 - 1)).toBeLessThan(0.03);
    }
  }, 120000);
  it('never flips upside down when a hand leaves only one code in view', () => {
    for (const [tilt, only] of [[50, 6], [58, 24], [42, 11]] as [number, number][]) {
      const synth = new Synth(cv, 'DICT_4X4_50');
      const vc = core();
      reseed(3 + tilt);
      let worst = 0, missing = 0, flips = 0;
      for (let f = 0; f < 60; f++) {
        const cam = orbitCam(tilt, 4 + f * 0.4, 48, [CX, 0, CZ]);
        const list = f < 12 ? ids : [only]; // the hand comes in: one code left, seen at an angle, with noise and some blur
        vc.process(synth.render(mat(33, 20.7, list), cam, f < 12 ? 0 : 1.5, 6, 0.4), f / 30);
        if (f < 12) continue;
        if (!vc.matPose) { missing++; continue; }
        const { R } = camRows(cam);
        const up = [R[0][1], R[1][1], R[2][1]], n = [vc.matPose.R[2], vc.matPose.R[5], vc.matPose.R[8]];
        const e = angle(n, up); worst = Math.max(worst, e); if (e > 90) flips++;
      }
      console.log(`tilt ${tilt} only ${only}: worst normal error ${worst.toFixed(1)} deg, upside-down frames ${flips}, missing ${missing}`);
      expect(flips, `tilt ${tilt}, only code ${only}: frames drawn upside down`).toBe(0);
      expect(worst, `tilt ${tilt}, only code ${only}: worst normal error`).toBeLessThan(10);
      expect(missing, `tilt ${tilt}, only code ${only}: frames without a mat (the bench holds through them)`).toBeLessThan(24);
    }
  }, 240000);
});
