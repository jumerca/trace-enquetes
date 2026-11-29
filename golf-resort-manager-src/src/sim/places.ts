// Points d'intérêt des bâtiments (portes, places de parking, postes de practice, sièges de terrasse...)
// calculés dans le repère local de chaque bâtiment (façade = +z local), partagés par la simulation et le rendu.
import type { Building, GameState } from './state';
import type { P2 } from './course';
import { BUILDINGS } from '../data/buildings';

export const AXES: P2[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** repère local → monde (rot × 90°, rotation.y de Three.js) */
export function toWorld(b: Building, lx: number, lz: number): P2 {
  const t = (b.rot * Math.PI) / 2, c = Math.cos(t), s = Math.sin(t);
  return [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
}
/** orientation monde (yaw, angle autour de Y) d'une direction locale +z */
export const yawOf = (b: Building) => (b.rot * Math.PI) / 2;

export const door = (b: Building): P2 => toWorld(b, b.type === 'clubhouse' ? -b.w * 0.18 : 0, b.d / 2 + 2.2);

export function parkingSpots(b: Building): { p: P2; yaw: number }[] {
  const cap = BUILDINGS.parking.levels[b.level - 1].capacity;
  const out: { p: P2; yaw: number }[] = [];
  const cols = Math.floor((b.w - 4) / 2.8);
  for (const [row, face] of [[-b.d / 2 + 3.4, 0], [b.d / 2 - 3.4, Math.PI]] as [number, number][]) for (let c = 0; c < cols && out.length < cap; c++) {
    out.push({ p: toWorld(b, -b.w / 2 + 2.6 + c * 2.8, row), yaw: yawOf(b) + face });
  }
  return out;
}

/** postes de practice : le golfeur regarde vers l'aire (+z local) */
export function practiceBays(b: Building): { p: P2; yaw: number }[] {
  const cap = BUILDINGS.practice.levels[b.level - 1].capacity;
  const out: { p: P2; yaw: number }[] = [];
  const step = (b.w - 3) / cap;
  for (let i = 0; i < cap; i++) out.push({ p: toWorld(b, -b.w / 2 + 1.5 + step * (i + 0.5), b.d / 2 - 2.6), yaw: yawOf(b) });
  return out;
}

export function terraceSeats(b: Building): { p: P2; yaw: number }[] {
  const cap = BUILDINGS[b.type].levels[b.level - 1].capacity;
  const out: { p: P2; yaw: number }[] = [];
  const rows = b.type === 'clubhouse' ? 2 : 2;
  const per = Math.ceil(cap / rows / 2);
  for (let r = 0; r < rows; r++) for (let t = 0; t < per; t++) for (const side of [-0.9, 0.9]) {
    if (out.length >= cap) break;
    const lx = -b.w / 2 + 3 + (t * (b.w - 6)) / Math.max(1, per - 1 || 1);
    const lz = -b.d / 2 - 3.2 - r * 3.4 + side * 0.8;
    out.push({ p: toWorld(b, lx, lz), yaw: yawOf(b) + (side < 0 ? 0 : Math.PI) });
  }
  return out;
}

export const barCounter = (b: Building): P2 => toWorld(b, b.w * 0.25, -b.d / 2 - 1.4);
export const porch = (b: Building): P2 => toWorld(b, -b.w * 0.18 + 2.2, b.d / 2 + 1.2);
export const vehicleBay = (b: Building, i: number): P2 => toWorld(b, -b.w / 2 + 3 + i * 4.5, b.d / 2 + 5.5);

export function puttingSpots(b: Building): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; out.push([b.x + Math.cos(a) * 6.5, b.z + Math.sin(a) * 5]); }
  return out;
}

export const findB = (s: GameState, type: Building['type']) => s.buildings.find((b) => b.type === type);
