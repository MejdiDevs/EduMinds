import { z } from 'zod';
import { inTerminalGrid, termId, type HoleRef, type SocketId } from './geometry';

export type PartType = 'resistor' | 'led' | 'diode' | 'fuse' | 'switch' | 'button' | 'pot' | 'regulator' | 'sensor';

export interface PinDef {
  name: string;
  dc: number; // column offset before rotation
  dr: number; // row-index offset before rotation
}

export interface PartDef {
  type: PartType;
  label: string;
  prefix: string;
  pins: PinDef[];
  params: z.ZodType<Record<string, number | boolean>>;
  defaults: Record<string, number | boolean>;
  /** Parts whose lead span can be changed by the user. */
  spanParam?: { min: number; max: number };
}

const span = (def: number, min: number, max: number) => z.number().int().min(min).max(max).default(def);

export const PART_DEFS: Record<PartType, PartDef> = {
  resistor: {
    type: 'resistor', label: 'Résistance', prefix: 'R',
    pins: [{ name: 'a', dc: 0, dr: 0 }, { name: 'b', dc: 4, dr: 0 }],
    params: z.object({ resistance: z.number().positive().default(1000), power_rating_w: z.number().positive().default(0.25), span: span(4, 2, 9) }),
    defaults: { resistance: 1000, power_rating_w: 0.25, span: 4 },
    spanParam: { min: 2, max: 9 },
  },
  led: {
    type: 'led', label: 'LED rouge', prefix: 'LED',
    pins: [{ name: 'anode', dc: 0, dr: 0 }, { name: 'cathode', dc: 1, dr: 0 }],
    params: z.object({ forward_voltage: z.number().default(2.0), max_current: z.number().default(0.03) }),
    defaults: { forward_voltage: 2.0, max_current: 0.03 },
  },
  diode: {
    type: 'diode', label: 'Diode 1N4007', prefix: 'D',
    pins: [{ name: 'anode', dc: 0, dr: 0 }, { name: 'cathode', dc: 1, dr: 0 }],
    params: z.object({ forward_voltage: z.number().default(0.7), max_current: z.number().default(1.0) }),
    defaults: { forward_voltage: 0.7, max_current: 1.0 },
  },
  fuse: {
    type: 'fuse', label: 'Fusible 500 mA', prefix: 'F',
    pins: [{ name: 'a', dc: 0, dr: 0 }, { name: 'b', dc: 4, dr: 0 }],
    params: z.object({ resistance: z.number().default(0.1), current_rating_a: z.number().default(0.5), span: span(4, 3, 9) }),
    defaults: { resistance: 0.1, current_rating_a: 0.5, span: 4 },
    spanParam: { min: 3, max: 9 },
  },
  switch: {
    type: 'switch', label: 'Interrupteur', prefix: 'SW',
    pins: [{ name: 'a', dc: 0, dr: 0 }, { name: 'b', dc: 3, dr: 0 }],
    params: z.object({ closed: z.boolean().default(false) }),
    defaults: { closed: false },
  },
  button: {
    type: 'button', label: 'Bouton poussoir', prefix: 'BTN',
    pins: [{ name: 'a', dc: 0, dr: 0 }, { name: 'b', dc: 3, dr: 0 }],
    params: z.object({ pressed: z.boolean().default(false) }),
    defaults: { pressed: false },
  },
  pot: {
    type: 'pot', label: 'Potentiomètre 10 kΩ', prefix: 'POT',
    pins: [{ name: 'a', dc: 0, dr: 0 }, { name: 'w', dc: 1, dr: 0 }, { name: 'b', dc: 2, dr: 0 }],
    params: z.object({ resistance: z.number().default(10000), wiper: z.number().min(0).max(1).default(0.5) }),
    defaults: { resistance: 10000, wiper: 0.5 },
  },
  regulator: {
    type: 'regulator', label: 'Régulateur 3,3 V', prefix: 'REG',
    pins: [{ name: 'vin', dc: 0, dr: 0 }, { name: 'gnd', dc: 1, dr: 0 }, { name: 'vout', dc: 2, dr: 0 }],
    params: z.object({ voltage: z.number().default(3.3), dropout_v: z.number().default(1.0), input_resistance: z.number().default(10000), max_output_current: z.number().default(0.5) }),
    defaults: { voltage: 3.3, dropout_v: 1.0, input_resistance: 10000, max_output_current: 0.5 },
  },
  sensor: {
    type: 'sensor', label: 'Capteur 3,3 V', prefix: 'SENSOR',
    pins: [{ name: 'pos', dc: 0, dr: 0 }, { name: 'neg', dc: 1, dr: 0 }],
    params: z.object({ max_voltage: z.number().default(3.3), min_voltage: z.number().default(2.0), input_resistance: z.number().default(100000) }),
    defaults: { max_voltage: 3.3, min_voltage: 2.0, input_resistance: 100000 },
  },
};

export const PART_TYPES = Object.keys(PART_DEFS) as PartType[];

export interface PlacedPart {
  id: string;
  type: PartType;
  col: number;
  row: number; // anchor = pin 0
  rot: 0 | 1 | 2 | 3; // quarter turns in the (col, row-index) plane
  params: Record<string, number | boolean>;
}

/** Pin offset after rotation (integer, in index space). Span params stretch the last pin along its axis. */
export function pinOffsets(part: Pick<PlacedPart, 'type' | 'rot' | 'params'>): { name: string; dc: number; dr: number }[] {
  const def = PART_DEFS[part.type];
  const s = typeof part.params.span === 'number' ? part.params.span : null;
  return def.pins.map((p, i) => {
    let dc = p.dc;
    if (s !== null && i === def.pins.length - 1) dc = s;
    const dr = p.dr;
    switch (part.rot) {
      case 0: return { name: p.name, dc, dr };
      case 1: return { name: p.name, dc: -dr, dr: dc };
      case 2: return { name: p.name, dc: -dc, dr: -dr };
      default: return { name: p.name, dc: dr, dr: -dc };
    }
  });
}

export interface PinHole {
  pin: string;
  col: number;
  row: number;
  hole: HoleRef | null; // null when off the grid
}

export function pinHoles(part: Pick<PlacedPart, 'type' | 'rot' | 'params' | 'col' | 'row'>): PinHole[] {
  return pinOffsets(part).map((o) => {
    const col = part.col + o.dc;
    const row = part.row + o.dr;
    return { pin: o.name, col, row, hole: inTerminalGrid(col, row) ? { kind: 'term', col, row } : null };
  });
}

export const pinSocket = (partId: string, pin: string): SocketId => `pin:${partId}:${pin}`;
export const holeSocket = (col: number, row: number): SocketId => termId(col, row);

export function validateParams(type: PartType, params: Record<string, unknown>) {
  return PART_DEFS[type].params.safeParse(params);
}

/** Standard E12 values, for the resistor picker. */
export const E12_OHMS = [10, 100, 220, 330, 470, 1000, 2200, 4700, 10000, 47000, 100000];
