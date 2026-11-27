import { CardKind } from './cards';

/** Where each lead meets its model body, in card-local centimetres (x along the card, y up, z across). */
export interface ModelMeta { scale: number; y: number; attach: Record<string, [number, number, number]> }

export const PORT_Y = 0.22;

export const MODELS: Record<CardKind | 'wire' | 'bulb', ModelMeta> = {
  resistor: { scale: 3.4, y: 0.58, attach: { a: [-1.7, 0.58, 0], b: [1.7, 0.58, 0] } },
  wire: { scale: 1, y: 0.32, attach: { a: [-1.2, 0.32, 0], b: [1.2, 0.32, 0] } },
  led: { scale: 3, y: 0.1, attach: { anode: [-0.4, 0.2, 0], cathode: [0.4, 0.2, 0] } },
  diode: { scale: 3, y: 0.45, attach: { anode: [-1.05, 0.45, 0], cathode: [1.05, 0.45, 0] } },
  bulb: { scale: 3, y: 0.1, attach: { a: [-0.4, 0.2, 0], b: [0.4, 0.2, 0] } },
  fuse: { scale: 3, y: 0.62, attach: { a: [-1.8, 0.62, 0], b: [1.8, 0.62, 0] } },
  switch: { scale: 3, y: 0.45, attach: { a: [-1.43, 0.45, 0], b: [1.43, 0.45, 0] } },
  button: { scale: 3, y: 0.45, attach: { a: [-1.05, 0.45, 0], b: [1.05, 0.45, 0] } },
  pot: { scale: 3, y: 0.45, attach: { a: [-1.05, 0.45, 0], b: [1.05, 0.45, 0], w: [0, 0.45, -1.05] } },
  regulator: { scale: 3, y: 0.63, attach: { vin: [-1.05, 0.63, 0], vout: [1.05, 0.63, 0], gnd: [0, 0.63, 0.45] } },
  sensor: { scale: 3, y: 0.08, attach: { pos: [-0.8, 0.2, 0], neg: [0.8, 0.2, 0] } },
  supply: { scale: 1, y: 0, attach: { neg: [-1.4, 1.5, 0], pos: [1.4, 1.5, 0] } },
};

export const modelKey = (kind: CardKind, model?: 'wire' | 'bulb'): CardKind | 'wire' | 'bulb' => (model === 'wire' ? 'wire' : model === 'bulb' ? 'bulb' : kind);
