// Personnel autonome : prise de poste, tâches visibles (tonte des fairways et greens, ramassage des balles,
// accueil, bar, ratissage des bunkers, entretien), fatigue, motivation, marché de l'emploi.
import { Rng, clamp } from '../core/rng';
import { ROLES, Role } from '../data/staff';
import type { Agent, GameState, Staff, Vehicle } from './state';
import { nextId, msg, makeStaff, courseHoles } from './state';
import { findB, door, porch, barCounter, vehicleBay, toWorld, practiceBays, terraceSeats } from './places';
import { walkTo, moveAlong, WALK } from './agents';
import { findPath, vehicleCost } from './nav';
import { mowLine, pointAlong, polyLen, projectOnRoute, P2 } from './course';
import { BUILDINGS } from '../data/buildings';

const MOWER = 3.2;

export function effectiveness(s: GameState, st: Staff) {
  const dir = s.staff.some((x) => x.role === 'director') ? 1.08 : 1;
  return clamp((st.skill / 100) * (0.6 + st.motivation / 250) * (1 - st.fatigue / 260) * dir, 0.1, 1.2);
}

function onShift(st: Staff, hour: number) { return hour >= st.shift[0] && hour < st.shift[1]; }

export function updateStaff(s: GameState, dt: number) {
  const hour = s.time.sec / 3600;
  for (const st of s.staff) {
    let a = s.agents.find((x) => x.kind === 'staff' && x.ref === st.id);
    if (onShift(st, hour) && !a) {
      // arrivée à pied depuis le parking
      const pk = findB(s, 'parking') ?? findB(s, 'clubhouse');
      if (!pk) continue;
      a = { id: nextId(s), kind: 'staff', ref: st.id, x: pk.x + ((st.id * 7) % 10) - 5, z: pk.z + 6, yaw: 0, state: 'commute', timer: 0, path: null, pathI: 0, speed: WALK, anim: 'idle', animT: 0, spent: 0, wait: 0, arrived: s.time.sec };
      s.agents.push(a);
      goToPost(s, a, st);
    }
    if (!a) continue;
    if (!onShift(st, hour) && a.state !== 'leaving' && a.state !== 'mowing' && a.state !== 'to_hole') { endShift(s, a, st); }
    st.fatigue = clamp(st.fatigue + dt / 3600 * (a.state === 'mowing' || a.state === 'picking' ? 1.6 : 1), 0, 100);
    tickAgent(s, a, st, dt);
  }
  // personnel licencié encore présent
  for (const a of s.agents) if (a.kind === 'staff' && !s.staff.some((x) => x.id === a.ref) && a.state !== 'leaving') { a.state = 'leaving'; const pk = findB(s, 'parking'); if (pk) walkTo(s, a, [pk.x, pk.z + 10], 'gone'); else a.state = 'gone'; }
}

function postOf(s: GameState, st: Staff): P2 | null {
  const def = ROLES[st.role];
  const b = findB(s, def.place) ?? findB(s, 'clubhouse');
  if (!b) return null;
  const k = s.staff.filter((x) => x.role === st.role).indexOf(st);
  switch (st.role) {
    case 'receptionist': return toWorld(b, -b.w * 0.18 + 2.2 + k * 1.2, b.d / 2 + 1.2);
    case 'barman': return toWorld(b, b.w * 0.25 + k * 1.4, -b.d / 2 - 1.4);
    case 'waiter': { const seats = terraceSeats(b); return seats.length ? seats[(k * 5) % seats.length].p : door(b); }
    case 'rangehand': case 'instructor': { const bays = practiceBays(b); return st.role === 'instructor' ? toWorld(b, -b.w / 2 - 1.5, b.d / 2 - 2) : bays.length ? toWorld(b, b.w / 2 + 2, 0) : door(b); }
    case 'mechanic': return toWorld(b, b.w * 0.3, b.d / 2 + 2);
    case 'security': return toWorld(b, -b.w / 2 - 4, b.d / 2 + 6);
    default: return door(b);
  }
}

function goToPost(s: GameState, a: Agent, st: Staff) {
  const p = postOf(s, st);
  if (!p) return;
  if (st.role === 'greenkeeper' || st.role === 'gardener') { const barn = findB(s, 'barn'); if (barn) { walkTo(s, a, door(barn), 'at_barn'); return; } }
  walkTo(s, a, p, 'at_post');
}

function endShift(s: GameState, a: Agent, st: Staff) {
  const v = a.vehicle !== undefined ? s.vehicles.find((x) => x.id === a.vehicle) : undefined;
  if (v) { returnVehicle(s, a, v); return; }
  a.state = 'leaving';
  const pk = findB(s, 'parking');
  if (pk) walkTo(s, a, [pk.x + ((st.id * 7) % 10) - 5, pk.z + 6], 'gone'); else a.state = 'gone';
}

function tickAgent(s: GameState, a: Agent, st: Staff, dt: number) {
  const r = new Rng(s.rngState + a.id);
  switch (a.state) {
    case 'walk':
      if (moveAlong(a, dt)) { a.state = a.after ?? 'at_post'; a.anim = 'idle'; arrive(s, a, st); }
      break;
    case 'work':
      a.timer -= dt;
      if (st.role === 'receptionist' || st.role === 'barman' || st.role === 'waiter' || st.role === 'instructor') a.anim = 'work';
      if (a.timer <= 0) nextTask(s, a, st, r);
      break;
    case 'mowing': case 'to_hole': case 'picking': case 'returning': driveTick(s, a, st, dt); break;
    case 'garden': a.timer -= dt; a.anim = 'work'; if (a.timer <= 0) { gardenDone(s, a, st); nextTask(s, a, st, r); } break;
    case 'hidden': a.timer -= dt; if (a.timer <= 0) nextTask(s, a, st, r); break;
  }
  s.rngState = (s.rngState + 1) >>> 0;
}

function arrive(s: GameState, a: Agent, st: Staff) {
  const r = new Rng(s.rngState ^ a.id);
  if (a.after === 'gone' || a.state === 'gone') { a.state = 'gone'; return; }
  if (st.role === 'greenkeeper' || st.role === 'gardener' || st.role === 'rangehand') { nextTask(s, a, st, r); return; }
  if (['director', 'sales', 'accountant', 'cleaner'].includes(st.role) && a.state === 'at_post') { a.state = 'hidden'; a.anim = 'hidden'; a.timer = r.range(1200, 3600); return; }
  a.state = 'work'; a.timer = r.range(600, 1800);
  if (st.role === 'barman') { const ch = findB(s, 'clubhouse'); if (ch) { const c = barCounter(ch); a.yaw = Math.atan2(ch.x - c[0], ch.z - c[1]) + Math.PI; } }
}

function nextTask(s: GameState, a: Agent, st: Staff, r: Rng) {
  const hour = s.time.sec / 3600;
  if (hour >= st.shift[1]) { endShift(s, a, st); return; }
  switch (st.role) {
    case 'greenkeeper': { if (!startMowing(s, a, st)) { a.state = 'work'; a.anim = 'idle'; a.timer = 900; } return; }
    case 'gardener': {
      // ratisse les bunkers et entretient les abords du trou le moins soigné
      const holes = courseHoles(s);
      const h = [...holes].sort((x, y) => x.cond.bunker + x.cond.rough - y.cond.bunker - y.cond.rough)[0];
      if (!h) return;
      a.task = h.id;
      const target: P2 = [h.green[0] + h.greenR + 6, h.green[1] + 2];
      walkTo(s, a, target, 'garden'); a.timer = r.range(900, 1600);
      return;
    }
    case 'rangehand': { if (!startPicking(s, a, st)) { a.state = 'work'; a.timer = 1200; } return; }
    case 'cleaner': {
      const prevB = s.buildings.find((x) => x.id === a.task);
      if (prevB) prevB.condition = Math.min(100, prevB.condition + 12 * effectiveness(s, st));
      const b = r.pick(s.buildings.filter((x) => !x.walkable));
      if (b) { a.task = b.id; walkTo(s, a, door(b), 'at_post'); a.after = 'clean'; }
      a.state = 'walk';
      return;
    }
    default: { a.state = 'work'; a.timer = r.range(900, 2400); const p = postOf(s, st); if (p && Math.hypot(p[0] - a.x, p[1] - a.z) > 2) walkTo(s, a, p, 'at_post'); }
  }
}

function gardenDone(s: GameState, a: Agent, st: Staff) {
  const h = s.holes.find((x) => x.id === a.task);
  if (!h) return;
  const e = effectiveness(s, st);
  h.cond.bunker = Math.min(100, h.cond.bunker + 35 * e);
  h.cond.rough = Math.min(100, h.cond.rough + 18 * e);
}

// ---------------------------------------------------------------- machines
function machine(s: GameState, kind: Vehicle['kind']): Vehicle | null {
  const barn = findB(s, kind === 'picker' ? 'practice' : 'barn');
  if (!barn) return null;
  const cap = kind === 'picker' ? 1 : BUILDINGS.barn.levels[barn.level - 1].capacity;
  const fleet = s.vehicles.filter((v) => v.kind === kind);
  let free = fleet.find((v) => v.state === 'parked' && v.driver === undefined && (v.wear ?? 100) > 12);
  if (!free && fleet.length < cap) {
    const p = kind === 'picker' ? toWorld(barn, barn.w / 2 + 4, 2) : vehicleBay(barn, fleet.length);
    free = { id: nextId(s), kind, x: p[0], z: p[1], yaw: (barn.rot * Math.PI) / 2, color: kind === 'picker' ? '#F2B53A' : '#E8433A', path: null, pathI: 0, speed: MOWER, state: 'parked', wear: 100 };
    s.vehicles.push(free);
  }
  return free ?? null;
}

/** trajets de tonte : allers-retours parallèles au tracé du fairway, puis passes croisées sur le green */
function mowLanes(s: GameState, holeId: number): P2[] {
  const h = s.holes.find((x) => x.id === holeId)!;
  const pl = mowLine(h), L = polyLen(pl); // la même ligne arrondie que les bandes dessinées au sol
  const start = h.par === 3 ? L - h.greenR - 18 : Math.min(L * 0.32, 110);
  const pts: P2[] = [];
  const lanes = h.par === 3 ? 2 : 6;
  for (let k = 0; k < lanes; k++) {
    const off = (k - (lanes - 1) / 2) * 4.6;
    const seq: P2[] = [];
    for (let d = start; d <= L - h.greenR - 4; d += 12) {
      const p = pointAlong(pl, d);
      const seg = projectOnRoute(pl, p).seg;
      const dx = pl[seg + 1][0] - pl[seg][0], dz = pl[seg + 1][1] - pl[seg][1], n = Math.hypot(dx, dz) || 1;
      seq.push([p[0] - (dz / n) * off, p[1] + (dx / n) * off]);
    }
    pts.push(...(k % 2 ? seq.reverse() : seq));
  }
  // green : passes croisées
  for (let k = -2; k <= 2; k++) { pts.push([h.green[0] - h.greenR * 0.85, h.green[1] + k * 3]); pts.push([h.green[0] + h.greenR * 0.85, h.green[1] + k * 3]); }
  return pts;
}

function startMowing(s: GameState, a: Agent, st: Staff): boolean {
  const v = machine(s, 'mower');
  if (!v) return false;
  const busy = new Set(s.agents.filter((x) => x.task !== undefined && x.state === 'mowing').map((x) => x.task));
  const holes = courseHoles(s).filter((h) => !busy.has(h.id));
  if (!holes.length) return false;
  const h = holes.sort((x, y) => (x.cond.fairway + x.cond.green * 1.3) - (y.cond.fairway + y.cond.green * 1.3))[0];
  if (h.cond.fairway > 96 && h.cond.green > 96) return false;
  a.task = h.id; a.vehicle = v.id; v.driver = a.id; v.state = 'driving';
  a.x = v.x; a.z = v.z;
  const lanes = mowLanes(s, h.id);
  const to = findPath(s.world, [v.x, v.z], lanes[0], vehicleCost) ?? [lanes[0]];
  v.path = to; v.pathI = 0; v.speed = MOWER * 1.8;
  a.state = 'to_hole'; a.anim = 'ride';
  (a as Agent & { lanes?: P2[] }).lanes = lanes;
  return true;
}

function startPicking(s: GameState, a: Agent, st: Staff): boolean {
  const pr = findB(s, 'practice');
  const v = machine(s, 'picker');
  if (!pr || !v) return false;
  const f: P2 = [Math.sin((pr.rot * Math.PI) / 2), Math.cos((pr.rot * Math.PI) / 2)], side: P2 = [f[1], -f[0]];
  const base = toWorld(pr, 0, pr.d / 2);
  const pts: P2[] = [];
  for (let k = 0; k < 6; k++) {
    const lat = -20 + k * 8;
    const a0: P2 = [base[0] + f[0] * 30 + side[0] * lat, base[1] + f[1] * 30 + side[1] * lat];
    const a1: P2 = [base[0] + f[0] * 200 + side[0] * lat, base[1] + f[1] * 200 + side[1] * lat];
    pts.push(...(k % 2 ? [a1, a0] : [a0, a1]));
  }
  pts.push(toWorld(pr, pr.w / 2 + 4, 2));
  a.vehicle = v.id; v.driver = a.id; v.state = 'driving'; v.path = pts; v.pathI = 0; v.speed = 3.6;
  a.state = 'picking'; a.anim = 'ride';
  void st;
  return true;
}

function driveTick(s: GameState, a: Agent, st: Staff, dt: number) {
  const v = s.vehicles.find((x) => x.id === a.vehicle);
  if (!v) { a.state = 'work'; a.timer = 60; return; }
  // sécurité : la machine s'arrête si des golfeurs jouent à proximité
  if (a.state === 'mowing') {
    const near = s.agents.some((g) => g.kind === 'golfer' && g.state === 'play' && Math.hypot(g.x - v.x, g.z - v.z) < 45);
    if (near) { a.x = v.x; a.z = v.z; return; }
  }
  const done = moveAlong(v, dt);
  a.x = v.x; a.z = v.z; a.yaw = v.yaw;
  const e = effectiveness(s, st);
  v.wear = Math.max(0, (v.wear ?? 100) - dt / 3600 * 3 * (s.staff.some((x) => x.role === 'mechanic') ? 0.4 : 1));
  if (!done) return;
  if (a.state === 'to_hole') {
    a.state = 'mowing';
    v.path = (a as Agent & { lanes?: P2[] }).lanes ?? []; v.pathI = 0; v.speed = MOWER;
    return;
  }
  if (a.state === 'mowing') {
    const h = s.holes.find((x) => x.id === a.task);
    if (h) {
      h.cond.fairway = Math.min(100, h.cond.fairway + 38 * e);
      h.cond.green = Math.min(100, h.cond.green + 46 * e);
      h.cond.rough = Math.min(100, h.cond.rough + 6 * e);
      (h as typeof h & { mowed?: number }).mowed = s.time.day;
    }
    a.task = undefined;
    const hour = s.time.sec / 3600;
    if (hour < st.shift[1] - 0.6 && startMowingNext(s, a, st, v)) return;
    returnVehicle(s, a, v);
    return;
  }
  if (a.state === 'picking') { v.state = 'parked'; v.driver = undefined; a.vehicle = undefined; a.state = 'work'; a.anim = 'idle'; a.timer = 1500; const pr = findB(s, 'practice'); if (pr) { const p = toWorld(pr, pr.w / 2 + 2, 0); a.x = p[0]; a.z = p[1]; } return; }
  if (a.state === 'returning') {
    v.state = 'parked'; v.driver = undefined; v.path = null; a.vehicle = undefined;
    const barn = findB(s, 'barn'); if (barn) { v.yaw = (barn.rot * Math.PI) / 2; const d = door(barn); a.x = d[0]; a.z = d[1]; }
    a.anim = 'idle';
    const hour = s.time.sec / 3600;
    if (hour >= st.shift[1]) endShift(s, a, st); else { a.state = 'work'; a.timer = 600; }
  }
}

function startMowingNext(s: GameState, a: Agent, st: Staff, v: Vehicle) {
  v.driver = undefined; v.state = 'parked'; a.vehicle = undefined;
  const ok = startMowing(s, a, st);
  if (!ok) { v.driver = a.id; v.state = 'driving'; a.vehicle = v.id; }
  return ok;
}

function returnVehicle(s: GameState, a: Agent, v: Vehicle) {
  const barn = findB(s, v.kind === 'picker' ? 'practice' : 'barn');
  if (!barn) { v.state = 'parked'; a.vehicle = undefined; a.state = 'work'; return; }
  const fleet = s.vehicles.filter((x) => x.kind === v.kind);
  const bay = vehicleBay(barn, Math.max(0, fleet.indexOf(v)));
  v.path = findPath(s.world, [v.x, v.z], bay, vehicleCost) ?? [bay]; v.pathI = 0; v.speed = MOWER * 1.8; v.state = 'driving';
  a.state = 'returning';
}

// ---------------------------------------------------------------- journée : fatigue, motivation, départs
export function staffDayClose(s: GameState) {
  const room = s.buildings.some((b) => b.type === 'staffroom');
  const r = new Rng(s.rngState ^ 0x51ed);
  for (const st of [...s.staff]) {
    st.fatigue = Math.max(0, st.fatigue - (room ? 9 : 6) - 2);
    const market = ROLES[st.role].salary * (0.75 + st.skill / 200);
    const target = 58 + (st.salary / market - 1) * 90 + (room ? 8 : 0) + (s.staff.some((x) => x.role === 'director') ? 5 : 0) - st.fatigue * 0.25;
    st.motivation = clamp(st.motivation + (target - st.motivation) * 0.08, 0, 100);
    if (r.chance(0.02)) st.skill = Math.min(99, st.skill + 1);
    st.experience += 1 / 365;
    if (st.motivation < 25 && r.chance(0.04)) {
      s.staff = s.staff.filter((x) => x !== st);
      msg(s, 'bad', `${st.first} ${st.last} (${ROLES[st.role].label}) a démissionné : motivation trop faible.`);
    }
  }
  // usure / réparation des machines
  const mech = s.staff.filter((x) => x.role === 'mechanic').reduce((a, x) => a + effectiveness(s, x), 0);
  for (const v of s.vehicles) if (v.wear !== undefined) v.wear = Math.min(100, v.wear + 6 + mech * 25);
  s.rngState = r.s;
}

/** renouvelle chaque lundi les candidats disponibles sur le marché de l'emploi */
export function refreshCandidates(s: GameState) {
  const r = new Rng(s.seed + s.time.day * 31);
  s.candidates = [];
  const roles = Object.keys(ROLES) as Role[];
  for (const role of roles) for (let k = 0; k < 2; k++) {
    const sk = clamp(30 + r.next() * 55 + s.reputation / 40, 15, 95);
    s.candidates.push(makeStaff(s, r, role, sk));
  }
}

export function hire(s: GameState, id: number) {
  const c = s.candidates.find((x) => x.id === id);
  if (!c) return 'Candidat introuvable';
  const def = ROLES[c.role];
  if (def.needs && !findB(s, def.needs)) return `Ce poste nécessite : ${BUILDINGS[def.needs].name}`;
  if (def.max && s.staff.filter((x) => x.role === c.role).length >= def.max) return `Nombre maximal de ${def.label.toLowerCase()}s atteint`;
  c.hired = s.time.day;
  s.staff.push(c);
  s.candidates = s.candidates.filter((x) => x !== c);
  msg(s, 'info', `${c.first} ${c.last} rejoint l'équipe (${def.label}).`);
  return null;
}

export function fire(s: GameState, id: number) {
  const st = s.staff.find((x) => x.id === id);
  if (!st) return;
  // indemnité : un mois de salaire
  s.cash -= st.salary;
  s.staff = s.staff.filter((x) => x !== st);
  msg(s, 'info', `${st.first} ${st.last} a quitté le domaine (indemnité ${Math.round(st.salary)} €).`);
}

export { porch };
