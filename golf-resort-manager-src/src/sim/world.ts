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

export function rebuildOcc(w: World, buildings: { id: number; x: number; z: number; w: number; d: number; rot: number; walkable?: boolean }[]) {
  occVersion.set(w, (occVersion.get(w) ?? 0) + 1);
  w.occ.fill(-1);
  for (const b of buildings) {
    if (b.walkable) continue;
    const [hw, hd] = b.rot % 2 ? [b.d / 2, b.w / 2] : [b.w / 2, b.d / 2];
    const i0 = Math.max(0, Math.floor((b.x - hw) / CELL)), i1 = Math.min(N - 1, Math.floor((b.x + hw - 0.01) / CELL));
    const j0 = Math.max(0, Math.floor((b.z - hd) / CELL)), j1 = Math.min(N - 1, Math.floor((b.z + hd - 0.01) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) w.occ[j * N + i] = b.id;
  }
}
