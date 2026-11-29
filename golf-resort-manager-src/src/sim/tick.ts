// Boucle de simulation : avance le temps, orchestre arrivées, personnages, parties, personnel, météo,
// ouverture et clôture des journées (charges, entretien, réputation, bilans), et simulation accélérée sans rendu.
import { clamp, Rng } from '../core/rng';
import { envById } from '../data/environments';
import type { GameState } from './state';
import { msg, courseHoles } from './state';
import { planDay, spawnGroup, updateVehicles, updateGolferAgent, finalizeVisit, moveAlong, separatePedestrians } from './agents';
import { updateFlights } from './flights';
import { updateStaff, staffDayClose, refreshCandidates } from './staffsim';
import { ensureForecast, todayWeather, currentConditions } from './weather';
import { dailyCosts, monthlyClose, checkBankruptcy, avgCondition, ledger } from './economy';
import { dateOf, sunTimes } from './calendar';
import { pinFor } from './coursegen';
import { startTournamentDay, updateLeaderboard, tournamentAgentTick } from './tournament';
import { BUILDINGS } from '../data/buildings';

const OPEN_H = 6;
const CLOSE_H = 21.5;

export function dayOpen(s: GameState) {
  ensureForecast(s);
  s.today = { visitors: 0, rounds: 0, members: 0, turnedAway: 0, satSum: 0, satN: 0, waitSum: 0, waitN: 0, rev: 0, exp: 0, schedule: [], lastStart: -1e9, opened: true };
  ledger(s);
  const r = new Rng(s.seed + s.time.day * 13);
  if (s.settings.pinChange) for (const h of s.holes) h.pin = pinFor(h, r);
  if (dateOf(s.time.day).wd === 1 || !s.candidates.length) refreshCandidates(s);
  const t = s.tournaments.find((x) => (x.state === 'scheduled' && x.day === s.time.day) || (x.state === 'live' && x.day + x.round === s.time.day));
  if (t) startTournamentDay(s, t);
  planDay(s);
  const w = todayWeather(s);
  if (w.kind === 'storm') msg(s, 'bad', 'Orages annoncés cet après-midi : le parcours sera évacué pendant l\'orage.');
  if (w.kind === 'snow') msg(s, 'bad', 'Neige : le parcours restera fermé aujourd\'hui.');
}

export function dayClose(s: GameState) {
  const w = todayWeather(s);
  // les derniers clients quittent le domaine
  for (const a of s.agents) if (a.kind === 'golfer' && a.state !== 'gone' && !a.flight) finalizeVisit(s, a);
  for (const a of s.agents) if (a.kind === 'golfer' && a.flight && s.flights.find((f) => f.id === a.flight && !f.tournament)) finalizeVisit(s, a);
  s.agents = [];
  s.vehicles = s.vehicles.filter((v) => v.kind !== 'car');
  for (const v of s.vehicles) { v.driver = undefined; if (v.state !== 'parked') { v.state = 'parked'; v.path = null; } }
  // les parties de compétition interrompues reprendront le lendemain (tour suivant)
  s.flights = [];
  dailyCosts(s, w);
  // pousse de l'herbe et usure : saison, pluie, chaleur, arrosage
  const env = envById(s.envId);
  const m = dateOf(s.time.day).m;
  const temp = env.climate.temp[m];
  const grow = clamp((temp - 4) / 14, 0.15, 1.3) * (1 + s.wetness * 0.35);
  const drought = w.tMax > 27 && w.rain < 2 ? (1.2 - s.settings.irrigation * 0.6) * clamp((w.tMax - 27) / 6, 0, 1.5) : 0;
  const maint = 0.7 + s.settings.maintenance * 0.3;
  for (const h of s.holes) {
    h.cond.green = clamp(h.cond.green - (8.5 * grow + Math.max(0, drought) * 8) / maint, 4, 100);
    h.cond.fairway = clamp(h.cond.fairway - (5 * grow + Math.max(0, drought) * 6) / maint, 4, 100);
    h.cond.rough = clamp(h.cond.rough - (2.6 * grow + Math.max(0, drought) * 3) / maint, 4, 100);
    h.cond.bunker = clamp(h.cond.bunker - (1.8 + w.rain * 0.15), 4, 100);
  }
  for (const b of s.buildings) b.condition = clamp(b.condition - 0.12, 20, 100);
  staffDayClose(s);
  // satisfaction et réputation
  const sat = s.today.satN ? s.today.satSum / s.today.satN : s.satisfaction;
  s.satisfaction = s.satisfaction * 0.85 + sat * 0.15;
  s.prestige *= 0.997;
  const target = reputationTarget(s);
  s.reputation = clamp(s.reputation + (target - s.reputation) * 0.012 + (s.today.satN ? (sat - 60) * 0.004 : 0), 0, 1000);
  s.stats.push({
    day: s.time.day, visitors: s.today.visitors, rounds: s.today.rounds, members: s.golfers.filter((g) => g.member).length, revenue: Math.round(s.today.rev), expenses: Math.round(s.today.exp),
    cash: Math.round(s.cash), satisfaction: Math.round(sat), reputation: Math.round(s.reputation), turnedAway: s.today.turnedAway, avgWait: s.today.waitN ? Math.round(s.today.waitSum / s.today.waitN) : 0, condition: Math.round(avgCondition(s)),
  });
  if (s.stats.length > 3700) s.stats.shift();
  // départs des membres insatisfaits (fin de mois)
  const next = dateOf(s.time.day + 1);
  if (next.d === 1) {
    const r = new Rng(s.rngState ^ 0x99);
    for (const g of s.golfers) if (g.member && (g.satisfaction < 45 && r.chance(0.25) || s.prices.membership > g.budget * 34 && r.chance(0.15))) { g.member = false; msg(s, 'bad', `${g.first} ${g.last} ne renouvelle pas son abonnement.`); }
    // nouveaux adhérents attirés par la réputation
    const room = Math.max(0, courseHoles(s).length * 14 - s.golfers.filter((g) => g.member).length);
    const joins = Math.min(room, Math.max(0, Math.round((s.satisfaction - 58) / 8 + s.reputation / 220 - s.prices.membership / 900 + r.gauss())));
    let n = 0;
    for (const g of s.golfers) { if (n >= joins) break; if (!g.member && g.satisfaction > 66 && g.history.visits >= 2) { g.member = true; g.memberSince = s.time.day; g.habits.perWeek = Math.max(0.9, g.habits.perWeek); n++; } }
    if (n) msg(s, 'good', `${n} nouvel${n > 1 ? 'les' : 'le'} adhésion${n > 1 ? 's' : ''} ce mois-ci.`);
    s.rngState = r.s;
  }
  checkBankruptcy(s);
  // jour suivant
  s.time.day++;
  s.time.sec = OPEN_H * 3600;
  if (dateOf(s.time.day).d === 1) monthlyClose(s);
  s.today.opened = false;
}

/** réputation visée : satisfaction réelle, qualité et état du parcours, infrastructures, compétitions */
export function reputationTarget(s: GameState) {
  const holes = courseHoles(s).length;
  const holesBonus = holes >= 36 ? 260 : holes >= 27 ? 200 : holes >= 18 ? 140 : 0;
  let fac = 0;
  for (const b of s.buildings) fac += (b.level * (BUILDINGS[b.type].category === 'technique' ? 4 : 12));
  const cond = avgCondition(s);
  const base = (s.satisfaction - 45) * 5 + (cond - 50) * 2.2 + fac + holesBonus + s.prestige;
  const cap = 330 + holesBonus * 2 + fac * 2.5 + s.prestige * 1.5;
  return clamp(base, 0, Math.min(1000, cap));
}

/** pas de simulation (dt en secondes de jeu, ≤ 2 s pour la stabilité) */
export function step(s: GameState, dt: number) {
  if (s.gameOver) return;
  if (!s.today.opened) dayOpen(s);
  s.time.sec += dt;
  // arrivées programmées
  while (s.today.schedule.length && s.today.schedule[0].t <= s.time.sec) spawnGroup(s, s.today.schedule.shift()!.group);
  updateVehicles(s, dt);
  for (const a of s.agents) {
    if (a.kind === 'golfer') { if (!tournamentAgentTick(s, a, dt)) updateGolferAgent(s, a, dt); }
    else if (a.kind === 'spectator') { if (a.state === 'walk' && moveAlong(a, dt)) { a.state = a.after ?? 'watch'; a.anim = 'idle'; if (a.after === 'gone') a.state = 'gone'; } }
  }
  updateFlights(s, dt);
  updateStaff(s, dt);
  updateLeaderboard(s);
  separatePedestrians(s, dt);
  s.agents = s.agents.filter((a) => a.state !== 'gone');
  // humidité du sol et neige (chaque minute de jeu)
  if (Math.floor(s.time.sec / 60) !== Math.floor((s.time.sec - dt) / 60)) weatherMinute(s);
  if (s.time.sec >= CLOSE_H * 3600 && !s.agents.some((a) => a.kind === 'golfer' && a.state !== 'wait_car')) dayClose(s);
  else if (s.time.sec >= 23.5 * 3600) dayClose(s);
}

function weatherMinute(s: GameState) {
  const c = currentConditions(s);
  const w = todayWeather(s);
  if (c.raining) s.wetness = clamp(s.wetness + (w.rain / 600) * (c.storm ? 2 : 1), 0, 1);
  else s.wetness = clamp(s.wetness - 0.0007 * clamp((c.temp + 4) / 20, 0.15, 1.8), 0, 1);
  if (w.snow && c.temp < 2) s.snowCover = clamp(s.snowCover + 0.004, 0, 1);
  else s.snowCover = clamp(s.snowCover - (c.temp > 2 ? 0.002 * c.temp : 0.0002), 0, 1);
  // golfeurs pris par l'orage : ils attendent à l'abri (comptabilisé comme attente)
}

/** avance jusqu'à une heure donnée sans rendu (simulation accélérée) — renvoie false si interrompu */
export function fastForward(s: GameState, untilAbs: number, budgetMs = 12000) {
  const t0 = performance.now();
  while (s.time.day * 86400 + s.time.sec < untilAbs && !s.gameOver) {
    // la nuit et les heures creuses sans personne sur le domaine passent par grands pas
    const busy = s.agents.length > 0 || s.today.schedule.length > 0;
    step(s, busy ? 2 : 30);
    if (performance.now() - t0 > budgetMs) return false;
  }
  return true;
}

export function skipToNextDay(s: GameState) {
  const target = (s.time.day + 1) * 86400 + 7.75 * 3600;
  return fastForward(s, target, 60000);
}

export function isNight(s: GameState) { const { rise, set } = sunTimes(s.time.day); const h = s.time.sec / 3600; return h < rise - 0.3 || h > set + 0.4; }
