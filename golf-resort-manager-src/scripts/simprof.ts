// Mesure des pics de coût de la simulation (outil de développement) : npx vite-node scripts/simprof.ts
import { newGame } from '../src/sim/state';
import { step } from '../src/sim/tick';
import * as flights from '../src/sim/flights';
import * as golfer from '../src/sim/golfer';
import * as agents from '../src/sim/agents';
import { setNavStats } from '../src/sim/nav';
const ns = { calls: 0, fails: 0, iters: 0 }; setNavStats(ns);
const s = newGame({ envId: 'campagne', seed: 7, name: 'P', mode: 'career' });
const times: { t: number; at: number; ag: number }[] = [];
for (let d = 0; d < 3; d++) {
  const day = s.time.day;
  while (s.time.day === day) {
    const t0 = performance.now();
    step(s, 3);
    times.push({ t: performance.now() - t0, at: s.time.sec, ag: s.agents.length });
  }
}
times.sort((a, b) => b.t - a.t);
const tot = times.reduce((a, b) => a + b.t, 0);
console.log('steps', times.length, 'total ms', tot.toFixed(0), 'avg', (tot / times.length).toFixed(3));
console.log('top', times.slice(0, 15).map((x) => `${x.t.toFixed(1)}ms@${(x.at / 3600).toFixed(2)}h/${x.ag}`).join('  '));
console.log('>10ms', times.filter((x) => x.t > 10).length, '>5ms', times.filter((x) => x.t > 5).length);
console.log('A*', ns);
void flights; void golfer; void agents;
