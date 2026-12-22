// Web Worker de simulation : crée un domaine ou fait avancer la partie (jours entiers) sans bloquer l'affichage.
import { newGame, type GameState, type NewGameOptions } from './state';
import { fastForward } from './tick';

interface Req { s: GameState; days: number; create?: NewGameOptions }

self.onmessage = (e: MessageEvent<Req>) => {
  if (e.data.create) {
    (self as unknown as Worker).postMessage({ progress: 0 });
    try { (self as unknown as Worker).postMessage({ done: true, s: newGame(e.data.create) }); } catch (err) { (self as unknown as Worker).postMessage({ error: String((err as Error).message ?? err) }); }
    return;
  }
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
