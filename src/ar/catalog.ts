/** How the virtual parts are grouped and named in the app (not the printed-card world: no codes, no cards). */
import { CARDS, type CardSpec } from './cards';
import type { IconName } from '../design/icons';

export type Cat = 'all' | 'source' | 'light' | 'resistor' | 'protect' | 'other';
export const CAT_OF = (c: { kind: string; model?: string }): Cat => c.kind === 'supply' ? 'source' : c.kind === 'led' || c.kind === 'diode' || c.model === 'bulb' ? 'light' : c.kind === 'resistor' && c.model !== 'wire' ? 'resistor' : c.kind === 'fuse' || c.kind === 'switch' || c.kind === 'button' ? 'protect' : 'other';

export const CATEGORIES: { cat: Exclude<Cat, 'all'>; label: string; icon: IconName }[] = [
  { cat: 'source', label: 'Sources', icon: 'bolt' },
  { cat: 'light', label: 'Lumière', icon: 'bulb' },
  { cat: 'resistor', label: 'Résistances', icon: 'resistor' },
  { cat: 'protect', label: 'Commandes', icon: 'toggle' },
  { cat: 'other', label: 'Autres', icon: 'more' },
];

/** the parts offered to the user (one wire is enough: the others are the same part with other codes) */
export const PARTS = CARDS.filter((c) => !(c.model === 'wire' && c.markerId !== 40));

/** a short name for a small tile: the value alone when the category already says what it is */
export function shortLabel(c: CardSpec): string {
  if (c.kind === 'resistor' && c.model !== 'wire') return c.label.replace(/^Résistance\s+/, '');
  if (c.kind === 'fuse') return c.label.replace(/^Fusible\s+/, '');
  if (c.kind === 'supply') return c.label.replace(/^Alimentation\s+/, '');
  if (c.model === 'wire') return 'Fil';
  return c.label.replace(/\s*\(([^)]*)\)/, ' $1');
}

/** the lesson's own parts first, then by value, the rest in catalogue order */
export const partsOf = (cat: Cat, lesson: number[] = []) => PARTS.filter((c) => CAT_OF(c) === cat)
  .map((c, i) => ({ c, key: [lesson.includes(c.markerId) ? 0 : 1, Number(c.params.resistance ?? c.params.voltage ?? 0), i] }))
  .sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2]).map((x) => x.c);

export const partImage = (id: number) => `/parts/${id}.png`;
