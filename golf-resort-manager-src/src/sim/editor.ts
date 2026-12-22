// Outils de construction et d'architecture : bâtiments (pose, amélioration, démolition), achat de parcelles,
// peinture des surfaces de jeu, terraformage, plantations, création et modification des trous. Tout est payant
// en carrière et vérifié (terrain possédé, eau, chevauchements, pente).
import { paveHub } from './garden';
import { BUILDINGS, BuildingType } from '../data/buildings';
import { envById, TREE_KINDS, TreeSpecies } from '../data/environments';
import type { GameState, Building } from './state';
import { addBuilding, msg, courseHoles, nextId } from './state';
import { Surf } from './surfaces';
import { World, N, CELL, SN, SCELL, PN, PARCEL, NO_WATER, heightAt, ownedAt, paintCircle, sculpt, rebuildOcc, hIdx, inWorld, clearTreesAround, treeClearance, levelPad, footprintGap } from './world';
import { spend, earn, fmtEur } from './economy';
import { clearTrees, paintHole, paintPath, Hole, P2, newCondition, holeLength, autoPar, paintBlob } from './course';
import { door } from './places';

export const SURF_COST: Partial<Record<Surf, number>> = {
  [Surf.Fairway]: 4, [Surf.Green]: 14, [Surf.Tee]: 7, [Surf.Bunker]: 9, [Surf.Water]: 18, [Surf.Rough]: 1.2, [Surf.DeepRough]: 1, [Surf.Path]: 6, [Surf.Meadow]: 0.6, [Surf.Flowers]: 7, [Surf.Fringe]: 5,
};
export const PAINTABLE: Surf[] = [Surf.Fairway, Surf.Green, Surf.Fringe, Surf.Tee, Surf.Bunker, Surf.Rough, Surf.DeepRough, Surf.Water, Surf.Path, Surf.Flowers, Surf.Meadow];
export const TREE_COST = 45, TREE_REMOVE = 25, SCULPT_COST = 3.2;

const free = (s: GameState) => s.mode === 'sandbox';
function pay(s: GameState, cat: string, amount: number) { if (!free(s)) spend(s, cat, amount); }
function canPay(s: GameState, amount: number) { return free(s) || s.cash - amount > -60000; }

export function parcelPrice(s: GameState) { return Math.round(12000 * 0.4096 * envById(s.envId).economy.landPrice / 100) * 100; }

// ---------------------------------------------------------------- bâtiments
export function canPlace(s: GameState, type: BuildingType, x: number, z: number, rot: number, ignore?: number): { ok: boolean; reason: string } {
  const def = BUILDINGS[type];
  if (def.unique && s.buildings.some((b) => b.type === type && b.id !== ignore)) return { ok: false, reason: `Un seul ${def.name.toLowerCase()} par domaine` };
  const L = def.levels[0];
  const [hw, hd] = rot % 2 ? [L.d / 2, L.w / 2] : [L.w / 2, L.d / 2];
  const w = s.world;
  // le parking et le putting se traversent à pied mais restent occupés : on ne bâtit pas dessus
  const over = s.buildings.find((b) => b.id !== ignore && footprintGap(b, { x, z, w: L.w, d: L.d, rot }) < 1.5);
  if (over) return { ok: false, reason: `Trop près d'un autre bâtiment (${BUILDINGS[over.type].name.toLowerCase()})` };
  let hmin = Infinity, hmax = -Infinity;
  for (let dz = -hd; dz <= hd + 0.01; dz += 2) for (let dx = -hw; dx <= hw + 0.01; dx += 2) {
    const px = x + dx, pz = z + dz;
    if (!inWorld(px, pz) || !ownedAt(w, px, pz)) return { ok: false, reason: 'Terrain hors du domaine : achetez la parcelle' };
    const i = Math.floor(px / CELL), j = Math.floor(pz / CELL);
    if (w.water[j * N + i] !== NO_WATER) return { ok: false, reason: 'Impossible de construire sur l\'eau' };
    const o = w.occ[j * N + i];
    if (o >= 0 && o !== ignore) return { ok: false, reason: 'Emplacement occupé par un bâtiment' };
    const sf = w.surf[Math.floor(pz / SCELL) * SN + Math.floor(px / SCELL)];
    if (sf === Surf.Green || sf === Surf.Tee || sf === Surf.Fairway || sf === Surf.Bunker || sf === Surf.Road) return { ok: false, reason: 'Ne pas construire sur le parcours ou la route' };
    const h = heightAt(w, px, pz); hmin = Math.min(hmin, h); hmax = Math.max(hmax, h);
  }
  if (hmax - hmin > 7) return { ok: false, reason: 'Terrain trop pentu' };
  for (const h of courseHoles(s)) for (const p of [h.tee, h.green]) if (Math.hypot(p[0] - x, p[1] - z) < Math.max(hw, hd) + 16) return { ok: false, reason: 'Trop proche d\'un départ ou d\'un green' };
  if (!canPay(s, L.cost)) return { ok: false, reason: `Trésorerie insuffisante (${fmtEur(L.cost)})` };
  return { ok: true, reason: `${fmtEur(L.cost)}` };
}

/** terrasse le sol d'un bâtiment (cercle adouci puis plateforme plane) sans déniveler ceux d'à côté */
function terrace(s: GameState, b: { id?: number; x: number; z: number; w: number; d: number; rot: number }, margin: number) {
  const w = s.world;
  const near = s.buildings.filter((o) => o.id !== b.id && footprintGap(o, b) < 40).map((o) => [o, heightAt(w, o.x, o.z)] as const);
  // presque collé à un autre : même hauteur que lui, les deux partagent les mêmes mailles de terrain
  const next = near.filter(([o]) => footprintGap(o, b) < 12).sort((p, q) => footprintGap(p[0], b) - footprintGap(q[0], b))[0];
  const h = next ? next[1] : heightAt(w, b.x, b.z);
  sculpt(w, b.x, b.z, Math.hypot(b.w, b.d) / 2 + margin, 'flatten', 1, h);
  levelPad(w, b, 8, h);
  for (const [o, ho] of near) levelPad(w, o, 0.01, ho);
}

export function placeBuilding(s: GameState, type: BuildingType, x: number, z: number, rot: number): string | null {
  const c = canPlace(s, type, x, z, rot);
  if (!c.ok) return c.reason;
  const def = BUILDINGS[type], L = def.levels[0];
  const w = s.world;
  const r = Math.hypot(L.w, L.d) / 2;
  // terrassement : plateforme à la hauteur moyenne, arbres abattus
  terrace(s, { x, z, w: L.w, d: L.d, rot }, 3);
  clearTrees(w, x, z, r + 2);
  if (type === 'parking') for (let dz = -L.d / 2; dz <= L.d / 2; dz += 2) for (let dx = -L.w / 2; dx <= L.w / 2; dx += 2) paintCircle(w, x + (rot % 2 ? dz : dx), z + (rot % 2 ? dx : dz), 1.5, Surf.Parking, { keep: [Surf.Water] });
  if (type === 'putting') paintBlob(w, x, z, Math.min(L.w, L.d) / 2 - 1, Surf.Green, s.buildings.length + 3, [Surf.Water, Surf.Road]);
  pay(s, 'construction', L.cost);
  const b = addBuilding(s, type, x, z, rot);
  // chemin d'accès depuis le club-house
  const ch = s.buildings.find((q) => q.type === 'clubhouse');
  if (ch && b.type !== 'clubhouse' && !b.walkable && type !== 'solar' && type !== 'reservoir') { paintPath(w, door(ch), door(b)); for (const o of s.buildings) if (Math.hypot(o.x - x, o.z - z) < 150) levelPad(w, o, 0.01); }
  msg(s, 'info', `${def.name} construit${type === 'brasserie' || type === 'parking' || type === 'practice' ? '' : ''} (${fmtEur(L.cost)}).`);
  return null;
}

export function upgradeCost(b: Building) { const def = BUILDINGS[b.type]; return b.level < def.levels.length ? def.levels[b.level].cost : null; }

/** place la plus proche (10 m au plus) où le bâtiment tient avec ses dimensions actuelles, à 1,5 m au moins de ses voisins */
function roomFor(s: GameState, b: Building): [number, number] | null {
  const [hw, hd] = b.rot % 2 ? [b.d / 2, b.w / 2] : [b.w / 2, b.d / 2], w = s.world;
  const others = s.buildings.filter((o) => o.id !== b.id);
  // un voisin déjà plus proche que 1,5 m avant les travaux peut le rester, sans jamais se chevaucher
  const fits = (x: number, z: number, gap: number) => {
    if (others.some((o) => { const g = footprintGap(o, { ...b, x, z }); return g <= 0 || g < gap; })) return false;
    for (let dz = -hd; dz <= hd; dz += 2) for (let dx = -hw; dx <= hw; dx += 2) {
      const px = x + dx, pz = z + dz, k = Math.floor(pz / CELL) * N + Math.floor(px / CELL), f = w.surf[Math.floor(pz / SCELL) * SN + Math.floor(px / SCELL)];
      if (!ownedAt(w, px, pz) || w.water[k] !== NO_WATER) return false;
      if ((x !== b.x || z !== b.z) && (f === Surf.Road || f === Surf.Green || f === Surf.Tee || f === Surf.Bunker || f === Surf.Fairway)) return false;
    }
    return true;
  };
  const tries: [number, number][] = [];
  // le parking (voitures garées), le practice (aire tracée au sol) et les greens ne se déplacent pas
  if (b.walkable || b.type === 'practice') tries.push([0, 0]);
  else for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) if (Math.hypot(dx, dz) <= 10) tries.push([dx, dz]);
  tries.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
  for (const gap of [1.5, 0]) for (const [dx, dz] of tries) if (fits(b.x + dx, b.z + dz, gap)) return [b.x + dx, b.z + dz];
  return null;
}

export function upgradeBuilding(s: GameState, id: number): string | null {
  const b = s.buildings.find((x) => x.id === id); if (!b) return 'Bâtiment introuvable';
  const def = BUILDINGS[b.type];
  if (b.level >= def.levels.length) return 'Niveau maximal atteint';
  const L = def.levels[b.level];
  if (!canPay(s, L.cost)) return `Trésorerie insuffisante (${fmtEur(L.cost)})`;
  // l'agrandissement doit tenir sur le terrain ; un voisin trop proche décale un peu le bâtiment plutôt que de l'interdire
  const old = { x: b.x, z: b.z, w: b.w, d: b.d };
  b.w = L.w; b.d = L.d;
  const at = roomFor(s, b);
  if (!at) { Object.assign(b, old); return 'Pas assez de place pour agrandir ce bâtiment'; }
  b.x = at[0]; b.z = at[1];
  pay(s, 'construction', L.cost);
  b.level++; b.condition = 100;
  terrace(s, b, 2);
  clearTrees(s.world, b.x, b.z, Math.hypot(b.w, b.d) / 2 + 2);
  clearTreesAround(s.world, b, 1);
  if (b.type === 'parking') for (let dz = -b.d / 2; dz <= b.d / 2; dz += 2) for (let dx = -b.w / 2; dx <= b.w / 2; dx += 2) paintCircle(s.world, b.x + (b.rot % 2 ? dz : dx), b.z + (b.rot % 2 ? dx : dz), 1.5, Surf.Parking, { keep: [Surf.Water] });
  rebuildOcc(s.world, s.buildings);
  if (b.type === 'clubhouse') paveHub(s.world, b); // le parvis et l'allée du tour suivent la nouvelle taille
  msg(s, 'good', `${def.name} amélioré : ${L.label}.`);
  return null;
}

export function demolish(s: GameState, id: number): string | null {
  const b = s.buildings.find((x) => x.id === id); if (!b) return 'Bâtiment introuvable';
  if (b.type === 'clubhouse') return 'Le club-house ne peut pas être démoli';
  if (s.agents.some((a) => a.kind === 'golfer' && (a.state === 'shop' || a.state === 'practice'))) { /* les clients présents partent simplement */ }
  const def = BUILDINGS[b.type];
  let refund = 0; for (let k = 0; k < b.level; k++) refund += def.levels[k].cost * 0.25;
  s.buildings = s.buildings.filter((x) => x !== b);
  rebuildOcc(s.world, s.buildings);
  if (b.type === 'parking') for (let dz = -b.d / 2; dz <= b.d / 2; dz += 2) for (let dx = -b.w / 2; dx <= b.w / 2; dx += 2) paintCircle(s.world, b.x + dx, b.z + dz, 1.5, Surf.Meadow, { only: [Surf.Parking] });
  for (const a of s.agents) { if (a.bay !== undefined && b.type === 'practice') a.bay = undefined; }
  s.vehicles = s.vehicles.filter((v) => !(v.kind === 'picker' && b.type === 'practice') && !(v.kind === 'mower' && b.type === 'barn'));
  if (!free(s) && refund) earn(s, 'other', refund);
  msg(s, 'info', `${def.name} démoli (revente des matériaux : ${fmtEur(refund)}).`);
  return null;
}

// ---------------------------------------------------------------- terrain
export function buyParcelAt(s: GameState, x: number, z: number): string | null {
  const pi = Math.floor(x / (PARCEL * CELL)), pj = Math.floor(z / (PARCEL * CELL));
  if (pi < 0 || pj < 0 || pi >= PN || pj >= PN) return 'Hors de la carte';
  const w = s.world;
  if (w.owned[pj * PN + pi]) return 'Parcelle déjà possédée';
  const adj = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const i = pi + a, j = pj + b; return i >= 0 && j >= 0 && i < PN && j < PN && w.owned[j * PN + i]; });
  if (!adj) return 'Seules les parcelles voisines du domaine sont à vendre';
  const price = parcelPrice(s);
  if (!canPay(s, price)) return `Trésorerie insuffisante (${fmtEur(price)})`;
  pay(s, 'land', price);
  w.owned[pj * PN + pi] = 1;
  w.rev.owned++;
  msg(s, 'info', `Parcelle de 0,41 ha achetée (${fmtEur(price)}).`);
  return null;
}

/** pinceau de surface ; l'eau creuse un étang */
export function paintBrush(s: GameState, surf: Surf, x: number, z: number, r: number): string | null {
  const w = s.world;
  if (!ownedAt(w, x, z)) return 'Hors du domaine';
  const area = Math.PI * r * r;
  const cost = area * (SURF_COST[surf] ?? 2) * 0.35;
  if (!canPay(s, cost)) return 'Trésorerie insuffisante';
  if (blockedByBuilding(s, x, z, r)) return 'Un bâtiment occupe cette zone';
  const keep = [Surf.Road, Surf.Parking, Surf.Range];
  if (surf === Surf.Water) {
    digPond(w, x, z, r);
  } else {
    if (isWet(w, x, z, r)) fillPond(w, x, z, r);
    const n = paintCircle(w, x, z, r, surf, { keep: [...keep, Surf.Water] });
    if (!n) return null;
    if (surf === Surf.Bunker) sculpt(w, x, z, r + 1, 'lower', 0.12);
    if (surf === Surf.Green || surf === Surf.Tee) sculpt(w, x, z, r + 2, 'smooth', 0.25);
    if (surf !== Surf.Meadow && surf !== Surf.Flowers && surf !== Surf.DeepRough) clearTrees(w, x, z, r);
  }
  pay(s, 'maintenance', cost);
  return null;
}

function blockedByBuilding(s: GameState, x: number, z: number, r: number) {
  for (let a = 0; a < 6.28; a += 1.05) for (const rr of [0, r]) { const i = Math.floor((x + Math.cos(a) * rr) / CELL), j = Math.floor((z + Math.sin(a) * rr) / CELL); if (i >= 0 && j >= 0 && i < N && j < N && s.world.occ[j * N + i] >= 0) return true; }
  return false;
}
function isWet(w: World, x: number, z: number, r: number) {
  for (let a = 0; a < 6.28; a += 0.8) for (const rr of [0, r * 0.6]) { const i = Math.floor((x + Math.cos(a) * rr) / CELL), j = Math.floor((z + Math.sin(a) * rr) / CELL); if (i >= 0 && j >= 0 && i < N && j < N && w.water[j * N + i] !== NO_WATER) return true; }
  return false;
}

function digPond(w: World, x: number, z: number, r: number) {
  // niveau d'eau : un peu sous le terrain environnant
  let ring = Infinity;
  for (let a = 0; a < 6.28; a += 0.3) ring = Math.min(ring, heightAt(w, x + Math.cos(a) * (r + 3), z + Math.sin(a) * (r + 3)));
  const lv = ring - 0.45;
  const H = w.heights;
  for (let j = Math.max(0, Math.floor((z - r - 2) / CELL)); j <= Math.min(N, Math.ceil((z + r + 2) / CELL)); j++)
    for (let i = Math.max(0, Math.floor((x - r - 2) / CELL)); i <= Math.min(N, Math.ceil((x + r + 2) / CELL)); i++) {
      const d = Math.hypot(i * CELL - x, j * CELL - z);
      if (d <= r) H[hIdx(i, j)] = Math.min(H[hIdx(i, j)], lv - 0.5 - 1.2 * (1 - d / r));
    }
  for (let j = Math.max(0, Math.floor((z - r) / CELL)); j < Math.min(N, Math.ceil((z + r) / CELL)); j++)
    for (let i = Math.max(0, Math.floor((x - r) / CELL)); i < Math.min(N, Math.ceil((x + r) / CELL)); i++) {
      if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) > r) continue;
      const k = j * N + i;
      const cur = w.water[k];
      w.water[k] = cur === NO_WATER ? lv : Math.max(cur, lv);
      w.trees[k] = 0;
    }
  paintCircle(w, x, z, r, Surf.Water, { keep: [Surf.Road, Surf.Parking] });
  w.rev.height++; w.rev.water++; w.rev.trees++; w.rev.surf++;
}

function fillPond(w: World, x: number, z: number, r: number) {
  let ring = -Infinity;
  for (let a = 0; a < 6.28; a += 0.3) ring = Math.max(ring, heightAt(w, x + Math.cos(a) * (r + 4), z + Math.sin(a) * (r + 4)));
  for (let j = Math.max(0, Math.floor((z - r) / CELL)); j < Math.min(N, Math.ceil((z + r) / CELL)); j++)
    for (let i = Math.max(0, Math.floor((x - r) / CELL)); i < Math.min(N, Math.ceil((x + r) / CELL)); i++)
      if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) <= r) w.water[j * N + i] = NO_WATER;
  const lv = w.water.find((v) => v !== NO_WATER);
  sculpt(w, x, z, r + 1, 'flatten', 1, Math.max(ring - 0.3, (lv ?? ring) + 0.4));
  w.rev.water++;
}

export function sculptBrush(s: GameState, mode: 'raise' | 'lower' | 'flatten' | 'smooth', x: number, z: number, r: number): string | null {
  if (!ownedAt(s.world, x, z)) return 'Hors du domaine';
  if (blockedByBuilding(s, x, z, r)) return 'Un bâtiment occupe cette zone';
  if (isWet(s.world, x, z, r) && mode === 'raise') fillPond(s.world, x, z, r);
  const est = Math.PI * r * r * 0.4;
  if (!canPay(s, est * SCULPT_COST)) return 'Trésorerie insuffisante';
  const vol = sculpt(s.world, x, z, r, mode, mode === 'flatten' || mode === 'smooth' ? 0.5 : 0.6);
  pay(s, 'maintenance', vol * SCULPT_COST);
  return null;
}

export function treeBrush(s: GameState, mode: 'plant' | 'remove', x: number, z: number, r: number, sp: TreeSpecies): string | null {
  const w = s.world;
  if (!ownedAt(w, x, z)) return 'Hors du domaine';
  if (mode === 'remove') { const n = clearTrees(w, x, z, r); pay(s, 'maintenance', n * TREE_REMOVE); return null; }
  const idx = TREE_KINDS.indexOf(sp) + 1;
  let n = 0;
  for (let j = Math.max(0, Math.floor((z - r) / CELL)); j <= Math.min(N - 1, Math.floor((z + r) / CELL)); j++)
    for (let i = Math.max(0, Math.floor((x - r) / CELL)); i <= Math.min(N - 1, Math.floor((x + r) / CELL)); i++) {
      if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) > r) continue;
      const k = j * N + i;
      if (w.trees[k] || w.water[k] !== NO_WATER || w.occ[k] >= 0) continue;
      const sf = w.surf[(j * 2 + 1) * SN + i * 2 + 1];
      if (sf === Surf.Green || sf === Surf.Tee || sf === Surf.Fairway || sf === Surf.Bunker || sf === Surf.Road || sf === Surf.Parking || sf === Surf.Path) continue;
      if (((i * 31 + j * 17) % 3) !== 0) continue; // espacement naturel
      if (s.buildings.some((b) => treeClearance(b, idx, i, j) < 0.5)) continue; // le feuillage n'entre pas dans un bâtiment
      if (!canPay(s, TREE_COST * (n + 1))) break;
      w.trees[k] = idx; n++;
    }
  if (n) { w.rev.trees++; pay(s, 'maintenance', n * TREE_COST); }
  return null;
}

// ---------------------------------------------------------------- trous
export type Handle = 'tee' | 'green' | 'pin' | 'way';

export function setHolePoint(s: GameState, holeId: number, handle: Handle, x: number, z: number): string | null {
  const h = s.holes.find((q) => q.id === holeId); if (!h) return 'Trou introuvable';
  if (!ownedAt(s.world, x, z)) return 'Hors du domaine';
  const p: P2 = [x, z];
  if (handle === 'tee') h.tee = p;
  else if (handle === 'green') { const dx = h.pin[0] - h.green[0], dz = h.pin[1] - h.green[1]; h.green = p; h.pin = [x + dx, z + dz]; }
  else if (handle === 'pin') { if (Math.hypot(x - h.green[0], z - h.green[1]) > h.greenR + 2) return 'Le drapeau doit rester sur le green'; h.pin = p; }
  else { if (h.way.length) h.way[0] = p; else h.way = [p]; }
  if (!h.parLock) h.par = autoPar(holeLength(h));
  s.world.rev.surf++;
  return null;
}

export function removeDogleg(s: GameState, holeId: number) { const h = s.holes.find((q) => q.id === holeId); if (h) { h.way = []; if (!h.parLock) h.par = autoPar(holeLength(h)); } }

export function addHole(s: GameState, x: number, z: number): string | null {
  const c = s.courses[0];
  if (c.holes.length >= 36) return 'Le domaine compte déjà 36 trous';
  if (!ownedAt(s.world, x, z)) return 'Placez le départ sur votre terrain';
  const id = nextId(s);
  const n = c.holes.length + 1;
  const h: Hole = { id, number: n, par: 4, tee: [x, z], way: [], green: [x + 220, z], greenR: 13, pin: [x + 220, z], stimp: 8.5, cond: newCondition(70) };
  // le green est orienté vers le centre du domaine
  const dx = s.road.hub[0] - x, dz = s.road.hub[1] - z, d = Math.hypot(dx, dz) || 1;
  h.green = [x + (dx / d) * 300, z + (dz / d) * 300]; h.pin = [...h.green];
  h.par = autoPar(holeLength(h));
  s.holes.push(h); c.holes.push(id);
  msg(s, 'info', `Trou n°${n} créé : placez son green puis tracez-le.`);
  return null;
}

export function removeLastHole(s: GameState): string | null {
  const c = s.courses[0];
  if (c.holes.length <= 3) return 'Un parcours compte au moins 3 trous';
  if (s.flights.some((f) => f.state === 'play' || f.state === 'tee_wait')) return 'Attendez qu\'aucune partie ne soit en cours';
  const id = c.holes.pop()!;
  s.holes = s.holes.filter((h) => h.id !== id);
  return null;
}

/** dessine automatiquement le trou (départ, couloir, fairway, green, bunkers) */
export function autoTrace(s: GameState, holeId: number): string | null {
  const h = s.holes.find((q) => q.id === holeId); if (!h) return 'Trou introuvable';
  const len = holeLength(h);
  const cost = len * 36 * 4 * 0.6 + 600 * 14;
  if (!canPay(s, cost)) return `Trésorerie insuffisante (${fmtEur(cost)})`;
  if (blockedByBuilding(s, h.green[0], h.green[1], h.greenR + 4) || blockedByBuilding(s, h.tee[0], h.tee[1], 10)) return 'Un bâtiment gêne le tracé';
  paintHole(s.world, h, { seed: s.seed + s.time.day });
  h.cond = newCondition(65);
  pay(s, 'construction', cost);
  msg(s, 'info', `Trou n°${h.number} tracé (${fmtEur(cost)}) : ${Math.round(len)} m, par ${h.par}.`);
  return null;
}
