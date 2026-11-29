// Moteur de simulation du golf : choix du club et de la cible (IA tactique), exécution du coup
// (dispersion selon les attributs, vent, relief, surface), vol de balle 3D, rebond, roulement physique,
// putting sur green en pente, pénalités (eau, hors limites, balle perdue) et score.
// Aucune dépendance au rendu : les mêmes fonctions servent à l'affichage et à la simulation instantanée.
import { Rng, clamp } from '../core/rng';
import { Surf, SURF, LIE_PENALTY } from './surfaces';
import { World, heightAt, gradAt, surfAt, waterAt, NO_WATER, ownedAt, inWorld, treeAt, treeHeight, treePos, CELL, N } from './world';
import { Hole, P2, route, projectOnRoute, pointAlong, polyLen } from './course';
import type { Golfer } from './golfer';

export type ClubId = 'D' | '3W' | '5W' | 'H' | '4i' | '5i' | '6i' | '7i' | '8i' | '9i' | 'PW' | 'GW' | 'SW' | 'LW' | 'P';
export interface Club { id: ClubId; name: string; carry: number; loft: number; roll: number; apex: number }

/** distances de référence (portée en vol, m) pour une puissance de 70/100 */
export const CLUBS: Club[] = [
  { id: 'D', name: 'Driver', carry: 218, loft: 10.5, roll: 0.13, apex: 30 },
  { id: '3W', name: 'Bois 3', carry: 200, loft: 15, roll: 0.11, apex: 28 },
  { id: '5W', name: 'Bois 5', carry: 186, loft: 18, roll: 0.09, apex: 28 },
  { id: 'H', name: 'Hybride', carry: 176, loft: 21, roll: 0.08, apex: 27 },
  { id: '5i', name: 'Fer 5', carry: 162, loft: 26, roll: 0.07, apex: 26 },
  { id: '6i', name: 'Fer 6', carry: 152, loft: 30, roll: 0.06, apex: 27 },
  { id: '7i', name: 'Fer 7', carry: 141, loft: 34, roll: 0.05, apex: 28 },
  { id: '8i', name: 'Fer 8', carry: 130, loft: 38, roll: 0.045, apex: 28 },
  { id: '9i', name: 'Fer 9', carry: 119, loft: 42, roll: 0.04, apex: 28 },
  { id: 'PW', name: 'Pitching wedge', carry: 106, loft: 46, roll: 0.035, apex: 27 },
  { id: 'GW', name: 'Gap wedge', carry: 92, loft: 50, roll: 0.03, apex: 25 },
  { id: 'SW', name: 'Sand wedge', carry: 78, loft: 56, roll: 0.025, apex: 23 },
  { id: 'LW', name: 'Lob wedge', carry: 62, loft: 60, roll: 0.02, apex: 21 },
  { id: 'P', name: 'Putter', carry: 0, loft: 3, roll: 1, apex: 0 },
];
export const clubById = (id: ClubId) => CLUBS.find((c) => c.id === id)!;

export type ShotKind = 'drive' | 'fairway' | 'iron' | 'approach' | 'chip' | 'bunker' | 'punch' | 'putt';
export const SHOT_LABEL: Record<ShotKind, string> = { drive: 'Drive', fairway: 'Bois de parcours', iron: 'Coup de fer', approach: 'Approche', chip: 'Chip', bunker: 'Sortie de bunker', punch: 'Coup de sauvetage', putt: 'Putt' };

export interface Wind { speed: number; dir: number }
export interface ShotEnv {
  w: World;
  hole: Hole;
  wind: Wind;
  /** humidité du sol 0..1 (pluie) */
  wet: number;
  /** vitesse du green du jour (stimp, pieds) */
  stimp: number;
  /** pression de compétition 0..1 */
  pressure: number;
  proRules: boolean;
  rng: Rng;
}

export interface Ball { x: number; z: number; lie: Surf; strokes: number; holed: boolean; penalties: number; putts: number; fromTee: boolean; lost?: boolean }

/** point de trajectoire (temps relatif au départ du coup, en s) */
export interface TP { t: number; x: number; y: number; z: number }

export interface Shot {
  kind: ShotKind;
  club: ClubId;
  from: P2;
  aim: P2;
  intendedCarry: number;
  /** vol puis roulement, échantillonnés dans le temps */
  path: TP[];
  duration: number;
  end: P2;
  lie: Surf;
  holed: boolean;
  penalty: number;
  event: 'none' | 'water' | 'ob' | 'lost' | 'tree' | 'lipout' | 'holed' | 'mishit';
  /** position de jeu du coup suivant (après drop éventuel) */
  next: P2;
  carry: number;
  total: number;
  remaining: number;
}

const G = 9.81;
const HOLE_R = 0.054;

// ---------------------------------------------------------------- estimation des coups restants (IA)
const EXP_TABLE: [number, number][] = [[0, 2.05], [10, 2.3], [20, 2.45], [40, 2.6], [60, 2.7], [100, 2.82], [140, 2.95], [180, 3.1], [220, 3.3], [260, 3.5], [300, 3.72], [360, 3.95], [420, 4.2], [480, 4.55], [560, 5]];
export function expectedPutts(d: number) { return 1 + (1 - Math.exp(-Math.max(0, d - 0.5) / 5)) * 1.18; }
export function expectedFrom(d: number, lie: Surf) {
  if (lie === Surf.Green) return expectedPutts(d);
  if (lie === Surf.Fringe && d < 12) return expectedPutts(d) + 0.08;
  let e = EXP_TABLE[EXP_TABLE.length - 1][1];
  for (let i = 1; i < EXP_TABLE.length; i++) if (d <= EXP_TABLE[i][0]) {
    const [d0, e0] = EXP_TABLE[i - 1], [d1, e1] = EXP_TABLE[i];
    e = e0 + ((e1 - e0) * (d - d0)) / (d1 - d0); break;
  }
  let pen = LIE_PENALTY[lie] ?? 0.4;
  if (lie === Surf.Bunker && d > 60) pen += 0.15;
  return e + pen;
}

// ---------------------------------------------------------------- aptitudes
export function powerFactor(g: Golfer) { return 0.74 + 0.0042 * g.attrs.power; }

function skillFor(g: Golfer, kind: ShotKind) {
  const a = g.attrs;
  switch (kind) {
    case 'drive': return a.driving * 0.5 + a.accuracy * 0.25 + a.consistency * 0.25;
    case 'fairway': return a.driving * 0.25 + a.irons * 0.35 + a.accuracy * 0.2 + a.consistency * 0.2;
    case 'iron': return a.irons * 0.55 + a.accuracy * 0.25 + a.consistency * 0.2;
    case 'approach': return a.approach * 0.6 + a.accuracy * 0.2 + a.consistency * 0.2;
    case 'chip': return a.chipping * 0.75 + a.consistency * 0.25;
    case 'bunker': return a.bunker * 0.8 + a.consistency * 0.2;
    case 'punch': return a.adaptability * 0.5 + a.irons * 0.3 + a.tactics * 0.2;
    case 'putt': return a.putting * 0.8 + a.focus * 0.2;
  }
}

/** multiplicateur de dispersion : fatigue, pression, confiance */
function formFactor(g: Golfer, env: ShotEnv) {
  const a = g.attrs;
  const fat = (g.fatigue / 100) * 0.35 * (1.2 - a.stamina / 100);
  const pres = env.pressure * 0.45 * (1.1 - a.pressure / 100);
  const conf = (55 - g.confidence) / 400 * (1.1 - a.mental / 100) * 2;
  const focus = (1 - a.focus / 100) * 0.08;
  return 1 + fat + pres + conf + focus;
}

interface Dispersion { dirSd: number; distSd: number; mishit: number }
function dispersion(g: Golfer, kind: ShotKind, lie: Surf, env: ShotEnv): Dispersion {
  const sk = skillFor(g, kind) / 100;
  const lieK = SURF[lie]?.lieSpread ?? 1.2;
  const f = formFactor(g, env) * (lie === Surf.Tee || lie === Surf.Fairway || lie === Surf.Green ? 1 : lieK);
  const dirBase = kind === 'drive' ? 13 - 11.2 * sk : kind === 'chip' || kind === 'bunker' ? 12 - 9.4 * sk : 12 - 10.6 * sk; // degrés
  const distBase = kind === 'chip' ? 0.38 - 0.3 * sk : kind === 'bunker' ? 0.5 - 0.34 * sk : kind === 'approach' ? 0.22 - 0.18 * sk : 0.2 - 0.165 * sk;
  const mishit = clamp(0.27 - 0.31 * sk, 0.004, 0.24) * (lie === Surf.Bunker || lie === Surf.DeepRough || lie === Surf.Forest ? 1.6 : 1);
  return { dirSd: (dirBase * f * Math.PI) / 180, distSd: distBase * f, mishit };
}

// ---------------------------------------------------------------- planification (IA tactique)
interface Option { club: Club; kind: ShotKind; carry: number; aim: P2; roll: number; apex: number }

function kindFor(club: Club, lie: Surf, d: number): ShotKind {
  if (lie === Surf.Bunker) return 'bunker';
  if (d < 32 && club.carry <= 120) return 'chip';
  if (club.id === 'D') return 'drive';
  if (club.id === '3W' || club.id === '5W') return 'fairway';
  if (club.carry <= 106 && d < 110) return 'approach';
  return 'iron';
}

const isPuttable = (lie: Surf, d: number) => lie === Surf.Green || (lie === Surf.Fringe && d < 14) || (lie === Surf.Fairway && d < 6);

function treeBlocked(w: World, from: P2, to: P2, apex: number, launchH: number) {
  // test grossier pour l'IA : la trajectoire traverse-t-elle des houppiers ?
  const L = Math.hypot(to[0] - from[0], to[1] - from[1]);
  let hits = 0;
  for (let s = 6; s < L - 4; s += 6) {
    const t = s / L, x = from[0] + (to[0] - from[0]) * t, z = from[1] + (to[1] - from[1]) * t;
    const sp = treeAt(w, x, z); if (!sp) continue;
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    const th = treeHeight(sp, ci, cj), ground = heightAt(w, x, z);
    const y = launchH + apex * 4 * t * (1 - t) - ground;
    if (y < th && y > th * 0.3) hits++;
  }
  return hits;
}

function evaluate(g: Golfer, env: ShotEnv, from: P2, lie: Surf, o: Option, disp: Dispersion, samples: number): number {
  const { w, hole } = env;
  const pin = hole.pin;
  const dx = o.aim[0] - from[0], dz = o.aim[1] - from[1];
  const base = Math.atan2(dz, dx);
  let sum = 0, sum2 = 0;
  const r = env.rng;
  const tact = g.attrs.tactics / 100;
  // l'IA "se voit" un peu meilleure qu'elle n'est quand sa lecture tactique est faible
  const believed = 0.75 + 0.25 * tact;
  for (let k = 0; k < samples; k++) {
    const u = ((k + 0.5) / samples) * 2 - 1;
    const ang = base + u * 1.6 * disp.dirSd * believed + r.gauss() * disp.dirSd * 0.3;
    const dd = o.carry * (1 + r.gauss() * disp.distSd * believed);
    let x = from[0] + Math.cos(ang) * dd, z = from[1] + Math.sin(ang) * dd;
    const land = surfAt(w, x, z);
    const rf = o.roll * (SURF[land]?.roll ?? 0.3) * (1 - env.wet * 0.5);
    x += Math.cos(ang) * dd * rf; z += Math.sin(ang) * dd * rf;
    let e: number;
    if (!inWorld(x, z) || !ownedAt(w, x, z)) e = expectedFrom(Math.hypot(pin[0] - from[0], pin[1] - from[1]), lie) + 1.05;
    else if (waterAt(w, x, z) !== NO_WATER || surfAt(w, x, z) === Surf.Water) e = expectedFrom(Math.hypot(pin[0] - x, pin[1] - z) + 8, Surf.Rough) + 1;
    else {
      const s = surfAt(w, x, z);
      if (s === Surf.Road || s === Surf.Parking || s === Surf.Range) e = expectedFrom(Math.hypot(pin[0] - from[0], pin[1] - from[1]), lie) + 1.05;
      else e = expectedFrom(Math.hypot(pin[0] - x, pin[1] - z), s);
    }
    sum += e; sum2 += e * e;
  }
  const mean = sum / samples, v = Math.max(0, sum2 / samples - mean * mean);
  // goût du risque : les prudents pénalisent la variance
  const riskAv = 0.35 - g.personality.risk * 0.4 + env.pressure * 0.1;
  return mean + riskAv * Math.sqrt(v);
}

export interface Plan { option: Option; score: number }

export function planShot(g: Golfer, env: ShotEnv, ball: Ball): Plan {
  const { w, hole } = env;
  const from: P2 = [ball.x, ball.z];
  const pin = hole.pin;
  const d = Math.hypot(pin[0] - from[0], pin[1] - from[1]);
  const pf = powerFactor(g);
  const lie = ball.lie;
  const lieLoss = lie === Surf.Tee || lie === Surf.Fairway ? 0 : (SURF[lie]?.lieLoss ?? 0.1);
  const h0 = heightAt(w, from[0], from[1]);
  const pl = route(hole);
  const proj = projectOnRoute(pl, from);
  const remainingRoute = Math.max(d, polyLen(pl) - proj.along);
  const opts: Option[] = [];
  const inTrees = lie === Surf.Forest || treesAround(w, from, 5) >= 2;

  for (const c of CLUBS) {
    if (c.id === 'P') continue;
    if (c.id === 'D' && lie !== Surf.Tee) continue;
    if (lie === Surf.Bunker && c.carry > 150) continue;
    if ((lie === Surf.DeepRough || lie === Surf.Forest || lie === Surf.Flowers) && c.carry > 145) continue;
    const full = c.carry * pf * (1 - lieLoss);
    const minC = c.carry <= 106 ? 3 : full * 0.88;
    if (minC > d * 1.15 + 12) continue;
    const kind0 = kindFor(c, lie, d);
    // distances horizontales visées : drapeau / green, ou points du tracé à la portée du club
    const partial = c.carry <= 106;
    const reach = full * (1 + c.roll);
    const aims: P2[] = [];
    if (reach >= d * 0.85 || partial) { aims.push(pin, toward(from, hole.green, Math.min(d, Math.hypot(hole.green[0] - from[0], hole.green[1] - from[1])))); }
    if (reach < d * 1.05) {
      const along = Math.min(polyLen(pl), proj.along + (partial ? Math.min(reach, d * 0.6) : reach));
      const p = pointAlong(pl, along);
      aims.push(p);
      const seg = projectOnRoute(pl, p).seg;
      const sd = norm2([pl[seg + 1][0] - pl[seg][0], pl[seg + 1][1] - pl[seg][1]]);
      for (const off of [-10, 10]) aims.push([p[0] - sd[1] * off, p[1] + sd[0] * off]);
      if (remainingRoute - reach < 60) aims.push(toward(from, pin, Math.min(d, reach)));
    }
    for (const aimP of aims) {
      const ad = Math.hypot(aimP[0] - from[0], aimP[1] - from[1]);
      // la balle doit tomber avant la cible pour rouler jusqu'à elle
      let landX = aimP === pin || ad < reach * 0.98 ? ad / (1 + c.roll * (partial ? 1.2 : 0.8)) : full;
      // dénivelé : une cible en montée demande plus de portée « à plat »
      const lp = toward(from, aimP, Math.min(landX, ad));
      const dh = heightAt(w, lp[0], lp[1]) - h0;
      const swing = landX + dh * 0.9;
      if (swing > full * 1.03 || swing < minC * 0.9) continue;
      landX = Math.max(2, swing);
      opts.push({ club: c, kind: kind0, carry: landX, aim: aimP, roll: c.roll, apex: c.apex * Math.min(1, landX / c.carry + 0.25) });
    }
  }
  // coups spéciaux : approche roulée et sortie de sous-bois
  if (d < 45 && lie !== Surf.Bunker) {
    const c = clubById('8i');
    opts.push({ club: c, kind: 'chip', carry: Math.max(3, d * 0.35), aim: pin, roll: 1.7, apex: 2.5 });
  }
  if (inTrees) {
    const c = clubById('7i');
    const target = nearestFairway(w, hole, from) ?? pointAlong(pl, Math.min(polyLen(pl), proj.along + 70));
    const td = Math.min(110, Math.hypot(target[0] - from[0], target[1] - from[1]));
    opts.push({ club: c, kind: 'punch', carry: Math.max(15, td * 0.6), aim: target, roll: 0.6, apex: 2 });
  }
  const tact = g.attrs.tactics / 100;
  const samples = Math.round(5 + tact * 7);
  let best: Plan | null = null;
  for (const o of opts) {
    const disp = dispersion(g, o.kind, lie, env);
    let s = evaluate(g, env, from, lie, o, disp, samples);
    const blocked = o.kind === 'punch' ? 0 : treeBlocked(w, from, o.aim, o.apex, h0 + 0.1);
    s += blocked * 0.35;
    // une lecture tactique faible produit des erreurs d'appréciation
    s += env.rng.gauss() * (1 - tact) * 0.12;
    if (!best || s < best.score) best = { option: o, score: s };
  }
  if (!best) {
    const c = clubById('SW');
    best = { option: { club: c, kind: 'chip', carry: Math.max(2, d * 0.8), aim: pin, roll: 0.3, apex: 6 }, score: 9 };
  }
  return best;
}

function treesAround(w: World, p: P2, r: number) {
  let n = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (treeAt(w, p[0] + a * r, p[1] + b * r)) n++;
  return n;
}

function nearestFairway(w: World, hole: Hole, from: P2): P2 | null {
  let best: P2 | null = null, bd = Infinity;
  for (let r = 15; r <= 75; r += 15) for (let a = 0; a < 6.28; a += 0.4) {
    const p: P2 = [from[0] + Math.cos(a) * r, from[1] + Math.sin(a) * r];
    const s = surfAt(w, p[0], p[1]);
    if (s !== Surf.Fairway && s !== Surf.Rough) continue;
    const dd = Math.hypot(hole.pin[0] - p[0], hole.pin[1] - p[1]) + r * 0.6;
    if (dd < bd) { bd = dd; best = p; }
  }
  return best;
}

const norm2 = (v: P2): P2 => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
function toward(from: P2, to: P2, d: number): P2 {
  const v = norm2([to[0] - from[0], to[1] - from[1]]);
  return [from[0] + v[0] * d, from[1] + v[1] * d];
}

// ---------------------------------------------------------------- exécution d'un coup
export function executeShot(g: Golfer, env: ShotEnv, ball: Ball, plan: Plan): Shot {
  const { w, rng, wind } = env;
  const o = plan.option;
  const from: P2 = [ball.x, ball.z];
  const disp = dispersion(g, o.kind, ball.lie, env);
  const h0 = heightAt(w, from[0], from[1]) + (ball.lie === Surf.Tee ? 0.05 : 0);
  // compensation du vent : le joueur estime le vent avec une erreur liée à son attribut
  const aimAng = Math.atan2(o.aim[1] - from[1], o.aim[0] - from[0]);
  const flightT = flightTime(o.carry, o.apex);
  const wx = Math.cos(wind.dir) * wind.speed, wz = Math.sin(wind.dir) * wind.speed;
  const windK = 0.35 * (o.apex / 28);
  const estErr = 1 - g.attrs.wind / 140;
  const ew = 1 + rng.gauss() * 0.35 * estErr;
  // décalage latéral et longitudinal estimés
  const fx = Math.cos(aimAng), fz = Math.sin(aimAng);
  const along = (wx * fx + wz * fz) * flightT * windK, cross = (-wx * fz + wz * fx) * flightT * windK;
  let ang = aimAng - Math.atan2(cross * ew * 0.85, Math.max(5, o.carry)) + rng.gauss() * disp.dirSd;
  let carry = (o.carry - along * ew * 0.85) * (1 + rng.gauss() * disp.distSd);
  let apex = o.apex;
  let event: Shot['event'] = 'none';
  if (rng.chance(disp.mishit)) {
    event = 'mishit';
    if (rng.chance(0.55)) { carry *= rng.range(0.25, 0.6); apex *= 0.35; } // coup gratté / topé
    else { ang += (rng.chance(0.5) ? 1 : -1) * rng.range(0.1, 0.22); carry *= rng.range(0.75, 0.95); } // slice / hook
  }
  // bunker de green : la sortie peut rester dans le sable
  if (ball.lie === Surf.Bunker && o.kind === 'bunker' && rng.chance(clamp(0.22 - g.attrs.bunker / 500, 0.02, 0.22))) carry *= 0.25;
  carry = Math.max(1.5, carry);

  // ---- vol de balle : parabole dissymétrique au-dessus du relief, vent réel appliqué
  const path: TP[] = [];
  const T = flightTime(carry, apex);
  const dirx = Math.cos(ang), dirz = Math.sin(ang);
  const steps = Math.max(8, Math.ceil(T * 12));
  let land: P2 = [from[0] + dirx * carry, from[1] + dirz * carry];
  let landT = T;
  let hitTree = false;
  let vx = 0, vz = 0; // vitesse horizontale au moment de l'impact
  for (let i = 0; i <= steps * 1.4; i++) {
    const s = i / steps; // fraction de la portée sur terrain plat
    const t = s * T;
    // traînée : la balle redescend plus vite qu'elle ne monte
    const sh = Math.pow(Math.min(s, 1.3), 0.92);
    const y = h0 + apex * 4 * sh * (1 - sh) * (s > 1 ? 1 : 1);
    const drift = s * s;
    const x = from[0] + dirx * carry * s + wx * T * windK * drift * 0.15;
    const z = from[1] + dirz * carry * s + wz * T * windK * drift * 0.15;
    const ground = heightAt(w, x, z);
    // arbres
    const sp = treeAt(w, x, z);
    if (sp && i > 1) {
      const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
      const th = treeHeight(sp, ci, cj);
      const [tx, tz] = treePos(ci, cj);
      const crownR = th * 0.28;
      const rel = y - ground;
      const inCrown = rel < th && rel > th * 0.32 && Math.hypot(x - tx, z - tz) < crownR;
      const trunk = rel <= th * 0.32 && Math.hypot(x - tx, z - tz) < 0.5;
      if ((inCrown && rng.chance(0.55)) || trunk) {
        path.push({ t, x, y, z });
        hitTree = true; event = 'tree';
        land = [x + rng.range(-4, 4) - dirx * rng.range(0, 6), z + rng.range(-4, 4) - dirz * rng.range(0, 6)];
        landT = t + 0.9;
        path.push({ t: landT, x: land[0], y: heightAt(w, land[0], land[1]), z: land[1] });
        break;
      }
    }
    if (s > 0.5 && y <= ground) {
      land = [x, z]; landT = t;
      path.push({ t, x, y: ground, z });
      vx = dirx * (carry / T); vz = dirz * (carry / T);
      break;
    }
    path.push({ t, x, y, z });
    land = [x, z]; landT = t;
  }

  const res: Shot = { kind: o.kind, club: o.club.id, from, aim: o.aim, intendedCarry: o.carry, path, duration: landT, end: land, lie: ball.lie, holed: false, penalty: 0, event, next: land, carry: Math.hypot(land[0] - from[0], land[1] - from[1]), total: 0, remaining: 0 };

  // ---- après l'impact
  if (outOfBounds(w, land[0], land[1])) return finishOB(env, ball, res);
  if (isWater(w, land[0], land[1])) return finishWater(env, ball, res, from);
  const s0 = surfAt(w, land[0], land[1]);
  // balle perdue dans un sous-bois dense ou un massif
  if ((s0 === Surf.Forest || s0 === Surf.DeepRough || s0 === Surf.Flowers) && rng.chance(s0 === Surf.Forest ? 0.18 : s0 === Surf.DeepRough ? 0.1 : 0.06)) {
    res.event = 'lost'; return finishOB(env, ball, res);
  }
  let rollDist = hitTree ? 1 : carry * o.roll * (SURF[s0]?.roll ?? 0.3) * (1 - env.wet * 0.55) * (o.kind === 'chip' && o.roll > 1 ? 1 : 1);
  if (s0 === Surf.Green) rollDist *= o.kind === 'chip' || o.kind === 'approach' ? 1.4 : 0.8;
  rollDist = Math.max(0, rollDist);
  const fr = SURF[s0]?.friction ?? 4;
  const v0 = Math.sqrt(2 * fr * rollDist);
  const hv = Math.hypot(vx, vz) || 1;
  const rolled = roll(env, land, hitTree ? [rng.range(-1, 1), rng.range(-1, 1)] : [vx / hv, vz / hv], v0, landT, res.path);
  res.end = rolled.end; res.duration = rolled.t; res.next = rolled.end;
  if (rolled.state === 'water') return finishWater(env, ball, res, land);
  if (rolled.state === 'ob') return finishOB(env, ball, res);
  if (rolled.state === 'holed') { res.holed = true; res.event = 'holed'; }
  res.lie = surfAt(w, res.end[0], res.end[1]);
  res.total = Math.hypot(res.end[0] - from[0], res.end[1] - from[1]);
  res.remaining = Math.hypot(env.hole.pin[0] - res.end[0], env.hole.pin[1] - res.end[1]);
  return res;
}

export function flightTime(carry: number, apex: number) { return clamp(1.2 + carry / 48 + apex / 30, 0.8, 7.5); }

function outOfBounds(w: World, x: number, z: number) {
  if (!inWorld(x, z) || !ownedAt(w, x, z)) return true;
  const s = surfAt(w, x, z);
  return s === Surf.Road || s === Surf.Parking || s === Surf.Range;
}
function isWater(w: World, x: number, z: number) { return waterAt(w, x, z) !== NO_WATER || surfAt(w, x, z) === Surf.Water; }

function finishOB(env: ShotEnv, ball: Ball, res: Shot): Shot {
  if (res.event !== 'lost') res.event = 'ob';
  res.lie = ball.lie;
  if (env.proRules) {
    // coup et distance
    res.penalty = 1; res.next = [ball.x, ball.z];
  } else {
    // règle locale E-5 : drop sur le fairway le plus proche du point de sortie, deux coups de pénalité
    res.penalty = 2;
    const f = nearestFairway(env.w, env.hole, res.end) ?? [ball.x, ball.z];
    res.next = f;
    res.lie = surfAt(env.w, f[0], f[1]);
  }
  res.remaining = Math.hypot(env.hole.pin[0] - res.next[0], env.hole.pin[1] - res.next[1]);
  return res;
}

function finishWater(env: ShotEnv, ball: Ball, res: Shot, back: P2): Shot {
  res.event = 'water'; res.penalty = 1;
  // drop en arrière sur la ligne d'entrée, hors de l'eau
  const dx = back[0] - res.end[0], dz = back[1] - res.end[1], L = Math.hypot(dx, dz) || 1;
  let p: P2 = [ball.x, ball.z];
  for (let s = 2; s < L + 40; s += 2) {
    const q: P2 = [res.end[0] + (dx / L) * s, res.end[1] + (dz / L) * s];
    if (!isWater(env.w, q[0], q[1]) && !outOfBounds(env.w, q[0], q[1])) { p = [q[0] + (dx / L) * 2, q[1] + (dz / L) * 2]; break; }
  }
  res.next = p;
  res.lie = surfAt(env.w, p[0], p[1]);
  res.remaining = Math.hypot(env.hole.pin[0] - p[0], env.hole.pin[1] - p[1]);
  return res;
}

/** roulement physique : frottement de la surface + gravité sur la pente, capture par le trou */
function roll(env: ShotEnv, start: P2, dir: P2, v0: number, t0: number, path: TP[], dense = false) {
  const { w, hole } = env;
  let x = start[0], z = start[1];
  let vx = dir[0] * v0, vz = dir[1] * v0;
  let t = t0;
  const dt = 0.05;
  const greenFr = greenFriction(env.stimp);
  let lastPush = t0;
  for (let i = 0; i < 1200; i++) {
    const s = surfAt(w, x, z);
    const fr = s === Surf.Green ? greenFr * (1 + env.wet * 0.25) : (SURF[s]?.friction ?? 4) * (1 + env.wet * 0.3);
    const [gx, gz] = gradAt(w, x, z);
    // accélération due à la pente (balle roulante : 5/7 g sin)
    const ax = -G * (5 / 7) * gx, az = -G * (5 / 7) * gz;
    const v = Math.hypot(vx, vz);
    if (v < 0.04) {
      // arrêt si la pente ne suffit pas à vaincre le frottement statique
      if (Math.hypot(ax, az) < fr * 1.15) break;
    }
    const fx = v > 1e-4 ? (-vx / v) * fr : 0, fz = v > 1e-4 ? (-vz / v) * fr : 0;
    const nvx = vx + (ax + fx) * dt, nvz = vz + (az + fz) * dt;
    // le frottement ne fait pas repartir la balle en arrière
    if (v > 1e-4 && nvx * vx + nvz * vz < 0 && Math.hypot(ax, az) < fr) { vx = 0; vz = 0; break; }
    vx = nvx; vz = nvz;
    const px = x, pz = z;
    x += vx * dt; z += vz * dt; t += dt;
    // capture par le trou (test sur le segment parcouru)
    const hx = hole.pin[0], hz = hole.pin[1];
    const segd = distPointSeg(hx, hz, px, pz, x, z);
    if (segd < HOLE_R + 0.01) {
      const sp = Math.hypot(vx, vz);
      if (sp < 1.35) {
        path.push({ t, x: hx, y: heightAt(w, hx, hz) - 0.05, z: hz });
        return { end: [hx, hz] as P2, t, state: 'holed' as const };
      } else if (sp < 1.8) { vx *= 0.6; vz *= 0.6; } // la balle lèche le trou
    }
    if (isWater(w, x, z)) { path.push({ t, x, y: heightAt(w, x, z), z }); return { end: [x, z] as P2, t, state: 'water' as const }; }
    if (outOfBounds(w, x, z)) { path.push({ t, x, y: heightAt(w, x, z), z }); return { end: [x, z] as P2, t, state: 'ob' as const }; }
    if (dense || t - lastPush >= 0.15) { path.push({ t, x, y: heightAt(w, x, z), z }); lastPush = t; }
  }
  path.push({ t, x, y: heightAt(w, x, z), z });
  return { end: [x, z] as P2, t, state: 'rest' as const };
}

function distPointSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / L2, 0, 1) : 0;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

/** décélération sur le green à partir de la vitesse stimp (1,83 m/s au lâcher) */
export function greenFriction(stimp: number) { const S = stimp * 0.3048; return (1.83 * 1.83) / (2 * S); }

// ---------------------------------------------------------------- putting
export function puttShot(g: Golfer, env: ShotEnv, ball: Ball): Shot {
  const { w, hole, rng } = env;
  const from: P2 = [ball.x, ball.z];
  const pin = hole.pin;
  const d = Math.hypot(pin[0] - from[0], pin[1] - from[1]);
  const fr = greenFriction(env.stimp) * (1 + env.wet * 0.25);
  // lecture parfaite par itérations (le golfeur "voit" la pente), puis erreurs humaines
  let ang = Math.atan2(pin[1] - from[1], pin[0] - from[0]);
  let v = Math.sqrt(2 * fr * (d + 0.35));
  for (let it = 0; it < 8; it++) {
    const { end, near } = simulateRoll(env, from, ang, v);
    const fx = Math.cos(ang), fz = Math.sin(ang);
    // écart latéral au point de passage le plus proche du trou (la balle courbe avec la pente)
    const nx = near[0] - pin[0], nz = near[1] - pin[1];
    const lat = -nx * fz + nz * fx;
    const nd = Math.max(0.5, Math.hypot(near[0] - from[0], near[1] - from[1]));
    ang -= Math.atan2(lat, nd) * 0.95;
    const ex = end[0] - pin[0], ez = end[1] - pin[1];
    const longi = ex * fx + ez * fz;
    const rd = Math.hypot(end[0] - from[0], end[1] - from[1]);
    if (rd > 0.05) v *= Math.sqrt(clamp((rd - (longi - 0.35)) / rd, 0.25, 4));
  }
  const sk = skillFor(g, 'putt') / 100;
  const ff = formFactor(g, env);
  const slopeMag = Math.hypot(...gradAt(w, (from[0] + pin[0]) / 2, (from[1] + pin[1]) / 2));
  const readSd = (0.012 + slopeMag * 0.9) * (1.2 - sk) * ff;           // erreur de lecture (rad)
  const lineSd = ((3.4 - 2.6 * sk) * Math.PI / 180) * ff;               // erreur d'alignement
  const speedSd = (0.17 - 0.135 * sk) * ff * (d > 8 ? 1.15 : 1);         // erreur de dosage
  ang += rng.gauss() * (readSd + lineSd);
  v *= 1 + rng.gauss() * speedSd;
  const path: TP[] = [{ t: 0, x: from[0], y: heightAt(w, from[0], from[1]), z: from[1] }];
  const r = roll(env, from, [Math.cos(ang), Math.sin(ang)], v, 0, path);
  const res: Shot = { kind: 'putt', club: 'P', from, aim: pin, intendedCarry: d, path, duration: r.t, end: r.end, lie: ball.lie, holed: r.state === 'holed', penalty: 0, event: r.state === 'holed' ? 'holed' : 'none', next: r.end, carry: 0, total: Math.hypot(r.end[0] - from[0], r.end[1] - from[1]), remaining: 0 };
  if (r.state === 'water') return finishWater(env, ball, res, from);
  if (r.state === 'ob') return finishOB(env, ball, res);
  if (!res.holed && d < 2.5 && Math.hypot(r.end[0] - pin[0], r.end[1] - pin[1]) < 0.12) res.event = 'lipout';
  res.lie = surfAt(w, res.end[0], res.end[1]);
  res.remaining = Math.hypot(pin[0] - res.end[0], pin[1] - res.end[1]);
  return res;
}

/** roulement sans aléa, pour la lecture du green : point d'arrêt et point de passage le plus proche du trou */
function simulateRoll(env: ShotEnv, from: P2, ang: number, v: number): { end: P2; near: P2 } {
  const tmp: TP[] = [];
  const r = roll({ ...env, hole: { ...env.hole, pin: [-1e6, -1e6] } }, from, [Math.cos(ang), Math.sin(ang)], v, 0, tmp, true);
  const pin = env.hole.pin;
  let near: P2 = r.end, bd = Infinity;
  for (let i = 1; i < tmp.length; i++) {
    const a = tmp[i - 1], b = tmp[i];
    const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
    const t = L2 > 0 ? clamp(((pin[0] - a.x) * dx + (pin[1] - a.z) * dz) / L2, 0, 1) : 0;
    const qx = a.x + dx * t, qz = a.z + dz * t, d = Math.hypot(pin[0] - qx, pin[1] - qz);
    if (d < bd) { bd = d; near = [qx, qz]; }
  }
  return { end: r.end, near };
}

// ---------------------------------------------------------------- coup complet (planifié + exécuté)
export function playStroke(g: Golfer, env: ShotEnv, ball: Ball): Shot {
  const d = Math.hypot(env.hole.pin[0] - ball.x, env.hole.pin[1] - ball.z);
  if (isPuttable(ball.lie, d)) return puttShot(g, env, ball);
  return executeShot(g, env, ball, planShot(g, env, ball));
}

export function applyShot(ball: Ball, s: Shot) {
  ball.strokes += 1 + s.penalty;
  ball.penalties += s.penalty;
  if (s.kind === 'putt') ball.putts++;
  ball.x = s.next[0]; ball.z = s.next[1];
  ball.lie = s.lie;
  ball.holed = s.holed;
  ball.fromTee = false;
}

export function newBall(h: Hole): Ball { return { x: h.tee[0], z: h.tee[1], lie: Surf.Tee, strokes: 0, holed: false, penalties: 0, putts: 0, fromTee: true }; }

/** score maximal ramassé (amateurs) pour garder le rythme : par + 5 */
export const maxStrokes = (par: number, pro: boolean) => (pro ? 15 : par + 5);

export interface HoleCard { strokes: number; putts: number; fir: boolean | null; gir: boolean; penalties: number }

/** joue un trou entier sans rendu (simulation instantanée, analyse, compétitions) */
export function playHole(g: Golfer, env: ShotEnv, record?: Shot[]): HoleCard {
  const ball = newBall(env.hole);
  let fir: boolean | null = null, gir = false;
  const maxS = maxStrokes(env.hole.par, env.proRules);
  while (!ball.holed && ball.strokes < maxS) {
    const s = playStroke(g, env, ball);
    applyShot(ball, s);
    record?.push(s);
    if (ball.strokes === 1 + s.penalty && env.hole.par >= 4 && fir === null) fir = s.lie === Surf.Fairway;
    if ((s.lie === Surf.Green || s.holed) && ball.strokes <= env.hole.par - 2) gir = true;
  }
  if (!ball.holed) ball.strokes = maxS;
  return { strokes: ball.strokes, putts: ball.putts, fir, gir, penalties: ball.penalties };
}

export { N };
