import { CARD_CM } from '../ar/cards';

/** One place for what the printed cards look like. The 4x4 dictionary holds up far better under blur and tilt than 6x6. */
export const VISION = {
  dictionary: 'DICT_4X4_50',
  /** black square of the marker, as printed: 80 % of the 4.5 cm card (the rest is the white margin) */
  markerCm: CARD_CM * 0.8,
};
