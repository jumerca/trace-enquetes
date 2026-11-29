import { newGame } from '../src/sim/state';
import { step, skipToNextDay } from '../src/sim/tick';
import { sum } from '../src/sim/economy';

describe('simulation du domaine', () => {
  it('une journée complète : arrivées, parties, dépenses, départs', () => {
    const s = newGame({ envId: 'campagne', seed: 42, name: 'Test', mode: 'career' });
    const t0 = performance.now();
    let maxAgents = 0, maxFlights = 0, playing = 0;
    // simule jusqu'à midi pas à pas (comme à l'écran)
    while (s.time.day === 0 && s.time.sec < 15 * 3600) { step(s, 1); maxAgents = Math.max(maxAgents, s.agents.length); maxFlights = Math.max(maxFlights, s.flights.length); playing = Math.max(playing, s.agents.filter((a) => a.state === 'play').length); }
    const mowers = s.vehicles.filter((v) => v.kind === 'mower').length;
    skipToNextDay(s);
    const st = s.stats[0];
    console.log('jour 1', JSON.stringify(st), 'agents max', maxAgents, 'parties max', maxFlights, 'joueurs simultanés', playing, 'tondeuses', mowers, Math.round(performance.now() - t0), 'ms');
    console.log('ledger', JSON.stringify(s.ledger[0]));
    expect(st.visitors).toBeGreaterThan(5);
    expect(st.rounds).toBeGreaterThan(3);
    expect(playing).toBeGreaterThan(2);
    expect(s.ledger[0].rev.greenfees).toBeGreaterThan(0);
  });

  it('un mois de gestion sans plantage, économie cohérente', () => {
    const s = newGame({ envId: 'mediterranee', seed: 7, name: 'Test', mode: 'career' });
    const t0 = performance.now();
    for (let d = 0; d < 31; d++) skipToNextDay(s);
    const L = s.ledger[0];
    console.log('mars', Math.round(sum(L.rev)), '€ recettes', Math.round(sum(L.exp)), '€ charges, trésorerie', Math.round(s.cash), 'rép', s.reputation.toFixed(1), 'sat', s.satisfaction.toFixed(1), 'membres', s.golfers.filter((g) => g.member).length, Math.round(performance.now() - t0), 'ms');
    console.log('cond', s.holes.map((h) => Math.round(h.cond.green) + '/' + Math.round(h.cond.fairway)).join(' '));
    console.log(JSON.stringify(L.rev), JSON.stringify(L.exp));
    console.log(s.stats.slice(0, 31).map((x) => x.visitors).join(','));
    expect(s.time.day).toBe(31);
    expect(isFinite(s.cash)).toBe(true);
  }, 120000);
});
