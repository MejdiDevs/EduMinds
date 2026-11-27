/**
 * Live engine. Solves the circuit only when its topology or a part state changes,
 * and integrates each part's own physics (heat, I²t, damage) every substep.
 * Heat and damage are part state, never animation: the renderer only reads this.
 */
import { analyze, type Analysis, type Layout } from '../core/connectivity';
import type { CircuitSpec } from '../ar/circuit';
import { pinSocket, type PlacedPart } from '../core/parts';
import { buildCircuit, freshRuntime, SUPPLY_V, SWITCH_ON_R, type Built, type PartRuntime, type SupplyConfig } from './circuit';
import { solveDC, SolverError, type Solution } from './mna';

// Tuned so effects are visible in seconds, not minutes. Documented in README.
export const RESISTOR_RTH = 300;      // K/W
export const RESISTOR_CTH = 0.01;     // J/K
export const RESISTOR_GLOW_C = 120;   // °C where it starts to glow dull red
export const RESISTOR_BURN_C = 300;   // °C: burns out, goes open
export const LED_DAMAGE_RATE = 2;     // 1/s per (ratio^4 - 1)
export const FUSE_MELT_A2S = 1.0;     // A²s above the rating before the filament melts
export const SUPPLY_LIMIT_A = 3;
export const SUPPLY_TRIP_S = 0.3;
export const AMBIENT_C = 25;
const MAX_SUBSTEP = 0.005;

export interface PartReading {
  state: string;
  v: number;          // voltage across the part (first pin minus last pin)
  i: number;          // main current (A)
  p: number;          // dissipated power (W)
  temp: number;
  brightness: number; // LED
  heat: number;       // 0..1 normalised stress used by the glow / smoke
  damage: number;     // 0..1
}

export interface SimEvent {
  type: 'led_burned' | 'fuse_blown' | 'resistor_burned' | 'sensor_destroyed' | 'supply_tripped';
  partId?: string;
  t: number;
}

export interface SimMessage { severity: 'info' | 'warning' | 'error'; text: string; partId?: string }

export interface Snapshot {
  version: number;
  t: number;
  parts: Record<string, PartReading>;
  netV: number[];
  /** current flowing INTO the part at each pin socket (A) */
  pinCurrent: Record<string, number>;
  supply: { v: number; i: number; tripped: boolean; present: boolean };
  events: SimEvent[];
  messages: SimMessage[];
  solved: boolean;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export class Engine {
  layout: Layout = { parts: {}, wires: {} };
  analysis: Analysis = analyze(this.layout);
  version = 0;
  t = 0;
  readonly rt = new Map<string, PartRuntime>();
  supply: SupplyConfig = { voltage: SUPPLY_V, rint: 0.05, tripped: false };
  private supplyOverT = 0;
  private dirty = true;
  private built: Built | null = null;
  private sol: Solution | null = null;
  private solved = false;
  private pendingEvents: SimEvent[] = [];
  private readings: Record<string, PartReading> = {};
  private pinCurrent: Record<string, number> = {};
  private netV: number[] = [];
  private supplyI = 0;
  private lastTypes = new Map<string, string>();

  constructor(opts: { rint?: number; voltage?: number } = {}) {
    if (opts.rint !== undefined) this.supply.rint = opts.rint;
    if (opts.voltage !== undefined) this.supply.voltage = opts.voltage;
  }

  setLayout(layout: Layout, version = this.version + 1) {
    this.adopt(layout, analyze(layout), version);
  }

  /** A circuit assembled from physical cards (AR): the nets are already decided. */
  setCircuit(spec: CircuitSpec) {
    const parts: Layout['parts'] = {};
    for (const p of spec.parts) parts[p.id] = p;
    const pinNet = new Map<string, number | null>(spec.pinNet);
    const netOfKey = new Map<string, number>();
    for (const [k, n] of spec.pinNet) if (n !== null) netOfKey.set(k, n);
    if (spec.supplyPos !== null) netOfKey.set('sup:pos', spec.supplyPos);
    if (spec.supplyNeg !== null) netOfKey.set('sup:neg', spec.supplyNeg);
    const shorted = spec.supplyPos !== null && spec.supplyPos === spec.supplyNeg;
    if (spec.supplyV !== undefined && spec.supplyV !== this.supply.voltage) { this.supply.voltage = spec.supplyV; this.dirty = true; }
    const analysis: Analysis = {
      netOfKey, netCount: spec.netCount, pinNet, occupied: new Map(),
      issues: shorted ? [{ kind: 'supply_shorted', severity: 'error', message: 'Court-circuit : les deux bornes de l’alimentation sont reliées', sockets: ['sup:pos', 'sup:neg'] }] : [],
      netOf: (s) => (netOfKey.has(s) ? netOfKey.get(s)! : null),
    };
    this.adopt({ parts, wires: {} }, analysis, spec.version);
  }

  private adopt(layout: Layout, analysis: Analysis, version: number) {
    this.layout = layout;
    this.version = version;
    this.analysis = analysis;
    for (const id of [...this.rt.keys()]) if (!layout.parts[id]) this.rt.delete(id);
    for (const part of Object.values(layout.parts)) {
      if (this.lastTypes.get(part.id) !== part.type) this.rt.set(part.id, freshRuntime());
      this.lastTypes.set(part.id, part.type);
      if (!this.rt.has(part.id)) this.rt.set(part.id, freshRuntime());
    }
    for (const id of [...this.lastTypes.keys()]) if (!layout.parts[id]) this.lastTypes.delete(id);
    this.dirty = true;
  }

  /** Put every part back to new, keep the layout (a new fuse, a cooled resistor). */
  reset() {
    this.rt.clear();
    for (const id of Object.keys(this.layout.parts)) this.rt.set(id, freshRuntime());
    this.supply.tripped = false;
    this.supplyOverT = 0;
    this.t = 0;
    this.pendingEvents = [];
    this.dirty = true;
  }

  resetSupply() {
    this.supply.tripped = false;
    this.supplyOverT = 0;
    this.dirty = true;
  }

  private solve() {
    this.dirty = false;
    let built = buildCircuit(this.layout, this.analysis, this.rt, this.supply);
    let sol: Solution | null = null;
    try {
      // regulators may drop out: re-solve with the output off, bounded
      for (let k = 0; k < 4; k++) {
        sol = solveDC(built.nodeCount, built.cond, built.vs, built.diodes);
        let changed = false;
        for (const part of Object.values(this.layout.parts)) {
          if (part.type !== 'regulator') continue;
          const st = this.rt.get(part.id)!;
          const nin = built.node(part.id, 'vin'), ngd = built.node(part.id, 'gnd');
          if (!nin.ok || !ngd.ok) continue;
          const volt = (n: number | null) => (n === null ? 0 : sol!.nodeV[n]);
          const vin = volt(nin.node) - volt(ngd.node);
          const need = (part.params.voltage as number) + (part.params.dropout_v as number);
          if (st.regOn && vin < need) { st.regOn = false; changed = true; }
          else if (!st.regOn && vin >= need + 0.05) { st.regOn = true; changed = true; }
        }
        if (!changed) break;
        built = buildCircuit(this.layout, this.analysis, this.rt, this.supply);
      }
      this.solved = true;
    } catch (e) {
      if (!(e instanceof SolverError)) throw e;
      this.solved = false;
      sol = null;
    }
    this.built = built;
    this.sol = sol;
    this.computeReadings();
  }

  private v(part: PlacedPart, pin: string): number {
    const b = this.built!, s = this.sol!;
    const n = b.node(part.id, pin);
    if (!n.ok || n.node === null) return 0;
    return s.nodeV[n.node];
  }

  private computeReadings() {
    const readings: Record<string, PartReading> = {};
    const pinCurrent: Record<string, number> = {};
    const b = this.built!, s = this.sol;
    const empty = (st: string): PartReading => ({ state: st, v: 0, i: 0, p: 0, temp: AMBIENT_C, brightness: 0, heat: 0, damage: 0 });
    const setPin = (part: PlacedPart, pin: string, i: number) => { pinCurrent[pinSocket(part.id, pin)] = i; };

    for (const part of Object.values(this.layout.parts)) {
      const st = this.rt.get(part.id)!;
      const p = part.params;
      const r = empty('off');
      const placed = b.node(part.id, PART_FIRST_PIN[part.type]).ok;
      if (!placed || !s) { r.state = placed ? 'unsolved' : 'unplaced'; readings[part.id] = r; continue; }
      const va = this.v(part, PART_FIRST_PIN[part.type]);
      switch (part.type) {
        case 'resistor': {
          const vb = this.v(part, 'b');
          const R = p.resistance as number;
          const i = st.burned ? 0 : (va - vb) / R;
          Object.assign(r, { v: va - vb, i, p: i * i * R, temp: st.temp, heat: clamp01((st.temp - AMBIENT_C) / (RESISTOR_BURN_C - AMBIENT_C)) });
          r.state = st.burned ? 'burned' : r.p > (p.power_rating_w as number) ? 'hot' : 'ok';
          setPin(part, 'a', i); setPin(part, 'b', -i);
          break;
        }
        case 'led': case 'diode': {
          const k = b.diodePart.indexOf(part.id);
          const vk = this.v(part, 'cathode');
          const i = k >= 0 ? s.diodeI[k] : 0;
          const max = p.max_current as number;
          Object.assign(r, { v: va - vk, i, p: i * (va - vk), damage: clamp01(st.damage), heat: clamp01(i / max / 1.5) });
          if (st.burned) r.state = 'burned';
          else if (i >= 0.0005) { r.state = 'on'; r.brightness = Math.min(1, i / 0.02); }
          else r.state = va - vk < -1 ? 'reversed' : 'off';
          setPin(part, 'anode', i); setPin(part, 'cathode', -i);
          break;
        }
        case 'fuse': {
          const vb = this.v(part, 'b');
          const R = p.resistance as number;
          const i = st.blown ? 0 : (va - vb) / R;
          Object.assign(r, { v: va - vb, i, p: i * i * R, heat: clamp01(st.melt / FUSE_MELT_A2S), damage: clamp01(st.melt / FUSE_MELT_A2S) });
          r.state = st.blown ? 'blown' : 'intact';
          setPin(part, 'a', i); setPin(part, 'b', -i);
          break;
        }
        case 'switch': case 'button': {
          const vb = this.v(part, 'b');
          const closed = part.type === 'switch' ? p.closed : p.pressed;
          const i = closed ? (va - vb) / SWITCH_ON_R : 0;
          Object.assign(r, { v: va - vb, i, p: i * i * SWITCH_ON_R });
          r.state = closed ? (part.type === 'switch' ? 'closed' : 'pressed') : (part.type === 'switch' ? 'open' : 'released');
          setPin(part, 'a', i); setPin(part, 'b', -i);
          break;
        }
        case 'pot': {
          const vw = this.v(part, 'w'), vb = this.v(part, 'b');
          const total = p.resistance as number, w = p.wiper as number;
          const iaw = (va - vw) / Math.max(total * w, 1e-3), iwb = (vw - vb) / Math.max(total * (1 - w), 1e-3);
          Object.assign(r, { v: va - vb, i: iaw, p: iaw * iaw * total * w + iwb * iwb * total * (1 - w) });
          r.state = 'ok';
          setPin(part, 'a', iaw); setPin(part, 'w', iwb - iaw); setPin(part, 'b', -iwb);
          break;
        }
        case 'sensor': {
          const vneg = this.v(part, 'neg');
          const vd = va - vneg;
          const i = st.destroyed ? 0 : vd / (p.input_resistance as number);
          Object.assign(r, { v: vd, i, p: i * vd, damage: st.destroyed ? 1 : 0 });
          if (st.destroyed) r.state = 'destroyed';
          else if (vd >= (p.min_voltage as number)) r.state = 'powered';
          else if (vd > 0.05) r.state = 'underpowered';
          else if (vd < -0.05) r.state = 'reversed';
          else r.state = 'off';
          setPin(part, 'pos', i); setPin(part, 'neg', -i);
          break;
        }
        case 'regulator': {
          const vgnd = this.v(part, 'gnd'), vout = this.v(part, 'vout');
          const iin = (va - vgnd) / (p.input_resistance as number);
          const k = b.vsPart.indexOf(part.id);
          const iout = st.regOn && k >= 0 ? -s.vsrcI[k] : 0;
          Object.assign(r, { v: vout - vgnd, i: iout, p: (va - vout) * iout + (va - vgnd) * iin });
          r.state = st.regOn ? 'regulating' : 'dropout';
          setPin(part, 'vin', iin); setPin(part, 'vout', -iout); setPin(part, 'gnd', iout - iin);
          break;
        }
      }
      readings[part.id] = r;
    }

    let supplyI = 0;
    if (s && b.hasSupply && b.supplyIndex >= 0) supplyI = -s.vsrcI[b.supplyIndex];
    this.supplyI = supplyI;
    const netV: number[] = new Array(this.analysis.netCount).fill(0);
    if (s) {
      for (let net = 0; net < this.analysis.netCount; net++) {
        const nd = b.netNode(net);
        netV[net] = nd === null ? 0 : s.nodeV[nd] ?? 0;
      }
    }
    this.readings = readings;
    this.pinCurrent = pinCurrent;
    this.netV = netV;
  }

  /** Advance the simulation by dt seconds of simulated time. */
  step(dt: number) {
    let left = dt;
    while (left > 1e-9) {
      const h = Math.min(left, MAX_SUBSTEP);
      left -= h;
      if (this.dirty) this.solve();
      if (this.sol) this.integrate(h);
      this.t += h;
    }
  }

  private emit(type: SimEvent['type'], partId?: string) {
    this.pendingEvents.push({ type, partId, t: this.t });
  }

  private integrate(h: number) {
    let changed = false;
    for (const part of Object.values(this.layout.parts)) {
      const st = this.rt.get(part.id)!;
      const r = this.readings[part.id];
      if (!r) continue;
      switch (part.type) {
        case 'resistor': {
          if (st.burned) { st.temp += (AMBIENT_C - st.temp) * Math.min(1, h / (RESISTOR_RTH * RESISTOR_CTH)); break; }
          st.temp += ((r.p - (st.temp - AMBIENT_C) / RESISTOR_RTH) / RESISTOR_CTH) * h;
          if (st.temp >= RESISTOR_BURN_C) { st.burned = true; changed = true; this.emit('resistor_burned', part.id); }
          break;
        }
        case 'led': case 'diode': {
          if (st.burned) break;
          const ratio = Math.max(0, r.i) / (part.params.max_current as number);
          if (ratio > 1) st.damage += LED_DAMAGE_RATE * (ratio ** 4 - 1) * h;
          else st.damage = Math.max(0, st.damage - 0.5 * h);
          if (st.damage >= 1) { st.burned = true; st.damage = 1; changed = true; this.emit('led_burned', part.id); }
          break;
        }
        case 'fuse': {
          if (st.blown) break;
          const rating = part.params.current_rating_a as number;
          const excess = r.i * r.i - rating * rating;
          if (excess > 0) st.melt += excess * h;
          else st.melt = Math.max(0, st.melt - 0.2 * h);
          if (st.melt >= FUSE_MELT_A2S) { st.blown = true; changed = true; this.emit('fuse_blown', part.id); }
          break;
        }
        case 'sensor': {
          if (!st.destroyed && r.v > (part.params.max_voltage as number) + 1e-9) {
            st.destroyed = true; changed = true; this.emit('sensor_destroyed', part.id);
          }
          break;
        }
        default: break;
      }
    }
    if (this.built?.hasSupply && !this.supply.tripped) {
      if (Math.abs(this.supplyI) > SUPPLY_LIMIT_A) {
        this.supplyOverT += h;
        if (this.supplyOverT >= SUPPLY_TRIP_S) { this.supply.tripped = true; changed = true; this.emit('supply_tripped'); }
      } else this.supplyOverT = Math.max(0, this.supplyOverT - h);
    }
    if (changed) { this.dirty = true; this.solve(); }
    else this.refreshThermalReadings();
  }

  /** Cheap per-substep refresh of the values that integrate over time. */
  private refreshThermalReadings() {
    for (const part of Object.values(this.layout.parts)) {
      const st = this.rt.get(part.id)!;
      const r = this.readings[part.id];
      if (!r) continue;
      if (part.type === 'resistor') {
        r.temp = st.temp;
        r.heat = clamp01((st.temp - AMBIENT_C) / (RESISTOR_BURN_C - AMBIENT_C));
      } else if (part.type === 'led' || part.type === 'diode') {
        r.damage = clamp01(st.damage);
      } else if (part.type === 'fuse') {
        r.heat = r.damage = clamp01(st.melt / FUSE_MELT_A2S);
      }
    }
  }

  private messages(): SimMessage[] {
    const out: SimMessage[] = [];
    for (const issue of this.analysis.issues) out.push({ severity: issue.severity === 'info' ? 'info' : issue.severity, text: issue.message, partId: issue.partId });
    if (!this.solved) out.push({ severity: 'error', text: 'Le circuit n’a pas de solution (source en court-circuit ?)' });
    if (this.supply.tripped) out.push({ severity: 'error', text: 'L’alimentation a coupé : courant trop élevé. Corrigez le circuit puis réarmez.' });
    for (const part of Object.values(this.layout.parts)) {
      const r = this.readings[part.id];
      if (!r) continue;
      switch (`${part.type}:${r.state}`) {
        case 'resistor:hot': out.push({ severity: 'warning', text: `${part.id} dissipe ${r.p.toFixed(2)} W, plus que sa limite de ${(part.params.power_rating_w as number).toFixed(2)} W : elle chauffe.`, partId: part.id }); break;
        case 'resistor:burned': out.push({ severity: 'error', text: `${part.id} a brûlé : le circuit est ouvert.`, partId: part.id }); break;
        case 'diode:burned': out.push({ severity: 'error', text: `${part.id} a claqué : trop de courant dans la diode.`, partId: part.id }); break;
        case 'led:burned': out.push({ severity: 'error', text: `${part.id} a grillé : il faut une résistance en série.`, partId: part.id }); break;
        case 'led:reversed': out.push({ severity: 'warning', text: `${part.id} est à l’envers : retournez-la.`, partId: part.id }); break;
        case 'fuse:blown': out.push({ severity: 'warning', text: `${part.id} a fondu à ${(part.params.current_rating_a as number) * 1000} mA nominal : le circuit est ouvert, il a fait son travail.`, partId: part.id }); break;
        case 'sensor:destroyed': out.push({ severity: 'error', text: `${part.id} détruit : plus de ${part.params.max_voltage} V.`, partId: part.id }); break;
        case 'sensor:underpowered': out.push({ severity: 'warning', text: `${part.id} ne reçoit que ${r.v.toFixed(2)} V (il en faut ${part.params.min_voltage}).`, partId: part.id }); break;
        case 'regulator:dropout': out.push({ severity: 'warning', text: `${part.id} décroche : il lui faut au moins ${((part.params.voltage as number) + (part.params.dropout_v as number)).toFixed(1)} V en entrée.`, partId: part.id }); break;
        default: break;
      }
    }
    return out;
  }

  snapshot(): Snapshot {
    if (this.dirty) this.solve();
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return {
      version: this.version,
      t: this.t,
      parts: this.readings,
      netV: this.netV,
      pinCurrent: this.pinCurrent,
      supply: { v: this.supply.tripped ? 0 : this.supply.voltage, i: this.supplyI, tripped: this.supply.tripped, present: Boolean(this.built?.hasSupply) },
      events,
      messages: this.messages(),
      solved: this.solved,
    };
  }
}

const PART_FIRST_PIN: Record<PlacedPart['type'], string> = {
  resistor: 'a', led: 'anode', diode: 'anode', fuse: 'a', switch: 'a', button: 'a', pot: 'a', regulator: 'vin', sensor: 'pos',
};
