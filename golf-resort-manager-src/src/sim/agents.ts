// Personnages autonomes : arrivée en voiture, stationnement, accueil, practice, putting, départ du trou n°1,
// bar, boutique, restaurant, retour au parking ; satisfaction et avis à la sortie.
import { plazaSpots } from './garden';
import { Rng, clamp } from '../core/rng';
import type { P2 } from './course';
import { courseHoles, golferById, nextId, msg } from './state';
import type { Agent, GameState, Vehicle, Flight } from './state';
import { findPath, vehicleCost } from './nav';
import { door, parkingSpots, practiceBays, terraceSeats, puttingSpots, findB, porch, AXES } from './places';
import { earn, avgCondition, refPrice, expectedVisitors } from './economy';
import { isWeekend } from './calendar';
import { Golfer, generateGolfer, Segment, fullName, SEGMENTS } from './golfer';
import { currentConditions } from './weather';

export const WALK = 1.35;
export const CAR = 11;

export function rng(s: GameState) {
  const r = new Rng(s.rngState);
  return { r, done: () => { s.rngState = r.s; } };
}

// ---------------------------------------------------------------- déplacements
export function moveAlong(e: { x: number; z: number; yaw: number; path: P2[] | null; pathI: number; speed: number }, dt: number): boolean {
  if (!e.path || e.pathI >= e.path.length) return true;
  let left = e.speed * dt;
  while (left > 0 && e.pathI < e.path.length) {
    const [tx, tz] = e.path[e.pathI];
    const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
    if (d > 1e-3) e.yaw = Math.atan2(dx, dz);
    if (d <= left) { e.x = tx; e.z = tz; e.pathI++; left -= d; }
    else { e.x += (dx / d) * left; e.z += (dz / d) * left; left = 0; }
  }
  return e.pathI >= e.path.length;
}

export function walkTo(s: GameState, a: Agent, to: P2, after: string) {
  const p = findPath(s.world, [a.x, a.z], to) ?? [to];
  a.path = p; a.pathI = 0; a.speed = WALK * (0.9 + ((a.id * 37) % 20) / 100); a.state = 'walk'; a.after = after; a.anim = 'walk';
}

// ---------------------------------------------------------------- arrivées
const SEG_BY_REP = (rep: number): [Segment, number][] => [
  ['occasional', 4], ['beginner', 2], ['family', 1.2], ['retiree', 1.6], ['tourist', 0.6 + rep / 300], ['business', 0.2 + rep / 400],
  ['international', Math.max(0, (rep - 250) / 200)], ['premium', Math.max(0, (rep - 400) / 160)], ['pro', Math.max(0, (rep - 500) / 400)],
];

/** prépare la journée : qui vient, quand, en quels groupes */
export function planDay(s: GameState) {
  const { r, done } = rng(s);
  const w = s.weather.find((x) => x.day === s.time.day)!;
  s.today.schedule = [];
  const tourn = s.tournaments.find((t) => t.day === s.time.day && t.state === 'scheduled');
  if (tourn) { done(); return; } // le jour de compétition, le parcours est réservé
  const players: Golfer[] = [];
  // membres
  const wF = w.kind === 'rain' ? 0.35 : w.kind === 'storm' ? 0.25 : w.kind === 'snow' ? 0 : w.kind === 'frost' ? 0.6 : w.kind === 'heat' ? 0.7 : 1;
  for (const g of s.golfers) if (g.member && r.chance((g.habits.perWeek / 7) * wF * (0.6 + g.satisfaction / 160) * (isWeekend(s.time.day) ? 1.3 : 0.9))) players.push(g);
  // visiteurs : habitués de retour ou nouveaux clients
  const expected = expectedNonMembers(s);
  let n = Math.max(0, Math.round(expected + r.gauss() * Math.sqrt(expected)));
  const pool = s.golfers.filter((g) => !g.member && (g.lastVisit === undefined || s.time.day - g.lastVisit > 3));
  while (n-- > 0) {
    let g: Golfer | undefined;
    if (pool.length && r.chance(0.55)) {
      const i = r.int(0, pool.length - 1);
      const c = pool[i];
      // un client déçu revient rarement
      if (r.chance(clamp((c.satisfaction - 35) / 50, 0.05, 1))) { g = c; pool.splice(i, 1); }
    }
    if (!g) {
      g = generateGolfer(r, nextId(s), r.weighted(SEG_BY_REP(s.reputation), (x) => x[1])[0]);
      s.golfers.push(g);
    }
    players.push(g);
  }
  // limite de la base de clients occasionnels
  if (s.golfers.length > 900) {
    const old = s.golfers.filter((g) => !g.member && (g.lastVisit ?? -999) < s.time.day - 200).slice(0, s.golfers.length - 900);
    s.golfers = s.golfers.filter((g) => !old.includes(g));
  }
  // regroupement en parties (1 à 4) et heures d'arrivée
  const shuffled = players.sort(() => r.next() - 0.5);
  const capacity = Math.floor(teeSlots(s) * 3.1);
  if (shuffled.length > capacity) { s.today.turnedAway += shuffled.length - capacity; shuffled.length = capacity; }
  const first = 7.4, last = Math.max(9, lastArrival(s));
  while (shuffled.length) {
    const size = Math.min(shuffled.length, r.weighted([1, 2, 3, 4], (k) => [0.16, 0.38, 0.16, 0.3][k - 1]));
    const group = shuffled.splice(0, size).map((g) => g.id);
    const early = s.golfers.find((g) => g.id === group[0])?.segment === 'retiree' || s.golfers.find((g) => g.id === group[0])?.member;
    const u = early ? Math.pow(r.next(), 1.6) : r.next() * 0.85 + r.next() * 0.15;
    const t = (first + (last - first) * u) * 3600;
    s.today.schedule.push({ t, group });
  }
  s.today.schedule.sort((a, b) => a.t - b.t);
  done();
}

function teeSlots(s: GameState) {
  const lt = lastArrival(s) + 1;
  return Math.floor(((lt - 8) * 60) / 8);
}
const lastArrival = (s: GameState) => { const set = sunsetH(s); return set - 3.2; };
function sunsetH(s: GameState) { const f = ((s.time.day + 59) % 365) / 365; return 13.6 + (12 + 3.9 * Math.sin((f - 0.22) * Math.PI * 2)) / 2; }

export function expectedNonMembers(s: GameState) {
  const w = s.weather.find((x) => x.day === s.time.day);
  return w ? expectedVisitors(s, w) : 0;
}

// ---------------------------------------------------------------- véhicules (voitures des clients)
export function carRoute(s: GameState, spot: P2, inbound: boolean, fromWest: boolean): P2[] {
  const { main, access } = s.road;
  const j = access[0];
  let ji = 0, bd = Infinity;
  main.forEach((p, i) => { const d = Math.hypot(p[0] - j[0], p[1] - j[1]); if (d < bd) { bd = d; ji = i; } });
  const side = fromWest ? main.slice(0, ji + 1) : main.slice(ji).reverse();
  const end = access[access.length - 1];
  const aisle: P2 = [spot[0], end[1] - 6 > spot[1] ? spot[1] + 0 : spot[1]];
  const route: P2[] = [...side, ...access, [ (end[0] + spot[0]) / 2, end[1] - 4 ], aisle, spot];
  return inbound ? route : [...route].reverse();
}

function freeSpot(s: GameState): { p: P2; yaw: number; idx: number } | null {
  const pk = findB(s, 'parking'); if (!pk) return null;
  const spots = parkingSpots(pk);
  const used = new Set(s.vehicles.filter((v) => v.kind === 'car' && v.spot !== undefined && v.state !== 'gone').map((v) => v.spot));
  const order = spots.map((_, i) => i);
  for (const i of order) if (!used.has(i)) return { ...spots[i], idx: i };
  return null;
}

const CAR_COLORS = ['#F4F4F0', '#F05A4F', '#3D8EE0', '#F7C531', '#35B8A8', '#FF8A3D', '#7BC043', '#9B6FD6', '#3A4660', '#E86FA0'];

export function spawnGroup(s: GameState, group: number[]) {
  const { r, done } = rng(s);
  const spot = freeSpot(s);
  const golfers = group.map((id) => golferById(s, id)).filter(Boolean) as Golfer[];
  if (!spot || !golfers.length) { s.today.turnedAway += group.length; done(); return; }
  const gid = nextId(s);
  const fromWest = r.chance(0.5);
  const route = carRoute(s, spot.p, true, fromWest);
  const v: Vehicle = { id: nextId(s), kind: 'car', x: route[0][0], z: route[0][1], yaw: 0, color: r.pick(CAR_COLORS), path: route, pathI: 1, speed: CAR, state: 'driving', spot: spot.idx, group: gid };
  s.vehicles.push(v);
  for (const g of golfers) {
    const seg = SEGMENTS[g.segment];
    const pr = findB(s, 'practice'), pt = findB(s, 'putting');
    const a: Agent = {
      id: nextId(s), kind: 'golfer', ref: g.id, x: v.x, z: v.z, yaw: 0, state: 'car', timer: 0, path: null, pathI: 0, speed: WALK,
      anim: 'hidden', animT: 0, vehicle: v.id, group: gid, spent: 0, wait: 0, arrived: s.time.sec,
      plan: {
        practice: !!pr && r.chance(g.habits.practice), putting: !!pt && r.chance(0.5), bar: r.chance(g.habits.bar * (s.prices.bar > 1.3 ? 0.6 : 1)),
        shop: !!findB(s, 'proshop') && r.chance(g.habits.shop), rental: r.chance(seg.rental), restaurant: !!findB(s, 'brasserie') && r.chance(0.35),
        cart: !!findB(s, 'cartbarn') && r.chance(g.age > 62 ? 0.6 : g.segment === 'business' || g.segment === 'premium' || g.segment === 'international' ? 0.5 : 0.3),
      },
    };
    s.agents.push(a);
    g.lastVisit = s.time.day; g.history.visits++;
  }
  // un groupe partage les mêmes envies d'échauffement
  const members = s.agents.filter((a) => a.group === gid);
  const lead = members[0].plan!;
  const nh = courseHoles(s).length;
  lead.holes = nh >= 18 && r.chance(golfers[0].member ? 0.5 : 0.62) ? 18 : 9;
  for (const m of members) { m.plan!.practice = lead.practice; m.plan!.putting = lead.putting; m.plan!.holes = lead.holes; m.plan!.cart = m.plan!.cart || lead.cart; }
  s.today.visitors += golfers.length;
  s.today.members += golfers.filter((g) => g.member).length;
  done();
}

export function updateVehicles(s: GameState, dt: number) {
  for (const v of s.vehicles) {
    if (v.kind === 'cart' && v.state === 'driving' && v.flight === undefined) { if (moveAlong(v, dt)) v.state = 'gone'; continue; }
    if (v.state !== 'driving' || v.kind !== 'car') continue;
    // ralentit dans le parking
    const end = v.path ? v.path[v.path.length - 1] : null;
    const near = end ? Math.hypot(end[0] - v.x, end[1] - v.z) : 0;
    v.speed = near < 30 ? 3.5 : CAR;
    // file de circulation : une voiture s'arrête derrière celle qui la précède
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    let blocked = false;
    for (const o of s.vehicles) {
      if (o === v || o.kind !== 'car' || o.state === 'gone') continue;
      const dx = o.x - v.x, dz = o.z - v.z, ahead = dx * fx + dz * fz, lat = Math.abs(-dx * fz + dz * fx);
      if (ahead > 0.5 && ahead < 8 && lat < 2.2 && o.state === 'driving' && Math.cos(o.yaw - v.yaw) > 0.3 && near > 6) { blocked = true; break; }
    }
    if (blocked) continue;
    if (moveAlong(v, dt)) {
      if (v.spot !== undefined && s.agents.some((a) => a.vehicle === v.id && a.state === 'car')) {
        v.state = 'parked';
        const pk = findB(s, 'parking');
        if (pk) v.yaw = parkingSpots(pk)[v.spot]?.yaw ?? v.yaw;
        for (const a of s.agents) if (a.vehicle === v.id) { a.x = v.x + 1.6 * Math.cos(v.yaw); a.z = v.z - 1.6 * Math.sin(v.yaw); a.state = 'arrived'; a.vehicle = undefined; a.anim = 'idle'; a.timer = 2 + (a.id % 4); }
      } else { v.state = 'gone'; }
    }
  }
  s.vehicles = s.vehicles.filter((v) => v.state !== 'gone');
}

// ---------------------------------------------------------------- automate des golfeurs
export function updateGolferAgent(s: GameState, a: Agent, dt: number) {
  const g = golferById(s, a.ref);
  if (!g) { a.state = 'gone'; return; }
  const ch = findB(s, 'clubhouse');
  switch (a.state) {
    case 'car': return;
    case 'arrived':
      a.timer -= dt;
      if (a.timer <= 0 && ch) walkTo(s, a, door(ch), 'reception');
      return;
    case 'walk':
      if (moveAlong(a, dt)) { a.state = a.after ?? 'idle'; a.anim = 'idle'; a.timer = 0; onArrive(s, a, g); }
      return;
    case 'reception': {
      a.timer -= dt;
      if (a.timer <= 0) afterReception(s, a, g);
      return;
    }
    case 'practice': {
      a.timer -= dt;
      // un coup toutes les ~25 s
      const k = Math.floor((a.timer % 25 + 25) % 25);
      if (k === 0 && a.anim !== 'iron' && a.anim !== 'drive') { a.anim = (a.id + Math.floor(a.timer)) % 3 === 0 ? 'drive' : 'iron'; a.animT = s.time.day * 86400 + s.time.sec; }
      else if (k > 3 && a.anim !== 'address') a.anim = 'address';
      if (a.timer <= 0) { a.bay = undefined; nextWarmup(s, a, 'practice'); }
      return;
    }
    case 'putting': {
      a.timer -= dt;
      const k = Math.floor((a.timer % 18 + 18) % 18);
      if (k === 0 && a.anim !== 'putt') { a.anim = 'putt'; a.animT = s.time.day * 86400 + s.time.sec; } else if (k > 2) a.anim = 'address';
      if (a.timer <= 0) nextWarmup(s, a, 'putting');
      return;
    }
    case 'tee_wait': case 'play': return; // pilotés par la partie
    case 'bar': case 'restaurant': {
      a.timer -= dt;
      if (a.timer <= 0) { a.seat = undefined; afterRound(s, a, g, a.state); }
      return;
    }
    case 'shop': a.timer -= dt; if (a.timer <= 0) afterRound(s, a, g, 'shop'); return;
    case 'plaza': a.timer -= dt; if (a.timer <= 0) { a.seat = undefined; afterRound(s, a, g, 'plaza'); } return;
    case 'wait_car': {
      const mates = s.agents.filter((m) => m.group === a.group && m.id !== a.id);
      if (mates.every((m) => m.state === 'wait_car' || m.state === 'gone')) leave(s, a);
      return;
    }
  }
}

function onArrive(s: GameState, a: Agent, g: Golfer) {
  const { r, done } = rng(s);
  switch (a.state) {
    case 'reception': {
      // attente au comptoir : dépend des réceptionnistes présents
      const rec = s.agents.filter((x) => x.kind === 'staff' && x.state === 'work' && s.staff.find((st) => st.id === x.ref)?.role === 'receptionist').length;
      const queue = s.agents.filter((x) => x.state === 'reception').length;
      const per = rec ? 70 - Math.min(40, rec * 12) : 240;
      a.timer = per + queue * (rec ? 35 / rec : 90);
      a.wait += Math.max(0, a.timer - 90);
      a.anim = 'hidden';
      // paiement
      if (!g.member) { const we = isWeekend(s.time.day); const fee = a.plan?.holes === 18 ? (s.prices.green18 ?? Math.round(s.prices.green9 * 1.7)) * (we ? 1.2 : 1) : we ? s.prices.green9we : s.prices.green9; earn(s, 'greenfees', fee); a.spent += fee; }
      if (a.plan!.rental) { earn(s, 'rental', s.prices.rental); a.spent += s.prices.rental; }
      break;
    }
    case 'practice': a.timer = r.range(12, 24) * 60; a.anim = 'address'; earn(s, 'range', s.prices.bucket); a.spent += s.prices.bucket; {
      const pr = findB(s, 'practice'); if (pr) { const f = AXES[pr.rot]; a.yaw = Math.atan2(-f[1], f[0]); } }
      // cours particulier pour les débutants si un moniteur est disponible
      if (g.segment === 'beginner' && s.staff.some((x) => x.role === 'instructor') && r.chance(0.35)) {
        earn(s, 'lessons', s.prices.lesson); a.spent += s.prices.lesson; for (const k of ['irons', 'approach', 'chipping', 'putting'] as const) g.attrs[k] = Math.min(99, g.attrs[k] + 0.6);
      }
      break;
    case 'putting': a.timer = r.range(5, 10) * 60; a.anim = 'address'; break;
    case 'tee_wait': a.anim = 'idle'; break;
    case 'bar': {
      const ch = findB(s, 'clubhouse');
      a.timer = r.range(18, 40) * 60; a.anim = a.seat !== undefined ? 'sit' : 'idle';
      if (ch && a.seat !== undefined) { const st = terraceSeats(ch)[a.seat]; if (st) a.yaw = st.yaw; }
      const barman = s.agents.some((x) => x.kind === 'staff' && x.state === 'work' && s.staff.find((st) => st.id === x.ref)?.role === 'barman');
      if (barman) { const v = r.range(6, 16) * (0.6 + g.budget / 120) * s.prices.bar; earn(s, 'bar', v); a.spent += v; a.mood = 'bar_ok'; }
      else a.mood = 'bar_closed';
      break;
    }
    case 'restaurant': {
      a.timer = r.range(40, 70) * 60; a.anim = 'sit';
      const cook = s.agents.some((x) => x.kind === 'staff' && x.state === 'work' && s.staff.find((st) => st.id === x.ref)?.role === 'cook');
      if (cook) { const v = r.range(22, 42) * (0.6 + g.budget / 140) * s.prices.restaurant * (findB(s, 'brasserie')!.level === 2 ? 1.6 : 1); earn(s, 'restaurant', v); a.spent += v; }
      break;
    }
    case 'shop': {
      a.timer = r.range(4, 9) * 60; a.anim = 'hidden';
      const lvl = findB(s, 'proshop')?.level ?? 1;
      if (r.chance(0.55 / s.prices.shop)) { const v = r.range(12, 90) * (g.budget / 60) * s.prices.shop * (lvl === 2 ? 1.4 : 1); earn(s, 'shop', v); a.spent += v; }
      break;
    }
    case 'plaza': {
      // la partie se commente encore un moment au bord de la fontaine
      const ch = findB(s, 'clubhouse'), sp = ch && a.seat !== undefined ? plazaSpots(s.world, ch, s.buildings.filter((b) => b !== ch))[a.seat - 2000] : undefined;
      a.timer = r.range(5, 12) * 60; a.anim = sp?.sit ? 'sit' : 'idle';
      if (sp) { a.x = sp.p[0]; a.z = sp.p[1]; a.yaw = sp.yaw; }
      break;
    }
    case 'to_car_done': a.state = 'wait_car'; a.anim = 'hidden'; break;
  }
  done();
}

function afterReception(s: GameState, a: Agent, g: Golfer) {
  void g;
  a.anim = 'idle';
  const ch = findB(s, 'clubhouse')!;
  const d = door(ch); a.x = d[0]; a.z = d[1];
  nextWarmup(s, a, 'reception');
}

/** enchaîne practice → putting → départ */
function nextWarmup(s: GameState, a: Agent, from: 'reception' | 'practice' | 'putting') {
  const pr = findB(s, 'practice'), pt = findB(s, 'putting');
  if (from === 'reception' && a.plan!.practice && pr) {
    const bays = practiceBays(pr);
    const used = new Set(s.agents.filter((x) => x.bay !== undefined).map((x) => x.bay));
    const free = bays.findIndex((_, i) => !used.has(i));
    if (free >= 0) { a.bay = free; walkTo(s, a, bays[free].p, 'practice'); return; }
  }
  if ((from === 'reception' || from === 'practice') && a.plan!.putting && pt) {
    const spots = puttingSpots(pt);
    walkTo(s, a, spots[a.id % spots.length], 'putting'); return;
  }
  joinStart(s, a);
}

/** rejoint le départ du trou n°1 ; la partie se forme quand tout le groupe est arrivé */
function joinStart(s: GameState, a: Agent) {
  const holes = courseHoles(s);
  const h = holes[0];
  const k = a.id % 4;
  const off: P2 = [h.tee[0] + Math.cos(k * 1.7) * 6 - 4, h.tee[1] + Math.sin(k * 1.7) * 6 - 4];
  walkTo(s, a, off, 'tee_wait');
  let f = s.flights.find((x) => x.members.includes(a.id));
  if (!f) {
    const mates = s.agents.filter((m) => m.group === a.group && m.kind === 'golfer');
    f = {
      id: nextId(s), members: mates.map((m) => m.id), golfers: mates.map((m) => m.ref), holeIdx: 0, holes: Math.min(holes.length, mates[0].plan?.holes === 18 ? 18 : 9), state: 'queue', balls: [], cards: mates.map(() => []),
      queued: s.time.sec, startedAt: 0, waitSince: s.time.sec, waitTotal: 0, shot: null, shots: [], pace: 1,
    };
    for (const m of mates) m.flight = f.id;
    if (mates.some((m) => m.plan?.cart)) rentCarts(s, f, h.tee);
    s.flights.push(f);
  }
}

/** après la partie : bar, restaurant, boutique puis retour à la voiture */
export function postRound(s: GameState, a: Agent) {
  const g = golferById(s, a.ref);
  if (!g) { a.state = 'gone'; return; }
  afterRound(s, a, g, 'course');
}

function afterRound(s: GameState, a: Agent, _g: Golfer, from: string) {
  const ch = findB(s, 'clubhouse'), br = findB(s, 'brasserie'), ps = findB(s, 'proshop');
  const order = ['course', 'bar', 'restaurant', 'shop', 'plaza'];
  const idx = order.indexOf(from);
  const hour = s.time.sec / 3600;
  for (let i = idx + 1; i < order.length; i++) {
    const step = order[i];
    if (step === 'bar' && a.plan!.bar && ch) {
      const seats = terraceSeats(ch);
      const used = new Set(s.agents.filter((x) => x.seat !== undefined && (x.state === 'bar' || (x.state === 'walk' && x.after === 'bar'))).map((x) => x.seat));
      const free = seats.findIndex((_, k) => !used.has(k));
      if (free >= 0) { a.seat = free; walkTo(s, a, seats[free].p, 'bar'); return; }
      a.mood = 'bar_full';
    }
    if (step === 'restaurant' && a.plan!.restaurant && br && ((hour > 11.5 && hour < 14.5) || hour > 18.5)) {
      const seats = terraceSeats(br);
      const used = new Set(s.agents.filter((x) => x.seat !== undefined && x.state === 'restaurant').map((x) => x.seat));
      const free = seats.findIndex((_, k) => !used.has(k));
      if (free >= 0) { a.seat = free + 1000; walkTo(s, a, seats[free].p, 'restaurant'); return; }
    }
    if (step === 'shop' && a.plan!.shop && ps) { walkTo(s, a, door(ps), 'shop'); return; }
  }
  // une partie sur deux s'attarde sur le parvis, sauf sous la pluie
  if (from !== 'plaza' && ch && (a.group ?? a.id) % 2 === 0 && !currentConditions(s).raining) {
    const spots = plazaSpots(s.world, ch, s.buildings.filter((b) => b !== ch));
    const used = new Set(s.agents.filter((x) => x.seat !== undefined && x.seat >= 2000).map((x) => x.seat! - 2000));
    const free = spots.findIndex((_, k) => !used.has(k));
    if (free >= 0) { a.seat = free + 2000; walkTo(s, a, spots[free].p, 'plaza'); return; }
  }
  // retour à la voiture
  const v = s.vehicles.find((x) => x.group === a.group && x.kind === 'car');
  if (v) walkTo(s, a, [v.x + 1.6 * Math.cos(v.yaw), v.z - 1.6 * Math.sin(v.yaw)], 'to_car_done');
  else leave(s, a);
}

function leave(s: GameState, a: Agent) {
  const mates = s.agents.filter((m) => m.group === a.group && m.kind === 'golfer');
  for (const m of mates) if (m.state !== 'gone') { finalizeVisit(s, m); m.state = 'gone'; }
  const v = s.vehicles.find((x) => x.group === a.group && x.kind === 'car');
  if (v && v.state === 'parked') {
    const { r, done } = rng(s);
    v.path = carRoute(s, [v.x, v.z], false, r.chance(0.5)); v.pathI = 1; v.state = 'driving'; v.spot = undefined;
    done();
  }
}

// ---------------------------------------------------------------- satisfaction et avis
export function finalizeVisit(s: GameState, a: Agent) {
  const g = golferById(s, a.ref);
  if (!g) return;
  const f = s.flights.find((x) => x.members.includes(a.id));
  const factors: [string, number][] = [];
  const cond = avgCondition(s);
  factors.push(['condition', (cond - 62) * 0.35]);
  const waitMin = (a.wait + (f?.waitTotal ?? 0)) / 60;
  factors.push(['wait', -Math.max(0, waitMin - 10) * 0.45]);
  const paid = a.spent;
  const ref = refPrice(s) * (g.budget / 55);
  factors.push(['price', clamp(((ref - (isWeekend(s.time.day) ? s.prices.green9we : s.prices.green9)) / Math.max(10, ref)) * 18 * (0.5 + g.prefs.priceSens), -14, 8)]);
  const rec = s.staff.some((x) => x.role === 'receptionist');
  factors.push(['reception', rec ? 2 : -8]);
  if (a.plan?.bar) factors.push(['bar', a.mood === 'bar_ok' ? 3 : a.mood === 'bar_closed' ? -6 : -3]);
  if (a.plan?.practice && !findB(s, 'practice')) factors.push(['practice', -4]);
  const wc = currentConditions(s);
  factors.push(['weather', wc.raining ? -6 : wc.temp > 31 ? -3 : wc.temp < 5 ? -3 : 1]);
  // performance du jour face à l'attente
  const card = f ? f.cards[f.members.indexOf(a.id)] : undefined;
  if (card && card.length) {
    const holes = courseHoles(s);
    const strokes = card.reduce((x, c) => x + c.strokes, 0), par = card.reduce((x, _c, i) => x + holes[i].par, 0);
    const expected = par + (Math.max(0, g.hcp) * card.length) / 18 + 1.5;
    factors.push(['score', clamp((expected - strokes) * 0.8, -6, 7)]);
    // les bons joueurs apprécient un parcours exigeant
  } else factors.push(['score', -10]);
  let sat = 62;
  for (const [, v] of factors) sat += v < 0 ? v * (0.7 + g.personality.demanding * 0.6) : v;
  sat = clamp(sat, 0, 100);
  g.satisfaction = Math.round(g.satisfaction * 0.6 + sat * 0.4);
  g.history.spent += paid;
  g.fatigue = 0;
  s.today.satSum += sat; s.today.satN++;
  s.today.waitSum += waitMin; s.today.waitN++;
  // adhésion d'un client conquis
  if (!g.member && sat > 76 && s.prices.membership < g.budget * 26 && (s.rngState % 100) < 2 && s.golfers.filter((x) => x.member).length < s.holes.length * 14) {
    g.member = true; g.memberSince = s.time.day; g.habits.perWeek = Math.max(g.habits.perWeek, 0.9);
    msg(s, 'good', `${fullName(g)} est devenu membre du club.`);
  }
  // avis client
  if ((a.id % 3) === 0) {
    const worst = [...factors].sort((x, y) => x[1] - y[1])[0], best = [...factors].sort((x, y) => y[1] - x[1])[0];
    s.reviews.push({ day: s.time.day, golfer: g.id, name: `${g.first} ${g.last[0]}.`, segment: g.segment, score: Math.round(sat / 10) / 2, text: reviewText(sat, best[0], worst[0], worst[1]) });
    if (s.reviews.length > 120) s.reviews.shift();
  }
}

const GOOD: Record<string, string> = {
  condition: 'Parcours superbement entretenu, des greens parfaits.', wait: 'Partie fluide, aucun temps mort.', price: 'Excellent rapport qualité-prix.',
  reception: 'Accueil chaleureux.', bar: 'Très agréable moment en terrasse après la partie.', weather: 'Belle journée de golf.', score: 'J\'ai joué mon meilleur golf ici !', practice: 'Practice bien équipé.',
};
const BAD: Record<string, string> = {
  condition: 'Les greens et fairways manquent d\'entretien.', wait: 'Beaucoup trop d\'attente sur le parcours.', price: 'Trop cher pour la prestation.',
  reception: 'Personne à l\'accueil, attente interminable.', bar: 'Le bar était fermé ou complet.', weather: 'La météo a gâché la partie.', score: 'Partie frustrante, parcours mal adapté à mon niveau.', practice: 'Il manque un practice.',
};
function reviewText(sat: number, best: string, worst: string, wv: number) {
  if (sat >= 75) return `${GOOD[best] ?? 'Très bonne expérience.'} Je reviendrai.`;
  if (sat >= 55) return `${GOOD[best] ?? 'Correct.'} ${wv < -3 ? BAD[worst] ?? '' : ''}`.trim();
  return `${BAD[worst] ?? 'Déçu par ma visite.'} ${sat < 35 ? 'Je ne reviendrai pas.' : ''}`.trim();
}

export function porchPos(s: GameState): P2 | null { const ch = findB(s, 'clubhouse'); return ch ? porch(ch) : null; }

export type { Flight };

/** évitement local : les piétons qui se croisent s'écartent au lieu de se traverser */
export function separatePedestrians(s: GameState, dt: number) {
  const grid = new Map<number, Agent[]>();
  const key = (x: number, z: number) => Math.floor(x / 2) * 4096 + Math.floor(z / 2);
  const movers: Agent[] = [];
  for (const a of s.agents) {
    if (a.anim === 'hidden' || a.vehicle !== undefined || a.anim === 'ride' || a.anim === 'sit') continue;
    const k = key(a.x, a.z);
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(a);
    if (a.anim === 'walk') movers.push(a);
  }
  for (const a of movers) {
    let px = 0, pz = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const cell = grid.get(key(a.x + dx * 2, a.z + dz * 2)); if (!cell) continue;
      for (const o of cell) {
        if (o === a) continue;
        const ex = a.x - o.x, ez = a.z - o.z, d = Math.hypot(ex, ez);
        if (d > 0.01 && d < 0.85) { const f = (0.85 - d) / d; px += ex * f; pz += ez * f; }
      }
    }
    if (px || pz) {
      const m = Math.min(1, dt * 2.5);
      const nx = a.x + px * m, nz = a.z + pz * m;
      const i = Math.floor(nx / 4), j = Math.floor(nz / 4);
      if (i >= 0 && j >= 0 && i < 384 && j < 384 && s.world.occ[j * 384 + i] < 0 && s.world.water[j * 384 + i] < -9000) { a.x = nx; a.z = nz; }
    }
  }
}

/** location de voiturettes au garage : une pour deux joueurs, conduites jusqu'au départ du trou n°1 */
export function rentCarts(s: GameState, f: Flight, tee: P2) {
  const cb = findB(s, 'cartbarn');
  if (!cb) return;
  const cap = cb.level === 2 ? 16 : 8;
  const inUse = s.vehicles.filter((v) => v.kind === 'cart').length;
  const need = Math.ceil(f.members.length / 2);
  if (inUse + need > cap) return;
  const d = door(cb);
  f.carts = [];
  for (let k = 0; k < need; k++) {
    const to: P2 = [tee[0] + 6 + k * 3, tee[1] + 6];
    const v: Vehicle = { id: nextId(s), kind: 'cart', x: d[0] + k * 2, z: d[1] + 2, yaw: 0, color: '#F4F4F0', path: findPath(s.world, [d[0], d[1] + 2], to, vehicleCost) ?? [to], pathI: 0, speed: 5, state: 'driving', flight: f.id };
    s.vehicles.push(v); f.carts.push(v.id);
    earn(s, 'carts', s.prices.cart);
  }
}
