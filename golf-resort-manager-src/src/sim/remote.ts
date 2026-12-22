// Simulation accélérée hors du fil principal ; le résultat est recopié dans l'état existant (le moteur 3D
// garde ses références). Repli sur le fil principal si les Web Workers ne sont pas disponibles.
import type { GameState } from './state';
import { skipToNextDay } from './tick';

/** simulation sur le fil principal, un jour à la fois : l'affichage respire entre deux jours */
async function onMainThread(s: GameState, days: number, onProgress: (p: number) => void) {
  for (let d = 0; d < days && !s.gameOver; d++) { skipToNextDay(s); onProgress((d + 1) / days); await new Promise((r) => setTimeout(r, 0)); }
}

export async function advanceDays(s: GameState, days: number, onProgress: (p: number) => void): Promise<void> {
  let w: Worker | null = null;
  // le navigateur ou l'hébergeur peut refuser les Web Workers : l'état n'a pas été touché, on reprend ici sans rien perdre
  try { w = typeof Worker === 'undefined' ? null : new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { w = null; }
  if (!w) return onMainThread(s, days, onProgress);
  const wk = w;
  let r: GameState | null;
  try {
    r = await new Promise<GameState | null>((res, rej) => {
      let alive = false;
      wk.onmessage = (e) => { alive = true; const m = e.data; if (m.error) rej(new Error(m.error)); else if (m.done) res(m.s); else onProgress(m.progress); };
      wk.onerror = (e) => { if (alive) rej(new Error(e.message || 'Erreur du Web Worker')); else res(null); };
      wk.postMessage({ s, days });
    });
  } finally { wk.terminate(); }
  if (r) merge(s, r); else await onMainThread(s, days, onProgress);
}

function merge(s: GameState, r: GameState) {
  const w = s.world, rw = r.world;
  w.heights.set(rw.heights); w.surf.set(rw.surf); w.water.set(rw.water); w.trees.set(rw.trees); w.owned.set(rw.owned); w.occ.set(rw.occ);
  // les compteurs de révision augmentent toujours : le rendu se met à jour si quelque chose a changé
  w.rev = { surf: Math.max(w.rev.surf, rw.rev.surf), height: Math.max(w.rev.height, rw.rev.height), trees: Math.max(w.rev.trees, rw.rev.trees), water: Math.max(w.rev.water, rw.rev.water), owned: Math.max(w.rev.owned, rw.rev.owned) };
  for (const k of Object.keys(r) as (keyof GameState)[]) if (k !== 'world') (s as unknown as Record<string, unknown>)[k] = r[k];
}
