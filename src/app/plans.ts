import { useApp } from './store';

/** The three tiers. Billing is a dummy for now: choosing a plan just switches it on this device. */
export type Plan = 'free' | 'pro' | 'teacher';
export type Feature = 'vr' | 'author';

export const PLAN_INFO: Record<Plan, { name: string; tag: string; price: string; yearly: string; perks: string[]; features: Feature[] }> = {
  free: { name: 'Gratuit', tag: 'Pour découvrir', price: '0 €', yearly: '0 €', perks: ['Tous les TP intégrés', 'Réalité augmentée complète', 'Impression du tapis', 'Hors ligne'], features: [] },
  pro: { name: 'Pro', tag: 'Le plus complet', price: '4,99 €', yearly: '39 €', perks: ['Tout le gratuit', 'Mode VR en écran partagé', 'Casque cardboard compatible', 'Nouveaux TP en avance'], features: ['vr'] },
  teacher: { name: 'Enseignant', tag: 'Pour la classe', price: '9,99 €', yearly: '79 €', perks: ['Tout Pro, VR compris', 'Créez vos propres TP', 'Code de classe et suivi des élèves', 'Partage de vos TP'], features: ['vr', 'author'] },
};

export const planCan = (plan: Plan, f: Feature) => PLAN_INFO[plan].features.includes(f);

export function usePlan() {
  const plan = useApp((s) => s.plan);
  return { plan, info: PLAN_INFO[plan], can: (f: Feature) => planCan(plan, f), isFree: plan === 'free' };
}

/** Which plan unlocks a feature (the cheapest one). */
export const planFor = (f: Feature): Plan => (f === 'vr' ? 'pro' : 'teacher');
export const FEATURE_PITCH: Record<Feature, { title: string; text: string }> = {
  vr: { title: 'Le mode VR est dans Pro', text: 'Écran partagé en deux, pour un casque cardboard : le circuit en relief, à vos pieds.' },
  author: { title: 'Créez vos propres TP', text: 'Choisissez les composants, écrivez les étapes, partagez-les avec votre classe. Réservé aux enseignants.' },
};
