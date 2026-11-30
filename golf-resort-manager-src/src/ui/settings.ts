// Préférences locales (qualité graphique, affichage) — jamais mélangées aux sauvegardes de carrière.
import type { Quality } from '../render/engine';

export interface Prefs { quality: Quality | 'auto'; fps: boolean; autosave: boolean; tutorial: boolean }
const KEY = 'grm-prefs';

export function loadPrefs(): Prefs {
  const d: Prefs = { quality: 'auto', fps: false, autosave: true, tutorial: true };
  try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return d; }
}
export function savePrefs(p: Prefs) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* stockage indisponible */ } }

/** niveau automatique : Équilibré partout (résolution adaptée en continu par le moteur), Économique seulement
 *  sur les appareils très modestes (≤ 2 Go de mémoire ou ≤ 2 cœurs) */
export function autoQuality(): Quality {
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  if (mem <= 2 || cores <= 2) return 'eco';
  return 'balanced';
}
export const resolveQuality = (p: Prefs): Quality => (p.quality === 'auto' ? autoQuality() : p.quality);
export const QUALITY_LABEL: Record<Quality | 'auto', string> = { auto: 'Automatique', eco: 'Économique', balanced: 'Équilibré', ultra: 'Ultra' };
