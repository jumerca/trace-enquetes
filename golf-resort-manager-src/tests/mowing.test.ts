import { ENVIRONMENTS } from '../src/data/environments';
import { newGame } from '../src/sim/state';
import { mowLine, lateral, route, pointAlong, polyLen } from '../src/sim/course';

// Bandes de tonte : elles suivent la ligne du trou sans cassure, y compris dans les virages.
describe('ligne de tonte', () => {
  for (const env of ENVIRONMENTS) it(`${env.id} : direction continue et écart latéral sans saut`, () => {
    const s = newGame({ envId: env.id, seed: 77, name: 'Test', mode: 'career' });
    for (const h of s.holes) {
      const pl = mowLine(h), raw = route(h), dir = (i: number) => Math.atan2(pl[i + 1][1] - pl[i][1], pl[i + 1][0] - pl[i][0]);
      expect(pl[0]).toEqual(raw[0]); expect(pl[pl.length - 1]).toEqual(raw[raw.length - 1]);
      for (let i = 1; i < pl.length - 1; i++) { let d = Math.abs(dir(i) - dir(i - 1)); if (d > Math.PI) d = 2 * Math.PI - d; expect(d).toBeLessThan(0.05); }
      // sur 28 m de part et d'autre, deux points voisins de 1 m ont des écarts qui diffèrent d'au plus 1 m
      const L = polyLen(raw);
      for (let d = 10; d < L - 10; d += 7) {
        const p = pointAlong(raw, d), q = pointAlong(raw, d + 1), n = [-(q[1] - p[1]), q[0] - p[0]];
        let prev: number | null = null;
        for (let o = -28; o <= 28; o++) {
          const a = lateral(pl, p[0] + n[0] * o, p[1] + n[1] * o).lat, b = lateral(pl, q[0] + n[0] * o, q[1] + n[1] * o).lat;
          expect(Math.abs(a - b)).toBeLessThan(1.05);
          if (prev !== null) expect(Math.abs(a - prev)).toBeLessThan(1.05);
          prev = a;
        }
      }
    }
  });
});
