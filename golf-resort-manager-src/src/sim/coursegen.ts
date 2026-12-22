// Implantation automatique du domaine de départ : club-house, parking, practice et parcours de 9 trous.
import { Rng } from '../core/rng';
import { Surf } from './surfaces';
import { World, ownedAt, waterAt, heightAt, NO_WATER, inWorld, sculpt, paintCircle, submerged, reopenWater, rebuildOcc } from './world';
import { siteOf, paveHub, linkHub, plaza } from './garden';
import { slope, RoadInfo } from './terrain';
import { plantParkland, layPaths } from './course';
import { Hole, P2, paintHole, polyLen, pointAlong, newCondition, dist, clearTrees, paintBlob, autoPar } from './course';

export interface Seg { a: P2; b: P2; r: number }

export interface Layout {
  holes: Hole[];
  clubhouse: { x: number; z: number; rot: number };
  parking: { x: number; z: number; rot: number };
  practice: { x: number; z: number; rot: number; dir: P2 };
  putting: P2;
  barn: { x: number; z: number; rot: number };
}

export const DEBUG: { max: number; segs: Seg[]; targets: P2[]; fixed: Seg[] } = { max: 0, segs: [], targets: [], fixed: [] };
const PARS = [4, 3, 4, 5, 4, 4, 3, 5, 4];
const LEN: Record<number, [number, number]> = { 3: [135, 185], 4: [300, 375], 5: [445, 500] };

function segDist(p: P2, s: Seg) {
  const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dz) / L2)) : 0;
  const ex = p[0] - s.a[0] - dx * t, ez = p[1] - s.a[1] - dz * t;
  return Math.sqrt(ex * ex + ez * ez); // Math.hypot est plusieurs fois plus lent, et cette fonction est appelée des millions de fois
}

export function okGround(w: World, p: P2, margin: number) {
  if (!inWorld(p[0], p[1])) return false;
  if (!ownedAt(w, p[0], p[1])) return false;
  for (const [a, b] of [[margin, 0], [-margin, 0], [0, margin], [0, -margin]]) if (!ownedAt(w, p[0] + a, p[1] + b)) return false;
  return true;
}

const RING: P2[] = []; for (let a = 0; a < 6.28; a += 0.8) RING.push([Math.cos(a), Math.sin(a)]);
export function dry(w: World, p: P2, r: number) {
  if (waterAt(w, p[0], p[1]) !== NO_WATER) return false;
  for (const [c, s] of RING) if (waterAt(w, p[0] + c * r * 0.5, p[1] + s * r * 0.5) !== NO_WATER || waterAt(w, p[0] + c * r, p[1] + s * r) !== NO_WATER) return false;
  return true;
}

/** évalue un trou candidat : -Infinity si invalide */
const R = (k: string) => { if (true) { k = (CURLAST ? "L" : "") + k; const g = (globalThis as any).REASONS; if (g) g[k] = (g[k] ?? 0) + 1; } return -Infinity; };
let CURLAST = false;
function scoreHole(w: World, pl: P2[], par: number, segs: Seg[], prev: Seg[], hub: P2, target: P2 | null, last: boolean, backMax = 155): number {
  CURLAST = last;
  const len = polyLen(pl);
  const green = pl[pl.length - 1];
  if (!dry(w, pl[0], 10) || !dry(w, green, 22)) return R('r1');
  if (!okGround(w, green, 28) || !okGround(w, pl[0], 12)) return R('r2');
  if (slope(w, green[0], green[1]) > 0.1) return R('r3');
  let wet = 0, sl = 0, n = 0;
  for (let d = 0; d <= len; d += 10) {
    const p = pointAlong(pl, d);
    if (!okGround(w, p, 24)) return R('r4');
    for (const s of segs) if (segDist(p, s) < s.r) return R('r5');
    if (d >= 55) for (const s of prev) if (segDist(p, s) < s.r) return R('r6');
    if (waterAt(w, p[0], p[1]) !== NO_WATER) {
      wet++;
      // zone d'impact du drive sèche pour les par 4 / 5
      if (par >= 4 && d > 170 && d < 270) return R('r7');
    }
    sl += slope(w, p[0], p[1]); n++;
  }
  if (wet / n > 0.3) return R('r8');
  const dh = Math.abs(heightAt(w, green[0], green[1]) - heightAt(w, pl[0][0], pl[0][1]));
  if (dh > 28) return R('r9');
  const back = dist(green, hub);
  if (last && back > backMax) return R('r10');
  let score = -sl / n * 40 - dh * 0.15 + (wet > 0 && wet / n < 0.18 ? 2 : 0);
  if (target) { const dt = dist(green, target); if (dt > 260) return R('r11'); score -= dt * 0.09; }
  return score;
}

export function tryLayout(w: World, rng: Rng, start: P2, hub: P2, fixed: Seg[], scale: number, backMax: number, radMul = 1, radii?: number[], sweep = Math.PI * 2 - 1.6): Hole[] | null {
  // tracé en boucle autour du club-house : les greens visent des points cibles répartis sur un anneau
  // la route d'accès et le practice occupent le secteur sud : la boucle part d'un côté et revient de l'autre
  const sign = start[0] >= hub[0] ? 1 : -1;
  const a0 = Math.PI / 2 - sign * 0.75;
  // aller-retour radial : les trous partent vers l'extérieur puis reviennent, en tournant autour du club-house
  const RAD = radii ?? [330, 300, 130, 350, 140, 330, 300, 120, 60];
  const k0 = rng.range(0.9, 1.1);
  const targets: P2[] = PARS.map((_, k) => {
    const f = (k + 1) / PARS.length;
    const a = a0 - sign * f * sweep;
    const r = k === PARS.length - 1 ? RAD[k] : RAD[k] * k0 * radMul;
    return [hub[0] + Math.cos(a) * r, hub[1] - 20 + Math.sin(a) * r];
  });
  type Cand = { pl: P2[]; s: number };
  let budget = 260;
  const candidates = (hi: number, pos: P2, segs: Seg[], prev: Seg[]): Cand[] => {
    const par = PARS[hi], last = hi === PARS.length - 1;
    const out: Cand[] = [];
    for (let t = 0; t < (last ? 160 : 70); t++) {
      if (last) {
        // dernier trou : retour vers le club-house, longueur libre (par déduit)
        const a = rng.range(0, Math.PI * 2), r = rng.range(50, backMax);
        const g: P2 = [hub[0] + Math.cos(a) * r, hub[1] - 20 + Math.sin(a) * r];
        const D = dist(pos, g);
        if (D < 140 || D > 500) continue;
        let pl: P2[] = [pos, g];
        if (D > 300 && rng.chance(0.5)) {
          const m: P2 = [(pos[0] + g[0]) / 2, (pos[1] + g[1]) / 2], n: P2 = [-(g[1] - pos[1]) / D, (g[0] - pos[0]) / D], o = rng.range(-50, 50);
          pl = [pos, [m[0] + n[0] * o, m[1] + n[1] * o], g];
        }
        const sc = scoreHole(w, pl, autoPar(polyLen(pl)), segs.map((q) => ({ ...q, r: q.r * 0.78 })), prev, hub, null, true, backMax);
        if (sc > -Infinity) out.push({ pl, s: sc });
        continue;
      }
      const L = rng.range(LEN[par][0], LEN[par][1]) * scale;
      const a = rng.range(0, Math.PI * 2);
      const dir: P2 = [Math.cos(a), Math.sin(a)];
      let pl: P2[];
      if (par >= 4 && rng.chance(0.55)) {
        const d1 = Math.min(L * 0.62, rng.range(215, 255));
        const turn = (rng.chance(0.5) ? 1 : -1) * rng.range(0.25, 0.55);
        const wp: P2 = [pos[0] + dir[0] * d1, pos[1] + dir[1] * d1];
        const b = a + turn;
        pl = [pos, wp, [wp[0] + Math.cos(b) * (L - d1), wp[1] + Math.sin(b) * (L - d1)]];
      } else pl = [pos, [pos[0] + dir[0] * L, pos[1] + dir[1] * L]];
      const sc = scoreHole(w, pl, par, segs, prev, hub, targets[hi], false);
      if (sc > -Infinity) out.push({ pl, s: sc });
    }
    return out.sort((x, y) => y.s - x.s);
  };
  const nextTees = (green: P2, segs: Seg[], prev: Seg[]): P2[] => {
    const res: P2[] = [];
    for (let t = 0; t < 40 && res.length < 2; t++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(28, 48);
      const p: P2 = [green[0] + Math.cos(a) * r, green[1] + Math.sin(a) * r];
      if (!okGround(w, p, 14) || !dry(w, p, 10)) continue;
      let clash = false;
      for (const s of segs) if (segDist(p, s) < s.r * 0.7) clash = true;
      for (const s of prev.slice(0, -1)) if (segDist(p, s) < 30) clash = true;
      if (!clash) res.push(p);
    }
    return res;
  };
  const rec = (hi: number, pos: P2, segs: Seg[], prev: Seg[], acc: P2[][]): P2[][] | null => {
    if (hi === PARS.length) return acc;
    if (budget-- <= 0) return null;
    const cands = candidates(hi, pos, segs, prev).slice(0, 3);
    if (!cands.length && hi >= DEBUG.max) { DEBUG.max = hi; DEBUG.segs = [...segs, ...prev]; DEBUG.targets = targets; DEBUG.fixed = fixed; }
    for (const c of cands) {
      const green = c.pl[c.pl.length - 1];
      const nsegs = [...segs, ...prev];
      const nprev: Seg[] = [];
      for (let i = 1; i < c.pl.length; i++) nprev.push({ a: c.pl[i - 1], b: c.pl[i], r: 42 });
      nprev.push({ a: green, b: green, r: 40 });
      if (hi === PARS.length - 1) return [...acc, c.pl];
      for (const tee of nextTees(green, nsegs, nprev)) {
        const r = rec(hi + 1, tee, nsegs, nprev, [...acc, c.pl]);
        if (r) return r;
        if (budget <= 0) return null;
      }
    }
    return null;
  };
  const routes = rec(0, start, [...fixed], [], []);
  if (!routes) return null;
  return routes.map((pl, hi) => {
    const len = polyLen(pl), green = pl[pl.length - 1], par = hi === PARS.length - 1 ? autoPar(len) : PARS[hi];
    return {
      id: hi + 1, number: hi + 1, par, tee: pl[0], way: pl.slice(1, -1), green,
      greenR: par === 3 ? rng.range(11, 13) : rng.range(12, 15), pin: green, stimp: 8.5, cond: newCondition(74),
    };
  });
}

export function layoutDomain(w: World, road: RoadInfo, seed: number): Layout {
  const rng = new Rng(seed ^ 0x5bd1e995);
  const hub: P2 = road.hub;
  // aplanit la plateforme du club-house et du parking
  const hh = heightAt(w, hub[0], hub[1]), wet = submerged(w);
  sculpt(w, hub[0], hub[1] - 6, 46, 'flatten', 1, hh);
  sculpt(w, hub[0], hub[1] - 6, 62, 'smooth', 0.8);
  clearTrees(w, hub[0], hub[1] - 10, 60);
  for (let i = 0; i < 4; i++) paintCircle(w, hub[0], hub[1] - 10, 55, Surf.Meadow, { only: [Surf.Rock, Surf.Forest, Surf.Sand] });
  const clubhouse = { x: hub[0], z: hub[1] - 22, rot: 0 };
  const parking = { x: hub[0], z: hub[1] + 14, rot: 0 };
  const putting: P2 = [hub[0] + 38, hub[1] - 30];

  // practice : couloir de 230 m depuis le club-house dans une direction libre
  let practice = { x: hub[0] - 50, z: hub[1] - 10, rot: 0, dir: [0, -1] as P2 };
  let bestP = -Infinity;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const dir: P2 = [Math.cos(a), Math.sin(a)];
    if (dir[1] < 0.6) continue;
    const side: P2 = [-dir[1], dir[0]];
    for (const off of [-55, 55]) {
      const base: P2 = [hub[0] + side[0] * off + dir[0] * 10, hub[1] - 10 + side[1] * off + dir[1] * 10];
      let ok = true, sc = 0;
      for (let d = 0; d <= 240 && ok; d += 12) for (const lat of [-26, 0, 26]) {
        const p: P2 = [base[0] + dir[0] * d + side[0] * lat, base[1] + dir[1] * d + side[1] * lat];
        if (!okGround(w, p, 4) || waterAt(w, p[0], p[1]) !== NO_WATER) { ok = false; break; }
        sc -= slope(w, p[0], p[1]);
        if (dist(p, [road.access[0][0], road.access[0][1]]) < 30) ok = false;
      }
      // éviter la route d'accès
      for (const q of road.access) if (Math.hypot(q[0] - base[0] - dir[0] * 120, q[1] - base[1] - dir[1] * 120) < 140) sc -= 3;
      if (ok && sc > bestP) { bestP = sc; practice = { x: base[0], z: base[1], rot: Math.round(((Math.atan2(dir[0], dir[1]) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 2)) % 4, dir }; }
    }
  }
  // l'aire de practice est alignée sur l'un des quatre axes du bâtiment
  const axes: P2[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  practice.dir = axes[practice.rot];
  // putting green : premier emplacement au sec, à l'écart du bâtiment du practice et de son aire
  // (à 38 m, le club-house garde la place de s'agrandir jusqu'à son dernier niveau)
  const spots: P2[] = [[38, -30], [-38, -30], [38, -50], [-38, -50], [34, -50], [-34, -50], [12, -56], [-12, -56]];
  // puis, si rien ne convient, tout autour du club-house, sans toucher ni le bâtiment, ni le parking, ni la route d'accès
  for (let r = 36; r <= 66; r += 6) for (let a = 0; a < 6.28; a += 0.26) {
    const dx = Math.cos(a) * r, dz = Math.sin(a) * r - 8;
    if ((Math.abs(dx) < 37 && Math.abs(dz + 22) < 28) || (Math.abs(dx) < 42 && Math.abs(dz - 14) < 28)) continue;
    if (road.access.some((q) => Math.hypot(q[0] - hub[0] - dx, q[1] - hub[1] - dz) < 22)) continue;
    spots.push([dx, dz]);
  }
  for (const [dx, dz] of spots) {
    const p: P2 = [hub[0] + dx, hub[1] + dz], ax = practice.dir, u = Math.max(0, (p[0] - practice.x) * ax[0] + (p[1] - practice.z) * ax[1]);
    if (!dry(w, p, 16) || !okGround(w, p, 14) || Math.hypot(p[0] - practice.x, p[1] - practice.z) < 33 || Math.hypot(p[0] - practice.x - ax[0] * u, p[1] - practice.z - ax[1] * u) < 40) continue;
    putting[0] = p[0]; putting[1] = p[1]; break;
  }
  const pdir = practice.dir, pside: P2 = [-pdir[1], pdir[0]];
  for (let d = 4; d <= 235; d += 3) {
    const cx = practice.x + pdir[0] * d, cz = practice.z + pdir[1] * d;
    sculpt(w, cx, cz, 30, 'smooth', 0.35);
    clearTrees(w, cx, cz, 32);
    paintCircle(w, cx, cz, 27, Surf.Range, { keep: [Surf.Road, Surf.Water] });
  }
  const fixed: Seg[] = [
    { a: hub, b: [hub[0], hub[1] - 30], r: 62 },
    { a: [practice.x, practice.z], b: [practice.x + pdir[0] * 240, practice.z + pdir[1] * 240], r: 58 },
    ...road.access.slice(0, -1).map((p, i) => ({ a: p, b: road.access[i + 1], r: 40 })),
  ];
  void pside;

  let holes: Hole[] | null = null;
  for (let scale = 1; scale >= 0.7 && !holes; scale -= 0.06) {
    for (let attempt = 0; attempt < 16 && !holes; attempt++) {
      const backMax = attempt < 8 ? 150 : 280;
      const side = attempt % 2 ? 1 : -1;
      const a = Math.PI / 2 + side * rng.range(0.9, 1.6);
      const start: P2 = [hub[0] + Math.cos(a) * 85, hub[1] - 20 + Math.sin(a) * 85];
      if (!okGround(w, start, 12) || !dry(w, start, 10)) continue;
      holes = tryLayout(w, rng, start, hub, fixed.map((s) => (s === fixed[0] ? { ...s, r: 42 } : s)), scale, backMax);
    }
  }
  if (!holes) throw new Error('Impossible d\'implanter le parcours');

  for (const h of holes) paintHole(w, h, { seed });
  plantParkland(w, holes, seed);
  for (const h of holes) h.pin = pinFor(h, rng);
  // putting green d'entraînement, posé avant les allées pour qu'elles le contournent
  sculpt(w, putting[0], putting[1], 16, 'flatten', 0.8, heightAt(w, putting[0], putting[1]));
  paintBlob(w, putting[0], putting[1], 11, Surf.Green, 99, [Surf.Path, Surf.Road]);
  // chemins : club-house → départ 1, green → départ suivant, green 9 → club-house
  const ch = siteOf('clubhouse', clubhouse.x, clubhouse.z), pk = siteOf('parking', parking.x, parking.z), pr = siteOf('practice', practice.x, practice.z, practice.rot), pu = siteOf('putting', putting[0], putting[1]);
  const terrace = { x: ch.x, z: ch.z - ch.d / 2 - 4.4, w: ch.w, d: 9, rot: 0 };
  // les bâtiments ne sont pas encore posés : leurs emprises sont réservées le temps de tracer les allées
  rebuildOcc(w, [ch, pk, pr, pu, terrace].map((b, id) => ({ x: b.x, z: b.z, w: b.w, d: b.d, rot: b.rot, id })));
  paveHub(w, ch);
  linkHub(w, ch, [pu, pr]);
  layPaths(w, holes, plaza(ch), plaza(ch));

  // hangar d'entretien : en lisière, à 110-180 m du club-house
  let barn = { x: hub[0] + 90, z: hub[1] - 10, rot: 0 };
  let bb = -Infinity;
  for (let k = 0; k < 60; k++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(80, 150);
    const p: P2 = [hub[0] + Math.cos(a) * r, hub[1] + Math.sin(a) * r];
    if (!okGround(w, p, 14) || !dry(w, p, 16)) continue;
    let s = -slope(w, p[0], p[1]) * 20;
    for (const h of holes) { s -= Math.max(0, 60 - minDistToHole(h, p)); }
    if (Math.hypot(p[0] - practice.x - pdir[0] * 120, p[1] - practice.z - pdir[1] * 120) < 140) s -= 100;
    if (s > bb) { bb = s; barn = { x: p[0], z: p[1], rot: rng.int(0, 3) }; }
  }
  sculpt(w, barn.x, barn.z, 18, 'flatten', 1, heightAt(w, barn.x, barn.z));
  clearTrees(w, barn.x, barn.z, 16);
  linkHub(w, ch, [siteOf('barn', barn.x, barn.z, barn.rot)]);
  reopenWater(w, wet);
  return { holes, clubhouse, parking, practice, putting, barn };
}

export function minDistToHole(h: Hole, p: P2) {
  const pl = [h.tee, ...h.way, h.green];
  let m = Infinity;
  for (let i = 1; i < pl.length; i++) m = Math.min(m, segDist(p, { a: pl[i - 1], b: pl[i], r: 0 }));
  return m;
}

/** position de drapeau du jour : décalée dans le green, jamais au bord */
export function pinFor(h: Hole, rng: Rng): P2 {
  const a = rng.range(0, Math.PI * 2), r = rng.range(0, h.greenR * 0.55);
  return [h.green[0] + Math.cos(a) * r, h.green[1] + Math.sin(a) * r];
}
