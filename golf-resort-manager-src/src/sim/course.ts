// Modèle des trous et parcours, mesure, par automatique, tracé (peinture) d'un trou sur le terrain.
import { Rng } from '../core/rng';
import { Surf } from './surfaces';
import { World, paintCircle, sculpt, heightAt, N, CELL, NO_WATER, SN, SCELL } from './world';

export type P2 = [number, number];

export interface HoleCondition { fairway: number; green: number; rough: number; bunker: number }

export interface Hole {
  id: number;
  number: number;
  par: number;
  tee: P2;
  /** points de virage (doglegs) entre le départ et le green */
  way: P2[];
  green: P2;
  greenR: number;
  pin: P2;
  /** vitesse du green (stimp, pieds) cible ; dépend de l'entretien */
  stimp: number;
  cond: HoleCondition;
  /** par imposé par l'architecte (sinon automatique) */
  parLock?: boolean;
}

export interface Course { id: number; name: string; holes: number[] }

export const route = (h: Hole): P2[] => [h.tee, ...h.way, h.green];

export function polyLen(pl: P2[]) {
  let s = 0; for (let i = 1; i < pl.length; i++) s += Math.hypot(pl[i][0] - pl[i - 1][0], pl[i][1] - pl[i - 1][1]);
  return s;
}

export const holeLength = (h: Hole) => polyLen(route(h));

/** par usuel en fonction de la longueur (repères messieurs) */
export function autoPar(len: number) { return len < 230 ? 3 : len < 430 ? 4 : 5; }

/** point situé à une distance d le long du tracé */
export function pointAlong(pl: P2[], d: number): P2 {
  for (let i = 1; i < pl.length; i++) {
    const seg = Math.hypot(pl[i][0] - pl[i - 1][0], pl[i][1] - pl[i - 1][1]);
    if (d <= seg || i === pl.length - 1) {
      const t = seg > 0 ? Math.min(1, d / seg) : 0;
      return [pl[i - 1][0] + (pl[i][0] - pl[i - 1][0]) * t, pl[i - 1][1] + (pl[i][1] - pl[i - 1][1]) * t];
    }
    d -= seg;
  }
  return pl[pl.length - 1];
}

/** projection d'un point sur le tracé : distance parcourue et écart latéral */
export function projectOnRoute(pl: P2[], p: P2) {
  let best = { along: 0, off: Infinity, seg: 0 }, acc = 0;
  for (let i = 1; i < pl.length; i++) {
    const [ax, az] = pl[i - 1], [bx, bz] = pl[i];
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, L = Math.sqrt(L2);
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / L2)) : 0;
    const qx = ax + dx * t, qz = az + dz * t, off = Math.hypot(p[0] - qx, p[1] - qz);
    if (off < best.off) best = { along: acc + t * L, off, seg: i - 1 };
    acc += L;
  }
  return best;
}

export function newCondition(v = 78): HoleCondition { return { fairway: v, green: v, rough: v, bunker: v }; }

export interface PaintOptions { fairwayW?: number; bunkers?: number; seed?: number; clearTrees?: boolean }

/** trace un trou complet : départ, rough, fairway, avant-green, green, bunkers, avec modelage du relief */
export function paintHole(w: World, h: Hole, opt: PaintOptions = {}) {
  const rng = new Rng((opt.seed ?? 7) + h.id * 977);
  const pl = route(h), len = polyLen(pl);
  const fw = opt.fairwayW ?? (h.par === 3 ? 0 : 30 + rng.range(-2, 6));
  const keep = [Surf.Water, Surf.Road, Surf.Parking];
  const ph = rng.range(0, 6.28);
  // terrain : green modelé (légère pente conservée, plateau surélevé), départs en plateformes
  const gh = heightAt(w, h.green[0], h.green[1]);
  sculpt(w, h.green[0], h.green[1], h.greenR + 7, 'flatten', 0.7, gh + 0.45);
  sculpt(w, h.green[0], h.green[1], h.greenR + 12, 'smooth', 0.7);
  const dir = norm(sub(pl[1], pl[0]));
  const th = heightAt(w, h.tee[0], h.tee[1]);
  for (const off of [0, 16]) sculpt(w, h.tee[0] + dir[0] * off, h.tee[1] + dir[1] * off, 10, 'flatten', 1, th + 0.45);
  sculpt(w, h.tee[0] + dir[0] * 8, h.tee[1] + dir[1] * 8, 20, 'smooth', 0.35);
  // rough : couloir de jeu aux bords irréguliers
  for (let d = -6; d <= len + 8; d += 4) {
    const [x, z] = pointAlong(pl, Math.max(0, Math.min(len, d)));
    const r = 21 + 4 * Math.sin(d / 31 + ph) + 2.5 * Math.sin(d / 11 + ph * 2);
    paintCircle(w, x, z, r, Surf.Rough, { keep: [...keep, Surf.Green, Surf.Fairway, Surf.Tee, Surf.Bunker, Surf.Fringe, Surf.Path] });
    if (opt.clearTrees !== false) clearTrees(w, x, z, r - 5);
  }
  // fairway : plus large dans la zone de réception, se resserre devant le green
  const approachEnd = len - h.greenR - 1;
  if (fw > 0) {
    const start = Math.min(len * 0.3, 85 + rng.range(0, 30));
    const land = Math.min(len - 90, rng.range(215, 250));
    for (let d = start; d <= approachEnd; d += 2) {
      const [x, z] = pointAlong(pl, d);
      const bell = Math.exp(-(((d - land) / 55) ** 2));
      const neck = d > approachEnd - 45 ? 0.72 + 0.28 * ((approachEnd - d) / 45) : 1;
      const taper = Math.min(1, (d - start) / 22) * 0.5 + 0.5;
      const r = (fw / 2) * (0.84 + 0.24 * bell + 0.07 * Math.sin(d / 23 + ph)) * neck * taper;
      // léger serpentement latéral
      const seg = projectOnRoute(pl, [x, z]).seg, sd = norm(sub(pl[seg + 1], pl[seg]));
      const sway = Math.sin(d / 47 + ph) * fw * 0.12;
      paintCircle(w, x - sd[1] * sway, z + sd[0] * sway, r, Surf.Fairway, { keep: [...keep, Surf.Tee] });
    }
  } else {
    const [x, z] = pointAlong(pl, len - h.greenR - 9);
    paintCircle(w, x, z, 8, Surf.Fairway, { keep });
  }
  // avant-green et green : ovale orienté vers l'approche
  const appr = norm(sub(pl[pl.length - 2], h.green));
  paintOval(w, h.green, appr, h.greenR * 1.12 + 2.4, h.greenR * 0.9 + 2.4, Surf.Fringe, h.id + 1, keep);
  paintOval(w, h.green, appr, h.greenR * 1.12, h.greenR * 0.9, Surf.Green, h.id + 2, keep);
  clearTrees(w, h.green[0], h.green[1], h.greenR + 16);
  // départs : deux plateformes rectangulaires (arrière / avant)
  for (const off of [0, 16]) paintRect(w, h.tee[0] + dir[0] * off, h.tee[1] + dir[1] * off, dir, 6, 4.2, Surf.Tee, keep);
  clearTrees(w, h.tee[0], h.tee[1], 16);
  // bunkers de green en haricot, collés à l'avant-green
  const nb = opt.bunkers ?? (h.par === 3 ? 2 : rng.int(1, 3));
  for (let b = 0; b < nb; b++) {
    const side = b % 2 === 0 ? 1 : -1;
    const ang = side * rng.range(0.55, 1.7);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const v: P2 = [appr[0] * ca - appr[1] * sa, appr[0] * sa + appr[1] * ca];
    const R = h.greenR + 6.5;
    kidney(w, [h.green[0] + v[0] * R, h.green[1] + v[1] * R], [-v[1], v[0]], rng.range(4.5, 6.5), rng, keep);
  }
  // bunkers de fairway dans la zone de réception
  if (h.par >= 4 && rng.chance(0.8)) {
    const d = Math.min(len - 120, rng.range(205, 245));
    const [x, z] = pointAlong(pl, d);
    const seg = projectOnRoute(pl, [x, z]).seg;
    const sd = norm(sub(pl[seg + 1], pl[seg]));
    const side = rng.chance(0.5) ? 1 : -1;
    const off = fw / 2 + 3;
    kidney(w, [x - sd[1] * side * off, z + sd[0] * side * off], sd, rng.range(5.5, 8), rng, keep);
  }
}

function paintOval(w: World, c: P2, ax: P2, ra: number, rb: number, s: Surf, seed: number, keep: Surf[]) {
  const R = Math.max(ra, rb) * 1.3;
  const i0 = Math.max(0, Math.floor((c[0] - R) / SCELL)), i1 = Math.min(SN - 1, Math.floor((c[0] + R) / SCELL));
  const j0 = Math.max(0, Math.floor((c[1] - R) / SCELL)), j1 = Math.min(SN - 1, Math.floor((c[1] + R) / SCELL));
  const p1 = (seed * 1.7) % 6.28, p2 = (seed * 0.9) % 6.28;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = (i + 0.5) * SCELL - c[0], dz = (j + 0.5) * SCELL - c[1];
    const u = dx * ax[0] + dz * ax[1], v = -dx * ax[1] + dz * ax[0];
    const a = Math.atan2(v, u);
    const k = 1 + 0.08 * Math.sin(2 * a + p1) + 0.06 * Math.sin(3 * a + p2);
    if ((u / (ra * k)) ** 2 + (v / (rb * k)) ** 2 > 1) continue;
    const q = j * SN + i;
    if (keep.includes(w.surf[q]) || w.water[(j >> 1) * N + (i >> 1)] !== NO_WATER) continue;
    w.surf[q] = s;
  }
  w.rev.surf++;
}

/** bunker en haricot : deux ou trois lobes alignés, creusé avec un rebord */
function kidney(w: World, c: P2, t: P2, r: number, rng: Rng, keep: Surf[]) {
  const lobes = rng.chance(0.5) ? 3 : 2;
  const pts: [number, number, number][] = [];
  for (let k = 0; k < lobes; k++) {
    const u = (k - (lobes - 1) / 2) * r * 0.85;
    const bend = (k === 1 && lobes === 3 ? -0.35 : 0.15) * r;
    pts.push([c[0] + t[0] * u - t[1] * bend, c[1] + t[1] * u + t[0] * bend, r * (k === Math.floor(lobes / 2) ? 1 : rng.range(0.7, 0.9))]);
  }
  for (const [x, z, rr] of pts) sculpt(w, x, z, rr + 1.5, 'lower', 1.1);
  for (const [x, z, rr] of pts) paintCircle(w, x, z, rr, Surf.Bunker, { keep });
}

export function clearTrees(w: World, x: number, z: number, r: number) {
  const i0 = Math.max(0, Math.floor((x - r) / CELL)), i1 = Math.min(N - 1, Math.floor((x + r) / CELL));
  const j0 = Math.max(0, Math.floor((z - r) / CELL)), j1 = Math.min(N - 1, Math.floor((z + r) / CELL));
  let n = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++)
    if (w.trees[j * N + i] && Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) <= r) { w.trees[j * N + i] = 0; n++; }
  if (n) w.rev.trees++;
  // le sous-bois redevient prairie
  paintCircle(w, x, z, r, Surf.Meadow, { only: [Surf.Forest] });
  return n;
}

/** tache organique (contour bruité) */
export function paintBlob(w: World, x: number, z: number, r: number, s: Surf, seed: number, keep: Surf[] = []) {
  const i0 = Math.max(0, Math.floor((x - r * 1.3) / SCELL)), i1 = Math.min(SN - 1, Math.floor((x + r * 1.3) / SCELL));
  const j0 = Math.max(0, Math.floor((z - r * 1.3) / SCELL)), j1 = Math.min(SN - 1, Math.floor((z + r * 1.3) / SCELL));
  const a1 = (seed * 1.7) % 6.28, a2 = (seed * 0.9) % 6.28;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = (i + 0.5) * SCELL - x, dz = (j + 0.5) * SCELL - z;
    const a = Math.atan2(dz, dx);
    const rr = r * (1 + 0.16 * Math.sin(2 * a + a1) + 0.09 * Math.sin(3 * a + a2));
    if (dx * dx + dz * dz > rr * rr) continue;
    const k = j * SN + i;
    if (keep.includes(w.surf[k])) continue;
    if (w.water[(j >> 1) * N + (i >> 1)] !== NO_WATER) continue;
    w.surf[k] = s;
  }
  w.rev.surf++;
}

function paintRect(w: World, x: number, z: number, dir: P2, hl: number, hw: number, s: Surf, keep: Surf[]) {
  const R = Math.hypot(hl, hw) + 1;
  for (let j = Math.floor((z - R) / SCELL); j <= Math.floor((z + R) / SCELL); j++)
    for (let i = Math.floor((x - R) / SCELL); i <= Math.floor((x + R) / SCELL); i++) {
      if (i < 0 || j < 0 || i >= SN || j >= SN) continue;
      const dx = (i + 0.5) * SCELL - x, dz = (j + 0.5) * SCELL - z;
      const a = dx * dir[0] + dz * dir[1], b = -dx * dir[1] + dz * dir[0];
      if (Math.abs(a) <= hl && Math.abs(b) <= hw && !keep.includes(w.surf[j * SN + i])) w.surf[j * SN + i] = s;
    }
  w.rev.surf++;
}

/** allée de voiturettes : itinéraire qui contourne fairways, greens, départs et bunkers, puis lissé en courbes douces */
export function paintPath(w: World, a: P2, b: P2, width = 3.4) {
  const pts = routeAround(w, a, b);
  // lissage de Chaikin
  let pl = pts;
  for (let it = 0; it < 3; it++) {
    const out: P2[] = [pl[0]];
    for (let i = 0; i < pl.length - 1; i++) {
      const p = pl[i], q = pl[i + 1];
      out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    out.push(pl[pl.length - 1]);
    pl = out;
  }
  const only = [Surf.Meadow, Surf.Rough, Surf.Forest, Surf.Flowers, Surf.DeepRough, Surf.Rock];
  for (let i = 0; i < pl.length - 1; i++) {
    const p = pl[i], q = pl[i + 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let d = 0; d <= L; d += 0.8) {
      const x = p[0] + ((q[0] - p[0]) * d) / Math.max(L, 1e-6), z = p[1] + ((q[1] - p[1]) * d) / Math.max(L, 1e-6);
      paintCircle(w, x, z, width / 2, Surf.Path, { only });
      clearTrees(w, x, z, 2.5);
    }
  }
}

/** A* sur la grille de 4 m : les surfaces de jeu coûtent cher à traverser, l'eau et les bâtiments sont interdits */
function routeAround(w: World, a: P2, b: P2): P2[] {
  const ia = Math.floor(a[0] / CELL), ja = Math.floor(a[1] / CELL), ib = Math.floor(b[0] / CELL), jb = Math.floor(b[1] / CELL);
  const lo = [Math.max(0, Math.min(ia, ib) - 30), Math.max(0, Math.min(ja, jb) - 30)], hi = [Math.min(N - 1, Math.max(ia, ib) + 30), Math.min(N - 1, Math.max(ja, jb) + 30)];
  const W = hi[0] - lo[0] + 1, H = hi[1] - lo[1] + 1;
  const g = new Float32Array(W * H).fill(Infinity), came = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H);
  const cost = (i: number, j: number) => {
    const k = j * N + i;
    if (w.water[k] !== NO_WATER || w.occ[k] >= 0) return Infinity;
    const sf = w.surf[(j * 2 + 1) * SN + i * 2 + 1];
    if (sf === Surf.Path) return 0.6;
    if (sf === Surf.Green || sf === Surf.Tee || sf === Surf.Bunker || sf === Surf.Fringe) return 40;
    if (sf === Surf.Fairway) return 14;
    if (sf === Surf.Road || sf === Surf.Parking) return 0.8;
    return w.trees[k] ? 4 : 1.2;
  };
  const idx = (i: number, j: number) => (j - lo[1]) * W + (i - lo[0]);
  const open: [number, number][] = [];
  const push = (k: number, f: number) => { open.push([f, k]); let i = open.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (open[p][0] <= f) break; [open[i], open[p]] = [open[p], open[i]]; i = p; } };
  const pop = () => { const top = open[0]; const last = open.pop()!; if (open.length) { open[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < open.length && open[l][0] < open[m][0]) m = l; if (r < open.length && open[r][0] < open[m][0]) m = r; if (m === i) break; [open[i], open[m]] = [open[m], open[i]]; i = m; } } return top; };
  const s0 = idx(ia, ja), t0 = idx(ib, jb);
  if (s0 < 0 || t0 < 0 || s0 >= W * H || t0 >= W * H) return [a, b];
  g[s0] = 0; push(s0, 0);
  let it = 0;
  while (open.length && it++ < 40000) {
    const [, k] = pop();
    if (done[k]) continue; done[k] = 1;
    if (k === t0) break;
    const ki = (k % W) + lo[0], kj = Math.floor(k / W) + lo[1];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ki + di, nj = kj + dj;
      if (ni < lo[0] || nj < lo[1] || ni > hi[0] || nj > hi[1]) continue;
      const c = cost(ni, nj); if (!isFinite(c)) continue;
      const nk = idx(ni, nj), ng = g[k] + c * (di && dj ? 1.414 : 1);
      if (ng < g[nk]) { g[nk] = ng; came[nk] = k; push(nk, ng + Math.hypot(ni - ib, nj - jb) * 0.6); }
    }
  }
  if (!done[t0]) return [a, b];
  const cells: P2[] = [];
  for (let k = t0; k !== -1; k = came[k]) cells.push([((k % W) + lo[0] + 0.5) * CELL, (Math.floor(k / W) + lo[1] + 0.5) * CELL]);
  cells.reverse();
  // simplification : un point sur trois, extrémités exactes
  const out: P2[] = [a];
  for (let i = 2; i < cells.length - 2; i += 3) out.push(cells[i]);
  out.push(b);
  return out;
}

export const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
export const norm = (a: P2): P2 => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
export const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** plantations de lisière : bosquets entre les trous (parcours de type parc), hors couloirs de jeu */
export function plantParkland(w: World, holes: Hole[], seed: number) {
  const hist = new Map<number, number>();
  for (let k = 0; k < w.trees.length; k += 3) if (w.trees[k]) hist.set(w.trees[k], (hist.get(w.trees[k]) ?? 0) + 1);
  const sp = [...hist.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]).slice(0, 3);
  if (!sp.length) return;
  const rng = new Rng(seed ^ 0x7ae5);
  const routes = holes.map(route);
  const farFromPlay = (x: number, z: number) => {
    for (const pl of routes) if (projectOnRoute(pl, [x, z]).off < 27) return false;
    for (const h of holes) if (Math.hypot(h.green[0] - x, h.green[1] - z) < h.greenR + 20 || Math.hypot(h.tee[0] - x, h.tee[1] - z) < 22) return false;
    return true;
  };
  for (const pl of routes) {
    const len = polyLen(pl);
    for (let d = 20; d < len - 10; d += rng.range(12, 22)) {
      const p = pointAlong(pl, d), seg = projectOnRoute(pl, p).seg, sd = norm(sub(pl[seg + 1], pl[seg]));
      for (const side of [-1, 1]) {
        if (!rng.chance(0.6)) continue;
        const off = rng.range(31, 42);
        const cx = p[0] - sd[1] * side * off, cz = p[1] + sd[0] * side * off;
        const n = rng.int(1, 3), kind = sp[rng.int(0, sp.length - 1)];
        for (let t = 0; t < n; t++) {
          const x = cx + rng.range(-5, 5), z = cz + rng.range(-5, 5);
          const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
          if (i < 0 || j < 0 || i >= N || j >= N) continue;
          const k = j * N + i;
          if (w.trees[k] || w.water[k] !== NO_WATER || w.occ[k] >= 0) continue;
          const sf = w.surf[(j * 2 + 1) * SN + i * 2 + 1];
          if (sf !== Surf.Meadow && sf !== Surf.Rough && sf !== Surf.DeepRough) continue;
          if (!farFromPlay(x, z)) continue;
          w.trees[k] = kind;
        }
      }
    }
  }
  w.rev.trees++;
}
