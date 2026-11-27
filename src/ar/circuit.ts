/**
 * Cards on the mat -> circuit. Two terminals closer than LINK_ON centimetres are joined
 * (they stay joined until LINK_OFF, so a card at the threshold does not flicker). The nets are a
 * union-find over terminals; the supply card provides the + and - of the circuit.
 */
import type { PlacedPart } from '../core/parts';
import { CARD_BY_MARKER, partIdOf, type CardSpec } from './cards';

export const LINK_ON = 3.0;   // cm (in 3D) between two terminals; touching cards, or a 90-degree corner of a pinwheel, is 0 to 2.3
export const LINK_OFF = 4.2;

/** A card as the camera sees it: marker -> camera rotation (row-major 3x3, OpenCV axes) and translation in cm. */
export interface CardPose {
  markerId: number; R: number[]; t: [number, number, number]; visible: boolean;
  /** time the pose was measured (ms), translation velocity (cm/s) and angular velocity (rad/s, camera axes) */
  at?: number; vT?: [number, number, number]; vW?: [number, number, number];
}
export interface TerminalPoint { key: string; cardId: number; partId: string; name: string; p: [number, number, number] }
export interface Link { id: string; a: string; b: string }

/** card-local point (x along the card, y out of the card, z down the card), in cm -> camera frame (OpenCV axes) */
export function cardPoint(c: Pick<CardPose, 'R' | 't'>, lx: number, ly: number, lz: number): [number, number, number] {
  // the marker frame is x right, y up the card, z out of the card: (lx, ly, lz) -> (lx, -lz, ly)
  const x = lx, y = -lz, z = ly;
  const R = c.R;
  return [R[0] * x + R[1] * y + R[2] * z + c.t[0], R[3] * x + R[4] * y + R[5] * z + c.t[1], R[6] * x + R[7] * y + R[8] * z + c.t[2]];
}

/** A card lying flat on a table seen from above: table (x, z) in cm and its rotation. Used by the table page and tests. */
export function flatCard(markerId: number, x: number, z: number, angle: number, height = 50): CardPose {
  const c = Math.cos(angle), s = Math.sin(angle);
  // marker x axis = (cos, sin, 0), marker up = (sin, -cos, 0), marker z (toward the viewer) = (0, 0, -1)
  return { markerId, R: [c, s, 0, s, -c, 0, 0, 0, -1], t: [x, z, height], visible: true };
}

export function terminalPoints(cards: CardPose[]): TerminalPoint[] {
  const out: TerminalPoint[] = [];
  for (const c of cards) {
    const spec = CARD_BY_MARKER.get(c.markerId);
    if (!spec) continue;
    const partId = partIdOf(spec);
    for (const t of spec.terminals) out.push({ key: `pin:${partId}:${t.name}`, cardId: c.markerId, partId, name: t.name, p: cardPoint(c, t.x, 0, t.z) });
  }
  return out;
}

/**
 * Terminals closer than LINK_ON join (and stay joined until LINK_OFF, or LINK_OFF x 1.4 for a link in its grace period).
 * One rule keeps a sliding card from shorting itself: a terminal links to at most ONE terminal of any other card, the
 * nearest. Without it, both ends of a card briefly "touch" the same terminal while it slides past, and the part shorts.
 */
export function computeLinks(points: TerminalPoint[], previous: ReadonlySet<string> = new Set(), held: ReadonlySet<string> = new Set()): Link[] {
  interface Cand { id: string; a: TerminalPoint; b: TerminalPoint; d: number; kept: boolean }
  const cands: Cand[] = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i], b = points[j];
      if (a.cardId === b.cardId) continue;
      const id = a.key < b.key ? `${a.key}|${b.key}` : `${b.key}|${a.key}`;
      const d = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]);
      const kept = previous.has(id) || held.has(id);
      if (d <= LINK_ON || (previous.has(id) && d <= LINK_OFF) || (held.has(id) && d <= LINK_OFF * 1.4)) cands.push({ id, a, b, d, kept });
    }
  }
  // best candidate per (terminal, other card); an already-linked pair wins a near tie so a link does not flip between ends
  const best = new Map<string, Cand>();
  const score = (c: Cand) => c.d - (c.kept ? 0.6 : 0);
  for (const c of cands) {
    for (const [mine, other] of [[c.a, c.b], [c.b, c.a]] as const) {
      const k = `${mine.key}>${other.cardId}`;
      const cur = best.get(k);
      if (!cur || score(c) < score(cur)) best.set(k, c);
    }
  }
  // a terminal joins at most its nearest partner (plus any within 1.2 cm of it): a card sliding between two parts must not bridge them
  const survivors = cands.filter((c) => best.get(`${c.a.key}>${c.b.cardId}`) === c && best.get(`${c.b.key}>${c.a.cardId}`) === c);
  const nearest = new Map<string, number>();
  for (const c of survivors) for (const k of [c.a.key, c.b.key]) nearest.set(k, Math.min(nearest.get(k) ?? Infinity, score(c)));
  const links: Link[] = [];
  for (const c of survivors) {
    if (score(c) > nearest.get(c.a.key)! + 1.2 || score(c) > nearest.get(c.b.key)! + 1.2) continue;
    links.push({ id: c.id, a: c.a.key < c.b.key ? c.a.key : c.b.key, b: c.a.key < c.b.key ? c.b.key : c.a.key });
  }
  return links.sort((x, y) => (x.id < y.id ? -1 : 1));
}

export interface CircuitSpec {
  version: number;
  parts: PlacedPart[];
  pinNet: [string, number | null][];
  supplyPos: number | null;
  supplyNeg: number | null;
  /** the supply card's voltage (12 V, 9 V, 5 V) */
  supplyV?: number;
  netCount: number;
}

class UF {
  p = new Map<string, string>();
  find(x: string): string {
    let r = x;
    while (true) { const q = this.p.get(r); if (q === undefined) { this.p.set(r, r); break; } if (q === r) break; r = q; }
    let c = x;
    while (c !== r) { const n = this.p.get(c)!; this.p.set(c, r); c = n; }
    return r;
  }
  union(a: string, b: string) { const ra = this.find(a), rb = this.find(b); if (ra !== rb) this.p.set(rb, ra); }
}

export function buildCircuit(cards: Pick<CardPose, 'markerId'>[], links: Link[], version = 0): CircuitSpec {
  const specs: CardSpec[] = [];
  for (const c of cards) { const s = CARD_BY_MARKER.get(c.markerId); if (s) specs.push(s); }
  const supply = specs.filter((s) => s.kind === 'supply').sort((a, b) => a.markerId - b.markerId)[0] ?? null;
  const present = specs.filter((s) => s.kind !== 'supply' || s === supply);
  const uf = new UF();
  const keys: string[] = [];
  for (const s of present) for (const t of s.terminals) { const k = `pin:${partIdOf(s)}:${t.name}`; keys.push(k); uf.find(k); }
  const known = new Set(keys);
  for (const l of links) if (known.has(l.a) && known.has(l.b)) uf.union(l.a, l.b);
  const order = [...keys].sort();
  const idx = new Map<string, number>();
  const netOf = new Map<string, number>();
  for (const k of order) { const r = uf.find(k); if (!idx.has(r)) idx.set(r, idx.size); netOf.set(k, idx.get(r)!); }
  const parts: PlacedPart[] = present
    .filter((s) => s.kind !== 'supply')
    .map((s) => ({ id: partIdOf(s), type: s.kind as PlacedPart['type'], col: 0, row: 0, rot: 0 as const, params: { ...s.params } }));
  return {
    version,
    parts,
    pinNet: order.map((k) => [k, netOf.get(k) ?? null]),
    supplyPos: supply ? netOf.get('pin:BAT:pos') ?? null : null,
    supplyNeg: supply ? netOf.get('pin:BAT:neg') ?? null : null,
    supplyV: supply ? (supply.params.voltage as number) : undefined,
    netCount: idx.size,
  };
}

/** Everything that changes the electrical circuit, as one comparable string. */
export function circuitSignature(spec: CircuitSpec): string {
  return JSON.stringify([spec.parts.map((p) => [p.id, p.type, p.params]), spec.pinNet, spec.supplyPos, spec.supplyNeg, spec.supplyV]);
}
