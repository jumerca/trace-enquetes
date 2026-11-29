import { newGame } from '../src/sim/state';
import { step } from '../src/sim/tick';
import { placeBuilding, canPlace } from '../src/sim/editor';

describe('V0.3 domaine vivant', () => {
  it('voiturettes louées : parties complètes, retour au garage, recettes', () => {
    const s = newGame({ envId: 'campagne', seed: 42, name: 'C', mode: 'sandbox' });
    const ch = s.buildings[0];
    let ok = false;
    for (let r = 40; r < 200 && !ok; r += 6) for (let a = 0; a < 6.28 && !ok; a += 0.35) {
      const x = Math.round((ch.x + Math.cos(a) * r) / 2) * 2, z = Math.round((ch.z + Math.sin(a) * r) / 2) * 2;
      if (canPlace(s, 'cartbarn', x, z, 0).ok) ok = placeBuilding(s, 'cartbarn', x, z, 0) === null;
    }
    expect(ok).toBe(true);
    let maxCarts = 0, rides = 0, cartFlights = new Set<number>();
    const day = s.time.day;
    while (s.time.day === day) {
      step(s, 1);
      maxCarts = Math.max(maxCarts, s.vehicles.filter((v) => v.kind === 'cart').length);
      rides = Math.max(rides, s.agents.filter((a) => a.anim === 'ride' && a.kind === 'golfer').length);
      for (const f of s.flights) if (f.carts?.length) cartFlights.add(f.id);
    }
    const st = s.stats[s.stats.length - 1];
    const L = s.ledger[s.ledger.length - 1];
    console.log('voiturettes max', maxCarts, 'joueurs assis max', rides, 'parties en voiturette', cartFlights.size, 'jour', JSON.stringify(st), 'recettes voiturettes', L.rev.carts);
    expect(cartFlights.size).toBeGreaterThan(0);
    expect(rides).toBeGreaterThan(0);
    expect(st.rounds).toBeGreaterThan(10);
    expect(st.avgWait).toBeLessThan(25);
    expect(s.vehicles.filter((v) => v.kind === 'cart').length).toBe(0);
  }, 120000);
});

import { ENVIRONMENTS } from '../src/data/environments';
import { planExpansion, applyExpansion } from '../src/sim/expand';
import { courseHoles } from '../src/sim/state';
import { surfAt } from '../src/sim/world';
import { Surf } from '../src/sim/surfaces';

describe('agrandissement à 18 trous', () => {
  for (const env of ENVIRONMENTS) it(`${env.id} : tracé trouvé, travaux réalisés`, () => {
    const s = newGame({ envId: env.id, seed: 5, name: 'E', mode: 'career' });
    s.cash = 2_000_000;
    const t0 = Date.now();
    const p = planExpansion(s);
    if (typeof p === 'string') throw new Error(p);
    expect(applyExpansion(s, p)).toBeNull();
    const hs = courseHoles(s);
    expect(hs.length).toBe(18);
    for (const h of hs.slice(9)) expect(surfAt(s.world, h.green[0], h.green[1])).toBe(Surf.Green);
    console.log(env.id, '18 trous', hs.reduce((a, h) => a + h.par, 0), 'par,', p.length, 'm ajoutés,', p.parcels.length, 'parcelles,', Math.round(p.total), '€,', Date.now() - t0, 'ms');
  }, 60000);

  it('les clients jouent des parties de 18 trous jusqu\'au bout', () => {
    const s = newGame({ envId: 'campagne', seed: 5, name: 'E', mode: 'sandbox' });
    const p = planExpansion(s);
    if (typeof p === 'string') throw new Error(p);
    applyExpansion(s, p);
    let full = 0;
    const day = s.time.day;
    const seen = new Set<number>();
    while (s.time.day === day) { step(s, 2); for (const f of s.flights) if (f.state === 'done' && f.holes === 18 && !seen.has(f.id)) { seen.add(f.id); full++; } }
    console.log('parties de 18 trous terminées', full, 'jour', JSON.stringify(s.stats[s.stats.length - 1]));
    expect(full).toBeGreaterThan(0);
  }, 120000);
});
