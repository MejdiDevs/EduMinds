import { describe, expect, it } from 'vitest';
import { analyze, emptyLayout } from '../src/core/connectivity';
import { addPart, addWire, makePart } from '../src/core/ops';
import { computeFlow } from '../src/core/flow';
import { Engine } from '../src/sim/engine';
import { solveDC } from '../src/sim/mna';
import { tp1, tp2, tp3 } from '../src/presets';
import type { Layout } from '../src/core/connectivity';

/** Ideal 12 V supply, like the Python engine. */
const ideal = () => new Engine({ rint: 0 });
const load = (e: Engine, l: Layout) => { e.setLayout(l); return e; };
const count = (events: { type: string }[], type: string) => events.filter((x) => x.type === type).length;

describe('MNA solver', () => {
  it('solves a divider', () => {
    const s = solveDC(2, [{ a: 0, b: 1, g: 1 / 1000 }, { a: 1, b: null, g: 1 / 2000 }], [{ p: 0, q: null, v: 9 }]);
    expect(s.nodeV[1]).toBeCloseTo(6, 6);
    expect(-s.vsrcI[0]).toBeCloseTo(0.003, 9);
  });
  it('conducts a diode only above its forward voltage', () => {
    const on = solveDC(3, [{ a: 0, b: 1, g: 1 / 1000 }], [{ p: 0, q: null, v: 12 }], [{ a: 1, c: null, vf: 2, ron: 1 }]);
    expect(on.diodeOn[0]).toBe(true);
    expect(on.diodeI[0]).toBeCloseTo(10 / 1001, 9);
    const rev = solveDC(2, [{ a: 0, b: 1, g: 1 / 1000 }], [{ p: 0, q: null, v: -12 }], [{ a: 1, c: null, vf: 2, ron: 1 }]);
    expect(rev.diodeOn[0]).toBe(false);
  });
});

describe('parity with the EduMinds Python engine (ideal supply)', () => {
  it('TP1, 1 kΩ: LED on at 9.99 mA, resistor at 9.99 V', () => {
    const s = load(ideal(), tp1(1000)).snapshot();
    expect(s.parts.LED1.state).toBe('on');
    expect(s.parts.LED1.i).toBeCloseTo(0.00999, 5);
    expect(s.parts.R1.v).toBeCloseTo(9.99, 2);
    expect(s.supply.i).toBeCloseTo(0.00999, 5);
  });
  it('TP1, 220 Ω: 45.25 mA, LED over its 30 mA limit', () => {
    const s = load(ideal(), tp1(220)).snapshot();
    expect(s.parts.LED1.i).toBeCloseTo(0.045248664, 6);
    expect(s.parts.R1.p).toBeCloseTo(0.450437, 4);
  });
  it('TP1, open switch: nothing flows', () => {
    const s = load(ideal(), tp1(1000, false)).snapshot();
    expect(s.parts.LED1.state).toBe('off');
    expect(s.parts.SW1.state).toBe('open');
    expect(s.parts.R1.i).toBeCloseTo(0, 9);
  });
  it('TP2: regulating, sensor powered at 3.142857 V', () => {
    const s = load(ideal(), tp2()).snapshot();
    expect(s.parts.REG1.state).toBe('regulating');
    expect(s.parts.REG1.v).toBeCloseTo(3.3, 6);
    expect(s.parts.SENSOR1.state).toBe('powered');
    expect(s.parts.SENSOR1.v).toBeCloseTo(3.142857128, 5);
  });
  it('TP3, pressed: 118.81 A through the fuse before it opens', () => {
    const s = load(ideal(), tp3(true)).snapshot();
    expect(s.parts.F1.i).toBeCloseTo(118.811881188, 3);
  });
});

describe('failures are part state, and open the circuit exactly once', () => {
  it('TP3: the fuse blows, the supply sees an open circuit, one event', () => {
    const e = load(new Engine(), tp3(true));
    e.step(0.05);
    const s = e.snapshot();
    expect(count(s.events, 'fuse_blown')).toBe(1);
    expect(s.parts.F1.state).toBe('blown');
    expect(Math.abs(s.supply.i)).toBeLessThan(1e-6);
    e.step(1);
    expect(count(e.snapshot().events, 'fuse_blown')).toBe(0); // no repeat
  });
  it('TP3: released button, nothing happens, ever', () => {
    const e = load(new Engine(), tp3(false));
    e.step(5);
    const s = e.snapshot();
    expect(s.events).toEqual([]);
    expect(s.parts.F1.state).toBe('intact');
  });
  it('TP1 220 Ω: the LED burns once, the circuit opens, the resistor survives and cools', () => {
    const e = load(new Engine(), tp1(220));
    e.step(0.5);
    let s = e.snapshot();
    expect(count(s.events, 'led_burned')).toBe(1);
    expect(s.parts.LED1.state).toBe('burned');
    expect(Math.abs(s.parts.R1.i)).toBeLessThan(1e-9);
    e.step(20);
    s = e.snapshot();
    expect(count(s.events, 'led_burned')).toBe(0);
    expect(s.parts.R1.state).not.toBe('burned');
    expect(s.parts.R1.temp).toBeLessThan(40);
  });
  it('TP1 1 kΩ: runs for a minute with no failure', () => {
    const e = load(new Engine(), tp1(1000));
    e.step(60);
    const s = e.snapshot();
    expect(s.events).toEqual([]);
    expect(s.parts.LED1.state).toBe('on');
    expect(s.parts.R1.state).toBe('ok');
  });
  it('a 100 Ω resistor straight across the supply burns out and opens', () => {
    let l = emptyLayout();
    for (const [a, b] of [['sup:pos', 'bb:t+1'], ['sup:neg', 'bb:t-1'], ['bb:t+2', 'bb:a5'], ['bb:t-2', 'bb:a9']]) {
      const w = addWire(l, a, b); if (!w.ok) throw new Error(w.reason); l = w.layout;
    }
    const p = addPart(l, makePart(l, 'resistor', 5, 1, 0, { resistance: 100 })); if (!p.ok) throw new Error(p.reason); l = p.layout;
    const e = load(new Engine({ rint: 0 }), l);
    e.step(1);
    expect(e.snapshot().parts.R1.state).toBe('hot');
    e.step(12);
    const s = e.snapshot();
    expect(count(s.events, 'resistor_burned')).toBe(1);
    expect(s.parts.R1.state).toBe('burned');
    expect(Math.abs(s.supply.i)).toBeLessThan(1e-6);
  });
  it('a wire across the supply trips it after 0.3 s, once', () => {
    let l = emptyLayout();
    for (const [a, b] of [['sup:pos', 'bb:t+1'], ['sup:neg', 'bb:t-1'], ['bb:t+2', 'bb:t-2']]) {
      const w = addWire(l, a, b); if (!w.ok) throw new Error(w.reason); l = w.layout;
    }
    expect(analyze(l).issues.some((i) => i.kind === 'supply_shorted')).toBe(true);
    const e = load(new Engine(), l);
    expect(Math.abs(e.snapshot().supply.i)).toBeGreaterThan(100);
    e.step(0.2);
    expect(e.snapshot().supply.tripped).toBe(false);
    e.step(0.2);
    const s = e.snapshot();
    expect(s.supply.tripped).toBe(true);
    expect(count(s.events, 'supply_tripped')).toBe(1);
    expect(Math.abs(s.supply.i)).toBeLessThan(1e-6);
    e.resetSupply();
    e.step(0.01);
    expect(e.snapshot().supply.tripped).toBe(false);
  });
  it('a reversed LED stays dark and never burns', () => {
    let l = emptyLayout();
    for (const [a, b] of [['sup:pos', 'bb:t+1'], ['sup:neg', 'bb:t-1'], ['bb:t+2', 'bb:a5'], ['bb:a13', 'bb:t-2']]) {
      const w = addWire(l, a, b); if (!w.ok) throw new Error(w.reason); l = w.layout;
    }
    for (const part of [makePart(l, 'resistor', 5, 1, 0, { resistance: 1000 })]) { const r = addPart(l, part); if (!r.ok) throw new Error(r.reason); l = r.layout; }
    const led = addPart(l, makePart(l, 'led', 13, 3, 2)); if (!led.ok) throw new Error(led.reason); l = led.layout; // anode at col 13, cathode col 12
    const w = addWire(l, 'bb:c9', 'bb:c12'); if (!w.ok) throw new Error(w.reason); l = w.layout;
    const e = load(new Engine({ rint: 0 }), l);
    e.step(5);
    const s = e.snapshot();
    expect(s.parts.LED1.state).toBe('reversed');
    expect(s.events).toEqual([]);
  });
  it('a sensor across 12 V is destroyed once and then open', () => {
    let l = emptyLayout();
    for (const [a, b] of [['sup:pos', 'bb:t+1'], ['sup:neg', 'bb:t-1'], ['bb:t+2', 'bb:a15'], ['bb:t-2', 'bb:a16']]) {
      const w = addWire(l, a, b); if (!w.ok) throw new Error(w.reason); l = w.layout;
    }
    const p = addPart(l, makePart(l, 'sensor', 15, 1, 0)); if (!p.ok) throw new Error(p.reason); l = p.layout;
    const e = load(new Engine({ rint: 0 }), l);
    e.step(0.05);
    const s = e.snapshot();
    expect(count(s.events, 'sensor_destroyed')).toBe(1);
    expect(s.parts.SENSOR1.state).toBe('destroyed');
  });
  it('the regulator drops out below 4.3 V and recovers', () => {
    const e = load(new Engine({ rint: 0, voltage: 4 }), tp2());
    e.step(0.01);
    let s = e.snapshot();
    expect(s.parts.REG1.state).toBe('dropout');
    expect(s.parts.SENSOR1.v).toBeLessThan(0.1);
    e.supply.voltage = 12;
    e.setLayout(tp2());
    e.step(0.01);
    s = e.snapshot();
    expect(s.parts.REG1.state).toBe('regulating');
    expect(s.parts.SENSOR1.state).toBe('powered');
  });
  it('replacing a burned part with a new one (same id, same type) keeps its state until reset', () => {
    const e = load(new Engine(), tp1(220));
    e.step(1);
    expect(e.snapshot().parts.LED1.state).toBe('burned');
    e.setLayout(tp1(1000)); // change the resistor only
    e.step(0.1);
    expect(e.snapshot().parts.LED1.state).toBe('burned');
    e.reset();
    e.step(0.1);
    expect(e.snapshot().parts.LED1.state).toBe('on');
  });
});

describe('flow follows the solver', () => {
  it('wire currents satisfy KCL and have the right direction in TP1', () => {
    const l = tp1(1000);
    const e = load(ideal(), l);
    const s = e.snapshot();
    const f = computeFlow(l, e.analysis, s.pinCurrent, s.supply.i);
    for (const r of Object.values(f.residual)) expect(Math.abs(r)).toBeLessThan(1e-9);
    expect(f.wire.W1).toBeCloseTo(0.00999, 5);   // supply + -> + rail
    expect(f.wire.W4).toBeCloseTo(0.00999, 5);   // LED cathode strip -> - rail
    expect(f.wire.W2).toBeCloseTo(-0.00999, 5);  // + rail <- ... returns toward the supply: negative a->b
  });
});
