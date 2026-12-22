// État complet d'une partie (sérialisable) et création d'une nouvelle carrière.
import { Rng } from '../core/rng';
import { envById } from '../data/environments';
import { BuildingType, BUILDINGS } from '../data/buildings';
import { Role, ROLES } from '../data/staff';
import { World, rebuildOcc, clearTreesAround, levelPad, heightAt } from './world';
import { generateTerrain, RoadInfo } from './terrain';
import { playHole } from './golf';
import { layoutDomain } from './coursegen';
import { Hole, Course, P2 } from './course';
import { Golfer, generateGolfer, Segment } from './golfer';
import type { Ball, HoleCard, Shot, Wind } from './golf';
import { Surf } from './surfaces';
import { paintCircle } from './world';

export const SCHEMA = 1;

export type Mode = 'career' | 'sandbox' | 'scenario';

export interface Building {
  id: number; type: BuildingType; level: number;
  x: number; z: number; rot: number; w: number; d: number;
  built: number; condition: number; walkable?: boolean;
}

export interface Staff {
  id: number; role: Role; first: string; last: string; gender: 'm' | 'f'; age: number;
  skill: number; experience: number; salary: number; motivation: number; fatigue: number;
  shift: [number, number]; hired: number; look: { skin: string; hair: string };
}

export type AgentKind = 'golfer' | 'staff' | 'spectator';
export type Anim = 'idle' | 'walk' | 'address' | 'drive' | 'iron' | 'chip' | 'bunker' | 'putt' | 'sit' | 'mow' | 'ride' | 'work' | 'clap' | 'hidden';

export interface Agent {
  id: number; kind: AgentKind; ref: number;
  x: number; z: number; yaw: number;
  state: string; timer: number;
  path: P2[] | null; pathI: number; speed: number;
  /** cible du trajet en cours (évite de recalculer un chemin qui s'arrête avant la cible) */
  navTo?: P2;
  after?: string;
  anim: Anim; animT: number;
  vehicle?: number;
  flight?: number;
  group?: number;
  plan?: { practice: boolean; putting: boolean; bar: boolean; shop: boolean; rental: boolean; restaurant: boolean; cart?: boolean; holes?: number };
  spent: number; wait: number; arrived: number;
  bay?: number; seat?: number; task?: number;
  mood?: string;
}

export interface Vehicle {
  id: number; kind: 'car' | 'mower' | 'greensmower' | 'picker' | 'cart';
  x: number; z: number; yaw: number; color: string;
  path: P2[] | null; pathI: number; speed: number;
  state: 'parked' | 'driving' | 'working' | 'gone';
  spot?: number; driver?: number; group?: number; flight?: number;
  /** pour les machines : état mécanique 0..100 */
  wear?: number;
}

export interface ShotInProgress { member: number; start: number; phase: 'walk' | 'address' | 'swing' | 'flight'; shot?: Shot; addressEnd: number; swingEnd: number }

export interface Flight {
  id: number; members: number[]; golfers: number[]; holeIdx: number; holes: number;
  state: 'queue' | 'to_tee' | 'tee_wait' | 'play' | 'to_next' | 'done';
  balls: Ball[]; cards: HoleCard[][];
  queued: number; startedAt: number; waitSince: number; waitTotal: number;
  shot: ShotInProgress | null;
  shots: Shot[];
  tournament?: number;
  pace: number;
  /** voiturettes louées par la partie */
  carts?: number[];
}

export interface Weather {
  day: number; kind: WeatherKind; tMin: number; tMax: number; rain: number; windBase: number; windDir: number; fogMorning: boolean; storm: [number, number] | null; snow: boolean;
}
export type WeatherKind = 'sun' | 'cloud' | 'rain' | 'storm' | 'fog' | 'frost' | 'heat' | 'snow';

export interface LedgerMonth { y: number; m: number; rev: Record<string, number>; exp: Record<string, number> }
export interface Loan { id: number; principal: number; rate: number; monthly: number; remaining: number; label: string }

export interface DayStat {
  day: number; visitors: number; rounds: number; members: number; revenue: number; expenses: number; cash: number;
  satisfaction: number; reputation: number; turnedAway: number; avgWait: number; condition: number;
}

export interface Review { day: number; golfer: number; name: string; segment: Segment; score: number; text: string }

export interface TournamentEntry { golfer: number; name: string; nation: string; hcp: number; rounds: number[]; thru: number; total: number; toPar: number; status: 'waiting' | 'playing' | 'done' }
export interface Tournament {
  id: number; name: string; tier: 'club' | 'local' | 'regional' | 'national'; format: 'stroke';
  day: number; rounds: number; field: number; entryFee: number; purse: number; sponsor?: string;
  state: 'scheduled' | 'live' | 'done' | 'cancelled';
  entries: TournamentEntry[]; round: number; spectators: number; revenue: number; costs: number;
  winner?: string;
}

export interface Message { id: number; day: number; min: number; kind: 'info' | 'good' | 'bad' | 'money' | 'sport'; text: string }

export interface Prices {
  green9: number; green9we: number; green18?: number; membership: number; bucket: number; rental: number; cart: number; lesson: number; bar: number; shop: number; restaurant: number;
}

export interface Settings { irrigation: number; maintenance: number; greenSpeed: number; pinChange: boolean; marketing: Record<string, boolean> }

/** 1 : parvis de la 0.13.0 ; 2 : allées sans aucune coupure (0.13.1) */
export const PAVED = 2;

export interface GameState {
  /** version du tracé des allées (PAVED) : les parties plus anciennes sont remises en état une fois, à la reprise */
  paved?: number;
  schema: number;
  careerId?: string;
  version: string;
  seed: number;
  name: string;
  envId: string;
  mode: Mode;
  scenario?: string;
  created: number;
  time: { day: number; sec: number };
  world: World;
  road: RoadInfo;
  holes: Hole[];
  courses: Course[];
  buildings: Building[];
  staff: Staff[];
  golfers: Golfer[];
  agents: Agent[];
  vehicles: Vehicle[];
  flights: Flight[];
  weather: Weather[];
  cash: number;
  loans: Loan[];
  ledger: LedgerMonth[];
  prices: Prices;
  settings: Settings;
  reputation: number;
  satisfaction: number;
  stats: DayStat[];
  today: { visitors: number; rounds: number; members: number; turnedAway: number; satSum: number; satN: number; waitSum: number; waitN: number; rev: number; exp: number; schedule: { t: number; group: number[] }[]; lastStart: number; opened: boolean };
  reviews: Review[];
  tournaments: Tournament[];
  messages: Message[];
  candidates: Staff[];
  nextId: number;
  bankruptDays: number;
  gameOver?: string;
  holeStats: Record<number, { played: number; strokes: number; birdies: number; pars: number; bogeys: number; worse: number }>;
  rngState: number;
  wetness: number;
  snowCover: number;
  /** évaluation officielle du parcours (calculée par simulation) */
  prestige: number;
  rating?: { cr: number; slope: number; bogey: number; day: number; perHole: number[] };
}

export const DAY_SEC = 86400;
export const START_YEAR = 2027;

export function nextId(s: GameState) { return s.nextId++; }

export function buildingAt(s: GameState, type: BuildingType) { return s.buildings.find((b) => b.type === type); }

export function footprint(type: BuildingType, level: number) { const L = BUILDINGS[type].levels[Math.min(level, BUILDINGS[type].levels.length) - 1]; return { w: L.w, d: L.d }; }

export function addBuilding(s: GameState, type: BuildingType, x: number, z: number, rot: number, level = 1): Building {
  const f = footprint(type, level);
  const b: Building = { id: nextId(s), type, level, x, z, rot, w: f.w, d: f.d, built: s.time.day, condition: 100, walkable: BUILDINGS[type].walkable };
  s.buildings.push(b);
  rebuildOcc(s.world, s.buildings);
  clearTreesAround(s.world, b, 1);
  return b;
}

export interface NewGameOptions { envId: string; seed: number; name: string; mode: Mode; scenario?: string }

/** génère le terrain et le parcours ; un parcours injouable (trou trop punitif pour un scratch) est régénéré */
function generateFair(envId: string, seed: number) {
  const env = envById(envId);
  let best: { world: World; road: RoadInfo; L: ReturnType<typeof layoutDomain>; worst: number; seed: number } | null = null;
  for (let k = 0; k < 10 && !(best && k >= 4); k++) {
    const sd = seed + k * 7919;
    const { world, road } = generateTerrain(env, sd);
    let L: ReturnType<typeof layoutDomain>;
    try { L = layoutDomain(world, road, sd); } catch { continue; }
    const rng = new Rng(sd);
    const g = generateGolfer(rng, -1, 'occasional', { hcp: 0 });
    for (const a of Object.keys(g.attrs) as (keyof typeof g.attrs)[]) g.attrs[a] = 82;
    let worst = -9;
    for (const h of L.holes) {
      let t = 0;
      for (let r = 0; r < 6; r++) t += playHole(g, { w: world, hole: h, wind: { speed: 3, dir: r }, wet: 0.2, stimp: 9, pressure: 0, proRules: false, rng }).strokes;
      worst = Math.max(worst, t / 6 - h.par);
    }
    if (!best || worst < best.worst) best = { world, road, L, worst, seed: sd };
    if (worst < 1.1) break;
  }
  if (!best) throw new Error('Génération du domaine impossible');
  return best;
}

export function newGame(o: NewGameOptions): GameState {
  const env = envById(o.envId);
  const gen = generateFair(o.envId, o.seed);
  const { world, road, L } = gen;
  o = { ...o, seed: gen.seed };
  const rng = new Rng(o.seed * 31 + 7);
  const s: GameState = {
    schema: SCHEMA, version: __APP_VERSION__, seed: o.seed, name: o.name, envId: env.id, mode: o.mode, scenario: o.scenario, created: Date.now(),
    time: { day: 0, sec: 7.5 * 3600 },
    world, road, holes: L.holes, courses: [{ id: 1, name: 'Parcours du Domaine', holes: L.holes.map((h) => h.id) }],
    buildings: [], staff: [], golfers: [], agents: [], vehicles: [], flights: [], weather: [],
    cash: o.mode === 'sandbox' ? 5_000_000 : 180_000, loans: [], ledger: [],
    prices: { green9: Math.round(26 * env.economy.priceIndex), green9we: Math.round(32 * env.economy.priceIndex), membership: Math.round(780 * env.economy.priceIndex), bucket: 4, rental: 15, cart: 20, lesson: 45, bar: 1, shop: 1, restaurant: 1 },
    settings: { irrigation: 1, maintenance: 1, greenSpeed: 9, pinChange: true, marketing: {} },
    reputation: 40, satisfaction: 65, stats: [],
    today: { visitors: 0, rounds: 0, members: 0, turnedAway: 0, satSum: 0, satN: 0, waitSum: 0, waitN: 0, rev: 0, exp: 0, schedule: [], lastStart: -1e9, opened: false },
    reviews: [], tournaments: [], messages: [], candidates: [], nextId: 1000, bankruptDays: 0,
    holeStats: {}, prestige: 0, rngState: o.seed ^ 0xabcdef, wetness: 0.2, snowCover: 0, paved: PAVED,
  };
  addBuilding(s, 'clubhouse', L.clubhouse.x, L.clubhouse.z, 0);
  addBuilding(s, 'parking', L.parking.x, L.parking.z, 0);
  const pr = addBuilding(s, 'practice', L.practice.x, L.practice.z, L.practice.rot);
  void pr;
  addBuilding(s, 'putting', L.putting[0], L.putting[1], 0);
  addBuilding(s, 'barn', L.barn.x, L.barn.z, L.barn.rot);
  // les bâtiments de départ sont dégagés : aucun grand arbre ne les cache, quel que soit le côté d'où on regarde
  for (const b of s.buildings) clearTreesAround(world, b, 3, 0.25);
  // sol plan sous chacun (sinon il traverse le plancher ou recouvre les lignes du parking) : raccords d'abord, plateformes ensuite
  const alt = s.buildings.map((b) => heightAt(world, b.x, b.z));
  for (const blend of [8, 0.01]) s.buildings.forEach((b, n) => levelPad(world, b, blend, alt[n]));
  // revêtement du parking
  const pk = s.buildings.find((b) => b.type === 'parking')!;
  for (let dz = -pk.d / 2; dz <= pk.d / 2; dz += 2) for (let dx = -pk.w / 2; dx <= pk.w / 2; dx += 2) paintCircle(world, pk.x + dx, pk.z + dz, 1.5, Surf.Parking, { keep: [Surf.Water] });

  // personnel de départ
  const starters: Role[] = ['greenkeeper', 'greenkeeper', 'receptionist', 'barman', 'rangehand'];
  for (const r of starters) s.staff.push(makeStaff(s, rng, r, rng.range(45, 65)));
  // membres fondateurs et clientèle connue
  for (let i = 0; i < 46; i++) { const g = generateGolfer(rng, nextId(s), 'member'); g.memberSince = -rng.int(30, 3000); s.golfers.push(g); }
  const segs: Segment[] = ['occasional', 'occasional', 'beginner', 'family', 'retiree', 'tourist'];
  for (let i = 0; i < 60; i++) s.golfers.push(generateGolfer(rng, nextId(s), rng.pick(segs)));
  if (o.scenario === 'rescue') {
    s.cash = 35_000; s.reputation = 25;
    s.loans.push({ id: 1, principal: 240_000, rate: 0.055, monthly: 3900, remaining: 72, label: 'Prêt de l\'ancien propriétaire' });
    for (const h of s.holes) { h.cond.fairway = 38; h.cond.green = 42; h.cond.rough = 35; }
    s.golfers.splice(20, 26);
  }
  return s;
}

export function makeStaff(s: GameState, rng: Rng, role: Role, skill: number): Staff {
  const gender: 'm' | 'f' = rng.chance(0.45) ? 'f' : 'm';
  const g = generateGolfer(rng, 0, 'occasional', { nationBias: ['FR'] });
  const def = ROLES[role];
  const sk = Math.round(skill);
  return {
    id: nextId(s), role, first: gender === g.gender ? g.first : generateGolfer(rng, 0, gender === 'f' ? 'family' : 'occasional', { nationBias: ['FR'] }).first, last: g.last, gender, age: rng.int(20, 60),
    skill: sk, experience: Math.round(rng.range(0, 25)), salary: Math.round(def.salary * (0.75 + sk / 200) / 10) * 10,
    motivation: 70, fatigue: 0, shift: [...def.shift] as [number, number], hired: s.time.day, look: { skin: g.look.skin, hair: g.look.hair },
  };
}

export function msg(s: GameState, kind: Message['kind'], text: string) {
  s.messages.push({ id: nextId(s), day: s.time.day, min: Math.floor(s.time.sec / 60), kind, text });
  if (s.messages.length > 200) s.messages.splice(0, s.messages.length - 200);
}

export const golferById = (s: GameState, id: number) => s.golfers.find((g) => g.id === id);
export const agentById = (s: GameState, id: number) => s.agents.find((a) => a.id === id);
export const courseHoles = (s: GameState, c = s.courses[0]) => c.holes.map((id) => s.holes.find((h) => h.id === id)!).filter(Boolean);

export type { Wind };
