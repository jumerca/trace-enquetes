// Golfeurs : profils autonomes (identité, apparence, attributs sportifs sur 100, personnalité, habitudes, historique).
import { Rng, clamp } from '../core/rng';
import { NATIONS, SKIN, HAIR, SHIRTS, TROUSERS, CAPS } from '../data/names';

export const ATTRS = ['power', 'accuracy', 'driving', 'irons', 'approach', 'chipping', 'putting', 'bunker', 'wind', 'stamina', 'focus', 'mental', 'consistency', 'adaptability', 'pressure', 'tactics'] as const;
export type AttrKey = (typeof ATTRS)[number];
export type Attrs = Record<AttrKey, number>;
export const ATTR_LABEL: Record<AttrKey, string> = {
  power: 'Puissance', accuracy: 'Précision', driving: 'Driving', irons: 'Jeu de fers', approach: 'Approches', chipping: 'Chipping',
  putting: 'Putting', bunker: 'Sorties de bunker', wind: 'Gestion du vent', stamina: 'Endurance', focus: 'Concentration', mental: 'Mental',
  consistency: 'Régularité', adaptability: 'Adaptabilité', pressure: 'Gestion de la pression', tactics: 'Intelligence tactique',
};

export type Segment = 'member' | 'occasional' | 'beginner' | 'family' | 'tourist' | 'retiree' | 'business' | 'pro' | 'international' | 'premium';
export const SEGMENTS: Record<Segment, { label: string; budget: [number, number]; hcp: [number, number]; age: [number, number]; demanding: number; priceSens: number; practice: number; bar: number; shop: number; rental: number }> = {
  member: { label: 'Membre', budget: [20, 60], hcp: [6, 30], age: [28, 78], demanding: 0.55, priceSens: 0.4, practice: 0.45, bar: 0.55, shop: 0.12, rental: 0.02 },
  occasional: { label: 'Golfeur occasionnel', budget: [30, 70], hcp: [14, 36], age: [22, 70], demanding: 0.45, priceSens: 0.65, practice: 0.35, bar: 0.4, shop: 0.15, rental: 0.15 },
  beginner: { label: 'Débutant', budget: [20, 45], hcp: [36, 54], age: [16, 65], demanding: 0.3, priceSens: 0.8, practice: 0.75, bar: 0.35, shop: 0.2, rental: 0.55 },
  family: { label: 'Famille', budget: [25, 55], hcp: [28, 54], age: [12, 50], demanding: 0.4, priceSens: 0.75, practice: 0.5, bar: 0.65, shop: 0.25, rental: 0.4 },
  tourist: { label: 'Touriste', budget: [45, 110], hcp: [12, 36], age: [25, 70], demanding: 0.6, priceSens: 0.4, practice: 0.4, bar: 0.6, shop: 0.45, rental: 0.45 },
  retiree: { label: 'Retraité', budget: [25, 60], hcp: [12, 32], age: [62, 84], demanding: 0.55, priceSens: 0.6, practice: 0.3, bar: 0.7, shop: 0.12, rental: 0.05 },
  business: { label: 'Entreprise', budget: [60, 160], hcp: [8, 30], age: [28, 62], demanding: 0.7, priceSens: 0.25, practice: 0.3, bar: 0.8, shop: 0.3, rental: 0.2 },
  pro: { label: 'Joueur professionnel', budget: [40, 120], hcp: [-6, -1], age: [19, 45], demanding: 0.85, priceSens: 0.3, practice: 0.95, bar: 0.25, shop: 0.1, rental: 0 },
  international: { label: 'Clientèle internationale', budget: [70, 180], hcp: [4, 26], age: [25, 72], demanding: 0.75, priceSens: 0.25, practice: 0.45, bar: 0.65, shop: 0.5, rental: 0.4 },
  premium: { label: 'Clientèle haut de gamme', budget: [120, 320], hcp: [4, 24], age: [32, 75], demanding: 0.9, priceSens: 0.1, practice: 0.45, bar: 0.8, shop: 0.55, rental: 0.15 },
};

export interface Look { skin: string; hair: string; shirt: string; trousers: string; cap: string; height: number; build: number }

export interface Golfer {
  id: number;
  first: string; last: string; gender: 'm' | 'f'; age: number; nation: string;
  look: Look;
  /** index de handicap (WHS) : négatif = « plus » */
  hcp: number;
  attrs: Attrs;
  personality: { risk: number; patience: number; sociable: number; demanding: number };
  segment: Segment;
  budget: number;
  habits: { practice: number; bar: number; shop: number; rental: number; perWeek: number };
  prefs: { difficulty: number; priceSens: number };
  history: { rounds: number; holes: number; best9: number | null; best18: number | null; diffs: number[]; last: { day: number; score: number; par: number; holes: number }[]; visits: number; spent: number };
  satisfaction: number;
  fatigue: number;
  confidence: number;
  member: boolean;
  memberSince?: number;
  lastVisit?: number;
}

/** niveau technique moyen correspondant à un index */
export const levelForHcp = (hcp: number) => clamp(84 - 1.42 * hcp, 8, 99);

export function generateGolfer(rng: Rng, id: number, segment: Segment, opts: { hcp?: number; nationBias?: string[] } = {}): Golfer {
  const seg = SEGMENTS[segment];
  const nations = opts.nationBias ? NATIONS.filter((n) => opts.nationBias!.includes(n.code)) : NATIONS;
  const nat = rng.weighted(nations, (n) => (segment === 'international' && n.code === 'FR' ? 0.5 : n.weight));
  const gender: 'm' | 'f' = rng.chance(segment === 'pro' ? 0.25 : 0.3) ? 'f' : 'm';
  const age = rng.int(seg.age[0], seg.age[1]);
  const hcp = Math.round((opts.hcp ?? rng.range(seg.hcp[0], seg.hcp[1])) * 10) / 10;
  const L = levelForHcp(hcp);
  const a = {} as Attrs;
  for (const k of ATTRS) a[k] = Math.round(clamp(L + rng.gauss() * 7, 5, 99));
  // morphologie : la puissance dépend de l'âge et du sexe
  const ageF = age < 18 ? 0.85 : age > 60 ? 1 - (age - 60) * 0.012 : 1;
  a.power = Math.round(clamp((L * 0.7 + 22 + rng.gauss() * 8) * ageF * (gender === 'f' ? 0.84 : 1), 5, 99));
  a.stamina = Math.round(clamp(a.stamina * (age > 65 ? 0.85 : 1), 5, 99));
  const look: Look = {
    skin: rng.pick(nat.code === 'JP' ? SKIN.slice(0, 3) : nat.code === 'ZA' ? SKIN : SKIN.slice(0, 5)),
    hair: age > 62 ? rng.pick(HAIR.slice(5, 7)) : rng.pick(HAIR),
    shirt: rng.pick(SHIRTS), trousers: rng.pick(TROUSERS), cap: rng.pick(CAPS),
    height: (gender === 'f' ? 1.65 : 1.78) * (age < 15 ? 0.85 : 1) + rng.gauss() * 0.05, build: rng.range(0.9, 1.15),
  };
  return {
    id, first: rng.pick(nat.first[gender]), last: rng.pick(nat.last), gender, age, nation: nat.code, look, hcp, attrs: a,
    personality: { risk: clamp(0.5 + rng.gauss() * 0.2, 0.05, 0.95), patience: clamp(0.5 + rng.gauss() * 0.2, 0.05, 0.95), sociable: rng.range(0.2, 0.95), demanding: clamp(seg.demanding + rng.gauss() * 0.12, 0.05, 0.98) },
    segment, budget: Math.round(rng.range(seg.budget[0], seg.budget[1])),
    habits: { practice: seg.practice, bar: seg.bar, shop: seg.shop, rental: seg.rental, perWeek: segment === 'member' ? rng.range(0.8, 2.6) : segment === 'retiree' ? rng.range(0.6, 2) : rng.range(0.05, 0.4) },
    prefs: { difficulty: rng.range(0.15, 0.95) * (hcp < 12 ? 1.2 : 0.8), priceSens: clamp(seg.priceSens + rng.gauss() * 0.1, 0, 1) },
    history: { rounds: 0, holes: 0, best9: null, best18: null, diffs: [], last: [], visits: 0, spent: 0 },
    satisfaction: 65, fatigue: 0, confidence: 55, member: segment === 'member',
  };
}

export const fullName = (g: Golfer) => `${g.first} ${g.last}`;
export const fmtHcp = (h: number) => (h < 0 ? `+${(-h).toFixed(1)}` : h.toFixed(1));

/** différentiel de score WHS (ramené sur 18 trous pour une partie de 9) */
export function scoreDifferential(score: number, rating: number, slope: number) {
  return ((113 / slope) * (score - rating));
}

/** recalcul de l'index : moyenne des 8 meilleurs des 20 derniers différentiels (WHS simplifié) */
export function updateIndex(g: Golfer, diff18: number) {
  g.history.diffs.push(Math.round(diff18 * 10) / 10);
  if (g.history.diffs.length > 20) g.history.diffs.shift();
  const d = [...g.history.diffs].sort((a, b) => a - b);
  const n = d.length;
  const take = n < 3 ? 1 : n < 6 ? 1 : n < 9 ? 2 : n < 12 ? 3 : n < 15 ? 4 : n < 17 ? 5 : n < 19 ? 6 : n < 20 ? 7 : 8;
  const adj = n < 3 ? -2 : n < 4 ? -1 : 0;
  const avg = d.slice(0, take).reduce((a, b) => a + b, 0) / take + adj;
  // l'index ne bouge que progressivement (lissage) et reste borné
  const next = clamp(g.hcp + (avg - g.hcp) * (n < 5 ? 0.25 : 0.5), -8, 54);
  g.hcp = Math.round(next * 10) / 10;
}
