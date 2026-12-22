// allées : tout le domaine est relié au parking, et le décor des abords ne gêne personne
import { describe, it, expect } from 'vitest';
import { ENVIRONMENTS } from '../src/data/environments';
import { BUILDINGS } from '../src/data/buildings';
import { newGame, PAVED, type GameState } from '../src/sim/state';
import { teeFurniture, greenSide, type P2 } from '../src/sim/course';
import { gardenOf, plazaSpots, plaza } from '../src/sim/garden';
import { upgradeBuilding, canPlace } from '../src/sim/editor';
import { door } from '../src/sim/places';
import { findPath } from '../src/sim/nav';
import { step } from '../src/sim/tick';
import { serialize, deserialize } from '../src/save/save';
import { SN, SCELL, fountainOf, footprintGap, rebuildOcc } from '../src/sim/world';
import { Surf } from '../src/sim/surfaces';

const at = (p: P2) => Math.floor(p[1] / SCELL) * SN + Math.floor(p[0] / SCELL);
/** cases d'allée, de route ou de parking que l'on atteint depuis le parking, de proche en proche : aucun trou n'est toléré */
function reach(s: GameState) {
  const f = s.world.surf, ok = (k: number) => f[k] === Surf.Path || f[k] === Surf.Road || f[k] === Surf.Parking;
  const pk = s.buildings.find((b) => b.type === 'parking')!, st = [at([pk.x, pk.z])], seen = new Uint8Array(SN * SN); seen[st[0]] = 1;
  while (st.length) { const k = st.pop()!; for (const d of [1, -1, SN, -SN]) { const q = k + d; if (q >= 0 && q < SN * SN && !seen[q] && ok(q)) { seen[q] = 1; st.push(q); } } }
  return { seen, near: (p: P2, r = 3) => { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (seen[at(p) + b * SN + a]) return true; return false; } };
}
const linked = (s: GameState) => { const r = reach(s); return s.holes.flatMap((h) => [r.near(teeFurniture(h).pathIn) ? [] : [`départ ${h.id}`], r.near(greenSide(h)) ? [] : [`green ${h.id}`]].flat()); };

describe('allées et abords', () => {
  it.each(ENVIRONMENTS.map((e) => e.id))('%s : départs, greens et bâtiments reliés au parking, sans tronçon isolé', (envId) => {
    const s = newGame({ envId, seed: 77, name: 'T', mode: 'sandbox' }), r = reach(s);
    expect(linked(s)).toEqual([]);
    for (const t of ['clubhouse', 'barn'] as const) expect(r.near(door(s.buildings.find((b) => b.type === t)!)), t).toBe(true);
    let lost = 0; for (let k = 0; k < SN * SN; k++) if (s.world.surf[k] === Surf.Path && !r.seen[k]) lost++;
    expect(lost).toBe(0);
  });

  it('le décor reste hors des bâtiments et des surfaces de jeu, la porte reste accessible', () => {
    for (const envId of ['campagne', 'floride']) {
      const s = newGame({ envId, seed: 5, name: 'T', mode: 'sandbox' });
      const ch = s.buildings.find((b) => b.type === 'clubhouse')!, pk = s.buildings.find((b) => b.type === 'parking')!;
      const items = s.buildings.flatMap((b) => gardenOf(s.world, b, s.buildings.filter((o) => o !== b)));
      expect(items.length).toBeGreaterThan(12);
      expect(items.filter((i) => i.kind === 'fountain')).toHaveLength(1);
      for (const i of items) {
        for (const b of s.buildings) expect(footprintGap(b, { x: i.x, z: i.z, w: 0, d: 0, rot: 0 }), `${i.kind} / ${b.type}`).toBeGreaterThan(0);
        expect([Surf.Green, Surf.Tee, Surf.Bunker, Surf.Fairway, Surf.Road, Surf.Parking]).not.toContain(s.world.surf[at([i.x, i.z])]);
      }
      // du parking à l'entrée en contournant la fontaine
      const p = findPath(s.world, [pk.x, pk.z - pk.d / 2 - 1], door(ch))!, f = fountainOf(ch)!;
      expect(p).toBeTruthy();
      let q: P2 = [pk.x, pk.z - pk.d / 2 - 1];
      for (const n of p) { for (let t = 0; t <= 1; t += 0.05) expect(Math.hypot(q[0] + (n[0] - q[0]) * t - f.x, q[1] + (n[1] - q[1]) * t - f.z)).toBeGreaterThan(f.r - 0.3); q = n; }
      expect(canPlace(s, 'proshop', f.x, f.z, 0).ok).toBe(false);
    }
  });

  it('des golfeurs s\'attardent sur le parvis puis repartent', () => {
    const s = newGame({ envId: 'floride', seed: 5, name: 'T', mode: 'sandbox' });
    const seen = new Set<number>();
    while (s.time.day === 0) { step(s, 2); for (const a of s.agents) if (a.state === 'plaza') seen.add(a.id); }
    expect(seen.size).toBeGreaterThan(3);
    for (let i = 0; i < 1800; i++) step(s, 2);
    expect(s.agents.some((a) => seen.has(a.id) && a.kind === 'golfer')).toBe(false);
  });

  it('chaque bâtiment de départ atteint son dernier niveau, la fontaine garde sa place', () => {
    for (const envId of ['campagne', 'alpes']) {
      const s = newGame({ envId, seed: 5, name: 'T', mode: 'sandbox' }), ch = s.buildings.find((b) => b.type === 'clubhouse')!, o = s.buildings.filter((b) => b !== ch);
      for (const b of s.buildings) while (b.level < BUILDINGS[b.type].levels.length) {
        expect(upgradeBuilding(s, b.id), `${envId} ${b.type} niveau ${b.level + 1}`).toBeNull();
        const items = gardenOf(s.world, ch, o);
        expect(items.some((i) => i.kind === 'fountain'), `fontaine, ${b.type} niveau ${b.level}`).toBe(true);
        for (const i of items) for (const q of s.buildings) expect(footprintGap(q, { x: i.x, z: i.z, w: 0, d: 0, rot: 0 }), i.kind).toBeGreaterThan(0);
        expect(plazaSpots(s.world, ch, o).length).toBeGreaterThan(7);
        expect(findPath(s.world, door(ch), door(s.buildings.find((q) => q.type === 'barn')!))).toBeTruthy();
      }
      for (const a of s.buildings) for (const b of s.buildings) if (a.id < b.id) expect(footprintGap(a, b), `${a.type}/${b.type}`).toBeGreaterThan(1);
      expect(linked(s)).toEqual([]);
    }
  });

  it('un voisin trop proche décale le club-house au lieu d\'interdire son dernier niveau', () => {
    // disposition des parties d'avant la 0.13 : putting green à 34 m du club-house
    const s = newGame({ envId: 'campagne', seed: 5, name: 'T', mode: 'sandbox' }), ch = s.buildings.find((b) => b.type === 'clubhouse')!, pu = s.buildings.find((b) => b.type === 'putting')!;
    const side = Math.sign(pu.x - ch.x) || 1, x0 = ch.x; pu.x = ch.x + side * 34; pu.z = ch.z - 8; rebuildOcc(s.world, s.buildings);
    expect(upgradeBuilding(s, ch.id)).toBeNull(); expect(upgradeBuilding(s, ch.id)).toBeNull();
    expect(ch.level).toBe(3); expect(Math.abs(ch.x - x0)).toBeLessThanOrEqual(3);
    expect(footprintGap(ch, pu)).toBeGreaterThanOrEqual(1.5);
  });

  it('une partie d\'avant la 0.13 est remise en état une seule fois', () => {
    const s = newGame({ envId: 'correze', seed: 77, name: 'T', mode: 'sandbox' });
    // réseau abîmé comme dans les anciennes versions : parvis disparu, allées coupées un peu partout
    const ch = s.buildings.find((b) => b.type === 'clubhouse')!, p = plaza(ch);
    for (let k = 0; k < SN * SN; k++) if (s.world.surf[k] === Surf.Path) { const x = (k % SN) * SCELL, z = Math.floor(k / SN) * SCELL; if (Math.hypot(x - p[0], z - p[1]) < 60 || (x + z) % 90 < 14) s.world.surf[k] = Surf.Meadow; }
    delete s.paved;
    expect(linked(s).length).toBeGreaterThan(9);
    const back = deserialize(serialize(s));
    expect(linked(back)).toEqual([]);
    expect(back.paved).toBe(PAVED);
    // la remise en état ne revient pas sur ce que le joueur change ensuite
    back.world.surf[at(p)] = Surf.Flowers;
    expect(deserialize(serialize(back)).world.surf[at(p)]).toBe(Surf.Flowers);
  });
});
