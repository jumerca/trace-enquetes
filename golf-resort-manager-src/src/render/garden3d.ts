// Modèles du décor des abords : fontaine, haies, massifs de fleurs, topiaires, bancs, lampadaires.
// Tout est fusionné en un seul maillage (un appel de dessin), dessiné avec le matériau des bâtiments.
import * as THREE from 'three';
import { Builder, M, STYLES } from './buildings3d';
import type { GardenItem } from '../sim/garden';

const LEAF = ['#58B045', '#6CC04A', '#4DA23E'];
const FLOWERS = [['#FF6F91', '#FFFFFF'], ['#FFC93C', '#FF8A4C'], ['#A97BE8', '#FFFFFF'], ['#FF5F57', '#FFD75E']];

/** coussin fleuri : feuillage arrondi et fleurs réparties en spirale sur le dessus */
function cushion(B: Builder, x: number, z: number, r: number, h: number, hue: number, n: number, y = 0) {
  // demi-boule : le dessous est dans la terre
  B.push(new THREE.SphereGeometry(r, 11, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, h / r, 1), LEAF[hue % 2], M.PLAIN, new THREE.Matrix4().makeTranslation(x, y + h * 0.15, z));
  for (let k = 0; k < n; k++) {
    const t = Math.sqrt((k + 0.5) / n) * 0.86, a = k * 2.4, q = Math.sqrt(1 - t * t);
    B.push(new THREE.IcosahedronGeometry(0.16, 0), FLOWERS[hue % 4][k % 3 === 2 ? 1 : 0], M.PLAIN, new THREE.Matrix4().makeTranslation(x + Math.cos(a) * t * r, y + h * 0.15 + q * h + 0.02, z + Math.sin(a) * t * r));
  }
}

function fountain(B: Builder, r: number, stone: string) {
  const ring = (R: number, h: number, y: number, c: string, mat: number, seg = 28, top = R) => B.cyl(R, h, c, mat, 0, y, 0, seg, top);
  ring(r, 0.55, 0, stone, M.STONE); ring(r + 0.14, 0.16, 0.5, '#FFFFFF', M.PLAIN);
  ring(r - 0.26, 0.04, 0.645, '#38B6E8', M.PLAIN);
  // reflets clairs, pied, vasque haute et jet
  for (let k = 0; k < 7; k++) { const a = k * 0.9; B.ball(0.2, '#CFF3FF', Math.cos(a) * r * 0.62, 0.69, Math.sin(a) * r * 0.62, 0.12, 8); }
  ring(0.34, 1.0, 0.6, stone, M.STONE, 12, 0.24); ring(0.3, 0.22, 1.5, '#FFFFFF', M.PLAIN, 20, r * 0.46); ring(r * 0.42, 0.03, 1.71, '#38B6E8', M.PLAIN, 20);
  B.cyl(0.13, 0.95, '#E6FAFF', M.PLAIN, 0, 1.72, 0, 8, 0.07); B.ball(0.24, '#FFFFFF', 0, 2.72, 0, 0.85, 10);
  for (let k = 0; k < 8; k++) {
    // gerbes en arc, du jet central vers le bassin
    const a = (k * Math.PI) / 4, P = (t: number): [number, number, number] => [Math.cos(a) * t * r * 0.7, 2.5 + 0.5 * t - 2.35 * t * t, Math.sin(a) * t * r * 0.7];
    for (let q = 0; q < 4; q++) B.bar(P(0.1 + q * 0.225), P(0.1 + (q + 1) * 0.225), 0.055, q % 2 ? '#BDEBFB' : '#E6FAFF', M.PLAIN, 5);
  }
}

function piece(B: Builder, it: GardenItem) {
  const s = it.size;
  switch (it.kind) {
    case 'fountain': fountain(B, s, B.S.plinth); break;
    case 'hedge':
      B.rb(s + 0.06, 0.95, 0.95, LEAF[0], 0, -0.08, 0, 0.26); B.box(s * 0.94, 0.08, 0.6, LEAF[1], M.PLAIN, 0, 0.84, 0);
      break;
    case 'bed': {
      B.box(s + 0.3, 0.22, 1.5, '#8A5A3A', M.PLAIN, 0, -0.06, 0);
      const n = Math.max(2, Math.round(s / 0.85));
      for (let k = 0; k < n; k++) cushion(B, -s / 2 + 0.45 + (k * (s - 0.9)) / (n - 1), k % 2 ? 0.16 : -0.16, 0.56, 0.6, it.hue + (k % 2 ? 2 : 0), 7, 0.08);
      break;
    }
    case 'island': {
      // îlot rond : bordure de pierre, couronne de fleurs, arbre taillé au centre
      B.cyl(s, 0.26, B.S.plinth, M.STONE, 0, -0.1, 0, 26); B.cyl(s - 0.2, 0.05, '#8A5A3A', M.PLAIN, 0, 0.14, 0, 24);
      const n = Math.round(s * 3.2);
      for (let k = 0; k < n; k++) { const a = (k / n) * 6.283; cushion(B, Math.cos(a) * (s - 0.75), Math.sin(a) * (s - 0.75), 0.55, 0.55, it.hue + (k % 2), 6, 0.1); }
      B.cyl(0.13, 1.5, '#8A5A3A', M.PLAIN, 0, 0.1, 0, 8); B.ball(0.95, LEAF[1], 0, 2.1, 0, 0.95, 14); B.ball(0.6, LEAF[0], 0, 3.05, 0, 0.95, 11);
      break;
    }
    case 'topiary':
      B.cyl(0.36, 0.55, '#E98A5B', M.PLAIN, 0, 0, 0, 14, 0.46); B.cyl(0.5, 0.12, '#F6A777', M.PLAIN, 0, 0.5, 0, 14);
      B.cyl(0.07, 0.6, '#8A5A3A', M.PLAIN, 0, 0.55, 0, 6); B.ball(s * 0.72, LEAF[1], 0, 1.35 + s * 0.2, 0, 1, 14);
      break;
    case 'bench':
      for (const x of [-s * 0.36, s * 0.36]) { B.box(0.12, 0.42, 0.5, '#3E4C5E', M.PLAIN, x, 0, 0); B.box(0.1, 0.5, 0.1, '#3E4C5E', M.PLAIN, x, 0.42, -0.24); }
      for (const z of [-0.14, 0.12]) B.box(s, 0.09, 0.22, '#D98A4B', M.PLAIN, 0, 0.42, z);
      for (const y of [0.62, 0.84]) B.box(s, 0.17, 0.08, '#D98A4B', M.PLAIN, 0, y, -0.27, 0, -0.12);
      break;
    case 'lamp': B.lantern(0, 0); break;
  }
}

/** maillage fusionné du décor, dans le repère du monde ; null si rien à poser */
export function gardenModel(items: GardenItem[], styleId: string, detail: boolean) {
  const list = detail ? items : items.filter((i) => i.kind !== 'bed' || i.hue % 2 === 0);
  if (!list.length) return null;
  const B = new Builder(STYLES[styleId] ?? STYLES.campagne);
  const o = list[0], origin = new THREE.Vector3(o.x, o.y, o.z);
  for (const it of list) B.at(it.x - o.x, it.y - o.y, it.z - o.z, it.yaw, () => piece(B, it));
  return { ...B.build(), origin };
}
