/** Layout + connectivity -> MNA elements. Pure; no physics state lives here except what it is given. */
import type { Analysis, Layout } from '../core/connectivity';
import { pinSocket, type PlacedPart } from '../core/parts';
import type { Conductance, DiodeEl, N, VSource } from './mna';

export const SWITCH_ON_R = 1e-3;
export const DIODE_ON_R = 1.0;
export const SUPPLY_V = 12;

export interface PartRuntime {
  burned: boolean;   // resistor / led open after burnout
  blown: boolean;    // fuse
  destroyed: boolean; // sensor
  regOn: boolean;
  temp: number;      // °C (resistor)
  damage: number;    // 0..1 LED overcurrent damage
  melt: number;      // fuse I²t above rating, A²s
}
export const freshRuntime = (): PartRuntime => ({ burned: false, blown: false, destroyed: false, regOn: true, temp: 25, damage: 0, melt: 0 });

export interface SupplyConfig { voltage: number; rint: number; tripped: boolean }

export interface Built {
  nodeCount: number;
  cond: Conductance[];
  vs: VSource[];
  diodes: DiodeEl[];
  /** which part owns which element, for readings */
  diodePart: string[];
  vsPart: string[]; // 'supply' or regulator part id
  node: (partId: string, pin: string) => { ok: boolean; node: N };
  netNode: (net: number | null) => N;
  hasSupply: boolean;
  supplyIndex: number; // index in vs, -1 if none
}

export function buildCircuit(layout: Layout, an: Analysis, rt: Map<string, PartRuntime>, supply: SupplyConfig): Built {
  const groundNet = an.netOfKey.get('sup:neg') ?? null;
  const posNet = an.netOfKey.get('sup:pos') ?? null;
  const hasSupply = groundNet !== null && posNet !== null;

  const nodeOfNet = new Map<number, number>();
  let count = 0;
  const netNode = (net: number | null): N => {
    if (net === null) return null;
    if (groundNet !== null && net === groundNet) return null;
    let n = nodeOfNet.get(net);
    if (n === undefined) { n = count++; nodeOfNet.set(net, n); }
    return n;
  };
  const node = (partId: string, pin: string) => {
    const net = an.pinNet.get(pinSocket(partId, pin));
    if (net === undefined || net === null) return { ok: false, node: null as N };
    return { ok: true, node: netNode(net) };
  };

  // every net gets a node, so isolated nets still have a (zero) voltage to read
  for (let n = 0; n < an.netCount; n++) netNode(n);

  const cond: Conductance[] = [];
  const vs: VSource[] = [];
  const diodes: DiodeEl[] = [];
  const diodePart: string[] = [];
  const vsPart: string[] = [];
  const R = (a: N, b: N, r: number) => cond.push({ a, b, g: 1 / Math.max(r, 1e-6) });

  let supplyIndex = -1;
  if (hasSupply) {
    const pos = netNode(posNet);
    const v = supply.tripped ? 0 : supply.voltage;
    if (supply.rint > 0) {
      const internal = count++;
      R(internal, pos, supply.rint);
      vs.push({ p: internal, q: null, v });
    } else {
      vs.push({ p: pos, q: null, v });
    }
    supplyIndex = vs.length - 1;
    vsPart.push('supply');
  }

  for (const part of Object.values(layout.parts)) {
    const st = rt.get(part.id) ?? freshRuntime();
    const pins = (names: string[]) => {
      const out = names.map((n) => node(part.id, n));
      return out.every((o) => o.ok) ? out.map((o) => o.node) : null;
    };
    const p = part.params;
    switch (part.type) {
      case 'resistor': {
        const n = pins(['a', 'b']);
        if (n && !st.burned) R(n[0], n[1], p.resistance as number);
        break;
      }
      case 'led': case 'diode': {
        const n = pins(['anode', 'cathode']);
        if (n && !st.burned) { diodes.push({ a: n[0], c: n[1], vf: p.forward_voltage as number, ron: DIODE_ON_R }); diodePart.push(part.id); }
        break;
      }
      case 'fuse': {
        const n = pins(['a', 'b']);
        if (n && !st.blown) R(n[0], n[1], p.resistance as number);
        break;
      }
      case 'switch': case 'button': {
        const n = pins(['a', 'b']);
        const closed = part.type === 'switch' ? p.closed : p.pressed;
        if (n && closed) R(n[0], n[1], SWITCH_ON_R);
        break;
      }
      case 'pot': {
        const n = pins(['a', 'w', 'b']);
        if (n) {
          const total = p.resistance as number;
          const w = Math.min(1, Math.max(0, p.wiper as number));
          R(n[0], n[1], Math.max(total * w, 1e-3));
          R(n[1], n[2], Math.max(total * (1 - w), 1e-3));
        }
        break;
      }
      case 'sensor': {
        const n = pins(['pos', 'neg']);
        if (n && !st.destroyed) R(n[0], n[1], p.input_resistance as number);
        break;
      }
      case 'regulator': {
        const n = pins(['vin', 'gnd', 'vout']);
        if (n) {
          R(n[0], n[1], p.input_resistance as number);
          if (st.regOn) { vs.push({ p: n[2], q: n[1], v: p.voltage as number }); vsPart.push(part.id); }
        }
        break;
      }
    }
  }
  return { nodeCount: count, cond, vs, diodes, diodePart, vsPart, node, netNode, hasSupply, supplyIndex };
}

export const partsOf = (layout: Layout): PlacedPart[] => Object.values(layout.parts);
