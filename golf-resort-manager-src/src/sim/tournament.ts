// Compétitions : catalogue par niveau, conditions de candidature, journée de compétition jouée réellement
// sur le parcours (départs, spectateurs), classement en direct, simulation instantanée, dotations et réputation.
import { Rng } from '../core/rng';
import type { Agent, GameState, Tournament, TournamentEntry, Flight } from './state';
import { nextId, msg, courseHoles, golferById } from './state';
import { generateGolfer, Golfer, fullName } from './golfer';
import { playHole, ShotEnv } from './golf';
import { findB, door } from './places';
import { walkTo, WALK } from './agents';
import { earn, spend, avgCondition, fmtEur } from './economy';
import { holeAt, stimpOf } from './flights';
import { currentConditions } from './weather';
import { BUILDINGS } from '../data/buildings';
import { fmtDate } from './calendar';

export interface TourDef { tier: Tournament['tier']; name: string; field: number; rounds: number; holes: number; entry: number; purse: number; minRep: number; hcp: [number, number]; spectators: number; ticket: number; organisation: number; sponsor: number; prestige: number }

export const TOUR_DEFS: TourDef[] = [
  { tier: 'club', name: 'Coupe du Club', field: 24, rounds: 1, holes: 9, entry: 20, purse: 600, minRep: 0, hcp: [4, 30], spectators: 12, ticket: 0, organisation: 400, sponsor: 0, prestige: 6 },
  { tier: 'local', name: 'Trophée du Domaine', field: 36, rounds: 1, holes: 18, entry: 45, purse: 3000, minRep: 90, hcp: [0, 18], spectators: 40, ticket: 0, organisation: 1800, sponsor: 2500, prestige: 18 },
  { tier: 'regional', name: 'Grand Prix régional', field: 48, rounds: 1, holes: 18, entry: 70, purse: 12000, minRep: 220, hcp: [-2, 8], spectators: 160, ticket: 8, organisation: 7500, sponsor: 12000, prestige: 45 },
  { tier: 'national', name: 'Championnat national amateur', field: 60, rounds: 2, holes: 18, entry: 110, purse: 40000, minRep: 420, hcp: [-4, 3], spectators: 600, ticket: 15, organisation: 26000, sponsor: 45000, prestige: 110 },
];

export interface Requirement { ok: boolean; label: string }
export function requirements(s: GameState, d: TourDef): Requirement[] {
  const pk = findB(s, 'parking');
  const cap = pk ? BUILDINGS.parking.levels[pk.level - 1].capacity : 0;
  const ch = findB(s, 'clubhouse');
  const req: Requirement[] = [
    { ok: s.reputation >= d.minRep, label: `Réputation ≥ ${d.minRep}` },
    { ok: avgCondition(s) >= (d.tier === 'club' ? 0 : d.tier === 'local' ? 55 : d.tier === 'regional' ? 70 : 82), label: `État du parcours ≥ ${d.tier === 'club' ? 0 : d.tier === 'local' ? 55 : d.tier === 'regional' ? 70 : 82} %` },
  ];
  if (d.tier !== 'club') req.push({ ok: !!findB(s, 'practice'), label: 'Practice' });
  if (d.tier === 'regional' || d.tier === 'national') {
    req.push({ ok: cap >= 48, label: 'Parking de 48 places' });
    req.push({ ok: s.staff.some((x) => x.role === 'security'), label: 'Agent de sécurité' });
    req.push({ ok: (ch?.level ?? 0) >= 2, label: 'Club-house niveau 2' });
  }
  if (d.tier === 'national') {
    req.push({ ok: courseHoles(s).length >= 18, label: 'Parcours de 18 trous' });
    req.push({ ok: !!findB(s, 'brasserie'), label: 'Restauration sur place' });
    req.push({ ok: s.staff.filter((x) => x.role === 'security').length >= 2, label: 'Deux agents de sécurité' });
  }
  return req;
}

export function scheduleTournament(s: GameState, tier: Tournament['tier'], day: number): string | null {
  const d = TOUR_DEFS.find((x) => x.tier === tier)!;
  if (requirements(s, d).some((r) => !r.ok)) return 'Conditions non remplies';
  if (day <= s.time.day) return 'La date doit être dans le futur';
  if (s.tournaments.some((t) => t.state === 'scheduled' && Math.abs(t.day - day) < d.rounds + 1)) return 'Une compétition est déjà prévue à cette date';
  const t: Tournament = {
    id: nextId(s), name: `${d.name} ${new Date(Date.UTC(2027, 2, 1) + day * 864e5).getUTCFullYear()}`, tier, format: 'stroke', day, rounds: d.rounds, field: d.field, entryFee: d.entry, purse: d.purse,
    sponsor: d.sponsor ? 'Partenaires régionaux' : undefined, state: 'scheduled', entries: [], round: 0, spectators: 0, revenue: 0, costs: 0,
  };
  s.tournaments.push(t);
  msg(s, 'sport', `${t.name} programmé le ${fmtDate(day, true)}.`);
  return null;
}

/** inscrits : membres du club pour la Coupe, amateurs invités sinon */
function buildField(s: GameState, t: Tournament, r: Rng): Golfer[] {
  const d = TOUR_DEFS.find((x) => x.tier === t.tier)!;
  const out: Golfer[] = [];
  if (t.tier === 'club') {
    const members = s.golfers.filter((g) => g.member).sort(() => r.next() - 0.5);
    out.push(...members.slice(0, d.field));
  }
  while (out.length < d.field) {
    const g = generateGolfer(r, nextId(s), t.tier === 'national' ? 'international' : 'occasional', { hcp: r.range(d.hcp[0], d.hcp[1]) });
    g.member = false; g.habits.perWeek = 0; g.lastVisit = s.time.day;
    s.golfers.push(g);
    out.push(g);
  }
  return out;
}

export function startTournamentDay(s: GameState, t: Tournament) {
  const r = new Rng(s.seed ^ t.id);
  const d = TOUR_DEFS.find((x) => x.tier === t.tier)!;
  if (t.state === 'scheduled') {
    const field = buildField(s, t, r);
    t.entries = field.map((g) => ({ golfer: g.id, name: fullName(g), nation: g.nation, hcp: g.hcp, rounds: [], thru: 0, total: 0, toPar: 0, status: 'waiting' }));
    t.state = 'live'; t.round = 1;
    earn(s, 'tournaments', t.entryFee * t.entries.length);
    if (d.sponsor) earn(s, 'sponsors', d.sponsor * (0.7 + s.reputation / 1500));
    spend(s, 'other', d.organisation); t.costs += d.organisation;
    msg(s, 'sport', `Début du ${t.name} : ${t.entries.length} joueurs au départ.`);
  } else { t.round++; for (const e of t.entries) { e.thru = 0; e.status = 'waiting'; } }
  // spectateurs payants
  const spect = Math.round(d.spectators * (0.6 + s.reputation / 700) * (currentConditions(s).raining ? 0.5 : 1));
  t.spectators = spect;
  if (d.ticket) { earn(s, 'tickets', spect * d.ticket); t.revenue += spect * d.ticket; }
  // parties de trois, les meilleurs partent en dernier
  const order = t.round === 1 ? [...t.entries].sort((a, b) => b.hcp - a.hcp) : [...t.entries].sort((a, b) => b.total - a.total);
  const pk = findB(s, 'parking') ?? findB(s, 'clubhouse')!;
  const holes = d.holes === 9 ? courseHoles(s).length : Math.max(courseHoles(s).length, 18);
  for (let i = 0; i < order.length; i += 3) {
    const grp = order.slice(i, i + 3);
    const members: Agent[] = grp.map((e, k) => ({ id: nextId(s), kind: 'golfer', ref: e.golfer, x: pk.x - 8 + k * 2, z: pk.z, yaw: 0, state: 'arrived', timer: 0, path: null, pathI: 0, speed: WALK, anim: 'idle', animT: 0, spent: 0, wait: 0, arrived: s.time.sec, group: -t.id }));
    const f: Flight = { id: nextId(s), members: members.map((m) => m.id), golfers: grp.map((e) => e.golfer), holeIdx: 0, holes, state: 'queue', balls: [], cards: grp.map(() => []), queued: s.time.sec, startedAt: 0, waitSince: s.time.sec, waitTotal: 0, shot: null, shots: [], tournament: t.id, pace: 1 };
    for (const m of members) { m.flight = f.id; m.state = 'tour_wait'; m.timer = (i / 3) * 9 * 60; s.agents.push(m); }
    s.flights.push(f);
  }
  // spectateurs autour du dernier green et du club-house
  const last = holeAt(s, courseHoles(s).length - 1);
  const nSp = Math.min(70, Math.round(spect / 6));
  for (let k = 0; k < nSp; k++) {
    const a = r.range(0, Math.PI * 2), rr = last.greenR + r.range(7, 14);
    const g = generateGolfer(r, 0, 'family');
    s.golfers.push({ ...g, id: nextId(s), member: false, habits: { ...g.habits, perWeek: 0 } });
    const ag: Agent = { id: nextId(s), kind: 'spectator', ref: s.golfers[s.golfers.length - 1].id, x: pk.x + r.range(-10, 10), z: pk.z + r.range(-5, 5), yaw: 0, state: 'walk', timer: 0, path: null, pathI: 0, speed: WALK, anim: 'walk', animT: 0, spent: 0, wait: 0, arrived: s.time.sec };
    walkTo(s, ag, [last.green[0] + Math.cos(a) * rr, last.green[1] + Math.sin(a) * rr], 'watch');
    ag.state = 'walk'; ag.yaw = a + Math.PI;
    s.agents.push(ag);
  }
}

/** mise à jour du classement à partir des cartes de score */
export function updateLeaderboard(s: GameState) {
  for (const t of s.tournaments) {
    if (t.state !== 'live') continue;
    for (const f of s.flights) {
      if (f.tournament !== t.id) continue;
      f.golfers.forEach((gid, i) => {
        const e = t.entries.find((x) => x.golfer === gid); if (!e) return;
        const card = f.cards[i];
        const strokes = card.reduce((a, c) => a + c.strokes, 0);
        let par = 0; for (let k = 0; k < card.length; k++) par += holeAt(s, k).par;
        const prev = e.rounds.slice(0, t.round - 1);
        e.thru = card.length;
        e.total = prev.reduce((a, b) => a + b, 0) + strokes;
        e.toPar = prev.reduce((a, b) => a + b, 0) - prevPar(s, t, prev.length) + (strokes - par);
        e.status = card.length >= f.holes ? 'done' : f.state === 'queue' || f.state === 'tee_wait' && card.length === 0 ? 'waiting' : 'playing';
        if (e.status === 'done' && e.rounds.length < t.round) e.rounds.push(strokes);
      });
    }
    const allDone = t.entries.every((e) => e.rounds.length >= t.round);
    if (allDone) endRound(s, t);
  }
}

function prevPar(s: GameState, t: Tournament, n: number) {
  const d = TOUR_DEFS.find((x) => x.tier === t.tier)!;
  const holes = d.holes === 9 ? courseHoles(s).length : Math.max(18, courseHoles(s).length);
  let par = 0; for (let k = 0; k < holes; k++) par += holeAt(s, k).par;
  return par * n;
}

export function sortedEntries(t: Tournament) {
  return [...t.entries].sort((a, b) => a.toPar - b.toPar || b.thru - a.thru);
}

function endRound(s: GameState, t: Tournament) {
  // fin du tour : les joueurs quittent le parcours
  for (const f of s.flights) if (f.tournament === t.id) {
    f.state = 'done';
    for (const id of f.members) { const a = s.agents.find((x) => x.id === id); if (a && a.state !== 'gone') { const ch = findB(s, 'clubhouse'); if (ch) walkTo(s, a, door(ch), 'gone'); else a.state = 'gone'; } }
  }
  if (t.round < t.rounds) { msg(s, 'sport', `${t.name} : fin du tour ${t.round}. Leader : ${sortedEntries(t)[0]?.name}.`); return; }
  t.state = 'done';
  const ranking = sortedEntries(t);
  t.winner = ranking[0]?.name;
  const share = [0.36, 0.22, 0.15, 0.12, 0.08, 0.07];
  const prizes = Math.round(t.purse);
  spend(s, 'prizes', prizes); t.costs += prizes;
  void share;
  const d = TOUR_DEFS.find((x) => x.tier === t.tier)!;
  const quality = avgCondition(s) / 100;
  s.prestige += d.prestige * (0.6 + quality * 0.6);
  for (const a of s.agents) if (a.kind === 'spectator') { const pk = findB(s, 'parking'); if (pk) walkTo(s, a, [pk.x, pk.z + 6], 'gone'); else a.state = 'gone'; }
  const w = ranking[0];
  if (w) msg(s, 'sport', `${w.name} remporte le ${t.name} (${w.total} coups, ${w.toPar > 0 ? '+' + w.toPar : w.toPar === 0 ? 'par' : w.toPar}). Dotation versée : ${fmtEur(prizes)}.`);
}

/** termine instantanément la compétition avec le même moteur de jeu (coup par coup, sans affichage) */
export function simulateRest(s: GameState, t: Tournament) {
  const r = new Rng(s.rngState ^ 0x7777);
  const c = currentConditions(s);
  for (const f of s.flights) {
    if (f.tournament !== t.id) continue;
    f.golfers.forEach((gid, i) => {
      const g = golferById(s, gid); if (!g) return;
      while (f.cards[i].length < f.holes) {
        const h = holeAt(s, f.cards[i].length);
        const env: ShotEnv = { w: s.world, hole: h, wind: c.wind, wet: s.wetness, stimp: stimpOf(s, h.cond.green), pressure: t.tier === 'club' ? 0.3 : 0.55, proRules: t.tier !== 'club', rng: r };
        f.cards[i].push(playHole(g, env));
      }
    });
    f.shot = null;
  }
  updateLeaderboard(s);
  while (t.state === 'live') { startTournamentDay(s, t); for (const f of s.flights) if (f.tournament === t.id && f.cards.every((cc) => cc.length === 0)) f.state = 'queue'; simulateRest(s, t); }
  s.flights = s.flights.filter((f) => f.tournament !== t.id || f.state !== 'done');
  s.rngState = r.s;
}

export function tournamentAgentTick(s: GameState, a: Agent, dt: number) {
  if (a.state === 'tour_wait') {
    a.timer -= dt;
    if (a.timer <= 0) { const h = courseHoles(s)[0]; walkTo(s, a, [h.tee[0] - 4 + (a.id % 3) * 1.6, h.tee[1] - 4], 'tee_wait'); }
    return true;
  }
  return false;
}

export const tourDef = (t: Tournament) => TOUR_DEFS.find((x) => x.tier === t.tier)!;
export type { TournamentEntry };
