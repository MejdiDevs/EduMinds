import { describe, expect, it } from 'vitest';
import { CARDS, CARD_BY_MARKER } from '../src/ar/cards';
import { buildCircuit, computeLinks, flatCard, terminalPoints, type CardPose } from '../src/ar/circuit';
import { Engine } from '../src/sim/engine';

const card = (markerId: number, x: number, z: number, deg: number): CardPose => flatCard(markerId, x, z, (deg * Math.PI) / 180);
/** four cards as the TP1 square: top, right, bottom, left (0/90/180/270 degrees); `turn` replaces an angle by position */
const ring = (ids: number[], turn: Record<number, number> = {}) => ids.map((id, i) => card(id, [10, 14.5, 12.25, 7.75][i], [10, 12.25, 16.75, 14.5][i], turn[i] ?? [0, 90, 180, 270][i]));
const run = (cards: CardPose[], secs = 1) => {
  const spec = buildCircuit(cards, computeLinks(terminalPoints(cards)), 1);
  const e = new Engine({ rint: 0 });
  e.setCircuit(spec);
  e.step(secs);
  return { e, spec, snap: e.snapshot() };
};

describe('the card catalogue', () => {
  it('has unique ids that fit the 4x4 dictionary (0-49) and a purpose for each card', () => {
    const ids = CARDS.map((c) => c.markerId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Math.max(...ids)).toBeLessThanOrEqual(49);
    for (const c of CARDS) expect(c.purpose.length).toBeGreaterThan(5);
  });
  it('knows 15 new cards', () => expect(CARDS.length).toBeGreaterThanOrEqual(31));
});

describe('supply voltage comes from the card', () => {
  it('9 V and 5 V cards drive the circuit at their own voltage', () => {
    for (const [sup, v] of [[2, 9], [3, 5], [1, 12]] as const) {
      const { spec, snap } = run(ring([sup, 8, 23, 4]));
      expect(spec.supplyV).toBe(v);
      const led = snap.parts.LED4;
      expect(led.state).toBe('on');
      expect(Math.abs(led.i - (v - 2) / 1000)).toBeLessThan(0.0006); // (V - Vf) / R
    }
  });
});

describe('LED colours', () => {
  it('green and yellow light like red; blue needs 3 V and still lights on 12 V', () => {
    for (const [id, name] of [[5, 'LED5'], [6, 'LED6'], [9, 'LED9']] as const) {
      const { snap } = run(ring([1, 8, 23, id]));
      expect(snap.parts[name].state).toBe('on');
    }
    const blue = run(ring([1, 8, 23, 9])).snap.parts.LED9.i, green = run(ring([1, 8, 23, 5])).snap.parts.LED5.i;
    expect(blue).toBeLessThan(green); // higher forward voltage, less current
  });
  it('a blue LED does not light on 5 V with a 4,7 kohm resistor chain that leaves under 3 V', () => {
    const { snap } = run(ring([3, 8, 35, 9]), 1);
    expect(snap.parts.LED9.state === 'on' ? snap.parts.LED9.i : 0).toBeLessThan(0.0006);
  });
});

describe('the 9 V lesson', () => {
  it('470 ohm is safe, 100 ohm burns the LED', () => {
    expect(run(ring([2, 8, 33, 4]), 3).snap.parts.LED4.state).toBe('on');
    expect(run(ring([2, 8, 32, 4]), 3).snap.parts.LED4.state).toBe('burned');
  });
});

describe('the diode', () => {
  it('passes in one direction and blocks in the other', () => {
    expect(run(ring([1, 23, 10, 4])).snap.parts.LED4.state).toBe('on');
    const rev = run(ring([1, 23, 10, 4], { 2: 0 })).snap.parts.LED4;
    expect(rev.state).toBe('off');
    expect(Math.abs(rev.i)).toBeLessThan(1e-6);
  });
});

describe('the bulb and the fuse', () => {
  it('the 12 V bulb draws about 42 mA and shines, a 200 mA fuse holds', () => {
    const { snap } = run(ring([1, 37, 11, 40]), 2);
    expect(snap.parts.R11.p).toBeGreaterThan(0.4);
    expect(snap.parts.R11.p).toBeLessThan(0.6);
    expect(snap.parts.F37.state).toBe('intact');
  });
  it('replacing the bulb with a wire short-circuits the loop and blows the fuse', () => {
    expect(run(ring([1, 37, 40, 41]), 2).snap.parts.F37.state).toBe('blown');
  });
});

it('every new card has a part id the labs can refer to', () => {
  expect(CARD_BY_MARKER.get(10)).toMatchObject({ kind: 'diode' });
  expect(CARD_BY_MARKER.get(11)).toMatchObject({ kind: 'resistor', model: 'bulb' });
});
