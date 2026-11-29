// Types de surfaces du domaine et leurs propriétés de jeu (roulement, pénalités, déplacement).
export enum Surf {
  Meadow = 0, Rough = 1, Fairway = 2, Green = 3, Tee = 4, Bunker = 5, Water = 6, Path = 7, Road = 8,
  Forest = 9, Rock = 10, Flowers = 11, DeepRough = 12, Parking = 13, Sand = 14, Range = 15, Fringe = 16,
}
export const SURF_COUNT = 17;

export interface SurfInfo {
  name: string;
  /** coefficient de roulement après impact (0 = arrêt net, 1 = roulement maximal) */
  roll: number;
  /** frottement au sol pour la balle roulante (m/s²) */
  friction: number;
  /** pénalité de dispersion du coup suivant */
  lieSpread: number;
  /** perte de distance du coup suivant (0..1) */
  lieLoss: number;
  /** coût de marche pour le pathfinding (Infinity = infranchissable) */
  walk: number;
  playable: boolean;
}

export const SURF: Record<number, SurfInfo> = {
  [Surf.Meadow]: { name: 'Prairie', roll: 0.25, friction: 5, lieSpread: 1.45, lieLoss: 0.18, walk: 1.3, playable: true },
  [Surf.Rough]: { name: 'Rough', roll: 0.3, friction: 4.2, lieSpread: 1.28, lieLoss: 0.1, walk: 1.15, playable: true },
  [Surf.Fairway]: { name: 'Fairway', roll: 0.7, friction: 1.6, lieSpread: 1, lieLoss: 0, walk: 1.05, playable: true },
  [Surf.Green]: { name: 'Green', roll: 0.85, friction: 0.55, lieSpread: 1, lieLoss: 0, walk: 1.6, playable: true },
  [Surf.Tee]: { name: 'Départ', roll: 0.7, friction: 1.6, lieSpread: 0.95, lieLoss: 0, walk: 1.05, playable: true },
  [Surf.Bunker]: { name: 'Bunker', roll: 0.02, friction: 14, lieSpread: 1.45, lieLoss: 0.18, walk: 2.2, playable: true },
  [Surf.Water]: { name: 'Eau', roll: 0, friction: 99, lieSpread: 1, lieLoss: 0, walk: Infinity, playable: false },
  [Surf.Path]: { name: 'Chemin', roll: 0.8, friction: 2.2, lieSpread: 1.1, lieLoss: 0.03, walk: 0.8, playable: true },
  [Surf.Road]: { name: 'Route', roll: 0.85, friction: 1.8, lieSpread: 1.1, lieLoss: 0.03, walk: 0.85, playable: false },
  [Surf.Forest]: { name: 'Sous-bois', roll: 0.1, friction: 8, lieSpread: 1.9, lieLoss: 0.4, walk: 2.2, playable: true },
  [Surf.Rock]: { name: 'Rochers', roll: 0.5, friction: 3, lieSpread: 2, lieLoss: 0.4, walk: 3, playable: true },
  [Surf.Flowers]: { name: 'Massif fleuri', roll: 0.1, friction: 8, lieSpread: 1.6, lieLoss: 0.3, walk: 2.5, playable: true },
  [Surf.DeepRough]: { name: 'Rough profond', roll: 0.12, friction: 7, lieSpread: 1.6, lieLoss: 0.28, walk: 1.5, playable: true },
  [Surf.Parking]: { name: 'Parking', roll: 0.85, friction: 1.8, lieSpread: 1.1, lieLoss: 0.05, walk: 0.9, playable: false },
  [Surf.Sand]: { name: 'Sable', roll: 0.05, friction: 12, lieSpread: 1.5, lieLoss: 0.2, walk: 1.6, playable: true },
  [Surf.Range]: { name: 'Aire de practice', roll: 0.6, friction: 2, lieSpread: 1, lieLoss: 0, walk: 1.1, playable: false },
  [Surf.Fringe]: { name: 'Avant-green', roll: 0.75, friction: 1.2, lieSpread: 1, lieLoss: 0, walk: 1.2, playable: true },
};

/** valeur moyenne (coups supplémentaires) d'une position selon la surface — utilisée par l'IA tactique */
export const LIE_PENALTY: Record<number, number> = {
  [Surf.Fairway]: 0, [Surf.Tee]: 0, [Surf.Green]: 0, [Surf.Fringe]: 0.05, [Surf.Rough]: 0.22, [Surf.Meadow]: 0.35,
  [Surf.DeepRough]: 0.5, [Surf.Bunker]: 0.42, [Surf.Forest]: 0.8, [Surf.Rock]: 0.75, [Surf.Flowers]: 0.6, [Surf.Path]: 0.15,
  [Surf.Sand]: 0.45, [Surf.Road]: 1.2, [Surf.Parking]: 1.2, [Surf.Range]: 1.2, [Surf.Water]: 1.2,
};
