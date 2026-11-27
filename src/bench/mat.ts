/**
 * The mat: whatever flat area you work on, marked by four corner codes. The codes are the four the user picked (they are also
 * card codes in the physical-card version, where they are ordinary components; here they only mean "corner"):
 *
 *   haut-gauche  24      haut-droite  11
 *   bas-gauche    2      bas-droite    6
 *
 * The workbench is the rectangle the four codes trace (out to their outer edges), measured by the camera: put the codes on an A4 sheet,
 * an A3 sheet or the corners of a whole desk and the bench is exactly that big. The parts do NOT grow with it: they stay a size that is
 * comfortable to see and pinch (a little smaller on a small mat, a little bigger on a big one, within PART_SCALE), so a bigger mat
 * means more room, never giant parts.
 */
export type Corner = 'TL' | 'TR' | 'BL' | 'BR';

/** marker id -> which corner of the mat it marks */
export const MAT_CORNERS: Record<number, Corner> = { 24: 'TL', 11: 'TR', 2: 'BL', 6: 'BR' };
export const MAT_IDS = Object.keys(MAT_CORNERS).map(Number);
export const CORNER_OF = (id: number) => MAT_CORNERS[id];
export const isMatId = (id: number) => id in MAT_CORNERS;
export const CORNER_LABEL: Record<Corner, string> = { TL: 'haut gauche', TR: 'haut droite', BL: 'bas gauche', BR: 'bas droite' };

/** the black square of a printed corner code, cm (the white margin is outside it) */
export const MARKER_CM = 6;
export const MAT_SIZES: Record<number, number> = Object.fromEntries(MAT_IDS.map((i) => [i, MARKER_CM]));

/** distance between corner codes (centre to centre, cm) assumed until the camera has measured it: an A3 sheet */
export const DEFAULT_SPAN = { x: 33, y: 20.7 };
/** a "normal" mat (an A3 sheet's codes): the parts are their normal size (a 4.5 cm card) on it */
export const REFERENCE_SPAN = { x: 33, y: 20.7 };
/** how much the parts may shrink on a small mat and grow on a big one: always big enough to pinch, never massive */
export const PART_SCALE: [number, number] = [1.7, 2.7];
/** the parts on the reference mat, relative to a 4.5 cm card (bigger than a real card: easier to see and to pinch on a phone) */
export const PART_BASE = 2.1;

/** vision options for bench mode */
export const matVisionOpts = () => ({ sizes: MAT_SIZES, mat: { corners: MAT_CORNERS, span: DEFAULT_SPAN } });

/** bench size (cm): the rectangle through the codes' outer edges */
export const dimsOf = (span: { x: number; y: number }) => ({ w: span.x + MARKER_CM, h: span.y + MARKER_CM });
/** part scale: follows the mat's shorter proportion, held inside PART_SCALE */
export const scaleOf = (span: { x: number; y: number }) =>
  Math.max(PART_SCALE[0], Math.min(PART_SCALE[1], PART_BASE * Math.min(span.x / REFERENCE_SPAN.x, span.y / REFERENCE_SPAN.y)));
