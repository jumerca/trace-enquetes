// Agrandissement du parcours (9 → 18 → 27 → 36 trous) sans recommencer la partie : étude du tracé sur les terres
// voisines (achat des parcelles nécessaires), chiffrage, puis travaux (dessin des trous, chemins, entretien initial).
import { Rng } from '../core/rng';
import type { GameState } from './state';
import { msg, nextId, courseHoles } from './state';
import { Hole, P2, route, polyLen, pointAlong, paintHole, paintPath, holeLength, newCondition, plantParkland } from './course';
import { tryLayout, okGround, dry, Seg, pinFor } from './coursegen';
import { PN, PARCEL, CELL, World } from './world';
import { AXES, findB, door } from './places';
import { parcelPrice } from './editor';
import { spend, fmtEur } from './economy';

export interface ExpansionPlan { holes: Hole[]; parcels: number[]; landCost: number; buildCost: number; total: number; length: number; par: number }

const HOLE_BUILD = 26000;

function holeSegs(h: Hole): Seg[] {
  const pl = route(h), out: Seg[] = [];
  for (let i = 1; i < pl.length; i++) out.push({ a: pl[i - 1], b: pl[i], r: 44 });
  out.push({ a: h.green, b: h.green, r: 42 });
  out.push({ a: h.tee, b: h.tee, r: 26 });
  return out;
}

/** étudie un tracé de 9 trous supplémentaires ; ne modifie pas la partie */
export function planExpansion(s: GameState, seed = s.time.day * 7 + s.holes.length): ExpansionPlan | string {
  const c = s.courses[0];
  if (c.holes.length + 9 > 36) return 'Le domaine compte déjà le maximum de 36 trous';
  const w = s.world;
  const hub: P2 = s.road.hub;
  const saved = w.owned.slice();
  // terres disponibles : le domaine plus une couronne de parcelles achetables
  const reach = 520 + c.holes.length * 22;
  for (let pj = 0; pj < PN; pj++) for (let pi = 0; pi < PN; pi++) {
    const x = (pi + 0.5) * PARCEL * CELL, z = (pj + 0.5) * PARCEL * CELL;
    if (Math.hypot(x - hub[0], z - hub[1] + 20) < reach) w.owned[pj * PN + pi] = 1;
  }
  const fixed: Seg[] = [{ a: hub, b: [hub[0], hub[1] - 30], r: 40 }];
  for (const h of courseHoles(s)) fixed.push(...holeSegs(h));
  const pr = findB(s, 'practice');
  if (pr) { const d = AXES[pr.rot]; fixed.push({ a: [pr.x, pr.z], b: [pr.x + d[0] * 240, pr.z + d[1] * 240], r: 56 }); }
  for (const b of s.buildings) if (b.type !== 'clubhouse' && b.type !== 'putting') fixed.push({ a: [b.x, b.z], b: [b.x, b.z], r: Math.max(b.w, b.d) / 2 + 14 });
  s.road.access.slice(0, -1).forEach((p, i) => fixed.push({ a: p, b: s.road.access[i + 1], r: 36 }));
  const rng = new Rng(s.seed ^ (seed * 2654435761));
  let holes: Hole[] | null = null;
  try {
    // couronne extérieure : les nouveaux trous tournent autour du premier parcours puis reviennent au club-house
    const outer = 330 + c.holes.length * 16;
    const R = [outer, outer + 80, outer - 20, outer + 100, outer + 10, outer + 80, outer - 10, outer - 60, 0];
    for (let attempt = 0; attempt < 40 && !holes; attempt++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(110, outer - 40);
      const start: P2 = [hub[0] + Math.cos(a) * r, hub[1] - 20 + Math.sin(a) * r];
      if (!okGround(w, start, 12) || !dry(w, start, 10)) continue;
      if (fixed.some((f) => segD(start, f) < f.r * 0.8)) continue;
      holes = tryLayout(w, rng, start, hub, fixed, attempt < 20 ? 1 : 0.88, attempt < 14 ? 280 : 420, rng.range(0.92, 1.08), R, attempt % 3 === 2 ? Math.PI * 1.5 : Math.PI * 2 - 1.2);
    }
  } finally { w.owned.set(saved); }
  if (!holes) return 'Aucun tracé satisfaisant n\'a été trouvé autour du domaine (relief, eau ou place insuffisante). Achetez des parcelles puis réessayez.';
  // parcelles à acheter : celles que traversent les nouveaux couloirs de jeu
  const need = new Set<number>();
  for (const h of holes) { const pl = route(h); for (let d = 0; d <= polyLen(pl); d += 8) { const p = pointAlong(pl, d); for (const [dx, dz] of [[0, 0], [26, 0], [-26, 0], [0, 26], [0, -26]]) addParcel(w, need, p[0] + dx, p[1] + dz); } }
  // parcelles enclavées (entourées par le domaine) : achetées aussi, pour un domaine d'un seul tenant
  for (let pass = 0; pass < 3; pass++) for (let pj = 1; pj < PN - 1; pj++) for (let pi = 1; pi < PN - 1; pi++) {
    const k = pj * PN + pi;
    if (w.owned[k] || need.has(k)) continue;
    const own = (q: number) => (w.owned[q] || need.has(q) ? 1 : 0);
    if (own(k - 1) + own(k + 1) + own(k - PN) + own(k + PN) >= 3) need.add(k);
  }
  const parcels = [...need];
  const landCost = parcels.length * parcelPrice(s);
  const buildCost = holes.length * HOLE_BUILD;
  return { holes, parcels, landCost, buildCost, total: landCost + buildCost, length: Math.round(holes.reduce((a, h) => a + holeLength(h), 0)), par: holes.reduce((a, h) => a + h.par, 0) };
}

function addParcel(w: World, set: Set<number>, x: number, z: number) {
  const pi = Math.floor(x / (PARCEL * CELL)), pj = Math.floor(z / (PARCEL * CELL));
  if (pi < 0 || pj < 0 || pi >= PN || pj >= PN) return;
  if (!w.owned[pj * PN + pi]) set.add(pj * PN + pi);
}
function segD(p: P2, s: Seg) {
  const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dz) / L2)) : 0;
  return Math.hypot(p[0] - s.a[0] - dx * t, p[1] - s.a[1] - dz * t);
}

/** lance les travaux d'un tracé étudié */
export function applyExpansion(s: GameState, plan: ExpansionPlan): string | null {
  if (s.mode !== 'sandbox' && s.cash - plan.total < -60000) return `Trésorerie insuffisante : ${fmtEur(plan.total)} nécessaires`;
  if (s.flights.some((f) => f.state === 'play')) { /* les parties en cours continuent sur les trous existants */ }
  const w = s.world;
  for (const k of plan.parcels) w.owned[k] = 1;
  w.rev.owned++;
  const c = s.courses[0];
  const rng = new Rng(s.seed + s.time.day);
  const first = c.holes.length;
  for (const [i, h0] of plan.holes.entries()) {
    const h: Hole = { ...h0, id: nextId(s), number: first + i + 1, cond: newCondition(62) };
    paintHole(w, h, { seed: s.seed + h.id });
    h.pin = pinFor(h, rng);
    s.holes.push(h); c.holes.push(h.id);
  }
  const added = courseHoles(s).slice(first);
  const ch = findB(s, 'clubhouse');
  const hubDoor: P2 = ch ? door(ch) : s.road.hub;
  paintPath(w, hubDoor, added[0].tee);
  for (let i = 0; i < added.length - 1; i++) paintPath(w, added[i].green, added[i + 1].tee);
  paintPath(w, added[added.length - 1].green, hubDoor);
  plantParkland(w, added, s.seed + s.time.day);
  if (s.mode !== 'sandbox') { spend(s, 'land', plan.landCost); spend(s, 'construction', plan.buildCost); }
  s.rating = undefined;
  msg(s, 'good', `Le parcours passe à ${c.holes.length} trous (${plan.length} m de plus, par ${plan.par}). Pensez à renforcer l'équipe de greenkeepers.`);
  return null;
}
