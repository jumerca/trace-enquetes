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
  const fw = opt.fairwayW ?? (h.par === 3 ? 0 : 30 + rng.range(-3, 5));
  const keep = [Surf.Water, Surf.Road, Surf.Parking];
  // terrain : green modelé (légère pente conservée), départ aplani
  const gh = heightAt(w, h.green[0], h.green[1]);
  sculpt(w, h.green[0], h.green[1], h.greenR + 6, 'flatten', 0.65, gh + 0.25);
  sculpt(w, h.green[0], h.green[1], h.greenR + 10, 'smooth', 0.6);
  const th = heightAt(w, h.tee[0], h.tee[1]);
  sculpt(w, h.tee[0], h.tee[1], 12, 'flatten', 1, th + 0.3);
  // rough : couloir de jeu
  for (let d = 0; d <= len; d += 4) {
    const [x, z] = pointAlong(pl, d);
    const r = 24 + 4 * Math.sin(d / 37 + h.id);
    paintCircle(w, x, z, r, Surf.Rough, { keep: [...keep, Surf.Green, Surf.Fairway, Surf.Tee, Surf.Bunker, Surf.Fringe, Surf.Path] });
    if (opt.clearTrees !== false) clearTrees(w, x, z, r - 6);
  }
  // fairway
  if (fw > 0) {
    const start = Math.min(len * 0.32, 95 + rng.range(0, 30));
    for (let d = start; d <= len - h.greenR - 4; d += 3) {
      const [x, z] = pointAlong(pl, d);
      const t = (d - start) / Math.max(1, len - start);
      const r = (fw / 2) * (0.82 + 0.25 * Math.sin(t * Math.PI * 2.2 + h.id) + 0.1 * Math.sin(d / 13));
      paintCircle(w, x, z, r, Surf.Fairway, { keep: [...keep, Surf.Tee] });
    }
  } else {
    // par 3 : petite zone tondue devant le green
    const [x, z] = pointAlong(pl, len - h.greenR - 10);
    paintCircle(w, x, z, 9, Surf.Fairway, { keep });
  }
  // avant-green et green
  paintBlob(w, h.green[0], h.green[1], h.greenR + 3.2, Surf.Fringe, h.id + 1, keep);
  paintBlob(w, h.green[0], h.green[1], h.greenR, Surf.Green, h.id + 2, keep);
  clearTrees(w, h.green[0], h.green[1], h.greenR + 14);
  // départ : deux plateformes (arrière / avant)
  const dir = norm(sub(pl[1], pl[0]));
  for (const off of [0, 14]) {
    const cx = h.tee[0] + dir[0] * off, cz = h.tee[1] + dir[1] * off;
    paintRect(w, cx, cz, dir, 5.5, 4, Surf.Tee, keep);
  }
  clearTrees(w, h.tee[0], h.tee[1], 14);
  // bunkers de green
  const nb = opt.bunkers ?? (h.par === 3 ? 2 : rng.int(1, 3));
  const appr = norm(sub(pl[pl.length - 2], h.green));
  for (let b = 0; b < nb; b++) {
    const side = b % 2 === 0 ? 1 : -1;
    const ang = side * rng.range(0.7, 1.9);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const v: P2 = [appr[0] * ca - appr[1] * sa, appr[0] * sa + appr[1] * ca];
    const R = h.greenR + 5.5;
    const bx = h.green[0] + v[0] * R, bz = h.green[1] + v[1] * R;
    bunker(w, bx, bz, rng.range(4.2, 6.5), h.id * 10 + b, keep);
  }
  // bunker de fairway dans la zone d'impact
  if (h.par >= 4 && rng.chance(0.75)) {
    const d = Math.min(len - 120, rng.range(205, 245));
    const [x, z] = pointAlong(pl, d);
    const seg = projectOnRoute(pl, [x, z]).seg;
    const sd = norm(sub(pl[seg + 1], pl[seg]));
    const side = rng.chance(0.5) ? 1 : -1;
    bunker(w, x - sd[1] * side * (fw / 2 + 1), z + sd[0] * side * (fw / 2 + 1), rng.range(5, 8), h.id * 10 + 7, keep);
  }
}

function bunker(w: World, x: number, z: number, r: number, seed: number, keep: Surf[]) {
  sculpt(w, x, z, r + 1.5, 'lower', 0.55);
  paintBlob(w, x, z, r, Surf.Bunker, seed, keep);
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

/** chemin de voiturettes (gravier) entre deux points, en évitant l'eau */
export function paintPath(w: World, a: P2, b: P2, width = 2.2) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let s = 0; s <= L; s += 1.5) {
    const t = s / Math.max(1, L);
    const x = a[0] + (b[0] - a[0]) * t + Math.sin(t * Math.PI) * 4, z = a[1] + (b[1] - a[1]) * t;
    paintCircle(w, x, z, width / 2 + 0.3, Surf.Path, { only: [Surf.Meadow, Surf.Rough, Surf.Forest, Surf.Flowers, Surf.DeepRough, Surf.Rock] });
    clearTrees(w, x, z, 2.5);
  }
}

export const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
export const norm = (a: P2): P2 => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
export const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
