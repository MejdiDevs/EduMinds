/**
 * The physical cards. Marker ids, refs and values are the EduMinds token sheet
 * (shared/components.csv in eduminds-integration), so the sheet that is already printed works.
 * Each card is a 4.5 cm square; terminals sit at the middle of its edges.
 */
import type { PartType } from '../core/parts';

export const CARD_CM = 4.5;
export const CARD_HALF = CARD_CM / 2;
/** The black square of the printed marker is 80 % of the card; the rest is its white margin. */
export const MARKER_FRACTION = 0.8;
export const MARKER_CM = CARD_CM * MARKER_FRACTION;

export interface Terminal { name: string; x: number; z: number } // card-local cm; x along the marker's top edge, z towards its bottom edge
export type CardKind = PartType | 'supply';

export interface CardSpec {
  markerId: number;
  ref: string;
  label: string;
  kind: CardKind;
  params: Record<string, number | boolean>;
  terminals: Terminal[];
  /** what the card is for, one short French sentence (printed on the card folder) */
  purpose: string;
  /** which labs (TP) use it */
  labs: number[];
  /** how the card is drawn when it is not an ordinary part */
  model?: 'wire' | 'bulb';
  /** colour of the part's body when it is not the default (LED colours) */
  tint?: string;
  /** terminals that have a polarity, drawn with +/- marks */
  polarity?: Record<string, '+' | '-'>;
}

const L = { x: -CARD_HALF, z: 0 }, R = { x: CARD_HALF, z: 0 }, T = { x: 0, z: -CARD_HALF }, B = { x: 0, z: CARD_HALF };
const two = (a: string, b: string): Terminal[] => [{ name: a, ...L }, { name: b, ...R }];

const resistor = (markerId: number, ref: string, label: string, resistance: number): RawCard => ({
  markerId, ref, label, kind: 'resistor', params: { resistance, power_rating_w: 0.25, span: 4 }, terminals: two('a', 'b'),
});

type RawCard = Omit<CardSpec, 'purpose' | 'labs'>;

const RAW: RawCard[] = [
  { markerId: 2, ref: 'CMP060', label: 'Alimentation 9 V', kind: 'supply', params: { voltage: 9 }, terminals: two('neg', 'pos'), polarity: { neg: '-', pos: '+' } },
  { markerId: 3, ref: 'CMP061', label: 'Alimentation 5 V', kind: 'supply', params: { voltage: 5 }, terminals: two('neg', 'pos'), polarity: { neg: '-', pos: '+' } },
  { markerId: 5, ref: 'CMP019', label: 'LED verte', kind: 'led', tint: '#2fd16b', params: { forward_voltage: 2.1, max_current: 0.03 }, terminals: two('anode', 'cathode'), polarity: { anode: '+', cathode: '-' } },
  { markerId: 6, ref: 'CMP020', label: 'LED jaune', kind: 'led', tint: '#ffd23a', params: { forward_voltage: 2.1, max_current: 0.03 }, terminals: two('anode', 'cathode'), polarity: { anode: '+', cathode: '-' } },
  { markerId: 9, ref: 'CMP021', label: 'LED bleue', kind: 'led', tint: '#4aa8ff', params: { forward_voltage: 3.0, max_current: 0.03 }, terminals: two('anode', 'cathode'), polarity: { anode: '+', cathode: '-' } },
  { markerId: 10, ref: 'CMP022', label: 'Diode 1N4007', kind: 'diode', params: { forward_voltage: 0.7, max_current: 1.0 }, terminals: two('anode', 'cathode'), polarity: { anode: '+', cathode: '-' } },
  { markerId: 11, ref: 'CMP023', label: 'Ampoule 12 V', kind: 'resistor', model: 'bulb', params: { resistance: 288, power_rating_w: 0.6, span: 4 }, terminals: two('a', 'b') },
  resistor(32, 'CMP002', 'Résistance 100 Ω', 100),
  resistor(33, 'CMP004', 'Résistance 470 Ω', 470),
  resistor(34, 'CMP006', 'Résistance 2,2 kΩ', 2200),
  resistor(35, 'CMP008', 'Résistance 4,7 kΩ', 4700),
  resistor(36, 'CMP009', 'Résistance 100 kΩ', 100000),
  { markerId: 37, ref: 'CMP069', label: 'Fusible 200 mA', kind: 'fuse', params: { resistance: 0.1, current_rating_a: 0.2, span: 4 }, terminals: two('a', 'b') },
  { markerId: 38, ref: 'CMP070', label: 'Fusible 1 A', kind: 'fuse', params: { resistance: 0.1, current_rating_a: 1, span: 4 }, terminals: two('a', 'b') },
  { markerId: 1, ref: 'CMP059', label: 'Alimentation 12 V', kind: 'supply', params: { voltage: 12 }, terminals: two('neg', 'pos'), polarity: { neg: '-', pos: '+' } },
  { markerId: 4, ref: 'CMP018', label: 'LED rouge', kind: 'led', params: { forward_voltage: 2.0, max_current: 0.03 }, terminals: two('anode', 'cathode'), polarity: { anode: '+', cathode: '-' } },
  { markerId: 7, ref: 'CMP039', label: 'Interrupteur (ouvert)', kind: 'switch', params: { closed: false }, terminals: two('a', 'b') },
  { markerId: 8, ref: 'CMP039', label: 'Interrupteur (fermé)', kind: 'switch', params: { closed: true }, terminals: two('a', 'b') },
  resistor(22, 'CMP003', 'Résistance 220 Ω', 220),
  resistor(23, 'CMP005', 'Résistance 1 kΩ', 1000),
  resistor(30, 'CMP001', 'Résistance 10 Ω', 10),
  resistor(31, 'CMP007', 'Résistance 10 kΩ', 10000),
  { markerId: 25, ref: 'CMP065', label: 'Régulateur 3,3 V', kind: 'regulator', params: { voltage: 3.3, dropout_v: 1.0, input_resistance: 10000, max_output_current: 0.5 }, terminals: [{ name: 'vin', ...L }, { name: 'vout', ...R }, { name: 'gnd', ...B }] },
  { markerId: 26, ref: 'CMP011', label: 'Potentiomètre', kind: 'pot', params: { resistance: 10000, wiper: 0.5 }, terminals: [{ name: 'a', ...L }, { name: 'b', ...R }, { name: 'w', ...T }] },
  { markerId: 24, ref: 'CMP083', label: 'Capteur 3,3 V', kind: 'sensor', params: { max_voltage: 3.3, min_voltage: 2.0, input_resistance: 100000 }, terminals: two('pos', 'neg'), polarity: { pos: '+', neg: '-' } },
  { markerId: 27, ref: 'CMP037', label: 'Bouton (relâché)', kind: 'button', params: { pressed: false }, terminals: two('a', 'b') },
  { markerId: 28, ref: 'CMP037', label: 'Bouton (appuyé)', kind: 'button', params: { pressed: true }, terminals: two('a', 'b') },
  ...[40, 41, 42].map((id): RawCard => ({ markerId: id, ref: 'WIRE', label: 'Fil (cavalier)', kind: 'resistor', model: 'wire', params: { resistance: 0.001, power_rating_w: 10, span: 4 }, terminals: two('a', 'b') })),
  { markerId: 29, ref: 'CMP068', label: 'Fusible 500 mA', kind: 'fuse', params: { resistance: 0.1, current_rating_a: 0.5, span: 4 }, terminals: two('a', 'b') },
];

/** What each card is for: one short line, printed under the code in the `cards/` folder. Edit it here, the folder follows. */
const INFO: Record<number, { purpose: string; labs: number[] }> = {
  2: { purpose: 'Source 9 V : + à droite, − à gauche.', labs: [5] },
  3: { purpose: 'Source 5 V : + à droite, − à gauche.', labs: [5] },
  5: { purpose: 'LED verte : s’allume dès 2,1 V.', labs: [4] },
  6: { purpose: 'LED jaune : s’allume dès 2,1 V.', labs: [4] },
  9: { purpose: 'LED bleue : exige plus de 3 V pour s’allumer.', labs: [4] },
  10: { purpose: 'Diode : le courant ne passe que dans un sens.', labs: [7] },
  11: { purpose: 'Ampoule 12 V : brille d’autant plus qu’elle reçoit de courant.', labs: [6] },
  32: { purpose: 'Faible résistance : courant plutôt fort.', labs: [5] },
  33: { purpose: 'Bonne valeur pour une LED sur 9 V.', labs: [5] },
  34: { purpose: 'Résistance moyenne : courant faible.', labs: [] },
  35: { purpose: 'Résistance moyenne : courant faible.', labs: [] },
  36: { purpose: 'Très forte résistance : presque rien ne passe.', labs: [] },
  37: { purpose: 'Fond au-dessus de 200 mA et coupe le circuit.', labs: [6] },
  38: { purpose: 'Fond au-dessus de 1 A : protège les gros circuits.', labs: [] },
  1: { purpose: 'Source 12 V : + à droite, − à gauche.', labs: [1, 2, 3] },
  4: { purpose: 'S’allume si le courant passe dans le bon sens.', labs: [1] },
  7: { purpose: 'Interrupteur ouvert : le courant ne passe pas.', labs: [1] },
  8: { purpose: 'Interrupteur fermé : le courant passe.', labs: [1] },
  22: { purpose: 'Limite le courant. Trop faible : la LED grille.', labs: [1] },
  23: { purpose: 'Limite le courant : la LED s’allume sans risque.', labs: [1] },
  30: { purpose: 'Très faible résistance : fort courant.', labs: [1] },
  31: { purpose: 'Forte résistance : très peu de courant.', labs: [1] },
  25: { purpose: 'Transforme 12 V en 3,3 V.', labs: [2] },
  26: { purpose: 'Résistance réglable, curseur en haut.', labs: [2] },
  24: { purpose: 'Capteur 3,3 V : ne pas dépasser 3,3 V.', labs: [2] },
  27: { purpose: 'Bouton relâché : circuit ouvert.', labs: [3] },
  28: { purpose: 'Bouton appuyé : circuit fermé.', labs: [3] },
  29: { purpose: 'Fond au-dessus de 500 mA et coupe le circuit.', labs: [3] },
  40: { purpose: 'Fil : relie deux cartes ou ferme une boucle.', labs: [1, 2, 3] },
  41: { purpose: 'Fil : relie deux cartes ou ferme une boucle.', labs: [1, 2, 3] },
  42: { purpose: 'Fil : relie deux cartes ou ferme une boucle.', labs: [1, 2, 3] },
};

export const CARDS: CardSpec[] = RAW.map((c) => {
  const i = INFO[c.markerId];
  if (!i) throw new Error(`card ${c.markerId} has no purpose in INFO`);
  return { ...c, ...i };
});

export const CARD_BY_MARKER = new Map(CARDS.map((c) => [c.markerId, c]));

const PREFIX: Record<CardKind, string> = { supply: 'BAT', resistor: 'R', led: 'LED', diode: 'D', fuse: 'F', switch: 'SW', button: 'BTN', pot: 'POT', regulator: 'REG', sensor: 'SENSOR' };
export const partIdOf = (c: CardSpec) => (c.kind === 'supply' ? 'BAT' : `${PREFIX[c.kind]}${c.markerId}`);
export const labelOfPartId = (id: string): string | null => {
  const c = CARDS.find((x) => partIdOf(x) === id);
  return c ? c.label : null;
};

/** File name of a card's printable SVG in `cards/` and `public/cards/` (shared by the generator and the app). */
export const cardFile = (c: Pick<CardSpec, 'markerId' | 'label'>) =>
  `${String(c.markerId).padStart(2, '0')}-${c.label.replace(/Ω/g, 'ohm').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
