import { newGame } from '../src/sim/state';
import { skipToNextDay, step } from '../src/sim/tick';
import { scheduleTournament, simulateRest, sortedEntries } from '../src/sim/tournament';
import { placeBuilding, buyParcelAt, paintBrush, canPlace } from '../src/sim/editor';
import { Surf } from '../src/sim/surfaces';
import { surfAt } from '../src/sim/world';

describe('compétitions et outils', () => {
  it('une Coupe du Club se joue réellement puis livre un classement cohérent', () => {
    const s = newGame({ envId: 'campagne', seed: 42, name: 'T', mode: 'career' });
    expect(scheduleTournament(s, 'club', 1)).toBeNull();
    skipToNextDay(s); // jour 1 : la compétition démarre à l'ouverture
    const t = s.tournaments[0];
    expect(t.state).toBe('live');
    for (let i = 0; i < 3 * 3600; i++) step(s, 1);
    const playing = t.entries.filter((e) => e.thru > 0).length;
    expect(playing).toBeGreaterThan(3);
    simulateRest(s, t);
    expect(t.state).toBe('done');
    const r = sortedEntries(t);
    expect(r[0].toPar).toBeLessThanOrEqual(r[r.length - 1].toPar);
    expect(r.every((e) => e.rounds.length === 1)).toBe(true);
    console.log('vainqueur', t.winner, r[0].total, 'dernier', r[r.length - 1].total);
  }, 120000);

  it('construction, achat de terrain et peinture du parcours', () => {
    const s = newGame({ envId: 'floride', seed: 3, name: 'T', mode: 'career' });
    const cash = s.cash;
    // cherche un emplacement constructible pour un pro shop près du club-house
    const ch = s.buildings[0];
    let placed = false;
    for (let r = 30; r < 160 && !placed; r += 6) for (let a = 0; a < 6.28 && !placed; a += 0.4) {
      const x = ch.x + Math.cos(a) * r, z = ch.z + Math.sin(a) * r;
      if (canPlace(s, 'proshop', Math.round(x / 2) * 2, Math.round(z / 2) * 2, 0).ok) { expect(placeBuilding(s, 'proshop', Math.round(x / 2) * 2, Math.round(z / 2) * 2, 0)).toBeNull(); placed = true; }
    }
    expect(placed).toBe(true);
    expect(s.cash).toBeLessThan(cash);
    expect(buyParcelAt(s, 10, 10)).not.toBeNull(); // parcelle non contiguë
    const h = s.holes[0];
    const x = (h.tee[0] + h.green[0]) / 2 + 3, z = (h.tee[1] + h.green[1]) / 2;
    expect(paintBrush(s, Surf.Bunker, x, z, 4)).toBeNull();
    expect(surfAt(s.world, x, z)).toBe(Surf.Bunker);
  }, 60000);
});
