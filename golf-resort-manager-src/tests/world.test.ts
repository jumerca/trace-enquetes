import { ENVIRONMENTS } from '../src/data/environments';
import { generateTerrain } from '../src/sim/terrain';
import { layoutDomain, DEBUG } from '../src/sim/coursegen';
import { holeLength } from '../src/sim/course';
import { surfAt } from '../src/sim/world';
import { Surf } from '../src/sim/surfaces';

describe('génération du domaine', () => {
  for (const env of ENVIRONMENTS) for (const seed of [1, 42, 977]) {
    it(`${env.id} graine ${seed} : 9 trous jouables`, () => {
      const t0 = Date.now();
      const { world, road } = generateTerrain(env, seed);
      let L; try { L = layoutDomain(world, road, seed); } catch (e) { console.log('MAX', DEBUG.max); throw e; }
      expect(L.holes).toHaveLength(9);
      const par = L.holes.reduce((a, h) => a + h.par, 0);
      const len = L.holes.reduce((a, h) => a + holeLength(h), 0);
      for (const h of L.holes) {
        expect(surfAt(world, h.green[0], h.green[1])).toBe(Surf.Green);
        expect(surfAt(world, h.tee[0], h.tee[1])).toBe(Surf.Tee);
      }
      console.log(env.id, seed, 'par', par, Math.round(len), 'm', Date.now() - t0, 'ms');
    });
  }
});
