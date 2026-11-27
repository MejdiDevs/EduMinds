/**
 * Current along wires and leads. MNA gives part currents; wires are ideal conductors,
 * so their currents come from a spanning tree of each net: the current on a tree edge is
 * the sum of what every part injects in the subtree behind it. Loops of wires carry 0 on
 * their non-tree edges, which is the usual convention for ideal wires.
 */
import { holeId, parseHole, type SocketId } from './geometry';
import { stripKey, type Analysis, type Layout } from './connectivity';
import { pinHoles, pinSocket } from './parts';

export interface FlowResult {
  /** wire id -> current from wire.a to wire.b (A) */
  wire: Record<string, number>;
  /** pin socket -> current from the part pin into the board (A, positive = leaves the part) */
  lead: Record<string, number>;
  /** strip key -> net injection residual, for tests (should be ~0) */
  residual: Record<string, number>;
}

export interface FlowEdge { id: string; a: string; b: string }

/**
 * Current on ideal conductors: for every connected group, take a spanning tree; the current on a
 * tree edge is the sum of the injections behind it. `edge[id]` is the current from a to b.
 */
export function treeFlow(inject: Map<string, number>, edges: FlowEdge[]): { edge: Record<string, number>; residual: Record<string, number> } {
  const adj = new Map<string, { to: string; edge: string; dir: 1 | -1 }[]>();
  const link = (a: string, b: string, edge: string) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push({ to: b, edge, dir: 1 });
    adj.get(b)!.push({ to: a, edge, dir: -1 });
  };
  for (const e of edges) if (e.a !== e.b) link(e.a, e.b, e.id);
  const out: Record<string, number> = {};
  for (const e of edges) out[e.id] = 0;
  const seen = new Set<string>();
  const residual: Record<string, number> = {};
  for (const root of adj.keys()) {
    if (seen.has(root)) continue;
    const order: string[] = [root];
    const parent = new Map<string, { from: string; edge: string; dir: 1 | -1 } | null>([[root, null]]);
    seen.add(root);
    for (let i = 0; i < order.length; i++) {
      for (const e of adj.get(order[i])!) {
        if (seen.has(e.to)) continue;
        seen.add(e.to);
        parent.set(e.to, { from: order[i], edge: e.edge, dir: e.dir });
        order.push(e.to);
      }
    }
    const sub = new Map<string, number>();
    for (const k of order) sub.set(k, inject.get(k) ?? 0);
    for (let i = order.length - 1; i > 0; i--) {
      const k = order[i];
      const par = parent.get(k)!;
      const childToParent = sub.get(k)!;
      // dir 1: parent -> child is a -> b, so a -> b is the opposite of child -> parent
      out[par.edge] = par.dir === 1 ? -childToParent : childToParent;
      sub.set(par.from, sub.get(par.from)! + childToParent);
    }
    residual[root] = sub.get(root)!;
  }
  return { edge: out, residual };
}

export function computeFlow(layout: Layout, an: Analysis, pinCurrent: Record<string, number>, supplyI: number): FlowResult {
  // injection (A into the strip) at each strip key
  const inject = new Map<string, number>();
  const add = (k: string, v: number) => inject.set(k, (inject.get(k) ?? 0) + v);
  const lead: Record<string, number> = {};
  for (const part of Object.values(layout.parts)) {
    for (const ph of pinHoles(part)) {
      if (!ph.hole) continue;
      const ps = pinSocket(part.id, ph.pin);
      const into = pinCurrent[ps] ?? 0; // into the part
      lead[ps] = into;                  // lead current flows board -> part when positive
      add(stripKey(holeId(ph.hole))!, -into);
    }
  }
  add('sup:pos', supplyI);
  add('sup:neg', -supplyI);

  const wires = Object.values(layout.wires);
  const edges: FlowEdge[] = [];
  for (const w of wires) {
    const a = stripKey(w.a), b = stripKey(w.b);
    if (a && b && a !== b) edges.push({ id: w.id, a, b });
  }
  const { edge, residual } = treeFlow(inject, edges);
  const wireI: Record<string, number> = {};
  for (const w of wires) wireI[w.id] = edge[w.id] ?? 0;
  return { wire: wireI, lead, residual };
}

export { parseHole };
export type { SocketId };
