import { ENVIRONMENTS } from '../src/data/environments';
import { generateTerrain } from '../src/sim/terrain';
import { layoutDomain } from '../src/sim/coursegen';
import { generateGolfer } from '../src/sim/golfer';
import { playHole, ShotEnv, Shot, greenFriction, puttShot, newBall } from '../src/sim/golf';
import { Rng } from '../src/core/rng';
import { Surf } from '../src/sim/surfaces';

const { world, road } = generateTerrain(ENVIRONMENTS[0], 42);
const L = layoutDomain(world, road, 42);
const par = L.holes.reduce((a, h) => a + h.par, 0);

function round(hcp: number, n: number, seed = 1) {
  const rng = new Rng(seed);
  let tot = 0, putts = 0, fir = 0, firN = 0, gir = 0, pens = 0;
  for (let r = 0; r < n; r++) {
    const g = generateGolfer(rng, r, 'occasional', { hcp });
    for (const h of L.holes) {
      const env: ShotEnv = { w: world, hole: h, wind: { speed: 4, dir: rng.range(0, 6.28) }, wet: 0.2, stimp: 9, pressure: 0, proRules: hcp < 0, rng };
      const c = playHole(g, env);
      tot += c.strokes; putts += c.putts; pens += c.penalties; if (c.fir !== null) { firN++; if (c.fir) fir++; } if (c.gir) gir++;
    }
  }
  return { over: tot / n - par, putts: putts / n, fir: fir / firN, gir: gir / (n * 9), pens: pens / n };
}

describe('moteur de golf', () => {
  it('la physique du green respecte le stimp', () => {
    expect(greenFriction(10)).toBeGreaterThan(0.5);
    expect(greenFriction(10)).toBeLessThan(0.6);
  });

  it('les scores suivent le niveau des joueurs (calibrage par handicap)', () => {
    const res: Record<number, ReturnType<typeof round>> = {};
    for (const h of [-4, 0, 10, 20, 30, 45]) {
      res[h] = round(h, 24, 7 + h);
      console.log(`hcp ${h}: +${res[h].over.toFixed(1)} sur 9 trous, putts ${res[h].putts.toFixed(1)}, fairways ${(res[h].fir * 100).toFixed(0)}%, GIR ${(res[h].gir * 100).toFixed(0)}%, pénalités ${res[h].pens.toFixed(1)}`);
    }
    expect(res[0].over).toBeLessThan(res[10].over);
    expect(res[10].over).toBeLessThan(res[20].over);
    expect(res[20].over).toBeLessThan(res[30].over);
    expect(res[-4].over).toBeLessThan(3.5);
    expect(res[20].over).toBeGreaterThan(6);
  });

  it('un putt court est souvent rentré, un long rarement', () => {
    const rng = new Rng(3);
    const g = generateGolfer(rng, 1, 'member', { hcp: 10 });
    const h = L.holes[0];
    let short = 0, long = 0;
    for (let i = 0; i < 60; i++) {
      const env: ShotEnv = { w: world, hole: h, wind: { speed: 0, dir: 0 }, wet: 0, stimp: 9, pressure: 0, proRules: false, rng };
      const b = newBall(h); b.lie = Surf.Green;
      b.x = h.pin[0] + 1.2; b.z = h.pin[1]; if (puttShot(g, env, b).holed) short++;
      b.x = h.pin[0] + 9; b.z = h.pin[1] + 3; if (puttShot(g, env, b).holed) long++;
    }
    console.log('putts 1,2 m rentrés', short, '/60 ; 9,5 m', long, '/60');
    expect(short).toBeGreaterThan(long + 15);
  });

  it('chaque coup a une trajectoire continue cohérente avec son résultat', () => {
    const rng = new Rng(11);
    const g = generateGolfer(rng, 1, 'member', { hcp: 12 });
    const rec: Shot[] = [];
    for (const h of L.holes) playHole(g, { w: world, hole: h, wind: { speed: 5, dir: 1 }, wet: 0, stimp: 9, pressure: 0, proRules: false, rng }, rec);
    for (const s of rec) {
      expect(s.path.length).toBeGreaterThan(1);
      for (let i = 1; i < s.path.length; i++) expect(s.path[i].t).toBeGreaterThanOrEqual(s.path[i - 1].t);
      const last = s.path[s.path.length - 1];
      if (s.event === 'none' || s.event === 'holed') expect(Math.hypot(last.x - s.end[0], last.z - s.end[1])).toBeLessThan(0.5);
    }
  });
});
