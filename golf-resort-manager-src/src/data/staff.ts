// Métiers du domaine : salaires de référence, lieu de travail, horaires et effets.
import type { BuildingType } from './buildings';

export type Role = 'director' | 'receptionist' | 'greenkeeper' | 'gardener' | 'mechanic' | 'rangehand' | 'instructor' | 'barman' | 'cook' | 'waiter' | 'cleaner' | 'sales' | 'accountant' | 'security';

export interface RoleDef { role: Role; label: string; salary: number; place: BuildingType; shift: [number, number]; desc: string; needs?: BuildingType; max?: number }

export const ROLES: Record<Role, RoleDef> = {
  director: { role: 'director', label: 'Directeur du golf', salary: 4200, place: 'clubhouse', shift: [8.5, 18], max: 1, desc: 'Améliore l\'organisation, la réputation et l\'efficacité de tout le personnel.' },
  receptionist: { role: 'receptionist', label: 'Réceptionniste', salary: 1950, place: 'clubhouse', shift: [7.5, 16.5], desc: 'Accueille les golfeurs et encaisse les green fees : réduit l\'attente à l\'accueil.' },
  greenkeeper: { role: 'greenkeeper', label: 'Greenkeeper', salary: 2250, place: 'barn', shift: [6, 14], needs: 'barn', desc: 'Tond fairways et greens avec les machines du hangar : maintient l\'état du parcours.' },
  gardener: { role: 'gardener', label: 'Jardinier', salary: 1900, place: 'barn', shift: [7, 15], needs: 'barn', desc: 'Entretient roughs, massifs et abords : qualité visuelle et satisfaction.' },
  mechanic: { role: 'mechanic', label: 'Mécanicien', salary: 2300, place: 'barn', shift: [7.5, 16], needs: 'barn', max: 2, desc: 'Entretient les machines : moins de pannes, tontes plus efficaces.' },
  rangehand: { role: 'rangehand', label: 'Agent de practice', salary: 1800, place: 'practice', shift: [8, 17], needs: 'practice', max: 2, desc: 'Ramasse les balles du practice avec la voiturette-panier : le practice reste ouvert.' },
  instructor: { role: 'instructor', label: 'Moniteur de golf', salary: 2600, place: 'practice', shift: [9, 18], needs: 'practice', desc: 'Donne des cours particuliers (revenus) et fait progresser les débutants.' },
  barman: { role: 'barman', label: 'Barman', salary: 1850, place: 'clubhouse', shift: [11, 20], desc: 'Tient le bar du club-house : ventes et satisfaction après la partie.' },
  cook: { role: 'cook', label: 'Cuisinier', salary: 2400, place: 'brasserie', shift: [10, 21], needs: 'brasserie', desc: 'Prépare les repas de la brasserie : sans lui, pas de restauration.' },
  waiter: { role: 'waiter', label: 'Serveur', salary: 1800, place: 'brasserie', shift: [11, 21], needs: 'brasserie', desc: 'Sert en salle et en terrasse : capacité et qualité du service.' },
  cleaner: { role: 'cleaner', label: 'Agent d\'entretien', salary: 1750, place: 'clubhouse', shift: [6.5, 14.5], desc: 'Entretient les bâtiments : ralentit leur usure.' },
  sales: { role: 'sales', label: 'Commercial', salary: 2800, place: 'clubhouse', shift: [9, 18], max: 2, desc: 'Démarche entreprises et touristes : plus d\'abonnements et de visiteurs.' },
  accountant: { role: 'accountant', label: 'Comptable', salary: 2700, place: 'clubhouse', shift: [9, 17], max: 1, desc: 'Optimise les charges, les achats et la fiscalité.' },
  security: { role: 'security', label: 'Agent de sécurité', salary: 1900, place: 'clubhouse', shift: [10, 20], max: 4, desc: 'Sécurité des compétitions et du parking : exigée pour les grands tournois.' },
};

export const ROLE_ORDER: Role[] = ['greenkeeper', 'receptionist', 'barman', 'rangehand', 'instructor', 'gardener', 'mechanic', 'cook', 'waiter', 'cleaner', 'director', 'sales', 'accountant', 'security'];
