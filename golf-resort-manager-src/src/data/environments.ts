// Environnements jouables : relief, climat, végétation, palette et contraintes économiques.

export type TreeSpecies = 'oak' | 'chestnut' | 'birch' | 'pine' | 'fir' | 'cypress' | 'olive' | 'palm' | 'gorse';

export interface Environment {
  id: string;
  name: string;
  region: string;
  blurb: string;
  constraints: string[];
  terrain: {
    base: number;        // altitude de référence (m)
    relief: number;      // amplitude des collines (m)
    freq: number;        // fréquence des collines (1/m)
    ridges: number;      // part de relief "crêtes" (0..1)
    river: boolean;
    lakes: number;
    sea: 'none' | 'south' | 'west';
    dunes: number;       // 0..1 (links)
    forest: number;      // densité de forêts 0..1
    rocks: number;       // 0..1
    flowers: number;     // 0..1
  };
  trees: Partial<Record<TreeSpecies, number>>;
  palette: { meadow: string; meadowDry: string; rough: string; soil: string; rock: string; sand: string; water: string; deepWater: string; sky: string; fog: string };
  /** climat mensuel (janvier → décembre) */
  climate: { temp: number[]; rain: number[]; wind: number[]; snow: number };
  economy: { demand: number; priceIndex: number; landPrice: number; waterPrice: number; tourism: number };
}

export const ENVIRONMENTS: Environment[] = [
  {
    id: 'campagne', name: 'Campagne française', region: 'Val de Loire',
    blurb: 'Bocage doux, chênes centenaires et une rivière paisible : le terrain idéal pour débuter.',
    constraints: ['Relief modéré', 'Clientèle locale fidèle', 'Climat tempéré'],
    terrain: { base: 80, relief: 14, freq: 1 / 420, ridges: 0.1, river: true, lakes: 2, sea: 'none', dunes: 0, forest: 0.45, rocks: 0.05, flowers: 0.6 },
    trees: { oak: 5, chestnut: 2, birch: 1.5, pine: 1 },
    palette: { meadow: '#7FAE4B', meadowDry: '#B5AE62', rough: '#5F9A3C', soil: '#7A6347', rock: '#9A968C', sand: '#E8D9A8', water: '#3E8FA6', deepWater: '#1F5D72', sky: '#BFE2F0', fog: '#D9ECEF' },
    climate: { temp: [5, 6, 9, 12, 15, 19, 21, 21, 17, 13, 8, 5], rain: [.42, .38, .35, .36, .34, .25, .2, .22, .28, .38, .42, .44], wind: [5, 5, 5, 4.5, 4, 3.5, 3.5, 3.5, 4, 4.5, 5, 5], snow: 0.05 },
    economy: { demand: 1, priceIndex: 1, landPrice: 1, waterPrice: 1, tourism: 0.8 },
  },
  {
    id: 'correze', name: 'Corrèze vallonnée', region: 'Limousin',
    blurb: 'Vallées profondes, châtaigneraies et ruisseaux : des trous spectaculaires mais un relief exigeant.',
    constraints: ['Fort dénivelé', 'Terrain bon marché', 'Fréquentation plus faible'],
    terrain: { base: 380, relief: 42, freq: 1 / 360, ridges: 0.25, river: true, lakes: 1, sea: 'none', dunes: 0, forest: 0.65, rocks: 0.25, flowers: 0.5 },
    trees: { chestnut: 5, oak: 3, birch: 2, fir: 1 },
    palette: { meadow: '#76A846', meadowDry: '#A9A65E', rough: '#558F37', soil: '#6E553B', rock: '#8E8A80', sand: '#E3D3A1', water: '#3A8698', deepWater: '#1C5566', sky: '#C3E1EE', fog: '#DCEAEA' },
    climate: { temp: [3, 4, 7, 10, 13, 17, 19, 19, 16, 11, 6, 4], rain: [.45, .42, .4, .42, .4, .3, .25, .27, .32, .42, .46, .48], wind: [4, 4, 4, 4, 3.5, 3, 3, 3, 3.5, 4, 4, 4], snow: 0.2 },
    economy: { demand: 0.75, priceIndex: 0.85, landPrice: 0.6, waterPrice: 0.8, tourism: 0.6 },
  },
  {
    id: 'mediterranee', name: 'Littoral méditerranéen', region: 'Var',
    blurb: 'Pins parasols, oliviers et vue sur la mer : une clientèle touristique aisée, mais l\'eau est rare.',
    constraints: ['Sécheresse estivale', 'Eau coûteuse', 'Forte saison touristique'],
    terrain: { base: 20, relief: 22, freq: 1 / 380, ridges: 0.2, river: false, lakes: 1, sea: 'south', dunes: 0.1, forest: 0.4, rocks: 0.4, flowers: 0.5 },
    trees: { pine: 5, olive: 3, cypress: 2, oak: 1 },
    palette: { meadow: '#93AE55', meadowDry: '#C7B571', rough: '#6E9A40', soil: '#9C7A52', rock: '#B9B1A1', sand: '#EEDDB0', water: '#2E9BB5', deepWater: '#16607E', sky: '#A8DDF5', fog: '#DCEFF6' },
    climate: { temp: [9, 10, 12, 15, 19, 23, 26, 26, 22, 18, 13, 10], rain: [.3, .28, .26, .26, .2, .12, .06, .08, .18, .3, .32, .32], wind: [6, 6, 6, 5.5, 5, 5, 5.5, 5, 5, 5.5, 6, 6], snow: 0 },
    economy: { demand: 1.15, priceIndex: 1.3, landPrice: 1.8, waterPrice: 2.2, tourism: 1.6 },
  },
  {
    id: 'ecosse', name: 'Campagne écossaise', region: 'Fife',
    blurb: 'Dunes, ajoncs et vent du large : le berceau du golf « links », pour les puristes.',
    constraints: ['Vent fort et changeant', 'Peu d\'arbres', 'Clientèle internationale de passionnés'],
    terrain: { base: 6, relief: 9, freq: 1 / 160, ridges: 0.05, river: false, lakes: 0, sea: 'west', dunes: 0.9, forest: 0.08, rocks: 0.1, flowers: 0.25 },
    trees: { gorse: 6, pine: 1, birch: 0.5 },
    palette: { meadow: '#8AA65A', meadowDry: '#B4A86B', rough: '#9D9C5A', soil: '#7D6A4E', rock: '#8C8A84', sand: '#E6D7A6', water: '#3D7F95', deepWater: '#1D4B5D', sky: '#C9D9E2', fog: '#D6DFE4' },
    climate: { temp: [4, 4, 6, 8, 11, 13, 15, 15, 13, 10, 6, 4], rain: [.55, .5, .48, .42, .4, .4, .42, .45, .48, .55, .56, .58], wind: [9, 9, 8.5, 8, 7, 6.5, 6.5, 6.5, 7.5, 8.5, 9, 9.5], snow: 0.08 },
    economy: { demand: 0.9, priceIndex: 1.15, landPrice: 0.9, waterPrice: 0.7, tourism: 1.3 },
  },
  {
    id: 'alpes', name: 'Montagnes alpines', region: 'Haute-Savoie',
    blurb: 'Sapins, alpages et sommets enneigés : un décor grandiose, une saison courte.',
    constraints: ['Saison limitée par la neige', 'Relief très marqué', 'Tourisme quatre saisons'],
    terrain: { base: 1050, relief: 70, freq: 1 / 420, ridges: 0.55, river: true, lakes: 1, sea: 'none', dunes: 0, forest: 0.6, rocks: 0.55, flowers: 0.7 },
    trees: { fir: 6, pine: 2, birch: 1 },
    palette: { meadow: '#7BAA50', meadowDry: '#A8A563', rough: '#5C9443', soil: '#6B5A45', rock: '#9C9C98', sand: '#DFD3AE', water: '#4AA3B8', deepWater: '#21687A', sky: '#B7DDF3', fog: '#E2EEF4' },
    climate: { temp: [-3, -2, 2, 6, 10, 14, 17, 16, 13, 8, 2, -2], rain: [.4, .4, .4, .42, .45, .42, .38, .38, .35, .38, .42, .42], wind: [4, 4, 4, 4, 3.5, 3.5, 3, 3, 3.5, 4, 4, 4], snow: 0.8 },
    economy: { demand: 0.8, priceIndex: 1.2, landPrice: 1.1, waterPrice: 0.6, tourism: 1.4 },
  },
  {
    id: 'floride', name: 'Floride', region: 'Côte du Golfe',
    blurb: 'Lacs, palmiers et soleil toute l\'année : une demande énorme, mais orages et chaleur à gérer.',
    constraints: ['Terrain plat et marécageux', 'Orages fréquents l\'été', 'Clientèle nombreuse'],
    terrain: { base: 4, relief: 4, freq: 1 / 300, ridges: 0, river: false, lakes: 6, sea: 'none', dunes: 0, forest: 0.3, rocks: 0, flowers: 0.6 },
    trees: { palm: 6, oak: 2, pine: 1.5 },
    palette: { meadow: '#6FB14F', meadowDry: '#A8B26A', rough: '#4F9C3E', soil: '#8A7556', rock: '#A9A496', sand: '#F0E4BE', water: '#2FA3A8', deepWater: '#18696E', sky: '#A6DCF7', fog: '#DDF0F6' },
    climate: { temp: [17, 18, 21, 23, 26, 28, 29, 29, 28, 25, 21, 18], rain: [.18, .2, .22, .2, .3, .55, .62, .62, .5, .3, .2, .18], wind: [5, 5.5, 5.5, 5, 4.5, 4, 4, 4, 4.5, 5, 5, 5], snow: 0 },
    economy: { demand: 1.35, priceIndex: 1.1, landPrice: 1.3, waterPrice: 1.1, tourism: 1.5 },
  },
];

export const envById = (id: string) => ENVIRONMENTS.find((e) => e.id === id) ?? ENVIRONMENTS[0];

/** ordre des essences dans la grille d'arbres (index + 1) */
export const TREE_KINDS: TreeSpecies[] = ['oak', 'chestnut', 'birch', 'pine', 'fir', 'cypress', 'olive', 'palm', 'gorse'];
export const TREE_NAMES: Record<TreeSpecies, string> = { oak: 'Chêne', chestnut: 'Châtaignier', birch: 'Bouleau', pine: 'Pin', fir: 'Sapin', cypress: 'Cyprès', olive: 'Olivier', palm: 'Palmier', gorse: 'Ajonc' };
export const DECIDUOUS = new Set<TreeSpecies>(['oak', 'chestnut', 'birch']);
