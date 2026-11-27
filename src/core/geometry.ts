/**
 * Breadboard geometry. Scene unit = 1 cm, one hole pitch = 2.54 mm.
 * Holes are addressed by integers (column, row) and never by float position:
 * positions are derived from the address, nets from the address.
 */
export const PITCH = 0.254;
export const COLS = 30;
export const ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const;
export const RAIL_LEN = 25;
export type RailId = 't+' | 't-' | 'b+' | 'b-';
export const RAILS: RailId[] = ['t+', 't-', 'b+', 'b-'];

export type HoleRef =
  | { kind: 'term'; col: number; row: number } // col 1..30, row 0..9 (a..j)
  | { kind: 'rail'; rail: RailId; idx: number }; // idx 1..25

export type SocketId = string; // 'bb:c12' | 'bb:t+7' | 'sup:pos' | 'sup:neg'

export const termId = (col: number, row: number): SocketId => `bb:${ROWS[row]}${col}`;
export const railId = (rail: RailId, idx: number): SocketId => `bb:${rail}${idx}`;
export const holeId = (h: HoleRef): SocketId =>
  h.kind === 'term' ? termId(h.col, h.row) : railId(h.rail, h.idx);

const TERM_RE = /^bb:([a-j])(\d{1,2})$/;
const RAIL_RE = /^bb:([tb][+-])(\d{1,2})$/;

export function parseHole(id: SocketId): HoleRef | null {
  let m = TERM_RE.exec(id);
  if (m) {
    const col = Number(m[2]);
    if (col < 1 || col > COLS) return null;
    return { kind: 'term', col, row: ROWS.indexOf(m[1] as (typeof ROWS)[number]) };
  }
  m = RAIL_RE.exec(id);
  if (m) {
    const idx = Number(m[2]);
    if (idx < 1 || idx > RAIL_LEN) return null;
    return { kind: 'rail', rail: m[1] as RailId, idx };
  }
  return null;
}

export const inTerminalGrid = (col: number, row: number) => col >= 1 && col <= COLS && row >= 0 && row <= 9;

/** Row z in pitch units: a..e above the centre channel, f..j below, 3 pitches between e and f. */
const ROW_Z = [-5.5, -4.5, -3.5, -2.5, -1.5, 1.5, 2.5, 3.5, 4.5, 5.5];
const RAIL_Z: Record<RailId, number> = { 't+': -8.5, 't-': -7.5, 'b-': 7.5, 'b+': 8.5 };

/** Hole position on the board plane, in pitch units. */
export function holePitchXZ(h: HoleRef): [number, number] {
  if (h.kind === 'term') return [h.col - 15.5, ROW_Z[h.row]];
  const i = h.idx - 1;
  return [i + Math.floor(i / 5) * 0.5 - 13, RAIL_Z[h.rail]];
}

/** Board top surface is y = 0. */
export const holeWorld = (h: HoleRef): [number, number, number] => {
  const [x, z] = holePitchXZ(h);
  return [x * PITCH, 0, z * PITCH];
};

/** Nearest terminal hole to a point on the board plane (cm). Returns null if far from any hole. */
export function nearestHole(xCm: number, zCm: number): HoleRef | null {
  const px = xCm / PITCH;
  const pz = zCm / PITCH;
  let best: HoleRef | null = null;
  let bestD = 0.62 * 0.62;
  const consider = (h: HoleRef) => {
    const [hx, hz] = holePitchXZ(h);
    const d = (hx - px) ** 2 + (hz - pz) ** 2;
    if (d < bestD) {
      bestD = d;
      best = h;
    }
  };
  const col = Math.round(px + 15.5);
  for (let c = col - 1; c <= col + 1; c++) {
    if (c < 1 || c > COLS) continue;
    for (let r = 0; r < 10; r++) consider({ kind: 'term', col: c, row: r });
  }
  for (const rail of RAILS) {
    const i = Math.round(px + 13) - 1;
    for (let k = i - 2; k <= i + 2; k++) if (k >= 0 && k < RAIL_LEN) consider({ kind: 'rail', rail, idx: k + 1 });
  }
  return best;
}

/** The bench supply sits behind the board, next to the top rails; its two posts are sockets too. */
export const SUPPLY_WORLD = {
  center: [0, 0, -7.4] as [number, number, number],
  pos: [-1.6, 1.55, -6.1] as [number, number, number],
  neg: [1.6, 1.55, -6.1] as [number, number, number],
};

export function socketWorld(id: SocketId): [number, number, number] | null {
  if (id === 'sup:pos') return SUPPLY_WORLD.pos;
  if (id === 'sup:neg') return SUPPLY_WORLD.neg;
  const h = parseHole(id);
  return h ? holeWorld(h) : null;
}

export const BOARD_HALF = { x: 17.0 * PITCH, z: 10.4 * PITCH };
