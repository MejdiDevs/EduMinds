import { describe, expect, it } from 'vitest';
import { pinchStep, type Landmark, type PinchState } from '../src/bench/hands';

/** a hand ~0.2 of the picture tall (wrist to middle knuckle 0.1), thumb and index tips `gap` apart (picture fractions) */
function hand(gap: number): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  lm[0] = { x: 0.5, y: 0.7 }; lm[9] = { x: 0.5, y: 0.6 };
  lm[5] = { x: 0.465, y: 0.61 }; lm[17] = { x: 0.535, y: 0.62 };
  lm[4] = { x: 0.48 - gap / 2, y: 0.5 }; lm[8] = { x: 0.48 + gap / 2, y: 0.5 };
  return lm;
}
const run = (gaps: number[], s: PinchState | null = null) => gaps.map((g) => (s = pinchStep(hand(g), s)).on);

describe('pinch', () => {
  it('starts only when the tips touch, after two frames', () => {
    expect(run([0.015, 0.015, 0.015])).toEqual([false, true, true]);
  });
  it('fingers close together but not touching are not a pinch', () => {
    expect(run(Array(10).fill(0.035))).not.toContain(true);
    expect(run(Array(10).fill(0.08))).not.toContain(true);
  });
  it('a one- or two-frame flicker does not drop what the hand holds; three frames apart release it', () => {
    expect(run([0.01, 0.01, 0.06, 0.01, 0.06, 0.06, 0.01, 0.01])).toEqual([false, true, true, true, true, true, true, true]);
    expect(run([0.01, 0.01, 0.06, 0.06, 0.06])).toEqual([false, true, true, true, false]);
  });
  it('a single touching frame (a tracking glitch) does not start a pinch', () => {
    expect(run([0.06, 0.01, 0.06, 0.06])).not.toContain(true);
  });
});
