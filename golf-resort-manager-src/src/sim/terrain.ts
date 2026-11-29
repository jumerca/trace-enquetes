// Génération procédurale du terrain naturel : collines, vallées, rivière, étangs, mer, forêts, rochers, route.
import { Rng, fbm, ridged, smoothstep, clamp, valueNoise } from '../core/rng';
import type { Environment } from '../data/environments';
import { TREE_KINDS } from '../data/environments';
import { Surf } from './surfaces';
import { World, N, CELL, SN, SCELL, WORLD, PN, PARCEL, NO_WATER, hIdx, heightAt, createWorld } from './world';

export interface RoadInfo {
  /** route départementale (polyligne traversant la carte) */
  main: [number, number][];
  /** accès au domaine depuis la route jusqu'au parking */
  access: [number, number][];
  /** centre du parking principal */
  hub: [number, number];
}

export interface GenResult { world: World; road: RoadInfo }

const C = WORLD / 2;

export function generateTerrain(env: Environment, seed: number): GenResult {
  const w = createWorld();
  const rng = new Rng(seed);
  const T = env.terrain;
  const H = w.heights;

  // ---- relief de base
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = i * CELL, z = j * CELL;
    const hills = (fbm(x * T.freq, z * T.freq, seed, 5) - 0.5) * 2;
    const r = ridged(x * T.freq * 0.7, z * T.freq * 0.7, seed + 9, 4);
    let h = T.base + T.relief * (hills * (1 - T.ridges) + (r - 0.45) * 2 * T.ridges);
    // la zone centrale (domaine initial) est adoucie : terrain jouable
    const dc = Math.hypot(x - C, z - C) / (WORLD / 2);
    const soft = 0.45 + 0.55 * smoothstep(0.25, 0.75, dc);
    h = T.base + (h - T.base) * soft;
    // montagnes en arrière-plan
    if (T.ridges > 0.4) h += smoothstep(0.55, 1, dc) * T.relief * 1.6 * ridged(x / 300, z / 300, seed + 3, 3);
    if (T.dunes > 0) h += T.dunes * 3.2 * (Math.pow(valueNoise(x / 38, z / 38, seed + 21), 2) - 0.25) + T.dunes * 2 * (fbm(x / 90, z / 90, seed + 5, 3) - 0.5);
    // mer
    if (T.sea !== 'none') {
      const coast = T.sea === 'south' ? z : x;
      const along = T.sea === 'south' ? x : z;
      const edge = WORLD * 0.88 + (fbm(along / 260, 3.3, seed + 17, 3) - 0.5) * 120;
      const s = smoothstep(edge - 170, edge + 30, coast);
      h = h * (1 - s) - 6 * s;
    }
    H[hIdx(i, j)] = h;
  }

  // ---- surfaces de base (prairie, rochers, fleurs)
  const S = w.surf;
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
    const x = (i + 0.5) * SCELL, z = (j + 0.5) * SCELL;
    let s = Surf.Meadow;
    const g = slope(w, x, z);
    const rn = fbm(x / 70, z / 70, seed + 41, 3);
    if (g > 0.55 || (T.rocks > 0 && rn > 1 - T.rocks * 0.22 && g > 0.18)) s = Surf.Rock;
    else if (T.flowers > 0 && fbm(x / 26, z / 26, seed + 77, 2) > 1 - T.flowers * 0.09) s = Surf.Flowers;
    S[j * SN + i] = s;
  }

  // ---- mer et plage
  if (T.sea !== 'none') {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const hc = cellH(w, i, j);
      if (hc < 0.2) w.water[j * N + i] = 0;
    }
    for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
      const x = (i + 0.5) * SCELL, z = (j + 0.5) * SCELL, h = heightAt(w, x, z);
      if (h < 2.2 && h > -3) S[j * SN + i] = Surf.Sand;
    }
  }

  // ---- rivière
  if (T.river) carveRiver(w, rng, seed);
  // ---- étangs / lacs
  for (let k = 0; k < T.lakes; k++) carveLake(w, rng, k, T.lakes);

  // ---- route
  const road = buildRoad(w, env, rng);

  // ---- eau → surface
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
    const wl = w.water[(j >> 1) * N + (i >> 1)];
    if (wl !== NO_WATER) S[j * SN + i] = Surf.Water;
  }

  // ---- forêts
  plantForests(w, env, seed, road);

  // ---- parcelles : disque initial autour du centre
  for (let pj = 0; pj < PN; pj++) for (let pi = 0; pi < PN; pi++) {
    const cx = (pi + 0.5) * PARCEL * CELL, cz = (pj + 0.5) * PARCEL * CELL;
    if (Math.hypot(cx - C, cz - (C + 20)) < 420) w.owned[pj * PN + pi] = 1;
  }
  return { world: w, road };
}

function cellH(w: World, i: number, j: number) {
  const H = w.heights;
  return (H[hIdx(i, j)] + H[hIdx(i + 1, j)] + H[hIdx(i, j + 1)] + H[hIdx(i + 1, j + 1)]) / 4;
}

export function slope(w: World, x: number, z: number) {
  const a = heightAt(w, x - 2, z), b = heightAt(w, x + 2, z), c = heightAt(w, x, z - 2), d = heightAt(w, x, z + 2);
  return Math.hypot(b - a, d - c) / 4;
}

function carveRiver(w: World, rng: Rng, seed: number) {
  // la rivière traverse la carte du nord au sud, en serpentant ; elle frôle le domaine
  const pts: [number, number][] = [];
  const side = rng.chance(0.5) ? -1 : 1;
  const x0 = C + side * rng.range(140, 260);
  for (let z = -20; z <= WORLD + 20; z += 8) {
    const x = x0 + Math.sin(z / 190 + seed) * 70 + (fbm(z / 300, 1.7, seed + 11, 3) - 0.5) * 220;
    pts.push([x, z]);
  }
  // la rivière coule du point haut vers le point bas ; son niveau ne remonte jamais
  const ground = pts.map(([x, z]) => heightAt(w, clamp(x, 0, WORLD - 1), clamp(z, 0, WORLD - 1)));
  if (ground[ground.length - 1] > ground[0]) { pts.reverse(); ground.reverse(); }
  const levels: number[] = [];
  let level = Infinity;
  for (const g of ground) { level = Math.min(level, g - 1.1); levels.push(level); }
  const H = w.heights;
  for (let p = 0; p < pts.length; p++) {
    const [x, z] = pts[p];
    const hw = 6 + 3 * fbm(z / 120, 0.3, seed + 2, 2);
    const lv = levels[p];
    // vallée en pente douce : plus la rivière est encaissée (relief d'origine), plus la pente s'étale
    const depth = Math.max(0, ground[p] - lv);
    const R = Math.min(170, hw + 8 + depth / 0.16);
    const i0 = Math.max(0, Math.floor((x - R) / CELL)), i1 = Math.min(N, Math.ceil((x + R) / CELL));
    const j0 = Math.max(0, Math.floor((z - R) / CELL)), j1 = Math.min(N, Math.ceil((z + R) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(i * CELL - x, j * CELL - z);
      if (d > R) continue;
      const k = hIdx(i, j);
      const bed = lv - 1.4 * (1 - Math.min(1, d / hw));
      const bank = lv + 0.4 + (d - hw) * 0.16;
      const target = d < hw ? bed : bank;
      if (H[k] > target) H[k] = target;
    }
    for (let j = j0; j < Math.min(N, j1); j++) for (let i = i0; i < Math.min(N, i1); i++) {
      const d = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z);
      if (d < hw && cellH(w, i, j) < lv) { const k = j * N + i; w.water[k] = w.water[k] === NO_WATER ? lv : Math.min(w.water[k], lv); }
    }
  }
  // lissage des berges (contours de rive sans escalier)
  for (let p = 0; p < pts.length; p += 2) {
    const [x, z] = pts[p];
    if (x < -20 || z < -20 || x > WORLD + 20 || z > WORLD + 20) continue;
    for (let it = 0; it < 2; it++) smoothKeepBed(w, x, z, 26);
  }

}

function carveLake(w: World, rng: Rng, k: number, total: number) {
  // étangs répartis, certains dans le domaine (obstacles d'eau naturels)
  const a = (k / Math.max(1, total)) * Math.PI * 2 + rng.range(-0.5, 0.5);
  const dist = rng.range(120, 520);
  const x = clamp(C + Math.cos(a) * dist, 120, WORLD - 120), z = clamp(C + Math.sin(a) * dist, 120, WORLD - 120);
  const rx = rng.range(22, 55), rz = rng.range(18, 45), rot = rng.range(0, Math.PI);
  const ground = heightAt(w, x, z);
  const lv = ground - 0.8;
  const H = w.heights;
  const R = Math.max(rx, rz) + 20;
  const ca = Math.cos(rot), sa = Math.sin(rot);
  const f = (px: number, pz: number) => {
    const dx = px - x, dz = pz - z, u = (dx * ca + dz * sa) / rx, v = (-dx * sa + dz * ca) / rz;
    const wob = 1 + 0.18 * Math.sin(Math.atan2(v, u) * 3 + k);
    return Math.sqrt(u * u + v * v) / wob;
  };
  for (let j = Math.max(0, Math.floor((z - R) / CELL)); j <= Math.min(N, Math.ceil((z + R) / CELL)); j++)
    for (let i = Math.max(0, Math.floor((x - R) / CELL)); i <= Math.min(N, Math.ceil((x + R) / CELL)); i++) {
      const q = f(i * CELL, j * CELL), kk = hIdx(i, j);
      if (q < 1) H[kk] = Math.min(H[kk], lv - 0.3 - 1.8 * (1 - q));
      else if (q < 1.6) H[kk] = H[kk] + (Math.max(lv + 0.35, Math.min(H[kk], lv + 0.35 + (q - 1) * 6)) - H[kk]) * (1 - (q - 1) / 0.6);
    }
  for (let j = Math.max(0, Math.floor((z - R) / CELL)); j < Math.min(N, Math.ceil((z + R) / CELL)); j++)
    for (let i = Math.max(0, Math.floor((x - R) / CELL)); i < Math.min(N, Math.ceil((x + R) / CELL)); i++)
      if (f((i + 0.5) * CELL, (j + 0.5) * CELL) < 1 && cellH(w, i, j) < lv) w.water[j * N + i] = lv;
}

function buildRoad(w: World, env: Environment, rng: Rng): RoadInfo {
  // départementale est-ouest au sud du domaine, accès vers le nord jusqu'au parking
  const main: [number, number][] = [];
  const zr = env.terrain.sea === 'south' ? WORLD * 0.74 : WORLD * 0.84;
  for (let x = -10; x <= WORLD + 10; x += 16) main.push([x, zr + Math.sin(x / 230) * 26 + rng.range(-1, 1)]);
  const hub: [number, number] = [C + rng.range(-30, 30), C + 90];
  const access: [number, number][] = [];
  const jx = hub[0] + 40;
  const jz = zr + Math.sin(jx / 230) * 26;
  for (let t = 0; t <= 1.0001; t += 1 / 16) {
    const x = jx + (hub[0] - jx) * t + Math.sin(t * Math.PI) * 18;
    const z = jz + (hub[1] + 28 - jz) * t;
    access.push([x, z]);
  }
  const lay = (pl: [number, number][], hw: number) => {
    for (let p = 0; p < pl.length - 1; p++) {
      const [x0, z0] = pl[p], [x1, z1] = pl[p + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      for (let s = 0; s <= len; s += 1.5) {
        const x = x0 + ((x1 - x0) * s) / len, z = z0 + ((z1 - z0) * s) / len;
        const h = heightAt(w, x, z);
        // aplanit la chaussée et ses accotements
        const R = hw + 6;
        for (let j = Math.max(0, Math.floor((z - R) / CELL)); j <= Math.min(N, Math.ceil((z + R) / CELL)); j++)
          for (let i = Math.max(0, Math.floor((x - R) / CELL)); i <= Math.min(N, Math.ceil((x + R) / CELL)); i++) {
            const d = Math.hypot(i * CELL - x, j * CELL - z); if (d > R) continue;
            const k = hIdx(i, j), t = d < hw + 1 ? 0.6 : 0.6 * (1 - (d - hw - 1) / 5);
            w.heights[k] += (Math.max(h, 0.6) - w.heights[k]) * t;
          }
        for (let j = Math.max(0, Math.floor((z - hw) / SCELL)); j <= Math.min(SN - 1, Math.floor((z + hw) / SCELL)); j++)
          for (let i = Math.max(0, Math.floor((x - hw) / SCELL)); i <= Math.min(SN - 1, Math.floor((x + hw) / SCELL)); i++)
            if (Math.hypot((i + 0.5) * SCELL - x, (j + 0.5) * SCELL - z) <= hw) w.surf[j * SN + i] = Surf.Road;
        // pont : la route enjambe l'eau
        const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
        for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
          const ii = ci + a, jj = cj + b; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
          if (Math.hypot((ii + 0.5) * CELL - x, (jj + 0.5) * CELL - z) < hw + 1) w.water[jj * N + ii] = NO_WATER;
        }
      }
    }
  };
  lay(main, 3.4);
  lay(access, 2.8);
  return { main, access, hub };
}

function plantForests(w: World, env: Environment, seed: number, road: RoadInfo) {
  const T = env.terrain;
  const species = Object.entries(env.trees) as [string, number][];
  const tot = species.reduce((a, [, v]) => a + v, 0);
  const pick = (r: number) => {
    let acc = 0;
    for (const [s, v] of species) { acc += v / tot; if (r <= acc) return TREE_KINDS.indexOf(s as never) + 1; }
    return TREE_KINDS.indexOf(species[0][0] as never) + 1;
  };
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i;
    if (w.water[k] !== NO_WATER) continue;
    const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL;
    const s = w.surf[(j * 2 + 1) * SN + i * 2 + 1];
    if (s === Surf.Road || s === Surf.Sand) continue;
    if (Math.hypot(x - road.hub[0], z - road.hub[1]) < 70) continue;
    const f = fbm(x / 160, z / 160, seed + 101, 4);
    const thr = 1 - T.forest * 0.62;
    const hRel = heightAt(w, x, z) - T.base;
    if (T.ridges > 0.4 && hRel > T.relief * 1.7) continue; // limite des arbres en montagne
    const r = ((Math.imul(i, 92837111) ^ Math.imul(j, 689287499)) >>> 0) / 4294967296;
    if (f > thr) {
      if (r < 0.55 + (f - thr) * 2) w.trees[k] = pick(((r * 7919) % 1 + valueNoise(x / 50, z / 50, seed + 3)) % 1);
    } else if (r < 0.0025 + T.forest * 0.0025) {
      w.trees[k] = pick(((r * 104729) % 1));
    }
  }
  // sous-bois sous les arbres denses
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
    const ci = i >> 1, cj = j >> 1; let c = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = ci + a, jj = cj + b; if (ii >= 0 && jj >= 0 && ii < N && jj < N && w.trees[jj * N + ii]) c++; }
    const k = j * SN + i;
    if (c >= 4 && (w.surf[k] === Surf.Meadow || w.surf[k] === Surf.Flowers)) w.surf[k] = Surf.Forest;
  }
}

/** adoucit le relief autour d'un point sans remonter le fond sous le niveau de l'eau */
function smoothKeepBed(w: World, x: number, z: number, r: number) {
  const H = w.heights;
  const i0 = Math.max(1, Math.floor((x - r) / CELL)), i1 = Math.min(N - 1, Math.ceil((x + r) / CELL));
  const j0 = Math.max(1, Math.floor((z - r) / CELL)), j1 = Math.min(N - 1, Math.ceil((z + r) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    let sum = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) sum += H[hIdx(i + a, j + b)];
    const k = hIdx(i, j), avg = sum / 9;
    // les berges peuvent s'adoucir, mais le terrain sec ne descend pas sous l'eau voisine
    const ci = Math.min(N - 1, i), cj = Math.min(N - 1, j);
    const lv = w.water[cj * N + ci];
    if (lv !== NO_WATER) { if (avg < H[k]) H[k] = avg; }
    else H[k] = H[k] * 0.4 + avg * 0.6;
  }
}
