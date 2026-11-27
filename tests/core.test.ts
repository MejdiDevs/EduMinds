import { describe, expect, it } from 'vitest';
import { analyze, canPlace, emptyLayout, holesInSameNet, stripKey } from '../src/core/connectivity';
import { holeId, nearestHole, parseHole, termId, railId, holeWorld, PITCH } from '../src/core/geometry';
import { addPart, addWire, makePart, movePart, removePart, removeWire } from '../src/core/ops';
import { pinHoles } from '../src/core/parts';
import { computeFlow } from '../src/core/flow';
import { tp1, tp2, tp3 } from '../src/presets';

describe('hole addressing', () => {
  it('round-trips every hole id', () => {
    for (let c = 1; c <= 30; c++) for (let r = 0; r < 10; r++) expect(holeId(parseHole(termId(c, r))!)).toBe(termId(c, r));
    for (const rail of ['t+', 't-', 'b+', 'b-'] as const) for (let i = 1; i <= 25; i++) expect(holeId(parseHole(railId(rail, i))!)).toBe(railId(rail, i));
  });
  it('rejects out-of-range ids', () => {
    expect(parseHole('bb:a0')).toBeNull();
    expect(parseHole('bb:a31')).toBeNull();
    expect(parseHole('bb:t+26')).toBeNull();
    expect(parseHole('bb:z3')).toBeNull();
  });
  it('snaps a point on a hole to that hole, never to a neighbour', () => {
    for (let c = 1; c <= 30; c += 7) for (let r = 0; r < 10; r++) {
      const [x, , z] = holeWorld({ kind: 'term', col: c, row: r });
      expect(nearestHole(x + 0.4 * PITCH, z - 0.4 * PITCH)).toEqual({ kind: 'term', col: c, row: r });
    }
  });
});

describe('breadboard nets', () => {
  it('fuses a column strip on each side of the centre channel', () => {
    expect(stripKey('bb:a7')).toBe(stripKey('bb:e7'));
    expect(stripKey('bb:f7')).toBe(stripKey('bb:j7'));
    expect(stripKey('bb:a7')).not.toBe(stripKey('bb:f7'));
    expect(stripKey('bb:a7')).not.toBe(stripKey('bb:a8'));
  });
  it('rails run the whole length', () => {
    expect(stripKey('bb:t+1')).toBe(stripKey('bb:t+25'));
    expect(stripKey('bb:t+1')).not.toBe(stripKey('bb:t-1'));
  });
  it('a pin and a wire end on the same strip share a net', () => {
    let l = emptyLayout();
    const p = addPart(l, makePart(l, 'resistor', 5, 0, 0));
    if (!p.ok) throw new Error(p.reason);
    l = p.layout;
    const w = addWire(l, 'bb:d5', 'bb:t+3');
    if (!w.ok) throw new Error(w.reason);
    const a = analyze(w.layout);
    expect(a.pinNet.get('pin:R1:a')).toBe(a.netOf('bb:t+9'));
    expect(a.pinNet.get('pin:R1:b')).not.toBe(a.pinNet.get('pin:R1:a'));
  });
  it('hover highlight lists every hole joined through wires', () => {
    let l = emptyLayout();
    const w = addWire(l, 'bb:a3', 'bb:f20');
    if (!w.ok) throw new Error(w.reason);
    l = w.layout;
    const holes = holesInSameNet(l, analyze(l), 'bb:c3');
    expect(holes).toContain('bb:e3');
    expect(holes).toContain('bb:g20');
    expect(holes).toHaveLength(10);
  });
});

describe('placement rules', () => {
  it('rejects a part that leaves the board', () => {
    const l = emptyLayout();
    expect(canPlace(l, makePart(l, 'resistor', 28, 0, 0)).ok).toBe(false); // span 4 -> col 32
    expect(canPlace(l, makePart(l, 'resistor', 20, 0, 0)).ok).toBe(true);
  });
  it('rejects two leads in one hole, and a wire on an occupied hole', () => {
    let l = emptyLayout();
    const a = addPart(l, makePart(l, 'led', 10, 0, 0));
    if (!a.ok) throw new Error(a.reason);
    l = a.layout;
    expect(addPart(l, makePart(l, 'led', 11, 0, 0)).ok).toBe(false); // cathode of LED1 is at col 11
    expect(addWire(l, 'bb:a10', 'bb:t+1').ok).toBe(false);
    expect(addWire(l, 'bb:b10', 'bb:t+1').ok).toBe(true);
  });
  it('rotates parts in integer index space, including across the centre channel', () => {
    const holes = pinHoles({ type: 'resistor', rot: 1, params: { span: 6 }, col: 4, row: 2 });
    expect(holes.map((h) => [h.col, h.row])).toEqual([[4, 2], [4, 8]]);
    expect(holes[1].hole).not.toBeNull();
  });
  it('rejects wires that duplicate or join a socket to itself', () => {
    const l = emptyLayout();
    expect(addWire(l, 'bb:a1', 'bb:a1').ok).toBe(false);
    const w = addWire(l, 'bb:a1', 'bb:a9');
    if (!w.ok) throw new Error(w.reason);
    expect(addWire(w.layout, 'bb:a9', 'bb:a1').ok).toBe(false);
  });
});

describe('stress: place and remove 20 parts and 20 wires', () => {
  it('never produces a conflicting or unnumbered net', () => {
    let l = emptyLayout();
    const ids: string[] = [];
    for (let i = 0; i < 20; i++) {
      const col = 1 + (i % 5) * 5;
      const row = i < 10 ? 0 : 5;
      const r = addPart(l, makePart(l, 'led', col, row + Math.floor((i % 10) / 5) * 2, 0));
      if (!r.ok) throw new Error(r.reason);
      l = r.layout;
      ids.push(r.value.id);
    }
    for (let i = 0; i < 20; i++) {
      const w = addWire(l, termId(1 + i, 4), railId(i % 2 ? 't+' : 't-', 1 + i));
      if (!w.ok) throw new Error(w.reason);
      l = w.layout;
    }
    let a = analyze(l);
    expect(a.issues.filter((x) => x.severity === 'error')).toEqual([]);
    for (const [, n] of a.pinNet) expect(n).not.toBeNull();
    for (const id of ids) l = removePart(l, id);
    for (const id of Object.keys(l.wires)) l = removeWire(l, id);
    a = analyze(l);
    expect(a.netCount).toBe(0);
    expect(a.occupied.size).toBe(0);
  });
  it('moving a part onto an occupied hole is refused and leaves the layout unchanged', () => {
    let l = emptyLayout();
    const a = addPart(l, makePart(l, 'led', 3, 0, 0)); if (!a.ok) throw 0; l = a.layout;
    const b = addPart(l, makePart(l, 'led', 8, 0, 0)); if (!b.ok) throw 0; l = b.layout;
    expect(movePart(l, 'LED2', 3, 0, 0).ok).toBe(false);
    expect(movePart(l, 'LED2', 9, 0, 0).ok).toBe(true);
  });
});

describe('curriculum presets are valid layouts', () => {
  it.each([['tp1', tp1(1000)], ['tp2', tp2()], ['tp3', tp3()]])('%s has no errors', (_n, l) => {
    const a = analyze(l);
    expect(a.issues.filter((i) => i.severity === 'error')).toEqual([]);
  });
});

describe('current flow along wires', () => {
  it('conserves current in every net (spanning-tree residual is 0)', () => {
    const l = tp1(1000);
    const a = analyze(l);
    const pinCurrent: Record<string, number> = { 'pin:SW1:a': 0.01, 'pin:SW1:b': -0.01, 'pin:R1:a': 0.01, 'pin:R1:b': -0.01, 'pin:LED1:anode': 0.01, 'pin:LED1:cathode': -0.01 };
    const f = computeFlow(l, a, pinCurrent, 0.01);
    for (const r of Object.values(f.residual)) expect(Math.abs(r)).toBeLessThan(1e-12);
    // the wire from the + rail towards the switch carries the supply current a -> b
    expect(f.wire['W3']).toBeCloseTo(0.01, 9);
    // the return wire carries it from LED cathode strip to the - rail
    expect(f.wire['W4']).toBeCloseTo(0.01, 9);
    expect(f.wire['W1']).toBeCloseTo(0.01, 9);
    expect(f.wire['W2']).toBeCloseTo(-0.01, 9);
  });
});
