import { analyze, canPlace, type Layout, type Wire } from './connectivity';
import type { SocketId } from './geometry';
import { PART_DEFS, type PartType, type PlacedPart } from './parts';

export const WIRE_COLORS = ['#e53935', '#1e1e1e', '#1e88e5', '#43a047', '#fdd835', '#fb8c00', '#8e24aa'];

export function nextId(layout: Layout, prefix: string): string {
  let n = 1;
  while (layout.parts[`${prefix}${n}`]) n++;
  return `${prefix}${n}`;
}

export function nextWireId(layout: Layout): string {
  let n = 1;
  while (layout.wires[`W${n}`]) n++;
  return `W${n}`;
}

export function makePart(layout: Layout, type: PartType, col: number, row: number, rot: 0 | 1 | 2 | 3, params: Record<string, number | boolean> = {}): PlacedPart {
  const def = PART_DEFS[type];
  return { id: nextId(layout, def.prefix), type, col, row, rot, params: { ...def.defaults, ...params } };
}

export type Result<T> = { ok: true; layout: Layout; value: T } | { ok: false; reason: string };

export function addPart(layout: Layout, part: PlacedPart): Result<PlacedPart> {
  const check = canPlace(layout, part);
  if (!check.ok) return { ok: false, reason: check.reason ?? 'placement impossible' };
  return { ok: true, layout: { ...layout, parts: { ...layout.parts, [part.id]: part } }, value: part };
}

export function removePart(layout: Layout, id: string): Layout {
  const { [id]: _gone, ...rest } = layout.parts;
  return { ...layout, parts: rest };
}

export function setParams(layout: Layout, id: string, params: Record<string, number | boolean>): Layout {
  const part = layout.parts[id];
  if (!part) return layout;
  return { ...layout, parts: { ...layout.parts, [id]: { ...part, params: { ...part.params, ...params } } } };
}

export function movePart(layout: Layout, id: string, col: number, row: number, rot: 0 | 1 | 2 | 3): Result<PlacedPart> {
  const part = layout.parts[id];
  if (!part) return { ok: false, reason: 'pièce inconnue' };
  const moved = { ...part, col, row, rot };
  const { [id]: _removed, ...rest } = layout.parts;
  const check = canPlace({ ...layout, parts: rest }, moved);
  if (!check.ok) return { ok: false, reason: check.reason ?? 'placement impossible' };
  return { ok: true, layout: { ...layout, parts: { ...layout.parts, [id]: moved } }, value: moved };
}

export function addWire(layout: Layout, a: SocketId, b: SocketId, color?: string): Result<Wire> {
  if (a === b) return { ok: false, reason: 'les deux extrémités sont la même prise' };
  for (const w of Object.values(layout.wires)) {
    if ((w.a === a && w.b === b) || (w.a === b && w.b === a)) return { ok: false, reason: 'ce fil existe déjà' };
  }
  const occupied = analyze(layout).occupied;
  for (const end of [a, b]) {
    if (end.startsWith('bb:') && occupied.has(end)) return { ok: false, reason: `${end} est déjà utilisé par ${occupied.get(end)}` };
  }
  const id = nextWireId(layout);
  const wire: Wire = { id, a, b, color: color ?? WIRE_COLORS[Object.keys(layout.wires).length % WIRE_COLORS.length] };
  return { ok: true, layout: { ...layout, wires: { ...layout.wires, [id]: wire } }, value: wire };
}

export function removeWire(layout: Layout, id: string): Layout {
  const { [id]: _gone, ...rest } = layout.wires;
  return { ...layout, wires: rest };
}
