// Modèle des trous et parcours, mesure, par automatique, tracé (peinture) d'un trou sur le terrain.
import { Rng } from '../core/rng';
import { Surf } from './surfaces';
import { World, paintCircle, sculpt, heightAt, N, CELL, NO_WATER, SN, SCELL, isBridge } from './world';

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
  /** côté de l'allée au départ (+1 gauche, -1 droite de l'axe de jeu), fixé au tracé des chemins */
  side?: number;
}

export interface Course { id: number; name: string; holes: number[] }

export const route = (h: Hole): P2[] => [h.tee, ...h.way, h.green];

export function polyLen(pl: P2[]) {
  let s = 0; for (let i = 1; i < pl.length; i++) s += Math.hypot(pl[i][0] - pl[i - 1][0], pl[i][1] - pl[i - 1][1]);
  return s;
}

/** ligne de tonte d'un trou : le tracé, chaque virage arrondi en un arc aussi large que les segments le permettent */
export function mowLine(h: Hole): P2[] {
  const pl = route(h), out: P2[] = [pl[0]];
  for (let i = 1; i < pl.length - 1; i++) {
    const p = pl[i], a = sub(p, pl[i - 1]), b = sub(pl[i + 1], p), la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
    if (la < 1 || lb < 1) continue;
    const u: P2 = [a[0] / la, a[1] / la], v: P2 = [b[0] / lb, b[1] / lb];
    const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    if (Math.abs(turn) < 0.01) { out.push(p); continue; }
    // arc tangent aux deux segments, à la distance t du virage
    const t = Math.min(0.45 * la, 0.45 * lb, 80), R = t / Math.tan(Math.abs(turn) / 2), sg = Math.sign(turn);
    const c: P2 = [p[0] - u[0] * t - u[1] * sg * R, p[1] - u[1] * t + u[0] * sg * R];
    const n = Math.max(2, Math.ceil(Math.abs(turn) / 0.04)), a0 = Math.atan2(p[1] - u[1] * t - c[1], p[0] - u[0] * t - c[0]);
    for (let k = 0; k <= n; k++) { const an = a0 + (turn * k) / n; out.push([c[0] + Math.cos(an) * R, c[1] + Math.sin(an) * R]); }
  }
  out.push(pl[pl.length - 1]);
  return out;
}

/** distance (au carré) à une ligne et écart latéral signé (positif à gauche du sens de jeu) ; les deux bouts sont prolongés */
export function lateral(pl: P2[], x: number, z: number): { d2: number; lat: number } {
  let d2 = Infinity, lat = 0;
  const m = pl.length - 1;
  for (let i = 0; i < m; i++) {
    const ax = pl[i][0], az = pl[i][1], dx = pl[i + 1][0] - ax, dz = pl[i + 1][1] - az, L2 = dx * dx + dz * dz;
    if (L2 < 1e-9) continue;
    const tr = ((x - ax) * dx + (z - az) * dz) / L2, t = tr < 0 ? 0 : tr > 1 ? 1 : tr;
    const ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
    if (d >= d2) continue;
    const cr = dx * (z - az) - dz * (x - ax);
    d2 = d;
    lat = (i === 0 && tr < 0) || (i === m - 1 && tr > 1) ? cr / Math.sqrt(L2) : Math.sign(cr) * Math.sqrt(d);
  }
  return { d2, lat };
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

// ---------------------------------------------------------------- géométrie partagée (simulation, rendu, mobilier)
export type TeeColor = 'white' | 'yellow' | 'red';
export interface TeeBox { c: P2; dir: P2; hl: number; hw: number; color: TeeColor }
export const TEE_COLORS: Record<TeeColor, string> = { white: '#F5F7F2', yellow: '#F2C14E', red: '#D8483E' };

/** direction de jeu au départ */
export function teeDir(h: Hole): P2 { return norm(sub(h.way[0] ?? h.green, h.tee)); }

/** aires de départ : rectangles alignés sur l'axe du trou (arrière = repères blancs, puis jaunes, puis rouges) */
export function teeBoxes(h: Hole): TeeBox[] {
  const d = teeDir(h), px: P2 = [-d[1], d[0]];
  const first = Math.hypot((h.way[0] ?? h.green)[0] - h.tee[0], (h.way[0] ?? h.green)[1] - h.tee[1]);
  const lat = (((h.id * 7) % 3) - 1) * 2.2;
  const specs: [number, number, number, number, TeeColor][] = h.par === 3
    ? [[0, 0, 4.6, 4.0, 'white'], [15, lat, 4.0, 3.6, 'yellow'], [27, -lat * 0.6, 3.4, 3.2, 'red']]
    : [[0, 0, 5.4, 4.4, 'white'], [21, lat, 4.8, 4.0, 'yellow'], [41, -lat * 0.7, 4.0, 3.6, 'red']];
  return specs.filter(([off]) => off < first * 0.25 + 4).map(([off, l, hl, hw, color]) => ({ c: [h.tee[0] + d[0] * off + px[0] * l, h.tee[1] + d[1] * off + px[1] * l] as P2, dir: d, hl, hw, color }));
}

/** forme du green : ellipse principale orientée vers l'approche + un lobe (green en poire ou en haricot) */
export interface Ell { c: P2; ax: P2; ra: number; rb: number }
export function greenShape(h: Hole): Ell[] {
  const pl = route(h);
  const appr = norm(sub(pl[pl.length - 2], h.green)); // vers le départ
  const r = new Rng(h.id * 7919 + 13);
  const main: Ell = { c: h.green, ax: appr, ra: h.greenR * 1.12, rb: h.greenR * 0.84 };
  const side = r.chance(0.5) ? 1 : -1, ang = Math.PI - side * r.range(0.5, 1.2); // lobe vers l'arrière, d'un côté
  const v: P2 = [appr[0] * Math.cos(ang) - appr[1] * Math.sin(ang), appr[0] * Math.sin(ang) + appr[1] * Math.cos(ang)];
  const lr = h.greenR * r.range(0.58, 0.72), off = h.greenR * 0.85;
  const lobe: Ell = { c: [h.green[0] + v[0] * off, h.green[1] + v[1] * off], ax: [-v[1], v[0]], ra: lr * 1.15, rb: lr };
  return [main, lobe];
}
/** distance signée approximative au bord d'une union d'ellipses (négative à l'intérieur), en mètres */
export function ellDist(es: Ell[], p: P2) {
  let best = Infinity;
  for (const e of es) {
    const dx = p[0] - e.c[0], dz = p[1] - e.c[1];
    const u = dx * e.ax[0] + dz * e.ax[1], v = -dx * e.ax[1] + dz * e.ax[0];
    const k = Math.hypot(u / e.ra, v / e.rb);
    best = Math.min(best, (k - 1) * Math.min(e.ra, e.rb));
  }
  return best;
}
/** côté (+1 gauche / -1 droite de l'axe de jeu) où se trouve un point de référence */
export function sideOf(origin: P2, dir: P2, p: P2) { return dir[0] * (p[1] - origin[1]) - dir[1] * (p[0] - origin[0]) >= 0 ? 1 : -1; }

/** emplacements du mobilier d'un départ, du côté d'où arrivent les joueurs (allée) */
export function teeFurniture(h: Hole, from?: P2) {
  const boxes = teeBoxes(h), back = boxes[0], d = back.dir;
  const side = h.side ?? (from ? sideOf(back.c, d, from) : 1), px: P2 = [-d[1] * side, d[0] * side];
  const at = (along: number, lat: number): P2 => [back.c[0] + d[0] * along + px[0] * lat, back.c[1] + d[1] * along + px[1] * lat];
  const lat = back.hw + 4.2;
  return {
    side,
    sign: at(-back.hl - 1.5, back.hw * 0.4),     // borne du trou derrière le départ arrière, visible en arrivant
    bench: at(-1.0, lat + 0.8),
    washer: at(2.4, lat - 0.4),
    bin: at(3.6, lat - 0.4),
    pathIn: at(-2, lat + 5),                      // point d'arrivée de l'allée
    yaw: Math.atan2(px[0], px[1]),                // le banc regarde le départ
  };
}

/** point de l'allée à côté du green, du côté de l'allée du trou */
export function greenSide(h: Hole): P2 {
  const pl = route(h), d = norm(sub(h.green, pl[pl.length - 2])), side = h.side ?? 1;
  const px: P2 = [-d[1] * side, d[0] * side];
  return [h.green[0] + px[0] * (h.greenR + 13) - d[0] * h.greenR * 0.2, h.green[1] + px[1] * (h.greenR + 13) - d[1] * h.greenR * 0.2];
}

/** réseau d'allées : arrivée au départ (côté mobilier), le long du trou jusqu'au green, puis vers le départ suivant */
export function layPaths(w: World, holes: Hole[], start: P2, end: P2) {
  let prev = start;
  for (const h of holes) {
    // l'allée passe du côté du départ qui donne le trajet le plus direct (pas de boucle autour des départs)
    let best: { side: 1 | -1; len: number; legs: P2[][]; gs: P2 } | null = null;
    for (const side of [1, -1] as const) {
      h.side = side;
      const f = teeFurniture(h), gs = greenSide(h), a = routeAround(w, prev, f.pathIn), b = routeAround(w, f.pathIn, gs);
      if (!best || a.cost + b.cost < best.len) best = { side, len: a.cost + b.cost, legs: [a.pts, b.pts], gs };
    }
    h.side = best!.side;
    for (const leg of best!.legs) drawPath(w, leg);
    prev = best!.gs;
  }
  paintPath(w, prev, end);
  joinCorners(w);
}

/** trace un trou complet : départs en plateformes, rough, fairway, avant-green, green, bunkers stratégiques */
export function paintHole(w: World, h: Hole, opt: PaintOptions = {}) {
  const rng = new Rng((opt.seed ?? 7) + h.id * 977);
  const pl = route(h), len = polyLen(pl);
  const fw = opt.fairwayW ?? (h.par === 3 ? 0 : 32 + rng.range(-3, 6));
  const keep = [Surf.Water, Surf.Road, Surf.Parking];
  const ph = rng.range(0, 6.28);
  const shape = greenShape(h);
  const boxes = teeBoxes(h);
  // relief : green en plateau légèrement surélevé (pente conservée), départs en plateformes
  const gh = heightAt(w, h.green[0], h.green[1]);
  for (const e of shape) sculpt(w, e.c[0], e.c[1], Math.max(e.ra, e.rb) + 5, 'flatten', 0.65, gh + 0.5);
  sculpt(w, h.green[0], h.green[1], h.greenR + 14, 'smooth', 0.6);
  for (const b of boxes) {
    const bh = heightAt(w, b.c[0], b.c[1]);
    sculpt(w, b.c[0], b.c[1], Math.max(b.hl, b.hw) + 2.5, 'flatten', 1, bh + 0.35);
  }
  // rough : couloir de jeu aux bords irréguliers
  for (let d = -10; d <= len + 10; d += 4) {
    const [x, z] = pointAlong(pl, Math.max(0, Math.min(len, d)));
    const r = 23 + 4 * Math.sin(d / 31 + ph) + 2.5 * Math.sin(d / 11 + ph * 2);
    paintCircle(w, x, z, r, Surf.Rough, { keep: [...keep, Surf.Green, Surf.Fairway, Surf.Tee, Surf.Bunker, Surf.Fringe, Surf.Path] });
    if (opt.clearTrees !== false) clearTrees(w, x, z, r - 3);
  }
  // fairway : commence après la zone de carry, s'élargit à la réception, se resserre et entre dans le green
  const approachEnd = len - h.greenR * 0.9;
  const land = Math.min(len - 110, rng.range(215, 245));
  if (fw > 0) {
    const start = Math.min(len * 0.32, 80 + rng.range(0, 30));
    for (let d = start; d <= approachEnd; d += 2) {
      const [x, z] = pointAlong(pl, d);
      const bell = Math.exp(-(((d - land) / 60) ** 2));
      const toGreen = approachEnd - d;
      const neck = toGreen < 60 ? 0.62 + 0.38 * (toGreen / 60) : 1;
      const taper = Math.min(1, (d - start) / 26) * 0.45 + 0.55;
      const r = (fw / 2) * (0.82 + 0.26 * bell + 0.07 * Math.sin(d / 23 + ph)) * neck * taper;
      const seg = projectOnRoute(pl, [x, z]).seg, sd = norm(sub(pl[seg + 1], pl[seg]));
      const sway = Math.sin(d / 47 + ph) * fw * 0.12 * Math.min(1, toGreen / 50);
      paintCircle(w, x - sd[1] * sway, z + sd[0] * sway, r, Surf.Fairway, { keep: [...keep, Surf.Tee] });
    }
  } else {
    // par 3 : petit tablier tondu devant le green
    for (let d = len - h.greenR - 22; d <= approachEnd; d += 2) { const [x, z] = pointAlong(pl, d); paintCircle(w, x, z, 7.5, Surf.Fairway, { keep }); }
  }
  // avant-green (1,8 m) puis green
  paintEll(w, shape, 1.8, Surf.Fringe, keep);
  paintEll(w, shape, 0, Surf.Green, keep);
  clearTrees(w, h.green[0], h.green[1], h.greenR + 18);
  for (const b of boxes) { paintRect(w, b.c[0], b.c[1], b.dir, b.hl, b.hw, Surf.Tee, keep); clearTrees(w, b.c[0], b.c[1], 13); }
  // bunkers de green : collés à l'avant-green, aux angles d'attaque (avant-gauche / avant-droit / côtés / arrière)
  const appr = shape[0].ax;
  const nb = opt.bunkers ?? (h.par === 3 ? rng.int(2, 3) : rng.int(1, 3));
  const angs = [rng.range(0.45, 0.8), -rng.range(0.45, 0.8), rng.range(1.3, 1.8) * (rng.chance(0.5) ? 1 : -1), Math.PI].slice(0, nb);
  for (const ang of angs) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const v: P2 = [appr[0] * ca - appr[1] * sa, appr[0] * sa + appr[1] * ca];
    // bord du green dans cette direction
    let r0 = h.greenR * 0.5;
    while (r0 < h.greenR * 2.5 && ellDist(shape, [h.green[0] + v[0] * r0, h.green[1] + v[1] * r0]) < 0) r0 += 0.5;
    const br = rng.range(4.6, 6.4);
    const R = r0 + 1.8 + 1.2 + br * 0.7;
    bunker(w, [h.green[0] + v[0] * R, h.green[1] + v[1] * R], [-v[1], v[0]], br, rng, keep, v);
  }
  // bunkers de fairway : dans la zone de réception, en mordant sur le bord, côté extérieur du dogleg
  if (h.par >= 4) {
    const turn = h.way.length ? sideOf(pl[0], norm(sub(pl[1], pl[0])), pl[2] ?? h.green) : (rng.chance(0.5) ? 1 : -1);
    const place = (d: number, side: number, r: number) => {
      const [x, z] = pointAlong(pl, d);
      const seg = projectOnRoute(pl, [x, z]).seg, sd = norm(sub(pl[seg + 1], pl[seg]));
      const off = fw / 2 - r * 0.15;
      bunker(w, [x - sd[1] * side * off, z + sd[0] * side * off], sd, r, rng, keep, [-sd[1] * side, sd[0] * side]);
    };
    if (rng.chance(0.85)) place(land + rng.range(-5, 15), -turn, rng.range(6.5, 9));
    if (rng.chance(0.45)) place(land - rng.range(25, 40), turn, rng.range(5.5, 7));
    if (h.par === 5 && len > 420) place(len - rng.range(95, 120), rng.chance(0.5) ? 1 : -1, rng.range(6, 8));
  }
}

/** peint une union d'ellipses dilatée de m mètres */
function paintEll(w: World, es: Ell[], m: number, s: Surf, keep: Surf[]) {
  let R = 0; for (const e of es) R = Math.max(R, Math.hypot(e.c[0] - es[0].c[0], e.c[1] - es[0].c[1]) + Math.max(e.ra, e.rb) + m + 2);
  const c = es[0].c;
  const i0 = Math.max(0, Math.floor((c[0] - R) / SCELL)), i1 = Math.min(SN - 1, Math.floor((c[0] + R) / SCELL));
  const j0 = Math.max(0, Math.floor((c[1] - R) / SCELL)), j1 = Math.min(SN - 1, Math.floor((c[1] + R) / SCELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (ellDist(es, [(i + 0.5) * SCELL, (j + 0.5) * SCELL]) > m) continue;
    const q = j * SN + i;
    if (keep.includes(w.surf[q]) || w.water[(j >> 1) * N + (i >> 1)] !== NO_WATER) continue;
    w.surf[q] = s;
  }
  w.rev.surf++;
}

/** bunker : deux ou trois lobes alignés sur t, creusé, avec la face relevée du côté du green (face) */
function bunker(w: World, c: P2, t: P2, r: number, rng: Rng, keep: Surf[], face: P2) {
  const lobes = rng.chance(0.55) ? 3 : 2;
  const pts: [number, number, number][] = [];
  for (let k = 0; k < lobes; k++) {
    const u = (k - (lobes - 1) / 2) * r * 0.9;
    const bend = (lobes === 3 && k === 1 ? 0.3 : -0.1) * r; // léger croissant qui épouse le green
    pts.push([c[0] + t[0] * u + face[0] * bend, c[1] + t[1] * u + face[1] * bend, r * (k === Math.floor(lobes / 2) ? 1 : rng.range(0.68, 0.88))]);
  }
  for (const [x, z] of pts) {
    if (w.water[Math.floor(z / CELL) * N + Math.floor(x / CELL)] !== NO_WATER) return;
  }
  for (const [x, z, rr] of pts) sculpt(w, x, z, rr + 1, 'lower', 0.5);
  // lèvre relevée côté green
  for (const [x, z, rr] of pts) sculpt(w, x + face[0] * (rr + 1), z + face[1] * (rr + 1), rr * 0.6, 'raise', 0.25);
  for (const [x, z, rr] of pts) paintCircle(w, x, z, rr, Surf.Bunker, { keep: [...keep, Surf.Green] });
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
export function paintPath(w: World, a: P2, b: P2, width = PATH_W, over: Surf[] = []) { drawPath(w, routeAround(w, a, b, over).pts, width, over); }

/** largeur des allées (m) : assez pour couvrir deux cases de sol de 2 m, sinon elles se coupent au rendu */
export const PATH_W = 4.2;
/** deux cases d'allée qui ne se touchent que par un coin : l'une des cases d'herbe voisines est revêtue */
function joinCorners(w: World) {
  const f = w.surf, soft = (k: number) => f[k] !== Surf.Bunker && f[k] !== Surf.Green && f[k] !== Surf.Tee && f[k] !== Surf.Water && f[k] !== Surf.Road && f[k] !== Surf.Parking;
  for (let j = 0; j < SN - 1; j++) for (let i = 0; i < SN - 1; i++) {
    const k = j * SN + i, P = (q: number) => f[q] === Surf.Path;
    for (const [a, b, c, d] of [[k, k + SN + 1, k + 1, k + SN], [k + 1, k + SN, k, k + SN + 1]]) if (P(a) && P(b) && !P(c) && !P(d)) { if (soft(d)) f[d] = Surf.Path; else if (soft(c)) f[c] = Surf.Path; }
  }
}

/** comble les trous d'un réseau existant sans déplacer le mobilier des départs : les allées déjà tracées servent de guide */
export function mendPaths(w: World, holes: Hole[], start: P2) {
  let prev = start;
  for (const h of holes) {
    const inn = teeFurniture(h).pathIn, gs = greenSide(h);
    for (const [a, b] of [[prev, inn], [inn, gs]]) paintPath(w, a, b, PATH_W, [Surf.Fringe]); // une ancienne allée peut frôler un green
    prev = gs;
  }
  joinCorners(w);
}

/** peint une allée le long d'une ligne ; `over` : surfaces qu'elle a exceptionnellement le droit de recouvrir */
export function drawPath(w: World, pts: P2[], width = PATH_W, over: Surf[] = []) {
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
  // le fairway n'est traversé que faute d'autre passage : l'allée y continue au lieu de s'arrêter dans l'herbe
  const only = [Surf.Meadow, Surf.Rough, Surf.Forest, Surf.Flowers, Surf.DeepRough, Surf.Rock, Surf.Sand, Surf.Fairway, Surf.Range, ...over];
  for (let i = 0; i < pl.length - 1; i++) {
    const p = pl[i], q = pl[i + 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let d = 0; d <= L; d += 0.8) {
      const x = p[0] + ((q[0] - p[0]) * d) / Math.max(L, 1e-6), z = p[1] + ((q[1] - p[1]) * d) / Math.max(L, 1e-6);
      const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
      const wet = ci >= 0 && cj >= 0 && ci < N && cj < N && w.water[cj * N + ci] !== NO_WATER;
      paintCircle(w, x, z, width / 2, Surf.Path, wet ? { keep: [Surf.Road, Surf.Parking, Surf.Green, Surf.Tee, Surf.Bunker] } : { only });
      clearTrees(w, x, z, 2.5);
    }
  }
}

/** A* sur la grille de 4 m : les surfaces de jeu coûtent cher à traverser, l'eau et les bâtiments sont interdits */
function routeAround(w: World, a: P2, b: P2, over: Surf[] = []): { pts: P2[]; cost: number } {
  const ia = Math.floor(a[0] / CELL), ja = Math.floor(a[1] / CELL), ib = Math.floor(b[0] / CELL), jb = Math.floor(b[1] / CELL);
  const lo = [Math.max(0, Math.min(ia, ib) - 30), Math.max(0, Math.min(ja, jb) - 30)], hi = [Math.min(N - 1, Math.max(ia, ib) + 30), Math.min(N - 1, Math.max(ja, jb) + 30)];
  const W = hi[0] - lo[0] + 1, H = hi[1] - lo[1] + 1;
  const g = new Float32Array(W * H).fill(Infinity), came = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H);
  // le coût d'une case est demandé jusqu'à huit fois : il est calculé une seule fois
  const memo = new Float64Array(W * H).fill(-1);
  const cost = (i: number, j: number) => { const q = (j - lo[1]) * W + (i - lo[0]); return memo[q] >= 0 ? memo[q] : (memo[q] = cellCost(i, j)); };
  const cellCost = (i: number, j: number) => {
    const k = j * N + i;
    if (w.occ[k] >= 0) return (i === ia && j === ja) || (i === ib && j === jb) ? 1 : Infinity;
    if (w.water[k] !== NO_WATER) return isBridge(w, i, j) ? 0.6 : 26; // passerelle : franchissement court privilégié
    const sf = w.surf[(j * 2 + 1) * SN + i * 2 + 1];
    if (sf === Surf.Path) return 0.6;
    if (sf === Surf.Green || sf === Surf.Tee || sf === Surf.Bunker || sf === Surf.Fringe) return 220; // rien n'y serait peint : l'allée s'y couperait
    // une case de 4 m couvre quatre cases de surface : un bunker qui n'en occupe qu'un coin compte aussi
    for (const q of [j * 2 * SN + i * 2, j * 2 * SN + i * 2 + 1, (j * 2 + 1) * SN + i * 2]) if (w.surf[q] === Surf.Bunker || w.surf[q] === Surf.Tee || w.surf[q] === Surf.Green) return 60;
    if (sf === Surf.Fairway || (sf === Surf.Range && !over.includes(sf))) return 34;
    if (sf === Surf.Road || sf === Surf.Parking) return 5; // la route se traverse, l'allée ne la longe pas
    // l'allée se tient à distance des surfaces de jeu (hors de la ligne de jeu)
    let near = 0;
    for (let b = -2; b <= 2; b += 2) for (let a = -2; a <= 2; a += 2) {
      const q = (Math.min(SN - 1, Math.max(0, (j + b) * 2 + 1))) * SN + Math.min(SN - 1, Math.max(0, (i + a) * 2 + 1));
      const t = w.surf[q];
      if (t === Surf.Green || t === Surf.Tee || t === Surf.Bunker || t === Surf.Fringe) near = 3;
      else if (t === Surf.Fairway) near = Math.max(near, 1);
    }
    // ni contre le parking ou un mur : l'allée part franchement du parvis
    let kerb = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = Math.min(N - 1, Math.max(0, j + b)) * N + Math.min(N - 1, Math.max(0, i + a)); if (w.occ[q] >= 0) kerb = 5; }
    return (w.trees[k] ? 4 : 1.2) + near * 2.5 + kerb;
  };
  const idx = (i: number, j: number) => (j - lo[1]) * W + (i - lo[0]);
  const open: [number, number][] = [];
  const push = (k: number, f: number) => { open.push([f, k]); let i = open.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (open[p][0] <= f) break; [open[i], open[p]] = [open[p], open[i]]; i = p; } };
  const pop = () => { const top = open[0]; const last = open.pop()!; if (open.length) { open[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < open.length && open[l][0] < open[m][0]) m = l; if (r < open.length && open[r][0] < open[m][0]) m = r; if (m === i) break; [open[i], open[m]] = [open[m], open[i]]; i = m; } } return top; };
  const s0 = idx(ia, ja), t0 = idx(ib, jb);
  if (s0 < 0 || t0 < 0 || s0 >= W * H || t0 >= W * H) return { pts: [a, b], cost: 1e6 };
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
  if (!done[t0]) return { pts: [a, b], cost: 1e6 };
  const cells: P2[] = [];
  for (let k = t0; k !== -1; k = came[k]) cells.push([((k % W) + lo[0] + 0.5) * CELL, (Math.floor(k / W) + lo[1] + 0.5) * CELL]);
  cells.reverse();
  // simplification : un point sur trois, extrémités exactes
  const out: P2[] = [a];
  for (let i = 2; i < cells.length - 2; i += 3) out.push(cells[i]);
  out.push(b);
  return { pts: out, cost: g[t0] };
}

export const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
export const norm = (a: P2): P2 => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
export const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** plantations à la manière d'un parcours de parc : bosquets en lisière des couloirs, rideau derrière les greens,
 *  bouquets à l'intérieur des doglegs, arbres qui encadrent les départs ; jamais dans les zones de jeu */
export function plantParkland(w: World, holes: Hole[], seed: number) {
  const hist = new Map<number, number>();
  for (let k = 0; k < w.trees.length; k += 3) if (w.trees[k]) hist.set(w.trees[k], (hist.get(w.trees[k]) ?? 0) + 1);
  const sp = [...hist.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]).slice(0, 3);
  if (!sp.length) return;
  const rng = new Rng(seed ^ 0x7ae5);
  const routes = holes.map(route);
  const inPlay = (x: number, z: number) => {
    for (const pl of routes) if (projectOnRoute(pl, [x, z]).off < 27) return true;
    for (const h of holes) {
      if (Math.hypot(h.green[0] - x, h.green[1] - z) < h.greenR + 17) return true;
      for (const b of teeBoxes(h)) if (Math.hypot(b.c[0] - x, b.c[1] - z) < 14) return true;
    }
    return false;
  };
  const plant = (x: number, z: number, kind: number) => {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    if (i < 0 || j < 0 || i >= N || j >= N) return;
    const k = j * N + i;
    if (w.trees[k] || w.water[k] !== NO_WATER || w.occ[k] >= 0) return;
    const sf = w.surf[(j * 2 + 1) * SN + i * 2 + 1];
    if (sf !== Surf.Meadow && sf !== Surf.Rough && sf !== Surf.DeepRough) return;
    if (inPlay(x, z)) return;
    w.trees[k] = kind;
  };
  const cluster = (cx: number, cz: number, n: number, spread: number) => {
    const kind = sp[rng.int(0, sp.length - 1)];
    for (let t = 0; t < n; t++) { const a = rng.range(0, 6.28), r = spread * Math.sqrt(rng.next()); plant(cx + Math.cos(a) * r, cz + Math.sin(a) * r, kind); }
  };
  for (const [hi, pl] of routes.entries()) {
    const h = holes[hi], len = polyLen(pl);
    // lisières : bosquets de part et d'autre, avec des trouées
    for (let d = 35; d < len - 15; d += rng.range(24, 38)) {
      const p = pointAlong(pl, d), seg = projectOnRoute(pl, p).seg, sd = norm(sub(pl[seg + 1], pl[seg]));
      for (const side of [-1, 1]) {
        if (!rng.chance(0.7)) continue;
        const off = rng.range(33, 44);
        cluster(p[0] - sd[1] * side * off, p[1] + sd[0] * side * off, rng.int(3, 6), rng.range(6, 10));
      }
    }
    // rideau d'arbres derrière le green (cadre la cible)
    const gd = norm(sub(h.green, pl[pl.length - 2]));
    for (let k = -2; k <= 2; k++) {
      const off = h.greenR + 24 + rng.range(-3, 5);
      cluster(h.green[0] + gd[0] * off - gd[1] * k * 11, h.green[1] + gd[1] * off + gd[0] * k * 11, 2, 5);
    }
    // intérieur des doglegs
    for (let i = 1; i < pl.length - 1; i++) {
      const din = norm(sub(pl[i], pl[i - 1])), inside = sideOf(pl[i - 1], din, pl[i + 1]);
      cluster(pl[i][0] - din[1] * inside * 36, pl[i][1] + din[0] * inside * 36, rng.int(5, 8), 11);
    }
    // deux arbres d'ornement qui encadrent le départ arrière
    const back = teeBoxes(h)[0], td = back.dir;
    for (const side of [-1, 1]) cluster(back.c[0] - td[0] * 12 - td[1] * side * 17, back.c[1] - td[1] * 12 + td[0] * side * 17, 1, 1);
  }
  w.rev.trees++;
}
