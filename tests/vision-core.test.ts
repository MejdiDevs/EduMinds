import { beforeAll, describe, expect, it } from 'vitest';
import { loadCv, type Cv } from '../src/vision/cv';
import { VisionCore, defaultVisionOpts } from '../src/vision/core';
import { CARD, F, MARK, Synth, camRows, cardWorld, orbitCam, reseed, toCam, type SynthCard } from './helpers/synth';

let cv: Cv;
beforeAll(async () => { cv = await loadCv(); }, 60000);

const layout = (): SynthCard[] => [
  { id: 1, x: -6, z: -3, angle: 0.2 }, { id: 4, x: 0, z: -3.5, angle: 1.1 }, { id: 8, x: 6, z: -2.5, angle: -0.6 },
  { id: 23, x: -5, z: 3.5, angle: 2.4 }, { id: 24, x: 1, z: 3.2, angle: 3.6 }, { id: 29, x: 7, z: 3.8, angle: 0.9 },
];

/** rotation angle (deg) between two normals */
const angle = (a: number[], b: number[]) => (Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

function evaluate(dict: string, tilt: number, blur: number, dist = 30, frames = 6) {
  const synth = new Synth(cv, dict);
  const core = new VisionCore(cv, { ...defaultVisionOpts(), dictionary: dict });
  reseed(99 + tilt);
  let found = 0, total = 0, tErr = 0, nErr = 0, nAng = 0, angSum = 0;
  for (let f = 0; f < frames; f++) {
    const cam = orbitCam(tilt, 8 + f * 0.5, dist);
    const img = synth.render(layout(), cam, blur, 4, 0.7);
    const tracks = core.process(img, f / 30);
    for (const c of layout()) {
      total++;
      const t = tracks.find((x) => x.id === c.id);
      if (!t) continue;
      found++;
      const truth = toCam(cam, cardWorld(c, 0, 0));
      tErr += Math.hypot(t.t[0] - truth[0], t.t[1] - truth[1], t.t[2] - truth[2]); nErr++;
      // card normal in camera frame vs the marker z axis (third column of R) up to sign (our marker frame has z toward the viewer)
      const { R } = camRows(cam);
      const up = [R[0][1], R[1][1], R[2][1]]; // world +y expressed in camera axes
      const zc = [t.R[2], t.R[5], t.R[8]];
      angSum += Math.min(angle(zc, up), angle([-zc[0], -zc[1], -zc[2]], up)); nAng++;
    }
  }
  core.reset();
  return { recall: found / total, tErr: nErr ? tErr / nErr : NaN, ang: nAng ? angSum / nAng : NaN };
}

describe('detection and pose on tilted, blurred frames (ground truth known)', () => {
  const dicts = ['DICT_4X4_50', 'DICT_ARUCO_MIP_36h12'];
  for (const dict of dicts) {
    it.each([[0, 0], [45, 0], [65, 0], [75, 0], [45, 14], [65, 14]])(`${dict}: tilt %d deg, blur %d px`, (tilt, blur) => {
      const r = evaluate(dict, tilt, blur);
      console.log(`${dict.padEnd(22)} tilt ${String(tilt).padStart(2)} blur ${String(blur).padStart(2)} -> recall ${(r.recall * 100).toFixed(0)}%  pos err ${r.tErr.toFixed(2)} cm  normal err ${r.ang.toFixed(1)} deg`);
      expect(r.recall).toBeGreaterThan(0);
    }, 120000);
  }
});

describe('no wrong ids', () => {
  it.each(['DICT_4X4_50'])('%s: cluttered desk, tilts and blur never produce a card that is not on the table', (dict) => {
    const synth = new Synth(cv, dict);
    const core = new VisionCore(cv, { ...defaultVisionOpts(), dictionary: dict });
    reseed(2024);
    const present = new Set(layout().map((c) => c.id));
    let falseIds = 0, frames = 0, wrongSwap = 0;
    for (const [tilt, blur] of [[10, 0], [50, 0], [70, 0], [30, 12], [60, 12], [45, 20]]) {
      core.reset();
      for (let f = 0; f < 8; f++) {
        const img = synth.render(layout(), orbitCam(tilt, 5 + f, 32), blur, 5, 0.9, 60);
        for (const t of core.process(img, f / 30)) { if (!present.has(t.id)) falseIds++; }
        frames++;
      }
    }
    // also: a frame with NO cards at all, only clutter
    core.reset();
    for (let f = 0; f < 10; f++) for (const t of core.process(synth.render([], orbitCam(40, 5, 32), 0, 5, 0, 120), f / 30)) { void t; wrongSwap++; }
    console.log(`false ids over ${frames} cluttered frames: ${falseIds}; phantom cards on empty clutter: ${wrongSwap}`);
    expect(falseIds).toBe(0);
    expect(wrongSwap).toBe(0);
  }, 180000);
});
