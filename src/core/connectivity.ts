/**
 * Connectivity graph: sockets + union-find. Nets come from integer addresses only.
 * Breadboard strips are pre-fused: every hole maps to a strip key, and a strip key
 * is a node of the graph. Part pins and wire ends attach to strip keys.
 */
import { holeId, parseHole, RAILS, RAIL_LEN, COLS, ROWS, termId, railId, type SocketId } from './geometry';
import { pinHoles, pinSocket, type PlacedPart } from './parts';

export interface Wire {
  id: string;
  a: SocketId;
  b: SocketId;
  color: string;
}

export interface Layout {
  parts: Record<string, PlacedPart>;
  wires: Record<string, Wire>;
}

export const emptyLayout = (): Layout => ({ parts: {}, wires: {} });

/** The strip a socket belongs to: 'bb:3:L', 'bb:3:R', 'bb:rail:t+', 'sup:pos', 'sup:neg'. */
export function stripKey(socket: SocketId): string | null {
  if (socket === 'sup:pos' || socket === 'sup:neg') return socket;
  const h = parseHole(socket);
  if (!h) return null;
  if (h.kind === 'rail') return `bb:rail:${h.rail}`;
  return `bb:${h.col}:${h.row < 5 ? 'L' : 'R'}`;
}

/** All hole sockets of a strip (for the Tinkercad-style hover highlight). */
export function holesOfStrip(key: string): SocketId[] {
  if (key.startsWith('bb:rail:')) {
    const rail = key.slice('bb:rail:'.length) as (typeof RAILS)[number];
    return Array.from({ length: RAIL_LEN }, (_, i) => railId(rail, i + 1));
  }
  const m = /^bb:(\d+):([LR])$/.exec(key);
  if (!m) return [];
  const col = Number(m[1]);
  const rows = m[2] === 'L' ? [0, 1, 2, 3, 4] : [5, 6, 7, 8, 9];
  return rows.map((r) => termId(col, r));
}

export function allStripKeys(): string[] {
  const keys: string[] = ['sup:pos', 'sup:neg'];
  for (const r of RAILS) keys.push(`bb:rail:${r}`);
  for (let c = 1; c <= COLS; c++) keys.push(`bb:${c}:L`, `bb:${c}:R`);
  return keys;
}

class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    let root = x;
    for (;;) {
      const p = this.parent.get(root);
      if (p === undefined) { this.parent.set(root, root); break; }
      if (p === root) break;
      root = p;
    }
    let cur = x;
    while (cur !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }
  union(a: string, b: string) {
    const ra = this.find(a), rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }
  keys() { return [...this.parent.keys()]; }
}

export type IssueKind = 'hole_conflict' | 'off_board' | 'wire_same_strip' | 'wire_bad_socket' | 'supply_shorted';
export interface Issue {
  kind: IssueKind;
  severity: 'error' | 'warning' | 'info';
  message: string;
  sockets: SocketId[];
  partId?: string;
  wireId?: string;
}

export interface Analysis {
  /** net index for every key touched by the layout (strips, supply, pin nodes) */
  netOfKey: Map<string, number>;
  netCount: number;
  /** pin socket -> net index (null when the part is not fully on the board) */
  pinNet: Map<SocketId, number | null>;
  /** hole socket -> occupant description */
  occupied: Map<SocketId, string>;
  issues: Issue[];
  netOf(socket: SocketId): number | null;
}

export function analyze(layout: Layout): Analysis {
  const uf = new UnionFind();
  const occupied = new Map<SocketId, string>();
  const issues: Issue[] = [];
  const pinNode = new Map<SocketId, string | null>();

  const occupy = (hole: SocketId, who: string, partId?: string, wireId?: string) => {
    const prev = occupied.get(hole);
    if (prev && prev !== who) {
      issues.push({ kind: 'hole_conflict', severity: 'error', message: `${hole} est utilisé par ${prev} et ${who}`, sockets: [hole], partId, wireId });
    }
    if (!prev) occupied.set(hole, who);
  };

  for (const part of Object.values(layout.parts)) {
    const holes = pinHoles(part);
    const onBoard = holes.every((h) => h.hole !== null);
    if (!onBoard) {
      issues.push({ kind: 'off_board', severity: 'error', message: `${part.id} dépasse de la plaque`, sockets: [], partId: part.id });
    }
    for (const ph of holes) {
      const ps = pinSocket(part.id, ph.pin);
      if (!onBoard || !ph.hole) { pinNode.set(ps, null); continue; }
      const hole = holeId(ph.hole);
      occupy(hole, `${part.id}.${ph.pin}`, part.id);
      const key = stripKey(hole)!;
      uf.union(ps, key);
      pinNode.set(ps, ps);
    }
  }

  for (const wire of Object.values(layout.wires)) {
    const ka = stripKey(wire.a), kb = stripKey(wire.b);
    if (!ka || !kb) {
      issues.push({ kind: 'wire_bad_socket', severity: 'error', message: `${wire.id} : prise inconnue`, sockets: [wire.a, wire.b], wireId: wire.id });
      continue;
    }
    for (const end of [wire.a, wire.b]) if (end.startsWith('bb:')) occupy(end, wire.id, undefined, wire.id);
    if (ka === kb) {
      issues.push({ kind: 'wire_same_strip', severity: 'warning', message: `${wire.id} relie deux trous déjà connectés`, sockets: [wire.a, wire.b], wireId: wire.id });
    }
    uf.union(ka, kb);
  }

  // number the nets deterministically (by sorted root of sorted keys)
  const keys = uf.keys().sort();
  const rootIndex = new Map<string, number>();
  const netOfKey = new Map<string, number>();
  for (const k of keys) {
    const r = uf.find(k);
    if (!rootIndex.has(r)) rootIndex.set(r, rootIndex.size);
    netOfKey.set(k, rootIndex.get(r)!);
  }
  const pinNet = new Map<SocketId, number | null>();
  for (const [ps, node] of pinNode) pinNet.set(ps, node ? netOfKey.get(node)! : null);

  if (netOfKey.has('sup:pos') && netOfKey.get('sup:pos') === netOfKey.get('sup:neg')) {
    issues.push({ kind: 'supply_shorted', severity: 'error', message: 'Court-circuit : les deux bornes de l’alimentation sont reliées', sockets: ['sup:pos', 'sup:neg'] });
  }

  return {
    netOfKey,
    netCount: rootIndex.size,
    pinNet,
    occupied,
    issues,
    netOf(socket: SocketId) {
      const k = socket.startsWith('pin:') ? socket : stripKey(socket);
      if (!k) return null;
      const n = netOfKey.get(k);
      return n === undefined ? null : n;
    },
  };
}

/** Every hole socket joined to this socket's strip through wires/pins (hover highlight). */
export function holesInSameNet(layout: Layout, a: Analysis, socket: SocketId): SocketId[] {
  const key = stripKey(socket);
  if (!key) return [];
  const net = a.netOfKey.get(key);
  if (net === undefined) return holesOfStrip(key);
  const out: SocketId[] = [];
  for (const k of allStripKeys()) {
    if (k.startsWith('sup:')) continue;
    if (a.netOfKey.get(k) === net) out.push(...holesOfStrip(k));
  }
  return out;
}

/** Can this placed part go here? Used for the snap preview before committing. */
export function canPlace(layout: Layout, part: PlacedPart): { ok: boolean; reason?: string } {
  const holes = pinHoles(part);
  if (holes.some((h) => h.hole === null)) return { ok: false, reason: 'dépasse de la plaque' };
  const occ = analyze({ parts: { ...layout.parts }, wires: layout.wires }).occupied;
  for (const ph of holes) {
    const who = occ.get(holeId(ph.hole!));
    if (who && !who.startsWith(`${part.id}.`)) return { ok: false, reason: `trou déjà occupé par ${who}` };
  }
  return { ok: true };
}

export { ROWS };
