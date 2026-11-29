// Catalogue des infrastructures constructibles (V0.1) : dimensions, coûts, entretien et effets par niveau.
export type BuildingType = 'clubhouse' | 'parking' | 'practice' | 'putting' | 'barn' | 'proshop' | 'brasserie' | 'cartbarn' | 'staffroom' | 'reservoir' | 'solar' | 'halfway';

export interface LevelSpec { w: number; d: number; cost: number; upkeep: number; capacity: number; label: string }
export interface BuildingDef {
  type: BuildingType;
  name: string;
  category: 'sport' | 'tourisme' | 'technique';
  desc: string;
  levels: LevelSpec[];
  unique?: boolean;
  /** bâtiment traversable (aire, parking) */
  walkable?: boolean;
  /** électricité mensuelle (€) */
  power: number;
  minRep?: number;
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  clubhouse: { type: 'clubhouse', name: 'Club-house', category: 'tourisme', unique: true, power: 420,
    desc: 'Accueil, vestiaires et bar. Le cœur du domaine : sa taille limite le nombre de clients servis au bar.',
    levels: [
      { w: 26, d: 16, cost: 0, upkeep: 900, capacity: 30, label: 'Club-house de campagne' },
      { w: 34, d: 18, cost: 220000, upkeep: 1600, capacity: 60, label: 'Club-house avec terrasse' },
      { w: 44, d: 22, cost: 640000, upkeep: 3200, capacity: 120, label: 'Club-house de prestige' },
    ] },
  parking: { type: 'parking', name: 'Parking', category: 'technique', walkable: true, power: 60,
    desc: 'Places de stationnement pour la clientèle et le personnel.',
    levels: [
      { w: 40, d: 24, cost: 28000, upkeep: 120, capacity: 28, label: 'Parking gravillonné' },
      { w: 56, d: 28, cost: 70000, upkeep: 240, capacity: 48, label: 'Parking paysager' },
    ] },
  practice: { type: 'practice', name: 'Practice', category: 'sport', unique: true, power: 180,
    desc: 'Postes d\'entraînement couverts face à l\'aire de practice. Source de revenus (seaux de balles) et d\'attractivité.',
    levels: [
      { w: 30, d: 9, cost: 45000, upkeep: 450, capacity: 10, label: 'Practice 10 postes' },
      { w: 42, d: 10, cost: 120000, upkeep: 850, capacity: 16, label: 'Practice 16 postes éclairé' },
    ] },
  putting: { type: 'putting', name: 'Putting green', category: 'sport', walkable: true, power: 0,
    desc: 'Green d\'entraînement près du club-house. Les golfeurs s\'y échauffent avant leur départ.',
    levels: [{ w: 24, d: 20, cost: 18000, upkeep: 260, capacity: 8, label: 'Putting green' }] },
  barn: { type: 'barn', name: 'Hangar d\'entretien', category: 'technique', unique: true, power: 140,
    desc: 'Abrite tondeuses et matériel. Indispensable aux greenkeepers ; chaque niveau ajoute une machine.',
    levels: [
      { w: 22, d: 14, cost: 0, upkeep: 300, capacity: 2, label: 'Hangar agricole' },
      { w: 30, d: 16, cost: 95000, upkeep: 520, capacity: 4, label: 'Centre technique' },
    ] },
  proshop: { type: 'proshop', name: 'Pro shop', category: 'tourisme', unique: true, power: 120,
    desc: 'Vente de matériel et location de clubs. Augmente les dépenses des visiteurs.',
    levels: [
      { w: 14, d: 10, cost: 65000, upkeep: 380, capacity: 6, label: 'Pro shop' },
      { w: 18, d: 12, cost: 150000, upkeep: 700, capacity: 12, label: 'Boutique premium' },
    ] },
  brasserie: { type: 'brasserie', name: 'Brasserie', category: 'tourisme', unique: true, power: 380,
    desc: 'Restauration du midi et du soir avec terrasse. Nécessite cuisinier et serveur.',
    levels: [
      { w: 22, d: 14, cost: 160000, upkeep: 900, capacity: 50, label: 'Brasserie du golf' },
      { w: 28, d: 16, cost: 380000, upkeep: 1700, capacity: 90, label: 'Restaurant gastronomique' },
    ] },
  cartbarn: { type: 'cartbarn', name: 'Garage à voiturettes', category: 'sport', unique: true, power: 160,
    desc: 'Flotte de voiturettes de location (recharge électrique). Revenus et confort sur les grands parcours.',
    levels: [
      { w: 20, d: 10, cost: 85000, upkeep: 420, capacity: 8, label: 'Garage 8 voiturettes' },
      { w: 28, d: 12, cost: 170000, upkeep: 760, capacity: 16, label: 'Garage 16 voiturettes' },
    ] },
  staffroom: { type: 'staffroom', name: 'Locaux du personnel', category: 'technique', unique: true, power: 70,
    desc: 'Vestiaires et salle de pause : le personnel récupère mieux (fatigue, motivation).',
    levels: [{ w: 14, d: 9, cost: 38000, upkeep: 160, capacity: 12, label: 'Locaux du personnel' }] },
  reservoir: { type: 'reservoir', name: 'Réservoir d\'eau', category: 'technique', unique: true, power: 40,
    desc: 'Récupère les eaux pluviales : réduit fortement le coût de l\'arrosage.',
    levels: [{ w: 18, d: 18, cost: 72000, upkeep: 140, capacity: 4000, label: 'Bassin de récupération' }] },
  solar: { type: 'solar', name: 'Panneaux solaires', category: 'technique', power: -260,
    desc: 'Champ photovoltaïque : produit une partie de l\'électricité du domaine.',
    levels: [{ w: 22, d: 12, cost: 54000, upkeep: 60, capacity: 0, label: 'Centrale solaire' }] },
  halfway: { type: 'halfway', name: 'Buvette du parcours', category: 'tourisme', power: 50,
    desc: 'Petit kiosque à mi-parcours : boissons et en-cas, satisfaction et ventes.',
    levels: [{ w: 8, d: 6, cost: 26000, upkeep: 150, capacity: 6, label: 'Buvette' }] },
};

export const BUILD_ORDER: BuildingType[] = ['practice', 'putting', 'proshop', 'brasserie', 'cartbarn', 'halfway', 'parking', 'staffroom', 'barn', 'reservoir', 'solar', 'clubhouse'];
