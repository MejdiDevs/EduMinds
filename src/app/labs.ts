import type { Snapshot } from '../sim/engine';
import { CARD_BY_MARKER, partIdOf } from '../ar/cards';
import { useApp } from './store';

/** What the app knows about the circuit, to check a lab step against. */
export interface LabCtx { cards: number[]; links: number; snapshot: Snapshot | null }
export interface LabStep { id: string; title: string; hint: string; done(c: LabCtx): boolean }
export interface Lab {
  id: string;
  number: number;
  title: string;
  summary: string;
  objective: string;
  level: 'Débutant' | 'Intermédiaire';
  minutes: number;
  /** ids of the parts this lab uses */
  cards: number[];
  steps: LabStep[];
  demoScene?: string;
  available: boolean;
  /** made by a teacher on this device */
  custom?: boolean;
}

const part = (c: LabCtx, id: string) => c.snapshot?.parts[id];
const has = (c: LabCtx, ...ids: number[]) => ids.every((i) => c.cards.includes(i));
const hasAny = (c: LabCtx, ...ids: number[]) => ids.some((i) => c.cards.includes(i));

export const LABS: Lab[] = [
  {
    id: 'tp1', number: 1, title: 'LED et résistance', level: 'Débutant', minutes: 15, available: true, demoScene: 'tp1',
    summary: 'Allumer une LED sans la détruire : le rôle de la résistance.',
    objective: 'Comprendre pourquoi une LED a besoin d’une résistance en série, et voir ce qui arrive quand elle est trop faible.',
    cards: [1, 8, 7, 23, 22, 4],
    steps: [
      { id: 'supply', title: 'Placez l’alimentation 12 V', hint: 'C’est la source du circuit : sans elle, rien ne s’allume.', done: (c) => has(c, 1) },
      { id: 'loop', title: 'Formez la boucle', hint: 'Alimentation → interrupteur → résistance → LED : tirez un fil d’une prise à la suivante pour fermer la boucle.', done: (c) => hasAny(c, 7, 8) && hasAny(c, 22, 23, 30, 31) && has(c, 1, 4) && c.links >= 4 },
      { id: 'on', title: 'Allumez la LED avec 1 kΩ', hint: 'Utilisez l’interrupteur fermé et la résistance 1 kΩ : environ 10 mA, la LED brille sans risque.', done: (c) => has(c, 23) && part(c, 'LED4')?.state === 'on' },
      { id: 'burn', title: 'Remplacez par 220 Ω : observez', hint: 'Avec 220 Ω, trop de courant traverse la LED (plus de 30 mA) : elle grille. C’est le rôle protecteur de la résistance.', done: (c) => has(c, 22) && part(c, 'LED4')?.state === 'burned' },
    ],
  },
  {
    id: 'tp2', number: 2, title: 'Régulateur et capteur', level: 'Intermédiaire', minutes: 25, available: false,
    summary: 'Alimenter un capteur 3,3 V à partir de 12 V.',
    objective: 'Utiliser un régulateur et un potentiomètre pour fournir la bonne tension à un capteur.',
    cards: [1, 25, 26, 24, 40, 41, 42],
    steps: [
      { id: 'reg', title: 'Placez le régulateur 3,3 V', hint: '', done: (c) => part(c, 'REG25')?.state === 'regulating' },
      { id: 'sensor', title: 'Alimentez le capteur', hint: '', done: (c) => part(c, 'SENSOR24')?.state === 'powered' },
    ],
  },
  {
    id: 'tp3', number: 3, title: 'Le fusible', level: 'Débutant', minutes: 10, available: true, demoScene: 'tp3_idle',
    summary: 'Voir un fusible protéger un circuit en coupant un court-circuit.',
    objective: 'Comprendre le rôle d’un fusible : il fond avant que le courant ne détruise le reste.',
    cards: [1, 29, 27, 28, 40],
    steps: [
      { id: 'supply', title: 'Placez l’alimentation 12 V', hint: '', done: (c) => has(c, 1) },
      { id: 'loop', title: 'Formez la boucle', hint: 'Alimentation → fusible → bouton → fil : reliez les prises une à une. Le fil referme la boucle.', done: (c) => has(c, 1, 29, 40) && hasAny(c, 27, 28) && c.links >= 4 },
      { id: 'idle', title: 'Bouton relâché : rien ne se passe', hint: 'Le circuit est ouvert, le courant ne passe pas.', done: (c) => has(c, 27) && part(c, 'F29')?.state === 'intact' && c.links >= 4 },
      { id: 'blow', title: 'Appuyez : le fusible fond', hint: 'Remplacez le bouton relâché par le bouton appuyé : le court-circuit dépasse 500 mA et le fusible coupe le circuit.', done: (c) => part(c, 'F29')?.state === 'blown' },
    ],
  },

  {
    id: 'tp4', number: 4, title: 'Les couleurs de LED', level: 'Débutant', minutes: 15, available: true, demoScene: 'tp4',
    summary: 'Vert, jaune, bleu : chaque couleur a sa tension de seuil.',
    objective: 'Comparer trois LED sur le même montage : une LED bleue demande plus de tension (3 V) que la verte ou la jaune (2,1 V).',
    cards: [1, 8, 23, 5, 6, 9],
    steps: [
      { id: 'loop', title: 'Montez la boucle avec la LED verte', hint: 'Alimentation → interrupteur fermé → résistance 1 kΩ → LED verte, reliés prise à prise.', done: (c) => has(c, 1, 23, 5) && hasAny(c, 7, 8) && c.links >= 4 },
      { id: 'green', title: 'La LED verte s’allume', hint: 'Il faut que le circuit soit fermé et la LED dans le bon sens.', done: (c) => has(c, 5) && part(c, 'LED5')?.state === 'on' },
      { id: 'yellow', title: 'Remplacez-la par la LED jaune', hint: 'Même résistance, même courant : la jaune s’allume aussi.', done: (c) => has(c, 6) && part(c, 'LED6')?.state === 'on' },
      { id: 'blue', title: 'Essayez la LED bleue', hint: 'Elle consomme 3 V au lieu de 2,1 V : le courant est un peu plus faible.', done: (c) => has(c, 9) && part(c, 'LED9')?.state === 'on' },
    ],
  },
  {
    id: 'tp5', number: 5, title: 'Quelle résistance sur 9 V ?', level: 'Intermédiaire', minutes: 20, available: true, demoScene: 'tp5',
    summary: 'Même LED, source plus forte : la bonne valeur change.',
    objective: 'Avec 9 V, une LED a besoin d’une résistance plus grande qu’avec 5 V. Trouvez la valeur qui la protège et celle qui la détruit.',
    cards: [2, 8, 33, 32, 4, 3],
    steps: [
      { id: 'supply', title: 'Placez l’alimentation 9 V', hint: 'Dans la catégorie Sources.', done: (c) => has(c, 2) },
      { id: 'safe', title: 'Allumez la LED avec 470 Ω', hint: 'Environ 15 mA : la LED brille sans risque.', done: (c) => has(c, 2, 33) && part(c, 'LED4')?.state === 'on' },
      { id: 'burn', title: 'Remplacez par 100 Ω : observez', hint: 'Environ 70 mA : bien trop pour une LED. Elle grille.', done: (c) => has(c, 2, 32) && part(c, 'LED4')?.state === 'burned' },
    ],
  },
  {
    id: 'tp6', number: 6, title: 'L’ampoule et le fusible', level: 'Intermédiaire', minutes: 20, available: true, demoScene: 'tp6',
    summary: 'Une ampoule qui brille, un court-circuit qui fait fondre le fusible.',
    objective: 'Voir un fusible de 200 mA laisser passer le courant normal d’une ampoule, puis couper un court-circuit.',
    cards: [1, 37, 11, 40, 41],
    steps: [
      { id: 'parts', title: 'Placez l’alimentation, le fusible et l’ampoule', hint: 'Et un fil pour fermer la boucle.', done: (c) => has(c, 1, 37, 11) },
      { id: 'loop', title: 'Fermez la boucle : l’ampoule brille', hint: 'Alimentation → fusible → ampoule → fil. Environ 40 mA : le fusible tient.', done: (c) => has(c, 1, 37, 11) && c.links >= 4 && (part(c, 'R11')?.p ?? 0) > 0.3 },
      { id: 'short', title: 'Remplacez l’ampoule par un fil', hint: 'Sans l’ampoule, c’est un court-circuit : le courant explose et le fusible fond.', done: (c) => has(c, 37) && part(c, 'F37')?.state === 'blown' },
    ],
  },
  {
    id: 'tp7', number: 7, title: 'La diode, sens unique', level: 'Intermédiaire', minutes: 15, available: true, demoScene: 'tp7',
    summary: 'Le courant ne passe que dans un sens : retournez la diode.',
    objective: 'Comprendre qu’une diode laisse passer le courant dans un sens et le bloque dans l’autre.',
    cards: [1, 23, 10, 4],
    steps: [
      { id: 'loop', title: 'Montez la boucle avec la diode', hint: 'Alimentation → résistance 1 kΩ → diode → LED. La bande argentée de la diode doit être côté LED.', done: (c) => has(c, 1, 23, 10, 4) && c.links >= 4 },
      { id: 'on', title: 'La LED s’allume', hint: 'La diode est dans le sens passant.', done: (c) => has(c, 10) && part(c, 'LED4')?.state === 'on' },
      { id: 'off', title: 'Tournez la diode de 180°', hint: 'Retournée, elle bloque le courant : la LED s’éteint.', done: (c) => has(c, 1, 23, 10, 4) && c.links >= 4 && part(c, 'LED4')?.state === 'off' && part(c, 'D10')?.state !== 'burned' },
    ],
  },
];

/* ---------- teacher-made TPs: plain data, turned into a Lab when needed ---------- */
export type Cond =
  | { kind: 'has'; cards: number[] }               // these cards are on the table
  | { kind: 'links'; min: number }                 // at least this many terminal links
  | { kind: 'state'; card: number; state: string } // a card's part is in this state (LED on, fuse blown, ...)
export interface CustomStep { id: string; title: string; hint: string; cond: Cond }
export interface CustomLab {
  id: string; title: string; summary: string; objective: string; level: Lab['level']; minutes: number;
  cards: number[]; steps: CustomStep[]; shared: boolean; updated: number;
}

const condDone = (cond: Cond) => (c: LabCtx): boolean => {
  if (cond.kind === 'has') return cond.cards.length > 0 && has(c, ...cond.cards);
  if (cond.kind === 'links') return c.links >= cond.min;
  const spec = CARD_BY_MARKER.get(cond.card);
  return !!spec && c.cards.includes(cond.card) && part(c, partIdOf(spec))?.state === cond.state;
};

export function labFromCustom(c: CustomLab, index: number): Lab {
  return {
    id: c.id, number: LABS.length + index + 1, title: c.title || 'TP sans titre', summary: c.summary, objective: c.objective,
    level: c.level, minutes: c.minutes, cards: c.cards, available: c.steps.length > 0, custom: true,
    steps: c.steps.map((s) => ({ id: s.id, title: s.title || 'Étape', hint: s.hint, done: condDone(s.cond) })),
  };
}

export const allLabs = (custom: CustomLab[] = useApp.getState().customLabs): Lab[] => [...LABS, ...custom.map(labFromCustom)];
export const labById = (id: string, custom?: CustomLab[]) => allLabs(custom).find((l) => l.id === id);
export const labProgress = (lab: Lab, done: string[] | undefined) => (lab.steps.length ? (done?.filter((d) => lab.steps.some((s) => s.id === d)).length ?? 0) / lab.steps.length : 0);
