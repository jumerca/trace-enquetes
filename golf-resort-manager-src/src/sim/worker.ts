// Web Worker de simulation : fait avancer la partie (jours entiers) sans bloquer l'affichage.
import type { GameState } from './state';
import { fastForward } from './tick';

interface Req { s: GameState; days: number }

self.onmessage = (e: MessageEvent<Req>) => {
  const s = e.data.s;
  const target = s.time.day + e.data.days;
  try {
    while (s.time.day < target && !s.gameOver) {
      fastForward(s, (s.time.day + 1) * 86400 + 7.75 * 3600, 1e9);
      (self as unknown as Worker).postMessage({ progress: 1 - (target - s.time.day) / e.data.days, day: s.time.day });
    }
    (self as unknown as Worker).postMessage({ done: true, s });
  } catch (err) {
    (self as unknown as Worker).postMessage({ error: String((err as Error).message ?? err) });
  }
};
