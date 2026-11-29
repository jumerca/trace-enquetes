// Préférences locales (qualité graphique, affichage) — jamais mélangées aux sauvegardes de carrière.
import type { Quality } from '../render/engine';

export interface Prefs { quality: Quality | 'auto'; fps: boolean; autosave: boolean; tutorial: boolean }
const KEY = 'grm-prefs';

export function loadPrefs(): Prefs {
  const d: Prefs = { quality: 'auto', fps: false, autosave: true, tutorial: true };
  try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return d; }
}
export function savePrefs(p: Prefs) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* stockage indisponible */ } }

/** niveau automatique : Économique sur les appareils modestes (≤ 4 Go, ≤ 4 cœurs, mobiles) */
export function autoQuality(): Quality {
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (mem <= 4 || cores <= 4) return 'eco';
  if (mobile) return 'balanced';
  return 'balanced';
}
export const resolveQuality = (p: Prefs): Quality => (p.quality === 'auto' ? autoQuality() : p.quality);
export const QUALITY_LABEL: Record<Quality | 'auto', string> = { auto: 'Automatique', eco: 'Économique', balanced: 'Équilibré', ultra: 'Ultra' };
