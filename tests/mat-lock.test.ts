import { describe, expect, it } from 'vitest';
import { feedMat, matState, relockMat, resetMat } from '../src/bench/bench';
import type { MatPose } from '../src/vision/core';

/** a mat seen from above, `markers` codes, optionally tilted `deg` about x and shifted */
const pose = (markers: number, deg = 0, dx = 0, noise = 0): MatPose => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const j = () => (Math.random() - 0.5) * noise;
  return { R: [1, 0, 0, 0, c, -s, 0, s, c], t: [dx + j(), j(), 60 + j()], reprojPx: 0.3, markers, ids: [], span: { x: 33, y: 20.7, settled: true } };
};

describe('the mat is measured once, then never moves', () => {
  it('locks after ~20 good results, then ignores flipped, tilted and shifted readings', () => {
    resetMat();
    let at = 0;
    for (let i = 0; i < 30 && !matState.locked; i++) feedMat(pose(4, 0, 0, 0.2), (at += 70));
    expect(matState.locked).toBe(true);
    const before = { t: [...matState.pose!.t], R: [...matState.pose!.R] };
    expect(Math.abs(before.t[0])).toBeLessThan(0.1);
    // a hand covers codes: fewer codes, a 180-degree flip, a 25-degree tilt, a 6 cm jump
    for (const p of [pose(1, 180), pose(2, 25), pose(1, 0, 6), pose(3, -40, -4)]) for (let k = 0; k < 30; k++) feedMat(p, (at += 70));
    expect(matState.pose!.t).toEqual(before.t);
    expect(matState.pose!.R).toEqual(before.R);
  });
  it('measures from the views with the most codes, and throws out odd ones', () => {
    resetMat();
    let at = 0;
    for (let i = 0; i < 12; i++) feedMat(pose(2, 0, 3), (at += 70)); // a partial view first: replaced once 4 codes are seen
    for (let i = 0; i < 40 && !matState.locked; i++) feedMat(i % 7 === 3 ? pose(4, 0, 2.5) : pose(4), (at += 70));
    expect(matState.locked).toBe(true);
    expect(Math.abs(matState.pose!.t[0])).toBeLessThan(0.05);
  });
  it('can be measured again on request', () => {
    resetMat();
    let at = 0;
    for (let i = 0; i < 30 && !matState.locked; i++) feedMat(pose(4), (at += 70));
    relockMat();
    expect(matState.locked).toBe(false);
    for (let i = 0; i < 30 && !matState.locked; i++) feedMat(pose(4, 0, 5), (at += 70));
    expect(matState.locked).toBe(true);
    expect(matState.pose!.t[0]).toBeCloseTo(5, 1);
  });
});
