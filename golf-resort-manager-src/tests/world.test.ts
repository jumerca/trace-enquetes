import { ENVIRONMENTS } from '../src/data/environments';
import { generateTerrain } from '../src/sim/terrain';
import { layoutDomain, DEBUG } from '../src/sim/coursegen';
import { holeLength } from '../src/sim/course';
import { surfAt, NO_WATER, N, CELL, World } from '../src/sim/world';
import { Surf } from '../src/sim/surfaces';

const waterNear = (w: World, x: number, z: number, r: number) => { for (let dz = -r; dz <= r; dz += 2) for (let dx = -r; dx <= r; dx += 2) if (Math.hypot(dx, dz) <= r && w.water[Math.floor((z + dz) / CELL) * N + Math.floor((x + dx) / CELL)] !== NO_WATER) return true; return false; };

describe('génération du domaine', () => {
  for (const env of ENVIRONMENTS) for (const seed of [1, 42, 77, 977, 1234]) {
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
      // putting green : entier (aucune allée ne le coupe) et à l'écart du bâtiment du practice (30 x 9 m, quel que soit son sens)
      for (let k = 0; k < 12; k++) for (const r of [0, 4, 7]) expect(surfAt(world, L.putting[0] + Math.cos(k * 0.52) * r, L.putting[1] + Math.sin(k * 0.52) * r)).toBe(Surf.Green);
      expect(Math.hypot(L.practice.x - L.putting[0], L.practice.z - L.putting[1])).toBeGreaterThan(32);
      expect(waterNear(world, L.putting[0], L.putting[1], 12)).toBe(false);
      console.log(env.id, seed, 'par', par, Math.round(len), 'm', Date.now() - t0, 'ms');
    });
  }
});
