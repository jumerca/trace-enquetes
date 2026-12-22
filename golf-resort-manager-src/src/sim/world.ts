// Monde du domaine : grilles de relief, de surfaces, d'eau, d'arbres et de parcelles + requêtes géométriques.
import { Surf, SURF } from './surfaces';

export const N = 384;            // cellules de relief (4 m) par côté
export const CELL = 4;           // m
export const SN = 768;           // cellules de surface (2 m) par côté
export const SCELL = 2;          // m
export const WORLD = N * CELL;   // 1536 m → 236 ha
export const PARCEL = 16;        // cellules de relief par parcelle (64 m)
export const PN = N / PARCEL;    // 24 parcelles par côté
export const NO_WATER = -9999;

export interface World {
  heights: Float32Array;   // (N+1)² altitudes aux coins
  surf: Uint8Array;        // SN² surfaces
  water: Float32Array;     // N² niveau d'eau (NO_WATER sinon)
  trees: Uint8Array;       // N² essence d'arbre (0 = aucun, sinon index + 1)
  owned: Uint8Array;       // PN² parcelles possédées
  /** occupation par les bâtiments (dérivée, non sauvegardée) */
  occ: Int32Array;         // N² id de bâtiment ou -1
  /** compteur de version des surfaces / du relief (pour le rendu) */
  rev: { surf: number; height: number; trees: number; water: number; owned: number };
}

export function createWorld(): World {
  return {
    heights: new Float32Array((N + 1) * (N + 1)),
    surf: new Uint8Array(SN * SN),
    water: new Float32Array(N * N).fill(NO_WATER),
    trees: new Uint8Array(N * N),
    owned: new Uint8Array(PN * PN),
    occ: new Int32Array(N * N).fill(-1),
    rev: { surf: 1, height: 1, trees: 1, water: 1, owned: 1 },
  };
}

export const hIdx = (i: number, j: number) => j * (N + 1) + i;

/** altitude interpolée (bilinéaire) en un point du monde */
export function heightAt(w: World, x: number, z: number) {
  const fx = Math.min(Math.max(x / CELL, 0), N - 1e-4), fz = Math.min(Math.max(z / CELL, 0), N - 1e-4);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const H = w.heights, r = N + 1;
  const a = H[j * r + i], b = H[j * r + i + 1], c = H[(j + 1) * r + i], d = H[(j + 1) * r + i + 1];
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

/** gradient du relief (dh/dx, dh/dz) */
export function gradAt(w: World, x: number, z: number): [number, number] {
  const e = 1;
  return [(heightAt(w, x + e, z) - heightAt(w, x - e, z)) / (2 * e), (heightAt(w, x, z + e) - heightAt(w, x, z - e)) / (2 * e)];
}

export function surfAt(w: World, x: number, z: number): Surf {
  const i = Math.floor(x / SCELL), j = Math.floor(z / SCELL);
  if (i < 0 || j < 0 || i >= SN || j >= SN) return Surf.Meadow;
  return w.surf[j * SN + i] as Surf;
}

export function inWorld(x: number, z: number) { return x >= 0 && z >= 0 && x < WORLD && z < WORLD; }

export function ownedAt(w: World, x: number, z: number) {
  const pi = Math.floor(x / (PARCEL * CELL)), pj = Math.floor(z / (PARCEL * CELL));
  if (pi < 0 || pj < 0 || pi >= PN || pj >= PN) return false;
  return w.owned[pj * PN + pi] === 1;
}

export function waterAt(w: World, x: number, z: number) {
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  if (i < 0 || j < 0 || i >= N || j >= N) return NO_WATER;
  return w.water[j * N + i];
}

export function treeAt(w: World, x: number, z: number) {
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  if (i < 0 || j < 0 || i >= N || j >= N) return 0;
  return w.trees[j * N + i];
}

/** hauteur d'un arbre de la cellule (m) — déterministe, partagée par le rendu et la physique de balle */
export function treeHeight(species: number, i: number, j: number) {
  const base = [0, 16, 15, 13, 17, 20, 13, 6, 12, 2.2][species] ?? 12;
  const k = ((i * 73856093) ^ (j * 19349663)) >>> 0;
  return base * (0.75 + (k % 1000) / 2000);
}

/** position jitterée d'un arbre dans sa cellule */
export function treePos(i: number, j: number): [number, number] {
  const k = ((i * 2654435761) ^ (j * 40503)) >>> 0;
  return [(i + 0.2 + ((k & 1023) / 1023) * 0.6) * CELL, (j + 0.2 + (((k >> 10) & 1023) / 1023) * 0.6) * CELL];
}

/** rayon du feuillage rapporté à la hauteur, par espèce (mesuré sur les modèles 3D, vérifié par tests/trees.test.ts) */
export const TREE_REACH = [0, 0.41, 0.385, 0.215, 0.355, 0.275, 0.11, 0.475, 0.485, 0.83];
/** plus grande largeur possible du feuillage d'un arbre (m) */
export const treeReach = (species: number, i: number, j: number) => treeHeight(species, i, j) * (TREE_REACH[species] ?? 0.4) * 1.2;

interface Footprint { x: number; z: number; w: number; d: number; rot: number }
/** distance (m) entre le bord d'un bâtiment et le feuillage de l'arbre d'une cellule ; négative si le feuillage entre dans le bâtiment */
export function treeClearance(b: Footprint, species: number, i: number, j: number) {
  const [hw, hd] = b.rot % 2 ? [b.d / 2, b.w / 2] : [b.w / 2, b.d / 2], [x, z] = treePos(i, j);
  return Math.hypot(Math.max(0, Math.abs(x - b.x) - hw), Math.max(0, Math.abs(z - b.z) - hd)) - treeReach(species, i, j);
}

/** abat les arbres dont le feuillage passe à moins de `gap` mètres (plus `rel` × leur hauteur) d'un bâtiment */
export function clearTreesAround(w: World, b: Footprint, gap: number, rel = 0) {
  const R = Math.max(b.w, b.d) / 2 + 30;
  const i0 = Math.max(0, Math.floor((b.x - R) / CELL)), i1 = Math.min(N - 1, Math.floor((b.x + R) / CELL));
  const j0 = Math.max(0, Math.floor((b.z - R) / CELL)), j1 = Math.min(N - 1, Math.floor((b.z + R) / CELL));
  let n = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * N + i, t = w.trees[k];
    if (t && treeClearance(b, t, i, j) < gap + rel * treeHeight(t, i, j)) { w.trees[k] = 0; n++; }
  }
  if (n) w.rev.trees++;
  return n;
}

export function setSurfRect(w: World, x0: number, z0: number, x1: number, z1: number, s: Surf) {
  const i0 = Math.max(0, Math.floor(x0 / SCELL)), j0 = Math.max(0, Math.floor(z0 / SCELL));
  const i1 = Math.min(SN - 1, Math.floor(x1 / SCELL)), j1 = Math.min(SN - 1, Math.floor(z1 / SCELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) w.surf[j * SN + i] = s;
  w.rev.surf++;
}

/** pinceau circulaire de surface ; ne remplace pas l'eau sauf si demandé */
export function paintCircle(w: World, x: number, z: number, r: number, s: Surf, opts: { keep?: Surf[]; only?: Surf[] } = {}) {
  const i0 = Math.max(0, Math.floor((x - r) / SCELL)), i1 = Math.min(SN - 1, Math.floor((x + r) / SCELL));
  const j0 = Math.max(0, Math.floor((z - r) / SCELL)), j1 = Math.min(SN - 1, Math.floor((z + r) / SCELL));
  let n = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const cx = (i + 0.5) * SCELL - x, cz = (j + 0.5) * SCELL - z;
    if (cx * cx + cz * cz > r * r) continue;
    const k = j * SN + i, cur = w.surf[k];
    if (opts.keep && opts.keep.includes(cur)) continue;
    if (opts.only && !opts.only.includes(cur)) continue;
    if (cur !== s) { w.surf[k] = s; n++; }
  }
  if (n) w.rev.surf++;
  return n;
}

/** déplace le relief vers une hauteur cible (aplanir) ou de dh (monter / creuser) dans un disque */
export function sculpt(w: World, x: number, z: number, r: number, mode: 'raise' | 'lower' | 'flatten' | 'smooth', amount: number, target?: number) {
  const i0 = Math.max(0, Math.floor((x - r) / CELL)), i1 = Math.min(N, Math.ceil((x + r) / CELL));
  const j0 = Math.max(0, Math.floor((z - r) / CELL)), j1 = Math.min(N, Math.ceil((z + r) / CELL));
  const H = w.heights; const t = target ?? heightAt(w, x, z);
  let vol = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = i * CELL - x, dz = j * CELL - z, d = Math.sqrt(dx * dx + dz * dz);
    if (d > r) continue;
    const f = 0.5 + 0.5 * Math.cos((Math.PI * d) / r);
    const k = hIdx(i, j), old = H[k];
    if (mode === 'raise') H[k] += amount * f;
    else if (mode === 'lower') H[k] -= amount * f;
    else if (mode === 'flatten') H[k] += (t - H[k]) * Math.min(1, f * amount);
    else {
      let s = 0, c = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii > N || jj > N) continue; s += H[hIdx(ii, jj)]; c++; }
      H[k] += (s / c - H[k]) * Math.min(1, f * amount);
    }
    vol += Math.abs(H[k] - old) * CELL * CELL;
  }
  w.rev.height++;
  return vol;
}

const nearWater = (w: World, i: number, j: number) => {
  for (let b = -1; b <= 0; b++) for (let a = -1; a <= 0; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < N && jj < N && w.water[jj * N + ii] !== NO_WATER) return true; }
  return false;
};

/** plateforme parfaitement plane sous un bâtiment, raccordée au terrain sur `blend` mètres ; les rives ne sont pas touchées */
export function levelPad(w: World, b: Footprint, blend = 8, h = heightAt(w, b.x, b.z)) {
  const [hw, hd] = b.rot % 2 ? [b.d / 2, b.w / 2] : [b.w / 2, b.d / 2], M = CELL * 1.05; // la maille fait 4 m : on déborde d'une maille
  const R = M + blend;
  for (let j = Math.max(0, Math.floor((b.z - hd - R) / CELL)); j <= Math.min(N, Math.ceil((b.z + hd + R) / CELL)); j++)
    for (let i = Math.max(0, Math.floor((b.x - hw - R) / CELL)); i <= Math.min(N, Math.ceil((b.x + hw + R) / CELL)); i++) {
      const d = Math.hypot(Math.max(0, Math.abs(i * CELL - b.x) - hw), Math.max(0, Math.abs(j * CELL - b.z) - hd)) - M;
      if (d >= blend || (d > 1.7 && nearWater(w, i, j))) continue; // un coin de maille peut être à 5,7 m du bâtiment
      const u = d <= 0 ? 1 : 1 - d / blend, k = hIdx(i, j);
      w.heights[k] += (h - w.heights[k]) * u * u * (3 - 2 * u);
    }
  w.rev.height++;
}

/** distance entre deux emprises au sol (m) */
export function footprintGap(a: Footprint, b: Footprint) {
  const h = (o: Footprint) => (o.rot % 2 ? [o.d / 2, o.w / 2] : [o.w / 2, o.d / 2]), [aw, ad] = h(a), [bw, bd] = h(b);
  return Math.hypot(Math.max(0, Math.abs(a.x - b.x) - aw - bw), Math.max(0, Math.abs(a.z - b.z) - ad - bd));
}

/** plus grand écart de hauteur du sol sous un bâtiment, hors de l'eau (m) */
export function padBump(w: World, b: Footprint) {
  const [hw, hd] = b.rot % 2 ? [b.d / 2, b.w / 2] : [b.w / 2, b.d / 2], h = heightAt(w, b.x, b.z);
  let m = 0;
  for (let z = -hd; z <= hd; z++) for (let x = -hw; x <= hw; x++) if (waterAt(w, b.x + x, b.z + z) === NO_WATER) m = Math.max(m, Math.abs(heightAt(w, b.x + x, b.z + z) - h));
  return m;
}

const midH = (w: World, i: number, j: number) => (w.heights[hIdx(i, j)] + w.heights[hIdx(i + 1, j)] + w.heights[hIdx(i, j + 1)] + w.heights[hIdx(i + 1, j + 1)]) / 4;
/** cellules réellement sous l'eau (à relever avant un terrassement) */
export function submerged(w: World) {
  const m = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; if (w.water[k] !== NO_WATER && midH(w, i, j) < w.water[k]) m[k] = 1; }
  return m;
}
/** rend son lit à une rivière ou un étang que les terrassements ont recouvert de terre */
export function reopenWater(w: World, before: Uint8Array) {
  let n = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, lv = w.water[k];
    if (!before[k] || lv === NO_WATER || midH(w, i, j) < lv - 0.25) continue;
    n++;
    for (let b = -4; b <= 5; b++) for (let a = -4; a <= 5; a++) {
      const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii > N || jj > N) continue;
      const d = Math.hypot(a - 0.5, b - 0.5) * CELL, q = hIdx(ii, jj);
      w.heights[q] = Math.min(w.heights[q], d < 3 ? lv - 0.8 : lv + 0.35 + (d - 3) * 0.2);
    }
  }
  if (n) w.rev.height++;
  return n;
}

/** passerelle : cellule d'eau (4 m) dont une sous-cellule de surface porte une allée */
export function isBridge(w: World, i: number, j: number) {
  const q = j * 2 * SN + i * 2;
  return w.surf[q] === Surf.Path || w.surf[q + 1] === Surf.Path || w.surf[q + SN] === Surf.Path || w.surf[q + SN + 1] === Surf.Path;
}

/** coût de déplacement à pied d'une cellule de relief (4 m) — utilisé par le pathfinding */
export function walkCost(w: World, i: number, j: number) {
  if (i < 0 || j < 0 || i >= N || j >= N) return Infinity;
  const k = j * N + i;
  if (w.occ[k] >= 0) return Infinity;
  if (w.water[k] !== NO_WATER) return isBridge(w, i, j) ? 0.8 : Infinity;
  const s = w.surf[(j * 2 + 1) * SN + i * 2 + 1];
  let c = SURF[s]?.walk ?? 1.2;
  if (w.trees[k]) c += 0.8;
  return c;
}

/** version de la grille d'occupation (bâtiments), pour les caches de navigation */
export const occVersion = new WeakMap<World, number>();

/** fontaine du parvis, entre le club-house et le parking : face à l'entrée au départ, puis à côté d'elle quand les
 *  agrandissements réduisent la place (11 m entre les deux bâtiments au plus juste), pour ne jamais barrer la porte */
export function fountainOf(b: Footprint & { type?: string; level?: number }) {
  if (b.type !== 'clubhouse') return null;
  const L = b.level ?? 1, t = (b.rot * Math.PI) / 2, lx = [0, -9.5, -11.5][L - 1] ?? 0, lz = b.d / 2 + ([7.5, 6.2, 5.5][L - 1] ?? 7.5);
  return { lx, lz, x: b.x + lx * Math.cos(t) + lz * Math.sin(t), z: b.z - lx * Math.sin(t) + lz * Math.cos(t), r: 2.5 + 0.15 * L };
}

export function rebuildOcc(w: World, buildings: (Footprint & { id: number; walkable?: boolean; type?: string; level?: number })[]) {
  occVersion.set(w, (occVersion.get(w) ?? 0) + 1);
  w.occ.fill(-1);
  for (const b of buildings) {
    if (b.walkable) continue;
    const [hw, hd] = b.rot % 2 ? [b.d / 2, b.w / 2] : [b.w / 2, b.d / 2];
    const i0 = Math.max(0, Math.floor((b.x - hw) / CELL)), i1 = Math.min(N - 1, Math.floor((b.x + hw - 0.01) / CELL));
    const j0 = Math.max(0, Math.floor((b.z - hd) / CELL)), j1 = Math.min(N - 1, Math.floor((b.z + hd - 0.01) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) w.occ[j * N + i] = b.id;
  }
  // la fontaine fait partie du club-house : on marche autour et on ne bâtit pas dessus
  for (const b of buildings) {
    const f = fountainOf(b); if (!f || buildings.some((o) => o !== b && footprintGap(o, { x: f.x, z: f.z, w: f.r * 2, d: f.r * 2, rot: 0 }) < 0.4)) continue;
    for (let j = Math.floor((f.z - f.r) / CELL); j <= Math.floor((f.z + f.r) / CELL); j++) for (let i = Math.floor((f.x - f.r) / CELL); i <= Math.floor((f.x + f.r) / CELL); i++)
      if (i >= 0 && j >= 0 && i < N && j < N && w.occ[j * N + i] < 0 && Math.hypot((i + 0.5) * CELL - f.x, (j + 0.5) * CELL - f.z) < f.r + 0.7) w.occ[j * N + i] = b.id;
  }
}
