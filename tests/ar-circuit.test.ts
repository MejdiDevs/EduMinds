import { describe, expect, it } from 'vitest';
import { CARD_CM } from '../src/ar/cards';
import { buildCircuit, circuitSignature, computeLinks, flatCard, LINK_OFF, LINK_ON, terminalPoints, type CardPose } from '../src/ar/circuit';
import { Engine } from '../src/sim/engine';
import { treeFlow } from '../src/core/flow';

const card = (markerId: number, x: number, z: number, deg: number): CardPose => flatCard(markerId, x, z, (deg * Math.PI) / 180);

/** BAT -> switch -> resistor -> LED as a pinwheel of touching cards (a loop of physical cards). */
const pinwheel = (sw = 8, r = 23): CardPose[] => [
  card(1, 10, 10, 0), card(sw, 14.5, 12.25, 90), card(r, 12.25, 16.75, 180), card(4, 7.75, 14.5, 270),
];

const run = (cards: CardPose[], opts = { rint: 0 }) => {
  const links = computeLinks(terminalPoints(cards));
  const spec = buildCircuit(cards, links, 1);
  const e = new Engine(opts);
  e.setCircuit(spec);
  return { e, spec, links };
};

describe('cards -> links', () => {
  it('links the terminals of cards that touch edge to edge, and nothing else', () => {
    const cards = [card(1, 10, 10, 0), card(8, 14.5, 10, 0), card(23, 19, 10, 0)];
    const links = computeLinks(terminalPoints(cards));
    expect(links.map((l) => l.id)).toEqual(['pin:BAT:pos|pin:SW8:a', 'pin:R23:a|pin:SW8:b']);
  });
  it('does not link terminals of the same card, or far-apart cards', () => {
    expect(computeLinks(terminalPoints([card(23, 10, 10, 0)]))).toEqual([]);
    expect(computeLinks(terminalPoints([card(1, 10, 10, 0), card(8, 25, 10, 0)]))).toEqual([]);
  });
  it('follows card rotation: a card turned 90 degrees no longer meets its neighbour edge to edge', () => {
    const straight = computeLinks(terminalPoints([card(1, 10, 10, 0), card(8, 14.5, 10, 0)]));
    const turned = computeLinks(terminalPoints([card(1, 10, 10, 0), card(8, 14.5, 10, 90)]));
    expect(straight).toHaveLength(1);
    expect(turned).toHaveLength(0);
  });
  it('hysteresis: a link made at the threshold survives a small gap, and a new one needs to be closer', () => {
    const a = card(1, 10, 10, 0);
    const near = card(8, 10 + CARD_CM + LINK_ON - 0.2 + 0.0, 10, 0);
    const far = card(8, 10 + CARD_CM + (LINK_ON + LINK_OFF) / 2, 10, 0);
    const first = computeLinks(terminalPoints([a, near]));
    expect(first).toHaveLength(1);
    const kept = computeLinks(terminalPoints([a, far]), new Set(first.map((l) => l.id)));
    expect(kept).toHaveLength(1);
    expect(computeLinks(terminalPoints([a, far]))).toHaveLength(0);
  });
});

describe('a sliding card never shorts itself', () => {
  it('while the resistor card slides past the switch card, only one of its ends links to a given terminal', () => {
    for (let x = 17.25; x <= 26.5; x += 0.25) {
      const cards = pinwheel().map((c) => (c.markerId === 23 ? card(23, x, 14.75, 180) : c));
      const links = computeLinks(terminalPoints(cards));
      const toSwB = links.filter((l) => l.id.includes('pin:SW8:b'));
      expect(toSwB.length, `x=${x}`).toBeLessThanOrEqual(1);
    }
  });
  it('the whole slide, step by step with the real hysteresis, never burns the LED', () => {
    let prev = new Set<string>();
    let burned = false;
    for (let x = 17.25; x <= 26.5; x += 0.25) {
      const cards = pinwheel().map((c) => (c.markerId === 23 ? card(23, x, 14.75, 180) : c));
      const links = computeLinks(terminalPoints(cards), prev);
      prev = new Set(links.map((l) => l.id));
      const e = new Engine({ rint: 0 });
      e.setCircuit(buildCircuit(cards, links, 1));
      e.step(0.4);
      if (e.snapshot().parts.LED4?.state === 'burned') burned = true;
    }
    expect(burned).toBe(false);
  });
});

describe('physical circuit behaves like the Python TP1', () => {
  it('a loop of four cards lights the LED at 9.99 mA', () => {
    const { e, links } = run(pinwheel());
    expect(links).toHaveLength(4);
    const s = e.snapshot();
    expect(s.parts.LED4.state).toBe('on');
    expect(s.parts.LED4.i).toBeCloseTo(0.00999, 5);
    expect(s.parts.R23.v).toBeCloseTo(9.99, 2);
    expect(s.supply.i).toBeCloseTo(0.00999, 5);
  });
  it('swapping the 1 kΩ card for the 220 Ω card burns the LED', () => {
    const { e } = run(pinwheel(8, 22));
    e.step(0.5);
    const s = e.snapshot();
    expect(s.events.filter((x) => x.type === 'led_burned')).toHaveLength(1);
    expect(s.parts.LED4.state).toBe('burned');
  });
  it('the open-switch card keeps the circuit open', () => {
    const { e } = run(pinwheel(7));
    const s = e.snapshot();
    expect(s.parts.SW7.state).toBe('open');
    expect(s.parts.LED4.state).toBe('off');
  });
  it('moving one card away opens the loop and the LED goes dark', () => {
    const cards = pinwheel();
    const moved = cards.map((c) => (c.markerId === 23 ? { ...c, t: [c.t[0] + 9, c.t[1], c.t[2]] as CardPose['t'] } : c));
    const { e } = run(moved);
    expect(e.snapshot().parts.LED4.state).toBe('off');
  });
  it('an LED card turned around does not light (polarity is physical)', () => {
    const flipped = pinwheel().map((c) => (c.markerId === 4 ? card(4, 7.75, 14.5, 270 + 180) : c));
    // turning the card 180 degrees about its centre swaps where anode and cathode are: the loop no longer closes
    const { e } = run(flipped);
    expect(e.snapshot().parts.LED4.state).not.toBe('on');
  });
  it('no supply card, no electricity', () => {
    const { e } = run(pinwheel().filter((c) => c.markerId !== 1));
    const s = e.snapshot();
    expect(s.supply.present).toBe(false);
    expect(s.parts.LED4.state).toBe('off');
  });
  it('TP3 with a wire card: pressing the button shorts the supply through the fuse, which blows once', () => {
    const loop = [card(1, 10, 10, 0), card(29, 14.5, 12.25, 90), card(28, 12.25, 16.75, 180), card(40, 7.75, 14.5, 270)];
    const { e } = run(loop, { rint: 0.05 });
    expect(e.snapshot().parts.F29.i).toBeGreaterThan(50);
    e.step(0.2);
    const s = e.snapshot();
    expect(s.events.filter((x) => x.type === 'fuse_blown')).toHaveLength(1);
    expect(s.parts.F29.state).toBe('blown');
    expect(Math.abs(s.supply.i)).toBeLessThan(1e-6);
  });
  it('TP3 with the button released: nothing happens', () => {
    const loop = [card(1, 10, 10, 0), card(29, 14.5, 12.25, 90), card(27, 12.25, 16.75, 180), card(40, 7.75, 14.5, 270)];
    const { e } = run(loop);
    e.step(5);
    expect(e.snapshot().events).toEqual([]);
  });
  it('current along the links obeys KCL and runs from + through the loop', () => {
    const { e, links } = run(pinwheel());
    const s = e.snapshot();
    const inject = new Map<string, number>();
    for (const [k, i] of Object.entries(s.pinCurrent)) inject.set(k, -i);
    inject.set('pin:BAT:pos', s.supply.i);
    inject.set('pin:BAT:neg', -s.supply.i);
    const { edge, residual } = treeFlow(inject, links.map((l) => ({ id: l.id, a: l.a, b: l.b })));
    for (const r of Object.values(residual)) expect(Math.abs(r)).toBeLessThan(1e-9);
    // BAT.pos -> SW8.a carries the loop current in the a -> b direction of its (sorted) id
    const l = links.find((x) => x.id === 'pin:BAT:pos|pin:SW8:a')!;
    expect(edge[l.id]).toBeCloseTo(0.00999, 5);
  });
  it('the circuit signature ignores where cards are, but not what they are or how they connect', () => {
    const a = buildCircuit(pinwheel(), computeLinks(terminalPoints(pinwheel())));
    const shifted = pinwheel().map((c) => ({ ...c, t: [c.t[0] + 0.4, c.t[1] - 0.3, c.t[2]] as CardPose['t'] }));
    const b = buildCircuit(shifted, computeLinks(terminalPoints(shifted)));
    expect(circuitSignature(a)).toBe(circuitSignature(b));
    const swapped = buildCircuit(pinwheel(8, 22), computeLinks(terminalPoints(pinwheel(8, 22))));
    expect(circuitSignature(a)).not.toBe(circuitSignature(swapped));
  });
});

