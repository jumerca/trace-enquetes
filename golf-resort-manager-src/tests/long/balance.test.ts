// Équilibrage : carrière simulée sur plusieurs saisons sans intervention (BALANCE_YEARS, BALANCE_ENV).
import { newGame } from '../../src/sim/state';
import { fastForward } from '../../src/sim/tick';
import { sum } from '../../src/sim/economy';
import { monthName } from '../../src/sim/calendar';
import { appendFileSync } from 'node:fs';
const out = (l: string) => appendFileSync(process.env.BALANCE_OUT ?? '/tmp/balance.txt', l + '\n');

it.skipIf(!process.env.BALANCE_YEARS)('carrière passive', () => {
  const years = Number(process.env.BALANCE_YEARS ?? 2);
  const s = newGame({ envId: process.env.BALANCE_ENV ?? 'campagne', seed: 11, name: 'B', mode: 'career' });
  let lastM = -1;
  const t0 = Date.now();
  while (s.time.day < years * 365 && !s.gameOver) {
    fastForward(s, (s.time.day + 1) * 86400 + 7.75 * 3600, 1e9);
    const L = s.ledger[s.ledger.length - 2];
    if (L && s.ledger.length - 2 !== lastM) {
      lastM = s.ledger.length - 2;
      const members = s.golfers.filter((g) => g.member).length;
      const days = s.stats.filter((x) => x.day >= s.time.day - 30);
      const vis = days.reduce((a, x) => a + x.visitors, 0);
      out(`${monthName(L.m).slice(0, 4)} ${L.y} | rec ${Math.round(sum(L.rev))} | ch ${Math.round(sum(L.exp))} | caisse ${Math.round(s.cash)} | visiteurs ${vis} | membres ${members} | sat ${s.satisfaction.toFixed(0)} | rép ${s.reputation.toFixed(0)} | état ${days.length ? days[days.length - 1].condition : 0} | ${Math.round((Date.now() - t0) / 1000)}s`);
      out('   R ' + JSON.stringify(Object.fromEntries(Object.entries(L.rev).map(([k, v]) => [k, Math.round(v)]))) + ' C ' + JSON.stringify(Object.fromEntries(Object.entries(L.exp).map(([k, v]) => [k, Math.round(v)]))));
    }
  }
  out(`fin ${s.time.day} ${s.gameOver ?? 'OK'} ${Math.round(s.cash)}`);
}, 3600_000);
