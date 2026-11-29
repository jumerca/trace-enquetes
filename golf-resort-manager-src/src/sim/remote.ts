// Simulation accélérée hors du fil principal ; le résultat est recopié dans l'état existant (le moteur 3D
// garde ses références). Repli sur le fil principal si les Web Workers ne sont pas disponibles.
import type { GameState } from './state';
import { skipToNextDay } from './tick';

export async function advanceDays(s: GameState, days: number, onProgress: (p: number) => void): Promise<void> {
  if (typeof Worker === 'undefined') { for (let d = 0; d < days && !s.gameOver; d++) { skipToNextDay(s); onProgress((d + 1) / days); } return; }
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  try {
    const r = await new Promise<GameState>((res, rej) => {
      w.onmessage = (e) => { const m = e.data; if (m.error) rej(new Error(m.error)); else if (m.done) res(m.s); else onProgress(m.progress); };
      w.onerror = (e) => rej(new Error(e.message || 'Erreur du Web Worker'));
      w.postMessage({ s, days });
    });
    merge(s, r);
  } finally { w.terminate(); }
}

function merge(s: GameState, r: GameState) {
  const w = s.world, rw = r.world;
  w.heights.set(rw.heights); w.surf.set(rw.surf); w.water.set(rw.water); w.trees.set(rw.trees); w.owned.set(rw.owned); w.occ.set(rw.occ);
  // les compteurs de révision augmentent toujours : le rendu se met à jour si quelque chose a changé
  w.rev = { surf: Math.max(w.rev.surf, rw.rev.surf), height: Math.max(w.rev.height, rw.rev.height), trees: Math.max(w.rev.trees, rw.rev.trees), water: Math.max(w.rev.water, rw.rev.water), owned: Math.max(w.rev.owned, rw.rev.owned) };
  for (const k of Object.keys(r) as (keyof GameState)[]) if (k !== 'world') (s as unknown as Record<string, unknown>)[k] = r[k];
}
