import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadCv, type Cv } from '../src/vision/cv';
import { VisionCore, defaultVisionOpts } from '../src/vision/core';
import { focalFromCard, FocalEstimator } from '../src/vision/focal';
import { Synth, W, H, MARK, F, orbitCam, reseed, setHfov, type SynthCard } from './helpers/synth';

let cv: Cv;
beforeAll(async () => { cv = await loadCv(); }, 60000);
afterAll(() => setHfov(66));

const cards: SynthCard[] = [{ id: 1, x: -6, z: -3, angle: 0.2 }, { id: 4, x: 0, z: -3.5, angle: 1.1 }, { id: 8, x: 6, z: -2.5, angle: -0.6 }];

/** exact corners of a card, to test the maths alone */
describe('focal estimate', () => {
  it('recovers the focal from a clean tilted view', () => {
    const f = F, h = MARK / 2;
    const tilt = 0.9, c = Math.cos(tilt), s = Math.sin(tilt), t = [1.5, -1, 38];
    const corners = ([[-h, h], [h, h], [h, -h], [-h, -h]] as [number, number][]).map(([x, y]) => {
      const X = x + t[0], Y = y * c + t[1], Z = y * s + t[2];
      return [(f * X) / Z + W / 2, (f * Y) / Z + H / 2] as [number, number];
    });
    const est = focalFromCard(corners, W / 2, H / 2, MARK);
    expect(est).not.toBeNull();
    expect(Math.abs(est! / f - 1)).toBeLessThan(0.01);
  });
  it('refuses a flat-on view', () => {
    const f = F, h = MARK / 2;
    const corners = ([[-h, h], [h, h], [h, -h], [-h, -h]] as [number, number][]).map(([x, y]) => [(f * (x + 1)) / 30 + W / 2, (f * (y + 1)) / 30 + H / 2] as [number, number]);
    expect(focalFromCard(corners, W / 2, H / 2, MARK)).toBeNull();
  });
  for (const trueFov of [52, 66, 80, 92]) {
    it(`finds the true field of view (${trueFov} deg) from rendered frames while told 66`, () => {
      setHfov(trueFov);
      const synth = new Synth(cv, 'DICT_4X4_50');
      const core = new VisionCore(cv, { ...defaultVisionOpts(), detectEvery: 1 });
      const est = new FocalEstimator();
      reseed(5);
      for (let i = 0; i < 70; i++) {
        const cam = orbitCam(40 + (i % 5) * 7, -30 + i * 1.2, 30);
        const img = synth.render(cards, cam, 0, 3, 0.7);
        const tracks = core.process(img, i / 30);
        for (const t of tracks) if (t.detectedAgo === 0) est.add(focalFromCard(t.corners, W / 2, H / 2, defaultVisionOpts().markerCm));
      }
      const r = est.result();
      console.log(trueFov, 'true f', Math.round(F), 'median', r && Math.round(r.f), 'spread', r && r.spread.toFixed(3), 'n', est.count);
      expect(r).not.toBeNull();
      expect(Math.abs(r!.f / F - 1)).toBeLessThan(0.08);
    }, 120000);
  }
});
