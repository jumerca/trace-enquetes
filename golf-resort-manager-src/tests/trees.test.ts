import { TREE_KINDS, ENVIRONMENTS } from '../src/data/environments';
import { crownGeo } from '../src/render/vegetation';
import { newGame, type GameState } from '../src/sim/state';
import { placeBuilding, treeBrush, canPlace } from '../src/sim/editor';
import { serialize, deserialize } from '../src/save/save';
import { CELL, N, TREE_REACH, clearTreesAround, footprintGap, hIdx, padBump, treeClearance } from '../src/sim/world';

/** arbres dont le feuillage entre dans un bâtiment */
const intruders = (s: GameState) => {
  const out: string[] = [];
  for (const b of s.buildings) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const t = s.world.trees[j * N + i]; if (t && treeClearance(b, t, i, j) < 0) out.push(`${b.type} ${i},${j}`); }
  return out;
};

describe('arbres et bâtiments', () => {
  it('le rayon de feuillage déclaré couvre le modèle 3D de chaque espèce', () => {
    TREE_KINDS.forEach((sp, n) => {
      const p = crownGeo(sp, 1).getAttribute('position'); let r = 0;
      for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
      expect(r, sp).toBeLessThanOrEqual(TREE_REACH[n + 1]);
      expect(r, sp).toBeGreaterThan(TREE_REACH[n + 1] * 0.85);
    });
  });

  it.each(ENVIRONMENTS.map((e) => e.id))('%s : bâtiments de départ sans arbre dedans, sur un sol plan, écartés les uns des autres', (envId) => {
    for (const seed of [77, 4321]) {
      const s = newGame({ envId, seed, name: 'T', mode: 'sandbox' });
      expect(intruders(s)).toEqual([]);
      for (const b of s.buildings) expect(padBump(s.world, b), `${b.type} ${seed}`).toBeLessThan(0.02);
      for (const a of s.buildings) for (const b of s.buildings) if (a.id < b.id) expect(footprintGap(a, b), `${a.type}/${b.type} ${seed}`).toBeGreaterThan(3);
    }
  });

  it('construire abat les arbres gênants, le pinceau n\'en replante pas dans les murs', () => {
    const s = newGame({ envId: 'correze', seed: 77, name: 'T', mode: 'sandbox' }), ch = s.buildings[0];
    let at: [number, number] | null = null;
    for (let r = 40; r < 220 && !at; r += 8) for (let a = 0; a < 6.28 && !at; a += 0.3) { const x = ch.x + Math.cos(a) * r, z = ch.z + Math.sin(a) * r; if (canPlace(s, 'proshop', x, z, 0).ok) at = [x, z]; }
    expect(at).not.toBeNull();
    const pk = s.buildings.find((b) => b.type === 'parking')!;
    expect(canPlace(s, 'proshop', pk.x, pk.z, 0).ok).toBe(false); // jamais sur le parking
    expect(s.buildings.every((b) => footprintGap(b, { x: at![0], z: at![1], w: 14, d: 10, rot: 0 }) >= 1.5)).toBe(true);
    for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) s.world.trees[(Math.floor(at![1] / CELL) + j) * N + Math.floor(at![0] / CELL) + i] = 1;
    expect(placeBuilding(s, 'proshop', at![0], at![1], 0)).toBeNull();
    for (const b of s.buildings) if (b.type !== 'proshop') clearTreesAround(s.world, b, 0); // plantés ci-dessus sur les voisins
    expect(intruders(s)).toEqual([]);
    for (const b of s.buildings) expect(padBump(s.world, b), b.type).toBeLessThan(0.02);
    treeBrush(s, 'remove', at![0], at![1], 34, 'oak');
    const n0 = s.world.trees.filter(Boolean).length;
    treeBrush(s, 'plant', at![0], at![1], 34, 'oak');
    expect(s.world.trees.filter(Boolean).length).toBeGreaterThan(n0);
    expect(intruders(s)).toEqual([]);
  });

  it('une ancienne partie est nettoyée au chargement, sans toucher aux autres arbres', () => {
    const s = newGame({ envId: 'campagne', seed: 5, name: 'T', mode: 'sandbox' }), ch = s.buildings[0];
    const k = Math.floor(ch.z / CELL) * N + Math.floor(ch.x / CELL), before = s.world.trees.filter(Boolean).length;
    s.world.trees[k] = 1;
    const pk = s.buildings.find((b) => b.type === 'parking')!;
    s.world.heights[hIdx(Math.floor(pk.x / CELL) + 3, Math.floor(pk.z / CELL) + 1)] += 2;
    expect(padBump(s.world, pk)).toBeGreaterThan(1);
    const r = deserialize(serialize(s));
    expect(r.world.trees[k]).toBe(0);
    expect(padBump(r.world, pk)).toBeLessThan(0.02);
    expect(deserialize(serialize(r)).world.heights).toEqual(r.world.heights); // recharger ne modifie plus rien
    expect(r.world.trees.filter(Boolean).length).toBe(before);
  });
});
