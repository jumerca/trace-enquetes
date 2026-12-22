// Abords des bâtiments : parvis pavé, tour du club-house, fontaine, haies, massifs, bancs. Tout est déduit des
// bâtiments et du terrain (rien dans la sauvegarde) : les parties déjà commencées en profitent aussi.
import { World, CELL, N, SN, SCELL, NO_WATER, heightAt, ownedAt, footprintGap, fountainOf, inWorld } from './world';
import { Surf } from './surfaces';
import { drawPath, paintPath, type P2 } from './course';
import { BUILDINGS, type BuildingType } from '../data/buildings';
import { treeClearance } from './world';

export interface Site { type: BuildingType; level: number; x: number; z: number; w: number; d: number; rot: number }
/** emprise prévue d'un bâtiment de niveau 1, avant qu'il existe */
export const siteOf = (type: BuildingType, x: number, z: number, rot = 0): Site => { const L = BUILDINGS[type].levels[0]; return { type, level: 1, x, z, w: L.w, d: L.d, rot }; };

export const toW = (b: { x: number; z: number; rot: number }, lx: number, lz: number): P2 => {
  const t = (b.rot * Math.PI) / 2, c = Math.cos(t), s = Math.sin(t);
  return [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
};

/** centre et rayons du parvis, devant l'entrée du club-house */
const forecourt = (ch: Site) => ({ z: ch.d / 2 + 8.5, rx: ch.w / 2 - 0.5, rz: 7.8 });
/** point de départ des allées : le parvis, à côté de la fontaine */
export const plaza = (ch: Site): P2 => toW(ch, 7.5, forecourt(ch).z);

const wetNear = (w: World, p: P2, r: number) => { for (let a = 0; a < 6.28; a += 0.8) for (const q of [0, r]) { const i = Math.floor((p[0] + Math.cos(a) * q) / CELL), j = Math.floor((p[1] + Math.sin(a) * q) / CELL); if (i < 0 || j < 0 || i >= N || j >= N || w.water[j * N + i] !== NO_WATER) return true; } return false; };
const surfOf = (w: World, p: P2) => w.surf[Math.min(SN - 1, Math.max(0, Math.floor(p[1] / SCELL))) * SN + Math.min(SN - 1, Math.max(0, Math.floor(p[0] / SCELL)))] as Surf;

/** pave le parvis entre l'entrée et le parking, et fait le tour du club-house (côtés au sec seulement) */
export function paveHub(w: World, ch: Site) {
  const F = forecourt(ch), soft = [Surf.Meadow, Surf.Rough, Surf.DeepRough, Surf.Forest, Surf.Flowers, Surf.Rock, Surf.Range];
  for (let lz = -F.rz; lz <= F.rz; lz += SCELL * 0.5) for (let lx = -F.rx; lx <= F.rx; lx += SCELL * 0.5) {
    if ((lx / F.rx) ** 4 + (lz / F.rz) ** 4 > 1) continue;
    const [x, z] = toW(ch, lx, F.z + lz), i = Math.floor(x / SCELL), j = Math.floor(z / SCELL);
    if (inWorld(x, z) && soft.includes(w.surf[j * SN + i]) && w.water[(j >> 1) * N + (i >> 1)] === NO_WATER) w.surf[j * SN + i] = Surf.Path;
  }
  w.rev.surf++;
  const X = ch.w / 2 + 4.6, back = -ch.d / 2 - 12.4, front = ch.d / 2 + 4;
  for (const sx of [-1, 1]) {
    const line = [[sx * 9, front + 2], [sx * (X - 1), front], [sx * X, front - 4], [sx * X, back + 6], [sx * (X - 1.5), back + 1.2], [sx * (X - 6), back], [0, back]].map(([a, b]) => toW(ch, a, b));
    let ok = true;
    for (let k = 1; k < line.length && ok; k++) for (let t = 0; t <= 1; t += 0.2) { const p: P2 = [line[k - 1][0] + (line[k][0] - line[k - 1][0]) * t, line[k - 1][1] + (line[k][1] - line[k - 1][1]) * t]; if (wetNear(w, p, 3) || !ownedAt(w, p[0], p[1])) ok = false; }
    if (ok) drawPath(w, line, 4.4);
  }
}

/** relie le parvis aux bâtiments de départ (entrée du hangar, dos du practice, bord du putting green) */
export function linkHub(w: World, ch: Site, to: Site[]) {
  const from = plaza(ch);
  for (const b of to) {
    if (b.type === 'putting') { const dx = from[0] - b.x, dz = from[1] - b.z, L = Math.hypot(dx, dz) || 1; paintPath(w, from, [b.x + (dx / L) * 11.5, b.z + (dz / L) * 11.5], 3.8); }
    else if (b.type === 'practice') paintPath(w, from, toW(b, 0, -b.d / 2 - 2), 3.8, [Surf.Range]);
    else paintPath(w, from, toW(b, 0, b.d / 2 + 2.2));
  }
}

export type ItemKind = 'fountain' | 'hedge' | 'bed' | 'island' | 'topiary' | 'bench' | 'lamp';
export interface GardenItem { kind: ItemKind; x: number; z: number; y: number; yaw: number; size: number; hue: number }

/** décor autour d'un bâtiment : chaque pièce n'est gardée que si le sol est libre à cet endroit */
export function gardenOf(w: World, b: Site, others: Site[], trees = true): GardenItem[] {
  const out: GardenItem[] = [], hw = b.w / 2, hd = b.d / 2, yaw0 = (b.rot * Math.PI) / 2;
  const LAWN = [Surf.Meadow, Surf.Rough, Surf.DeepRough, Surf.Forest, Surf.Flowers];
  const add = (kind: ItemKind, lx: number, lz: number, size: number, ry = 0, hue = 0, r = 0.8, paved = false) => {
    const p = toW(b, lx, lz);
    if (!inWorld(p[0], p[1]) || !ownedAt(w, p[0], p[1]) || wetNear(w, p, r + 0.6)) return;
    for (let k = 0; k < 9; k++) { const q: P2 = k ? [p[0] + Math.cos(k * 0.785) * r, p[1] + Math.sin(k * 0.785) * r] : p, s = surfOf(w, q); if (!LAWN.includes(s) && !(paved && (s === Surf.Path || s === Surf.Parking))) return; } // le bitume déborde un peu du parking
    if (others.some((o) => footprintGap(o, { x: p[0], z: p[1], w: r * 2, d: r * 2, rot: 0 }) < 0.4)) return;
    if (trees) { const ci = Math.floor(p[0] / CELL), cj = Math.floor(p[1] / CELL); for (let j = cj - 2; j <= cj + 2; j++) for (let i = ci - 2; i <= ci + 2; i++) { const t = i >= 0 && j >= 0 && i < N && j < N ? w.trees[j * N + i] : 0; if (t && treeClearance({ x: p[0], z: p[1], w: 0, d: 0, rot: 0 }, t, i, j) < -2) return; } }
    out.push({ kind, x: p[0], z: p[1], y: heightAt(w, p[0], p[1]), yaw: yaw0 + ry, size, hue });
  };
  /** haie en tronçons de 2 m : elle s'ouvre d'elle-même devant les allées et la route */
  const hedge = (x0: number, z0: number, x1: number, z1: number) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 2)), ry = Math.abs(x1 - x0) > Math.abs(z1 - z0) ? 0 : Math.PI / 2;
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; add('hedge', x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, L / n, ry, k, 0.7); }
  };
  if (b.type === 'clubhouse') {
    const f = fountainOf(b)!, { lx: fx, lz: fz } = f;
    add('fountain', fx, fz, f.r, 0, 0, f.r, true);
    // deux bancs tournés vers l'eau, jamais devant la porte
    for (const [dx, dz] of fx ? [[-6, 2], [-6, -1.8]] : [[-6.4, 2.2], [6.4, 2.2]]) add('bench', fx + dx, fz + dz, 1.9, Math.atan2(-dx, -dz), 0, 0.8, true);
    for (const sx of [-1, 1]) {
      hedge(sx * 5.4, hd + 0.4, sx * (hw - 0.4), hd + 0.4);
      add('topiary', sx * 4.3, hd + 1.6, 0.8, 0, 0, 0.5, true);
      add('lamp', sx * 9.4, fz + 3.4, 1, 0, 0, 0.3, true);
      for (const z of [hd - 3, 0, -hd + 3]) add('bed', sx * (hw + 1.5), z, 2.2, Math.PI / 2, sx > 0 ? 1 : 2, 0.9);
      add('island', sx * (hw + 9.5), hd + 5, 2.7, 0, sx > 0 ? 0 : 3, 2.6);
      add('island', sx * (hw + 9), -hd - 9, 2.4, 0, sx > 0 ? 2 : 1, 2.3);
      add('island', sx * 7, -hd - 17.5, 2.2, 0, sx > 0 ? 3 : 0, 2.1);
      add('topiary', sx * (hw + 1.2), -hd - 9.6, 0.8, 0, 0, 0.6);
    }
  } else if (b.type === 'parking') {
    // le bitume déborde un peu de l'emprise : la haie passe à 2,8 m
    const q = 2.8;
    for (const sx of [-1, 1]) { hedge(sx * (hw + q), -hd, sx * (hw + q), hd); hedge(sx * hw, -hd - q, sx * 14, -hd - q); }
    hedge(-hw, hd + q, hw, hd + q);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('island', sx * (hw + q), sz * (hd + q), 1.5, 0, sx > 0 ? 0 : 1, 1.4);
    for (const sx of [-1, 1]) add('island', sx * (hw + 7), 0, 2.4, 0, sx > 0 ? 1 : 2, 2.3);
  } else if (b.type === 'putting') {
    for (let k = 0; k < 6; k++) { const a = k * 1.047 + 0.5; add('bed', Math.cos(a) * 16.4, Math.sin(a) * 16.4, 2.4, -a + Math.PI / 2, k % 4, 1.1); }
    add('bench', 0, -16.2, 1.9, 0, 0, 0.9);
  } else if (b.type !== 'reservoir' && b.type !== 'solar' && b.type !== 'barn' && b.type !== 'practice') {
    for (const sx of [-1, 1]) { add('bed', sx * hw * 0.62, hd + 1.4, Math.min(3, hw * 0.6), 0, sx > 0 ? 0 : 1, 0.9); add('topiary', sx * (hw + 1.1), hd + 1, 0.8, 0, 0, 0.6); }
  }
  return out;
}

/** où les golfeurs s'attardent avant de rentrer : sur les bancs du parvis, puis debout autour de la fontaine */
export function plazaSpots(w: World, ch: Site, others: Site[]): { p: P2; yaw: number; sit: boolean }[] {
  const items = gardenOf(w, ch, others, false), f = items.find((i) => i.kind === 'fountain');
  if (!f) return [];
  const out: { p: P2; yaw: number; sit: boolean }[] = [];
  for (const b of items) if (b.kind === 'bench') for (const s of [-0.45, 0.45]) out.push({ p: [b.x + Math.cos(b.yaw) * s, b.z - Math.sin(b.yaw) * s], yaw: b.yaw, sit: true });
  for (let k = 0; k < 8; k++) { const a = k * 0.785 + 0.4 + (k % 2) * 0.25, r = f.size + 1.3; out.push({ p: [f.x + Math.cos(a) * r, f.z + Math.sin(a) * r], yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) + (k % 2 ? 0.7 : -0.5), sit: false }); }
  return out;
}
