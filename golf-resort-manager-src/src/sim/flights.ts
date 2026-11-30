// Parties sur le parcours : ordre de jeu (le plus éloigné joue), marche jusqu'aux balles, préparation,
// swing puis vol réel calculé par le moteur de golf, espacement entre parties, scores et statistiques.
import { Rng } from '../core/rng';
import type { P2 } from './course';
import type { Agent, Flight, GameState } from './state';
import { courseHoles, golferById, agentById, msg } from './state';
import { newBall, playStroke, applyShot, maxStrokes, ShotEnv, HoleCard } from './golf';
import { Surf } from './surfaces';
import { walkTo, moveAlong, postRound, WALK } from './agents';
import { findPath, vehicleCost } from './nav';
import { walkCost } from './world';
import { findB, door } from './places';
import type { Vehicle } from './state';
import { currentConditions, courseOpen } from './weather';
import { updateIndex, scoreDifferential } from './golfer';
import { holeLength } from './course';

export const now = (s: GameState) => s.time.day * 86400 + s.time.sec;
/** trou joué à l'index i (une partie de 18 trous sur un 9 trous fait deux tours) */
export function holeAt(s: GameState, i: number) { const hs = courseHoles(s); return hs[i % hs.length]; }

/** vitesse du green du jour selon l'entretien */
export function stimpOf(s: GameState, green: number) { return Math.max(6.5, Math.min(s.settings.greenSpeed, 6.2 + green * 0.062)); }

function envFor(s: GameState, f: Flight, rng: Rng): ShotEnv {
  const h = holeAt(s, f.holeIdx);
  const c = currentConditions(s);
  const t = f.tournament ? s.tournaments.find((x) => x.id === f.tournament) : undefined;
  return { w: s.world, hole: h, wind: c.wind, wet: s.wetness, stimp: stimpOf(s, h.cond.green), pressure: t ? 0.3 + (t.tier === 'national' ? 0.4 : t.tier === 'regional' ? 0.25 : 0.1) : 0, proRules: !!t && t.tier !== 'club', rng };
}

/** l'aire de départ est-elle libre (partie précédente hors de portée) ? */
function teeFree(s: GameState, f: Flight) {
  const h = holeAt(s, f.holeIdx);
  for (const o of s.flights) {
    if (o === f || o.holeIdx !== f.holeIdx || o.state !== 'play') continue;
    if (o.shot && o.balls.some((b) => b.fromTee)) return false;
    for (const b of o.balls) if (!b.holed && Math.hypot(b.x - h.tee[0], b.z - h.tee[1]) < 190 && b.lie !== Surf.Green) return false;
    if (o.balls.some((b) => b.fromTee)) return false;
  }
  return true;
}


export function updateFlights(s: GameState, dt: number) {
  const r = new Rng(s.rngState);
  const t = now(s);
  const open = courseOpen(s).open;
  // départs du trou 1 : au moins 8 minutes entre deux parties
  for (const f of s.flights) {
    const members = f.members.map((id) => agentById(s, id)).filter(Boolean) as Agent[];
    if (!members.length) { f.state = 'done'; continue; }
    // voiturettes vides qui terminent leur trajet (garage → départ)
    if (f.carts?.length && !members.some((m) => m.vehicle !== undefined)) { const lead = cartsOf(s, f)[0]; if (lead?.path && lead.pathI < lead.path.length) driveCarts(s, f, members, dt); }
    switch (f.state) {
      case 'queue':
      case 'tee_wait': {
        const atTee = members.every((m) => m.state === 'tee_wait');
        if (!atTee) break;
        f.state = 'tee_wait';
        const interval = f.tournament ? 9 * 60 : 8 * 60;
        if (f.holeIdx === 0 && t - s.today.lastStart < interval) { f.waitTotal += dt; break; }
        if (!open || !teeFree(s, f)) { f.waitTotal += dt; break; }
        if (f.holeIdx === 0) { s.today.lastStart = t; f.startedAt = t; s.today.rounds += members.length; }
        startHole(s, f, members);
        break;
      }
      case 'play': playUpdate(s, f, members, dt, r, open); break;
      case 'to_next': {
        if (f.carts?.length && members.some((m) => m.vehicle !== undefined)) {
          if (driveCarts(s, f, members, dt)) for (const m of members) { m.vehicle = undefined; m.state = 'tee_wait'; m.anim = 'idle'; }
        }
        if (members.every((m) => m.state === 'tee_wait')) f.state = 'tee_wait';
        break;
      }
    }
  }
  // fin de partie
  for (const f of s.flights) if (f.state === 'done') {
    releaseCarts(s, f);
    if (!f.tournament) for (const id of f.members) { const a = agentById(s, id); if (a && a.state === 'play') { a.vehicle = undefined; postRound(s, a); } }
  }
  s.flights = s.flights.filter((f) => !(f.state === 'done' && f.members.every((id) => { const a = agentById(s, id); return !a || a.state === 'gone'; })));
  s.rngState = r.s;

}

function startHole(s: GameState, f: Flight, members: Agent[]) {
  const h = holeAt(s, f.holeIdx);
  f.state = 'play';
  f.balls = members.map(() => newBall(h));
  members.forEach((m, i) => {
    m.state = 'play'; m.anim = 'idle';
    m.path = null;
    const off: P2 = [h.tee[0] - 3 + i * 1.6, h.tee[1] - 3];
    m.x = off[0]; m.z = off[1];
  });
}

/** position à l'adresse : le golfeur (droitier) fait face à la balle, la cible sur sa gauche */
export function standAt(ball: { x: number; z: number }, pin: P2, putt: boolean): [number, number, number] {
  const dx = pin[0] - ball.x, dz = pin[1] - ball.z, d = Math.hypot(dx, dz) || 1;
  const ux = dx / d, uz = dz / d;
  const side = putt ? 0.55 : 0.8;
  return [ball.x + uz * side, ball.z - ux * side, Math.atan2(-uz, ux)];
}

function walkMembers(s: GameState, f: Flight, members: Agent[], h: ReturnType<typeof holeAt>, dt: number, skip: number) {
  let moving = false;
  members.forEach((m, i) => {
    if (i === skip || m.vehicle !== undefined) return;
    const b = f.balls[i];
    if (b.holed) {
      // attend au bord du green
      const gx = h.green[0] + Math.cos(i * 1.9 + 1) * (h.greenR + 2.5), gz = h.green[1] + Math.sin(i * 1.9 + 1) * (h.greenR + 2.5);
      if (Math.hypot(m.x - gx, m.z - gz) > 1 && f.balls.some((x) => !x.holed)) { if (stepTo(s, m, [gx, gz], dt)) moving = true; }
      return;
    }
    const [sx, sz] = standAt(b, h.pin, b.lie === Surf.Green);
    if (Math.hypot(m.x - sx, m.z - sz) > 0.6) { if (stepTo(s, m, [sx, sz], dt)) moving = true; }
    else if (m.anim === 'walk') { m.anim = 'idle'; }
  });
  return moving;
}

function playUpdate(s: GameState, f: Flight, members: Agent[], dt: number, r: Rng, open: boolean) {
  const t = now(s);
  const h = holeAt(s, f.holeIdx);
  // coup en cours
  if (f.shot) {
    const sh = f.shot;
    const m = members[sh.member];
    if (sh.phase === 'address' && t >= sh.addressEnd) {
      sh.phase = 'swing';
      const g = golferById(s, m.ref)!;
      const env = envFor(s, f, r);
      const ball = f.balls[sh.member];
      const shot = playStroke(g, env, ball);
      sh.shot = shot;
      m.anim = shot.kind === 'putt' ? 'putt' : shot.kind === 'drive' || shot.kind === 'fairway' ? 'drive' : shot.kind === 'chip' || shot.kind === 'approach' ? 'chip' : shot.kind === 'bunker' ? 'bunker' : 'iron';
      m.animT = t;
      sh.swingEnd = t + (shot.kind === 'putt' ? 1.0 : 1.5); // impact : 0,8 × durée de l'animation
    } else if (sh.phase === 'swing' && t >= sh.swingEnd) {
      sh.phase = 'flight'; sh.start = t;
    } else if (sh.phase === 'flight' && sh.shot && t >= sh.start + sh.shot.duration + 0.6) {
      const ball = f.balls[sh.member];
      applyShot(ball, sh.shot);
      f.shots.push(sh.shot);
      if (f.shots.length > 60) f.shots.shift();
      const g = golferById(s, m.ref)!;
      if (sh.shot.event === 'water' || sh.shot.event === 'ob' || sh.shot.event === 'lost') g.confidence = Math.max(10, g.confidence - 6 * (1.2 - g.attrs.mental / 100));
      const pro = !!f.tournament;
      if (ball.strokes >= maxStrokes(h.par, pro) && !ball.holed) { ball.holed = true; ball.strokes = maxStrokes(h.par, pro); }
      m.anim = 'idle';
      f.shot = null;
    }
    // pendant le coup, les partenaires rejoignent déjà leur balle (rythme de jeu réaliste)
    walkMembers(s, f, members, h, dt, sh.member);
    return;
  }
  if (!open) { f.waitTotal += dt; for (const m of members) if (m.anim === 'walk') m.anim = 'idle'; return; }
  if (f.carts?.length && cartStep(s, f, members, h, dt)) return;
  // marche vers les balles
  const moving = walkMembers(s, f, members, h, dt, -1);
  void moving;
  // « ready golf » : parmi les joueurs arrivés à leur balle, le plus éloigné du trou joue (sur le départ : ordre d'honneur)
  let pick = -1, far = -1, remaining = 0;
  f.balls.forEach((b, i) => {
    if (b.holed) return;
    remaining++;
    const [sx, sz] = standAt(b, h.pin, b.lie === Surf.Green);
    const ready = Math.hypot(members[i].x - sx, members[i].z - sz) <= 0.6;
    const d = b.fromTee ? 1000 - i : Math.hypot(h.pin[0] - b.x, h.pin[1] - b.z);
    if (!ready && !(b.fromTee && d > far)) return;
    if (!ready) { far = d; pick = -2; return; } // sur le départ, on attend son tour
    if (d > far) { far = d; pick = i; }
  });
  if (pick === -2) return;
  if (pick < 0 && remaining > 0) return;
  if (pick < 0) { finishHole(s, f, members); return; }
  const m = members[pick], b = f.balls[pick];
  const [sx, sz, yaw] = standAt(b, h.pin, b.lie === Surf.Green);
  m.x = sx; m.z = sz; m.yaw = yaw; m.anim = 'address'; m.animT = t;
  const g = golferById(s, m.ref)!;
  const prep = (b.lie === Surf.Green ? 9 : 12) * (1.25 - g.personality.patience * 0.4) * (f.tournament ? 1.3 : 1);
  f.shot = { member: pick, start: t, phase: 'address', addressEnd: t + prep, swingEnd: 0 };
}

/** petit pas vers une cible en ligne droite (le parcours est ouvert), A* si obstacle */
function stepTo(s: GameState, m: Agent, to: P2, dt: number) {
  if (!m.path || m.pathI >= m.path.length || !m.navTo || Math.hypot(m.navTo[0] - to[0], m.navTo[1] - to[1]) > 1) {
    m.path = [to]; m.pathI = 0; m.speed = WALK * 1.05; m.navTo = [to[0], to[1]];
    // contourne l'eau
    const L = Math.hypot(to[0] - m.x, to[1] - m.z);
    for (let d = 2; d < L; d += 3) {
      const x = m.x + ((to[0] - m.x) * d) / L, z = m.z + ((to[1] - m.z) * d) / L;
      const k = Math.floor(z / 4) * 384 + Math.floor(x / 4);
      if (s.world.water[k] > -9000 || s.world.occ[k] >= 0) { m.path = findPath(s.world, [m.x, m.z], to, walkCost, 8000) ?? [to]; m.pathI = 0; const pl = m.path; const e = pl[pl.length - 1]; if (!e || Math.hypot(e[0] - to[0], e[1] - to[1]) > 0.3) pl.push([to[0], to[1]]); break; }
    }
  }
  m.anim = 'walk';
  const arrived = moveAlong(m, dt);
  if (arrived) { m.anim = 'idle'; m.path = null; m.navTo = undefined; }
  return !arrived;
}

function finishHole(s: GameState, f: Flight, members: Agent[]) {
  const h = holeAt(s, f.holeIdx);
  const st = (s.holeStats[h.id] ??= { played: 0, strokes: 0, birdies: 0, pars: 0, bogeys: 0, worse: 0 });
  members.forEach((m, i) => {
    const b = f.balls[i];
    const card: HoleCard = { strokes: b.strokes, putts: b.putts, fir: null, gir: false, penalties: b.penalties };
    f.cards[i].push(card);
    st.played++; st.strokes += b.strokes;
    const d = b.strokes - h.par;
    if (d < 0) st.birdies++; else if (d === 0) st.pars++; else if (d === 1) st.bogeys++; else st.worse++;
    const g = golferById(s, m.ref)!;
    g.confidence = Math.max(5, Math.min(95, g.confidence + (d < 0 ? 5 : d === 0 ? 1.5 : d >= 2 ? -4 : -1) * (1.3 - g.attrs.mental / 120)));
    g.fatigue = Math.min(100, g.fatigue + (holeLength(h) / 400) * 6 * (1.3 - g.attrs.stamina / 100));
    if (d <= -2 && !f.tournament) msg(s, 'sport', `${g.first} ${g.last} réussit un ${d === -2 ? 'eagle' : 'albatros'} au trou n°${h.number} !`);
    if (b.strokes === 1) msg(s, 'sport', `Trou en un ! ${g.first} ${g.last} au trou n°${h.number}.`);
  });
  // usure du parcours
  h.cond.green = Math.max(0, h.cond.green - 0.05 * members.length);
  h.cond.fairway = Math.max(0, h.cond.fairway - 0.03 * members.length);
  h.cond.bunker = Math.max(0, h.cond.bunker - 0.06 * members.length);
  if (f.holeIdx + 1 >= f.holes) {
    f.state = 'done';
    finishRound(s, f, members);
    return;
  }
  f.holeIdx++;
  f.balls = [];
  f.state = 'to_next';
  const nh = holeAt(s, f.holeIdx);
  if (f.carts?.length && cartsToNextTee(s, f, members, nh.tee)) return;
  members.forEach((m, i) => { walkTo(s, m, [nh.tee[0] - 4 + i * 1.5, nh.tee[1] - 4], 'tee_wait'); });
}

function finishRound(s: GameState, f: Flight, members: Agent[]) {
  let par = 0; for (let i = 0; i < f.holes; i++) par += holeAt(s, i).par;
  const rating = s.rating ?? { cr: par * 2 - 1, slope: 113 };
  members.forEach((m, i) => {
    const g = golferById(s, m.ref)!;
    const score = f.cards[i].reduce((a, c) => a + c.strokes, 0);
    g.history.rounds++; g.history.holes += f.holes;
    g.history.last.unshift({ day: s.time.day, score, par, holes: f.holes });
    if (g.history.last.length > 12) g.history.last.pop();
    if (f.holes === 9) { g.history.best9 = g.history.best9 === null ? score : Math.min(g.history.best9, score); }
    else g.history.best18 = g.history.best18 === null ? score : Math.min(g.history.best18, score);
    const s18 = f.holes === 9 ? score * 2 : score;
    updateIndex(g, scoreDifferential(s18, rating.cr, rating.slope));
  });
}

// ---------------------------------------------------------------- voiturettes de location
const cartsOf = (s: GameState, f: Flight) => (f.carts ?? []).map((id) => s.vehicles.find((v) => v.id === id)).filter(Boolean) as Vehicle[];

/** place les joueurs assis dans leur voiturette (deux par voiturette) */
function seat(s: GameState, f: Flight, members: Agent[]) {
  const cs = cartsOf(s, f);
  members.forEach((m, i) => {
    const c = cs[Math.floor(i / 2)] ?? cs[0];
    if (!c || m.vehicle === undefined) return;
    const side = i % 2 ? -0.42 : 0.42;
    m.x = c.x + Math.cos(c.yaw) * side - Math.sin(c.yaw) * 0.1; m.z = c.z - Math.sin(c.yaw) * side - Math.cos(c.yaw) * 0.1; m.yaw = c.yaw; m.anim = 'ride';
  });
}

/** fait rouler le convoi ; renvoie true à l'arrivée */
function driveCarts(s: GameState, f: Flight, members: Agent[], dt: number) {
  const cs = cartsOf(s, f);
  if (!cs.length) return true;
  const lead = cs[0];
  const done = moveAlong(lead, dt);
  // les autres voiturettes suivent à 3,5 m
  cs.slice(1).forEach((c, k) => { c.yaw = lead.yaw; c.x = lead.x - Math.sin(lead.yaw) * 3.5 * (k + 1); c.z = lead.z - Math.cos(lead.yaw) * 3.5 * (k + 1); });
  seat(s, f, members);
  return done;
}

function goCarts(s: GameState, f: Flight, to: P2) {
  const lead = cartsOf(s, f)[0];
  if (!lead) return;
  lead.path = findPath(s.world, [lead.x, lead.z], to, vehicleCost) ?? [to]; lead.pathI = 0; lead.speed = 5.2; lead.state = 'driving';
}

/** sur le trou : on roule vers la prochaine balle à jouer quand elle est loin, sinon on marche */
function cartStep(s: GameState, f: Flight, members: Agent[], h: ReturnType<typeof holeAt>, dt: number): boolean {
  const lead = cartsOf(s, f)[0];
  if (!lead) return false;
  const riding = members.some((m) => m.vehicle !== undefined);
  if (riding) {
    if (driveCarts(s, f, members, dt)) for (const m of members) { m.vehicle = undefined; m.anim = 'idle'; }
    return true;
  }
  // prochaine balle à jouer : la plus éloignée du drapeau
  let far = -1, target: P2 | null = null;
  for (const b of f.balls) { if (b.holed || b.fromTee) continue; const d = Math.hypot(h.pin[0] - b.x, h.pin[1] - b.z); if (d > far) { far = d; target = [b.x, b.z]; } }
  if (!target) return false;
  const onGreen = f.balls.every((b) => b.holed || b.lie === Surf.Green || Math.hypot(h.pin[0] - b.x, h.pin[1] - b.z) < h.greenR + 6);
  let P: P2;
  if (onGreen) { const dx = h.tee[0] - h.green[0], dz = h.tee[1] - h.green[1], L = Math.hypot(dx, dz) || 1; P = [h.green[0] + (dx / L) * (h.greenR + 9) + (dz / L) * 8, h.green[1] + (dz / L) * (h.greenR + 9) - (dx / L) * 8]; }
  else { const dx = h.pin[0] - target[0], dz = h.pin[1] - target[1], L = Math.hypot(dx, dz) || 1; P = [target[0] - (dz / L) * 9, target[1] + (dx / L) * 9]; }
  if (Math.hypot(lead.x - P[0], lead.z - P[1]) < 30) return false;
  // tout le monde remonte en voiturette puis le convoi part
  let aboard = true;
  members.forEach((m) => {
    if (Math.hypot(m.x - lead.x, m.z - lead.z) > 2.2) { aboard = false; stepTo(s, m, [lead.x, lead.z], dt); }
  });
  if (!aboard) return true;
  for (const m of members) { m.vehicle = lead.id; m.path = null; }
  goCarts(s, f, P);
  return true;
}

/** au trou suivant en voiturette */
export function cartsToNextTee(s: GameState, f: Flight, members: Agent[], tee: P2) {
  const lead = cartsOf(s, f)[0];
  if (!lead) return false;
  for (const m of members) { m.vehicle = lead.id; m.state = 'play'; m.path = null; }
  goCarts(s, f, [tee[0] + 7, tee[1] + 5]);
  return true;
}

/** fin de partie : les voiturettes rentrent seules au garage */
function releaseCarts(s: GameState, f: Flight) {
  if (!f.carts?.length) return;
  const cb = findB(s, 'cartbarn');
  for (const c of cartsOf(s, f)) {
    c.flight = undefined;
    const to = cb ? door(cb) : [c.x, c.z] as P2;
    c.path = findPath(s.world, [c.x, c.z], to, vehicleCost) ?? [to]; c.pathI = 0; c.speed = 6; c.state = 'driving';
  }
  for (const id of f.members) { const a = agentById(s, id); if (a) a.vehicle = undefined; }
  f.carts = [];
}
