// Architecture procédurale détaillée : volumes, socles, chaînes d'angle, fenêtres encadrées (croisillons, appuis,
// linteaux, volets), portes à seuil, toitures épaisses (débords, bordures, faîtages, lucarnes), cheminées, gouttières,
// terrasses, pergolas, mobilier. Chaque pièce porte un matériau (pierre, enduit, tuiles, ardoises, bois, tôle)
// dessiné par le shader des bâtiments. Styles régionaux.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Building, GameState } from '../sim/state';
import { heightAt } from '../sim/world';
import { parkingSpots, practiceBays, terraceSeats, AXES } from '../sim/places';

/** matériaux reconnus par le shader des bâtiments */
export const M = { PLAIN: 0, STONE: 1, TILE: 2, WOOD: 3, METAL: 4, RENDER: 5, SLATE: 6 } as const;

export interface Style { wall: string; wallMat: number; trim: string; roof: string; roofMat: number; roofKind: 'gable' | 'hip'; pitch: number; wood: string; frame: string; shutter: string; overhang: number; quoins: boolean; plinth: string }
// couleurs « dessin animé » : murs clairs et chauds, toits francs, volets vifs (chaque région garde son caractère)
export const STYLES: Record<string, Style> = {
  campagne: { wall: '#FFF4E2', wallMat: M.STONE, trim: '#EFDCBB', roof: '#D9583E', roofMat: M.TILE, roofKind: 'gable', pitch: 0.9, wood: '#9A6440', frame: '#FFFFFF', shutter: '#4FA6DB', overhang: 0.45, quoins: true, plinth: '#E0CDAA' },
  correze: { wall: '#F3E9D6', wallMat: M.STONE, trim: '#E0D2B8', roof: '#566C96', roofMat: M.SLATE, roofKind: 'hip', pitch: 1.05, wood: '#8A5A3A', frame: '#FFFFFF', shutter: '#D9553F', overhang: 0.4, quoins: true, plinth: '#D2C3A6' },
  mediterranee: { wall: '#FFE6BF', wallMat: M.RENDER, trim: '#F6D19C', roof: '#EC7A48', roofMat: M.TILE, roofKind: 'hip', pitch: 0.42, wood: '#A0703F', frame: '#FFFFFF', shutter: '#33B5AE', overhang: 0.55, quoins: false, plinth: '#E8C590' },
  ecosse: { wall: '#F2EEE6', wallMat: M.STONE, trim: '#DCD6CC', roof: '#4F6B95', roofMat: M.SLATE, roofKind: 'gable', pitch: 1.0, wood: '#7A5A40', frame: '#FFFFFF', shutter: '#2F78B5', overhang: 0.28, quoins: true, plinth: '#C9C2B6' },
  alpes: { wall: '#F7F0E3', wallMat: M.STONE, trim: '#B0703F', roof: '#B35A3A', roofMat: M.TILE, roofKind: 'gable', pitch: 0.55, wood: '#B0703F', frame: '#FFF6E2', shutter: '#4FA34A', overhang: 1.3, quoins: false, plinth: '#C9C0B0' },
  floride: { wall: '#FFFFFF', wallMat: M.RENDER, trim: '#EAF4F4', roof: '#35B8C8', roofMat: M.METAL, roofKind: 'hip', pitch: 0.4, wood: '#E0C89E', frame: '#FFFFFF', shutter: '#FF8A5C', overhang: 0.9, quoins: false, plinth: '#E6E0D2' },
};

class Builder {
  solid: THREE.BufferGeometry[] = [];
  glass: THREE.BufferGeometry[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  private c = new THREE.Color();
  constructor(public S: Style) {}
  private get T() { return this.stack[this.stack.length - 1]; }
  /** repère local temporaire (sous-ensembles orientés) */
  at(x: number, y: number, z: number, ry: number, fn: () => void) {
    this.stack.push(this.T.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1))));
    fn();
    this.stack.pop();
  }
  push(g: THREE.BufferGeometry, color: string, mat: number, m?: THREE.Matrix4) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (m) geo.applyMatrix4(m);
    geo.applyMatrix4(this.T);
    this.c.set(color);
    const n = geo.attributes.position.count, col = new Float32Array(n * 3), mt = new Float32Array(n);
    for (let i = 0; i < n; i++) { col[i * 3] = this.c.r; col[i * 3 + 1] = this.c.g; col[i * 3 + 2] = this.c.b; mt[i] = mat; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aMat', new THREE.BufferAttribute(mt, 1));
    if (geo.attributes.uv) geo.deleteAttribute('uv');
    if (!geo.attributes.normal) geo.computeVertexNormals();
    this.solid.push(geo);
    return this;
  }
  box(w: number, h: number, d: number, color: string, mat: number, x: number, y: number, z: number, ry = 0, rx = 0) {
    return this.push(new THREE.BoxGeometry(w, h, d), color, mat, new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(1, 1, 1)));
  }
  cyl(r: number, h: number, color: string, mat: number, x: number, y: number, z: number, seg = 8, rTop = r) {
    return this.push(new THREE.CylinderGeometry(rTop, r, h, seg), color, mat, new THREE.Matrix4().makeTranslation(x, y + h / 2, z));
  }
  glassPane(w: number, h: number, x: number, y: number, z: number, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, 0.04).toNonIndexed();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1)));
    g.applyMatrix4(this.T);
    if (g.attributes.uv) g.deleteAttribute('uv');
    this.glass.push(g);
  }

  // ------------------------------------------------------------------ éléments d'architecture
  /** volume maçonné avec socle et chaînes d'angle */
  wallBlock(w: number, h: number, d: number, x: number, z: number, y = 0, color = this.S.wall, mat = this.S.wallMat) {
    const S = this.S;
    this.box(w + 0.14, 0.55, d + 0.14, S.plinth, M.STONE, x, y, z);
    this.box(w, h, d, color, mat, x, y, z);
    this.box(w + 0.1, 0.16, d + 0.1, S.trim, M.PLAIN, x, y + h - 0.16, z);
    if (S.quoins) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let k = 0; k < Math.floor(h / 0.55); k++) {
      const big = k % 2 === 0;
      this.box(big ? 0.5 : 0.3, 0.5, big ? 0.3 : 0.5, S.trim, M.STONE, x + sx * (w / 2 - (big ? 0.21 : 0.11)), y + 0.55 + k * 0.55, z + sz * (d / 2 - (big ? 0.11 : 0.21)));
    }
    return this;
  }
  /** toiture à deux pans (faîtage selon x local) ou à quatre pans, avec épaisseur, bordures, faîtage et gouttières */
  roof(w: number, d: number, x: number, y: number, z: number, kind = this.S.roofKind, pitch = this.S.pitch, over = this.S.overhang, color = this.S.roof, mat = this.S.roofMat, gable: [string, number] = [this.S.wall, this.S.wallMat]) {
    const S = this.S;
    const h = (d / 2) * pitch;
    const W = w / 2 + over, D = d / 2 + over, ridge = kind === 'hip' ? Math.max(0.2, W - D) : W;
    const top = (x0: number, z0: number, x1: number, z1: number, x2: number, z2: number, y0: number, y1: number, y2: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y0, z0, x1, y1, z1, x2, y2, z2], 3));
      g.computeVertexNormals();
      return g;
    };
    const parts: THREE.BufferGeometry[] = [];
    const A = [-W, -D], B = [W, -D], C = [W, D], Dd = [-W, D];
    const yE = y - h * (over / (d / 2));
    // pans supérieurs (et sous-face pour l'épaisseur)
    for (const lift of [0.16, 0]) {
      const yy = yE + lift, yr = y + h + lift;
      const tris: number[][] = [
        [A[0], A[1], -ridge, 0, ridge, 0], [A[0], A[1], ridge, 0, B[0], B[1]],
        [Dd[0], Dd[1], ridge, 0, -ridge, 0], [Dd[0], Dd[1], C[0], C[1], ridge, 0],
      ];
      for (const t of tris) {
        const [ax, az, bx, bz, cx, cz] = t;
        const yA = Math.abs(az) > 0.01 ? yy : yr, yB = Math.abs(bz) > 0.01 ? yy : yr, yC = Math.abs(cz) > 0.01 ? yy : yr;
        parts.push(lift ? top(ax + x, az + z, bx + x, bz + z, cx + x, cz + z, yA, yB, yC) : top(ax + x, az + z, cx + x, cz + z, bx + x, bz + z, yA, yC, yB));
      }
      if (kind === 'hip') {
        parts.push(lift ? top(A[0] + x, A[1] + z, Dd[0] + x, Dd[1] + z, -ridge + x, z, yy, yy, yr) : top(A[0] + x, A[1] + z, -ridge + x, z, Dd[0] + x, Dd[1] + z, yy, yr, yy));
        parts.push(lift ? top(B[0] + x, B[1] + z, ridge + x, z, C[0] + x, C[1] + z, yy, yr, yy) : top(B[0] + x, B[1] + z, C[0] + x, C[1] + z, ridge + x, z, yy, yy, yr));
      }
    }
    for (const p of parts) this.push(p, color, mat);
    // pignons maçonnés
    if (kind === 'gable') for (const sx of [-1, 1]) {
      const g = new THREE.BufferGeometry();
      const gx = x + sx * (w / 2);
      g.setAttribute('position', new THREE.Float32BufferAttribute(sx > 0 ? [gx, y, z - d / 2, gx, y + h, z, gx, y, z + d / 2] : [gx, y, z + d / 2, gx, y + h, z, gx, y, z - d / 2], 3));
      g.computeVertexNormals();
      this.push(g, gable[0], gable[1]);
      // planches de rive
      const L = Math.hypot(D, h + h * over / (d / 2));
      for (const sz of [-1, 1]) this.box(0.08, 0.2, L, S.wood === S.trim ? S.wood : S.frame, M.PLAIN, x + sx * W, yE + 0.02 + (h + h * over / (d / 2)) / 2 - 0.1, z + sz * D / 2, 0, sz * Math.atan2(h + h * over / (d / 2), D));
    }
    // faîtage, bordures et gouttières
    this.box(ridge * 2 + 0.2, 0.14, 0.24, color, M.PLAIN, x, y + h + 0.1, z);
    for (const sz of [-1, 1]) {
      this.box(W * 2, 0.16, 0.06, S.frame, M.PLAIN, x, yE - 0.02, z + sz * D);
      this.box(W * 2, 0.08, 0.12, '#6B7178', M.METAL, x, yE - 0.12, z + sz * (D + 0.05));
    }
    if (yE > 1.5 && over > 0.2) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.cyl(0.045, yE - 0.15, '#6B7178', M.METAL, x + sx * (W - over + 0.08), 0.05, z + sz * (D - over + 0.06), 6);
    return h;
  }
  /** fenêtre encadrée vue depuis l'extérieur (repère local : façade vers +z, base de la fenêtre à y) */
  window(w: number, h: number, x: number, y: number, z: number, ry: number, opts: { shutters?: boolean; arch?: boolean; door?: boolean } = {}) {
    const S = this.S;
    this.at(x, y, z, ry, () => {
      const fc = S.frame;
      this.box(w + 0.2, 0.09, 0.14, fc, M.PLAIN, 0, -0.02, 0.05);            // appui
      this.box(w + 0.24, 0.16, 0.1, S.trim, M.STONE, 0, h, 0.03);            // linteau
      this.box(0.07, h, 0.1, fc, M.PLAIN, -w / 2, 0, 0.03);
      this.box(0.07, h, 0.1, fc, M.PLAIN, w / 2, 0, 0.03);
      this.box(w, 0.07, 0.1, fc, M.PLAIN, 0, h - 0.07, 0.03);
      if (!opts.door) { this.box(0.04, h - 0.1, 0.06, fc, M.PLAIN, 0, 0.05, 0.03); this.box(w - 0.1, 0.04, 0.06, fc, M.PLAIN, 0, h * 0.62, 0.03); }
      this.glassPane(w - 0.08, h - 0.08, 0, 0.02, 0.0);
      if (opts.shutters) for (const sx of [-1, 1]) {
        this.box(w * 0.52, h + 0.04, 0.05, S.shutter, M.WOOD, sx * (w * 0.79), -0.02, 0.06);
        this.box(w * 0.5, 0.06, 0.07, S.shutter, M.PLAIN, sx * (w * 0.79), h * 0.25, 0.08);
        this.box(w * 0.5, 0.06, 0.07, S.shutter, M.PLAIN, sx * (w * 0.79), h * 0.72, 0.08);
      }
    });
  }
  door(w: number, h: number, x: number, z: number, ry: number, color = '#5A3D2A') {
    const S = this.S;
    this.at(x, 0, z, ry, () => {
      this.box(w + 0.7, 0.18, 0.9, S.plinth, M.STONE, 0, 0, 0.45);
      this.box(w + 0.3, h + 0.25, 0.12, S.trim, M.STONE, 0, 0.18, 0.02);
      this.box(w, h, 0.1, color, M.WOOD, 0, 0.18, 0.06);
      this.glassPane(w * 0.6, h * 0.35, 0, 0.18 + h * 0.55, 0.12);
      this.box(0.05, 0.05, 0.08, '#C9A65C', M.PLAIN, w * 0.35, 0.18 + h * 0.45, 0.14);
    });
  }
  chimney(x: number, z: number, y0: number, h: number) {
    const S = this.S;
    this.box(0.7, h, 0.55, S.wallMat === M.RENDER ? S.wall : S.trim, M.STONE, x, y0, z);
    this.box(0.86, 0.12, 0.7, S.trim, M.PLAIN, x, y0 + h, z);
    this.cyl(0.08, 0.3, '#8A6A52', M.PLAIN, x - 0.15, y0 + h + 0.12, z, 6);
    this.cyl(0.08, 0.25, '#8A6A52', M.PLAIN, x + 0.15, y0 + h + 0.12, z, 6);
  }
  /** lucarne sur un pan de toit (repère local, façade +z) */
  dormer(x: number, yBase: number, z: number, ry: number) {
    const S = this.S;
    this.at(x, yBase, z, ry, () => {
      this.box(1.4, 1.3, 1.6, S.wall, S.wallMat, 0, 0, -0.5);
      this.window(0.8, 0.9, 0, 0.2, 0.31, 0);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-0.95, 1.3, 0.45, 0.95, 1.3, 0.45, 0, 2.0, 0.45, 0, 2.0, -1.4, 0.95, 1.3, -1.4, 0.95, 1.3, 0.45, 0, 2.0, -1.4, 0, 2.0, 0.45, 0.95, 1.3, 0.45, -0.95, 1.3, 0.45, -0.95, 1.3, -1.4, 0, 2.0, -1.4, -0.95, 1.3, 0.45, 0, 2.0, 0.45, 0, 2.0, -1.4], 3));
      g.computeVertexNormals();
      this.push(g, S.roof, S.roofMat);
    });
  }
  umbrella(x: number, y: number, z: number, color: string) {
    this.cyl(0.035, 2.3, '#DDDDDD', M.PLAIN, x, y, z, 5);
    this.push(new THREE.ConeGeometry(1.35, 0.42, 8), color, M.PLAIN, new THREE.Matrix4().makeTranslation(x, y + 2.42, z));
    this.cyl(0.03, 0.4, '#DDDDDD', M.PLAIN, x, y + 2.4, z, 4);
  }
  table(x: number, y: number, z: number) { this.cyl(0.42, 0.04, '#F2F2EE', M.PLAIN, x, y + 0.72, z, 12); this.cyl(0.04, 0.72, '#555555', M.PLAIN, x, y, z, 5); }
  chair(x: number, y: number, z: number, ry: number, color: string) {
    this.at(x, y, z, ry, () => {
      this.box(0.44, 0.05, 0.44, color, M.WOOD, 0, 0.42, 0);
      this.box(0.44, 0.48, 0.05, color, M.WOOD, 0, 0.47, -0.2);
      for (const [a, b] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) this.box(0.035, 0.42, 0.035, '#3A3A3A', M.METAL, a, 0, b);
    });
  }
  planter(x: number, z: number, w: number, flowers = '#C94F6A', ry = 0) {
    this.at(x, 0, z, ry, () => {
      this.box(w, 0.45, 0.6, this.S.plinth, M.STONE, 0, 0, 0);
      for (let k = 0; k < Math.max(2, Math.round(w / 0.6)); k++) {
        const px = -w / 2 + 0.3 + (k * (w - 0.6)) / Math.max(1, Math.round(w / 0.6) - 1);
        this.push(new THREE.IcosahedronGeometry(0.3, 0), k % 2 ? flowers : '#4E7F34', M.PLAIN, new THREE.Matrix4().makeTranslation(px, 0.62, 0));
      }
    });
  }
  lantern(x: number, z: number) {
    this.cyl(0.05, 2.6, '#2B2F30', M.METAL, x, 0, z, 6);
    this.box(0.24, 0.32, 0.24, '#2B2F30', M.METAL, x, 2.6, z);
    this.glassPane(0.18, 0.24, x, 2.64, z + 0.1);
    this.push(new THREE.ConeGeometry(0.2, 0.18, 4).rotateY(Math.PI / 4), '#2B2F30', M.METAL, new THREE.Matrix4().makeTranslation(x, 3.0, z));
  }
  sign(text: 'club' | 'shop' | 'resto' | 'staff', x: number, y: number, z: number, ry = 0) {
    this.at(x, y, z, ry, () => {
      const w = text === 'club' ? 3.4 : 2.4;
      this.box(w, 0.6, 0.1, '#123D2D', M.PLAIN, 0, 0, 0);
      this.box(w - 0.3, 0.06, 0.12, '#D4AF65', M.PLAIN, 0, 0.12, 0.01);
      this.box(w - 0.6, 0.06, 0.12, '#D4AF65', M.PLAIN, 0, 0.3, 0.01);
      this.cyl(0.16, 0.04, '#F5F7F2', M.PLAIN, -w / 2 + 0.3, 0.28, 0.07, 10);
    });
  }
  build() { return { solid: mergeGeometries(this.solid)!, glass: this.glass.length ? mergeGeometries(this.glass)! : null }; }
}

const local = (b: Building, p: [number, number]): [number, number] => {
  const t = (b.rot * Math.PI) / 2, dx = p[0] - b.x, dz = p[1] - b.z;
  return [dx * Math.cos(t) - dz * Math.sin(t), dx * Math.sin(t) + dz * Math.cos(t)];
};

/** modèle d'un bâtiment dans son repère local (façade = +z) */
export function buildingModel(b: Building, styleId: string, s?: GameState): { solid: THREE.BufferGeometry; glass: THREE.BufferGeometry | null } {
  const S = STYLES[styleId] ?? STYLES.campagne;
  const B = new Builder(S);
  const w = b.w, d = b.d, L = b.level;
  switch (b.type) {
    case 'clubhouse': clubhouse(B, b, S, s); break;
    case 'parking': {
      if (s) for (const sp of parkingSpots(b)) { const [lx, lz] = local(b, sp.p); B.box(0.12, 0.02, 4.8, '#F2F2EE', M.PLAIN, lx - 1.4, 0.02, lz); }
      // bordures et îlots plantés
      for (const sz of [-1, 1]) B.box(w, 0.15, 0.25, '#C9C5BC', M.STONE, 0, 0, sz * (d / 2));
      for (const sx of [-1, 1]) B.box(0.25, 0.15, d, '#C9C5BC', M.STONE, sx * (w / 2), 0, 0);
      B.box(w - 8, 0.2, 1.6, '#8E8A7E', M.STONE, 0, 0, 0);
      for (let k = 0; k < 6; k++) B.push(new THREE.IcosahedronGeometry(0.6, 1), '#4E9E3A', M.PLAIN, new THREE.Matrix4().makeTranslation(-w / 2 + 5 + (k * (w - 10)) / 5, 0.6, 0));
      for (const [x, z] of [[-w / 2 + 1, -d / 2 + 1], [w / 2 - 1, -d / 2 + 1], [-w / 2 + 1, d / 2 - 1], [w / 2 - 1, d / 2 - 1], [0, -d / 2 + 1], [0, d / 2 - 1]]) {
        B.cyl(0.07, 5, '#3A3F44', M.METAL, x, 0, z, 6); B.box(1.0, 0.12, 0.3, '#3A3F44', M.METAL, x + 0.4, 5, z);
      }
      break;
    }
    case 'practice': practice(B, b, S, s); break;
    case 'putting': {
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; B.cyl(0.015, 0.9, '#F2F2EE', M.PLAIN, Math.cos(a) * 5, 0, Math.sin(a) * 4, 4); B.box(0.25, 0.16, 0.01, '#F2C14E', M.PLAIN, Math.cos(a) * 5 + 0.13, 0.72, Math.sin(a) * 4); }
      B.chair(-3, 0, d / 2 - 0.4, Math.PI, S.wood); B.chair(-2.4, 0, d / 2 - 0.4, Math.PI, S.wood);
      B.box(1.2, 0.8, 0.06, '#123D2D', M.PLAIN, 3, 0, d / 2 - 0.3);
      break;
    }
    case 'barn': barn(B, b, S); break;
    case 'proshop': {
      B.wallBlock(w, 3.8, d, 0, 0);
      B.roof(w, d, 0, 3.8, 0);
      for (let k = -1; k <= 1; k++) B.window(w * 0.24, 2.3, (k * w) / 3.4, 0.55, d / 2, 0, { door: k === 0 });
      for (let k = 0; k < 9; k++) B.box(w * 0.86 / 9, 0.06, 1.4, k % 2 ? '#F5F7F2' : '#16A36D', M.PLAIN, -w * 0.43 + (k + 0.5) * (w * 0.86 / 9), 3.0, d / 2 + 0.6, 0, -0.25);
      B.sign('shop', 0, 3.25, d / 2 + 0.12);
      B.planter(-w / 2 + 1, d / 2 + 1, 1.6, '#E7C24B'); B.planter(w / 2 - 1, d / 2 + 1, 1.6, '#E7C24B');
      for (let k = -1; k <= 1; k += 2) B.window(1.4, 1.5, k * w * 0.25, 1.0, -d / 2, Math.PI, {});
      if (L === 2) { B.box(w * 0.5, 1.2, 0.3, S.trim, M.STONE, 0, 3.8, d / 2 - 0.2); B.sign('shop', 0, 4.0, d / 2 - 0.02); }
      break;
    }
    case 'brasserie': brasserie(B, b, S, s); break;
    case 'cartbarn': {
      B.wallBlock(w, 3.0, 0.4, 0, -d / 2 + 0.2, 0, S.wood, M.WOOD);
      for (let k = 0; k <= 5; k++) { const x = -w / 2 + 0.2 + (k * (w - 0.4)) / 5; B.box(0.22, 3.0, 0.22, S.wood, M.WOOD, x, 0, d / 2 - 0.3); B.box(0.12, 0.12, 1.2, S.wood, M.WOOD, x, 2.55, d / 2 - 0.9, 0, -0.7); }
      B.roof(w, d, 0, 3.0, 0, 'gable', 0.32, 0.5);
      const n = L === 2 ? 12 : 7;
      for (let k = 0; k < n; k++) {
        const x = -w / 2 + 1.2 + (k * (w - 2.4)) / Math.max(1, n - 1);
        B.box(1.1, 0.45, 2.3, '#F4F4F0', M.PLAIN, x, 0.3, 0); B.box(1.15, 0.06, 1.9, '#F4F4F0', M.PLAIN, x, 1.9, -0.2);
        B.box(1.0, 0.1, 0.65, '#2E3A33', M.PLAIN, x, 0.8, -0.2); B.box(1.0, 0.4, 0.08, '#2E3A33', M.PLAIN, x, 0.85, -0.52);
        for (const zz of [-0.75, 0.55]) for (const sx of [-0.5, 0.5]) B.cyl(0.03, 1.1, '#2B2B2B', M.METAL, x + sx, 0.8, zz, 4);
        B.box(0.3, 1.2, 0.2, '#2B6C8E', M.METAL, x, 0, -d / 2 + 0.6);
      }
      break;
    }
    case 'staffroom': {
      B.wallBlock(w, 3.0, d, 0, 0);
      B.roof(w, d, 0, 3.0, 0, 'gable', 0.6, 0.3);
      for (let k = -1; k <= 1; k++) B.window(1.1, 1.2, (k * w) / 3.6, 0.95, d / 2, 0, { shutters: true });
      B.door(0.95, 2.05, w / 2 - 1.1, d / 2, 0);
      B.sign('staff', -w / 2 + 1.4, 2.3, d / 2 + 0.08);
      break;
    }
    case 'reservoir': {
      B.box(w, 1.3, d, '#B9B5AA', M.STONE, 0, -0.3, 0);
      B.box(w - 1.4, 0.05, d - 1.4, '#3E8FA6', M.PLAIN, 0, 0.85, 0);
      for (let k = 0; k <= 8; k++) for (const sz of [-1, 1]) B.cyl(0.03, 1.0, '#DDDDDD', M.METAL, -w / 2 + (k * w) / 8, 1.0, sz * d / 2, 4);
      B.wallBlock(2.6, 2.4, 2.6, w / 2 + 1.8, 0); B.roof(2.6, 2.6, w / 2 + 1.8, 2.4, 0, 'hip', 0.7, 0.25);
      B.door(0.8, 1.8, w / 2 + 1.8, 1.3, 0);
      break;
    }
    case 'solar': {
      for (let r = 0; r < 3; r++) for (let k = 0; k < 5; k++) {
        const x = -w / 2 + 2 + k * ((w - 4) / 4), z = -d / 2 + 2 + r * ((d - 4) / 2);
        B.cyl(0.05, 1.0, '#9A9A9A', M.METAL, x - 1.4, 0, z + 0.4, 4); B.cyl(0.05, 1.6, '#9A9A9A', M.METAL, x - 1.4, 0, z - 0.4, 4);
        B.cyl(0.05, 1.0, '#9A9A9A', M.METAL, x + 1.4, 0, z + 0.4, 4); B.cyl(0.05, 1.6, '#9A9A9A', M.METAL, x + 1.4, 0, z - 0.4, 4);
        B.box(3.6, 0.06, 2.0, '#C9CCD0', M.PLAIN, x, 1.28, z, 0, -0.45);
        B.box(3.5, 0.08, 1.9, '#1E2D4A', M.METAL, x, 1.31, z, 0, -0.45);
      }
      break;
    }
    case 'halfway': {
      B.wallBlock(w * 0.6, 2.6, d * 0.6, 0, 0, 0, S.wood, M.WOOD);
      B.roof(w * 0.6, d * 0.6, 0, 2.6, 0, 'hip', 0.9, 1.1);
      B.box(w * 0.5, 1.1, 0.5, S.trim, M.STONE, 0, 0, d * 0.3 + 0.25);
      B.glassPane(w * 0.45, 0.9, 0, 1.3, d * 0.3);
      B.umbrella(-w / 2, 0, d * 0.45, '#16A36D'); B.table(-w / 2, 0, d * 0.45);
      for (const x of [w / 2 - 0.5]) { B.chair(x, 0, d * 0.4, 0, S.wood); B.chair(x + 0.7, 0, d * 0.4, 0, S.wood); }
      break;
    }
  }
  return B.build();
}

function clubhouse(B: Builder, b: Building, S: Style, s?: GameState) {
  const w = b.w, d = b.d, L = b.level;
  const floors = L >= 3 ? 2 : 1;
  const H = floors * 3.4 + 0.5;
  const mw = L === 1 ? w : w * 0.7, md = d * 0.74;
  B.wallBlock(mw, H, md, 0, 0);
  const rh = B.roof(mw, md, 0, H, 0);
  // façade principale : fenêtres à volets, porche à pignon
  for (let f = 0; f < floors; f++) for (let k = -2; k <= 2; k++) {
    const x = (k * mw) / 5.4;
    if (f === 0 && Math.abs(k) === 0) continue;
    B.window(1.15, 1.55, x, 1.0 + f * 3.4, md / 2, 0, { shutters: S.wallMat !== M.RENDER || S.roofMat !== M.METAL });
  }
  for (const sx of [-1, 1]) B.window(1.1, 1.45, (sx * mw) / 2, 1.05, -md * 0.1, sx * Math.PI / 2, { shutters: true });
  // porche d'entrée
  B.at(0, 0, md / 2, 0, () => {
    B.box(4.2, 0.3, 3.2, S.plinth, M.STONE, 0, 0, 1.5);
    for (const sx of [-1, 1]) { B.box(0.32, 2.8, 0.32, S.trim, M.STONE, sx * 1.7, 0.3, 2.8); B.box(0.42, 0.2, 0.42, S.trim, M.STONE, sx * 1.7, 3.1, 2.8); }
    B.roof(4.4, 3.4, 0, 3.3, 1.5, 'gable', 0.7, 0.25);
    B.sign('club', 0, 3.4, 3.25);
  });
  B.door(1.6, 2.4, 0, md / 2, 0);
  B.lantern(-3.2, md / 2 + 4); B.lantern(3.2, md / 2 + 4);
  for (const sx of [-1, 1]) B.planter(sx * (mw / 2 - 2.6), md / 2 + 0.6, 2.6, sx > 0 ? '#C94F6A' : '#E7C24B');
  // lucarnes et cheminées
  if (S.roofKind === 'gable' && rh > 2.5) for (const sx of [-1, 1]) { const dz = md * 0.24; B.dormer(sx * mw * 0.27, H + rh * (1 - (dz + 0.45) / (md / 2)) - 0.15, dz, 0); }
  B.chimney(mw * 0.32, -md * 0.12, H + rh * 0.45, rh * 0.75 + 1.2);
  B.chimney(-mw * 0.36, -md * 0.05, H + rh * 0.4, rh * 0.8 + 1.0);
  // façade arrière : grandes baies sur la terrasse
  for (let k = -2; k <= 2; k++) B.window(1.6, 2.3, (k * mw) / 5.4, 0.55, -md / 2, Math.PI, { door: true });
  // aile (niveau 2+) et pavillon (niveau 3)
  if (L >= 2) {
    const ww = w - mw + 0.4, wd = d * 0.56, wx = mw / 2 + ww / 2 - 0.4;
    B.wallBlock(ww, 3.6, wd, wx, -d * 0.06);
    B.roof(wd, ww, wx, 3.6, -d * 0.06, S.roofKind === 'hip' ? 'hip' : 'gable', S.pitch * 0.9, S.overhang);
    for (let k = -1; k <= 1; k++) { B.window(1.2, 1.5, wx + (k * ww) / 3.2, 1.0, -d * 0.06 + wd / 2, 0, { shutters: true }); B.window(1.6, 2.2, wx + (k * ww) / 3.2, 0.55, -d * 0.06 - wd / 2, Math.PI, { door: true }); }
  }
  if (L >= 3) {
    const tx = -mw * 0.36;
    B.wallBlock(4.6, 10.2, 4.6, tx, 0.4);
    B.roof(4.6, 4.6, tx, 10.2, 0.4, 'hip', 1.3, 0.35);
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) B.at(tx, 0, 0.4, r, () => B.window(1.2, 1.8, 0, 7.6, 2.3, 0, {}));
    B.cyl(0.04, 2.2, '#C9A65C', M.METAL, tx, 10.2 + 2.9, 0.4, 5);
  }
  // terrasse : platelage, garde-corps, pergola, mobilier
  const tz = -d / 2 - 4.4;
  B.box(w * 0.94, 0.4, 8.6, S.wood, M.WOOD, 0, 0, tz + 0.4);
  for (let k = 0; k <= 14; k++) B.box(0.07, 0.95, 0.07, S.frame, M.PLAIN, -w * 0.47 + (k * w * 0.94) / 14, 0.4, tz - 3.85);
  B.box(w * 0.94, 0.07, 0.1, S.frame, M.PLAIN, 0, 1.32, tz - 3.85);
  B.box(w * 0.94, 0.05, 0.05, S.frame, M.PLAIN, 0, 0.85, tz - 3.85);
  for (let k = 0; k <= 4; k++) { const x = -w * 0.4 + (k * w * 0.8) / 4; B.box(0.2, 2.9, 0.2, S.wood, M.WOOD, x, 0.4, tz + 2.4); }
  B.box(w * 0.82, 0.18, 0.22, S.wood, M.WOOD, 0, 3.3, tz + 2.4);
  for (let k = 0; k < 18; k++) B.box(0.08, 0.14, 4.2, S.wood, M.WOOD, -w * 0.4 + (k * w * 0.8) / 17, 3.45, tz + 4.4);
  if (s) {
    const cols = ['#F4EFE2', '#16A36D', '#F4EFE2', '#D4AF65'];
    terraceSeats(b).forEach((st, i) => {
      const [lx, lz] = local(b, st.p);
      B.chair(lx, 0.4, lz, i % 2 ? Math.PI : 0, '#3B3B3B');
      if (i % 2 === 0) { B.table(lx, 0.4, lz + 0.8); if (lz < tz + 1.5) B.umbrella(lx, 0.4, lz + 0.8, cols[(i / 2) % 4 | 0]); }
    });
  }
  // bar extérieur
  B.box(4.2, 1.1, 0.8, S.wood, M.WOOD, w * 0.25, 0.4, -d / 2 - 0.9);
  B.box(4.4, 0.08, 1.0, '#2B2B2B', M.PLAIN, w * 0.25, 1.5, -d / 2 - 0.9);
  // mâts et drapeaux
  for (const [k, c] of [[0, '#16A36D'], [1, '#1F4E9C'], [2, '#D4AF65']] as [number, string][]) { const x = w / 2 + 2 + k * 1.4; B.cyl(0.06, 8, '#F2F2EE', M.PLAIN, x, 0, d / 2 + 3, 6); B.box(1.5, 0.95, 0.03, c, M.PLAIN, x + 0.78, 6.9, d / 2 + 3); }
}

function practice(B: Builder, b: Building, S: Style, s?: GameState) {
  const w = b.w, d = b.d;
  B.box(w, 0.25, d, '#C9C4B8', M.STONE, 0, 0, 0);
  B.wallBlock(w, 3.4, 0.35, 0, -d / 2 + 0.18, 0, S.wood, M.WOOD);
  const n = Math.round(w / 4.2);
  for (let k = 0; k <= n; k++) {
    const x = -w / 2 + 0.3 + (k * (w - 0.6)) / n;
    B.box(0.24, 3.4, 0.24, S.wood, M.WOOD, x, 0.25, d / 2 - 0.5);
    B.box(0.16, 0.26, d + 1.2, S.wood, M.WOOD, x, 3.62, 0.3, 0, -0.12);
  }
  B.box(w + 0.6, 0.12, d + 1.4, S.roof, S.roofMat === M.SLATE ? M.SLATE : M.METAL, 0, 3.86, 0.3, 0, -0.12);
  B.box(w + 0.6, 0.3, 0.08, S.frame, M.PLAIN, 0, 3.96 + (d / 2 + 1) * 0.12, d / 2 + 0.98);
  if (s) practiceBays(b).forEach((bay, i) => {
    const [lx] = local(b, bay.p);
    B.box(1.6, 0.04, 1.6, '#2E7D4F', M.PLAIN, lx, 0.25, d / 2 - 2.4);
    B.box(0.5, 0.04, 0.7, '#1F5C39', M.PLAIN, lx, 0.29, d / 2 - 2.2);
    B.box(0.06, 1.5, 1.6, '#DADFE2', M.PLAIN, lx + 1.15, 0.25, d / 2 - 2.6);
    B.cyl(0.18, 0.55, i % 2 ? '#173D4A' : '#5A5A5A', M.METAL, lx - 0.7, 0.25, d / 2 - 3.5, 8);
    B.push(new THREE.SphereGeometry(0.14, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), '#F4F4F0', M.PLAIN, new THREE.Matrix4().makeTranslation(lx - 0.7, 0.8, d / 2 - 3.5));
  });
  // distributeur de balles et enseigne
  B.box(1.4, 2.0, 1.0, '#C8352B', M.METAL, w / 2 - 1.3, 0.25, -d / 2 + 1.1);
  B.box(0.6, 0.4, 0.06, '#F5F7F2', M.PLAIN, w / 2 - 1.3, 1.4, -d / 2 + 1.62);
  B.sign('club', 0, 2.6, -d / 2 - 0.05, Math.PI);
}

function barn(B: Builder, b: Building, S: Style) {
  const w = b.w, d = b.d, L = b.level;
  const H = L === 2 ? 6.0 : 5.0;
  // grange de dessin animé : bardage rouge (bleu pour le grand modèle), toit gris bleuté, portes claires
  const clad = L === 2 ? '#4F8FC9' : '#D2553F';
  B.box(w + 0.2, 0.4, d + 0.2, '#D8CDB8', M.STONE, 0, 0, 0);
  B.box(w, H, d, clad, M.METAL, 0, 0.4, 0);
  B.roof(w, d, 0, H + 0.4, 0, 'gable', 0.28, 0.45, '#6E7F99', M.METAL, [clad, M.METAL]);
  for (let k = 0; k < (L === 2 ? 3 : 2); k++) {
    const x = -w / 2 + 3.6 + k * 5.2;
    B.box(4.2, 4.2, 0.12, '#F1ECE0', M.METAL, x, 0.4, d / 2 + 0.02);
    B.box(4.5, 0.25, 0.22, '#FFFFFF', M.PLAIN, x, 4.6, d / 2 + 0.06);
  }
  B.door(0.9, 2.1, w / 2 - 1.4, d / 2, 0, '#8E3A2E');
  for (let k = 0; k < 4; k++) B.glassPane(1.0, 0.5, -w / 2 + 2.5 + k * (w - 5) / 3, H - 0.8, -d / 2 - 0.02, Math.PI);
  // appentis, cuve, aires de stockage
  B.box(4, 3, d * 0.6, clad, M.METAL, -w / 2 - 2, 0, 0);
  B.box(4.4, 0.12, d * 0.6 + 0.6, '#6E7F99', M.METAL, -w / 2 - 2, 3.05, 0, 0, 0);
  B.push(new THREE.CylinderGeometry(0.9, 0.9, 3, 12).rotateZ(Math.PI / 2), '#D8D3C4', M.METAL, new THREE.Matrix4().makeTranslation(w / 2 + 2.2, 1.3, -d / 4));
  for (const sx of [-1, 1]) B.box(0.3, 0.9, 1.2, '#7A7A72', M.METAL, w / 2 + 2.2 + sx * 1.1, 0, -d / 4);
  for (const [i, c] of [[0, '#E6D7A6'], [1, '#6B5236'], [2, '#9A9A92']] as [number, string][]) {
    const z = d / 2 + 4 + 0, x = -w / 2 + 2 + i * 3.4;
    B.box(0.3, 1.2, 3, '#B9B5AA', M.STONE, x - 1.5, 0, z); B.box(3.3, 1.2, 0.3, '#B9B5AA', M.STONE, x, 0, z - 1.5);
    B.push(new THREE.ConeGeometry(1.3, 1.0, 7), c, M.PLAIN, new THREE.Matrix4().makeTranslation(x, 0.5, z));
  }
}

function brasserie(B: Builder, b: Building, S: Style, s?: GameState) {
  const w = b.w, d = b.d, L = b.level;
  B.wallBlock(w, 4.2, d, 0, 0);
  const rh = B.roof(w, d, 0, 4.2, 0);
  for (let k = -2; k <= 2; k++) B.window(1.5, 2.2, (k * w) / 5.4, 0.7, d / 2, 0, { shutters: k !== 0, door: k === 0 });
  B.chimney(w * 0.3, -d * 0.1, 4.2 + rh * 0.4, rh * 0.7 + 1);
  B.sign('resto', 0, 3.4, d / 2 + 0.08);
  // véranda vitrée côté terrasse
  B.at(0, 0, -d / 2, Math.PI, () => {
    B.box(w * 0.8, 0.35, 4.2, S.plinth, M.STONE, 0, 0, 2.1);
    for (let k = 0; k <= 6; k++) B.box(0.1, 3, 0.1, '#2B2F30', M.METAL, -w * 0.4 + (k * w * 0.8) / 6, 0.35, 4.15);
    for (let k = 0; k < 6; k++) B.glassPane(w * 0.8 / 6 - 0.1, 2.9, -w * 0.4 + (k + 0.5) * (w * 0.8 / 6), 0.4, 4.15);
    B.box(w * 0.82, 0.15, 4.6, '#DDE6E8', M.PLAIN, 0, 3.4, 2.1, 0, 0.12);
  });
  // pergola et vigne
  const pz = -d / 2 - 8.5;
  for (let k = 0; k <= 5; k++) { B.box(0.18, 2.8, 0.18, S.wood, M.WOOD, -w / 2 + (k * w) / 5, 0, pz); B.box(0.14, 0.16, 4.2, S.wood, M.WOOD, -w / 2 + (k * w) / 5, 2.8, pz + 2.1); }
  B.box(w, 0.16, 0.18, S.wood, M.WOOD, 0, 2.8, pz);
  for (let k = 0; k < 12; k++) B.push(new THREE.IcosahedronGeometry(0.55, 0), '#4D7A35', M.PLAIN, new THREE.Matrix4().makeTranslation(-w / 2 + (k * w) / 11, 3.05, pz + 1 + (k % 3)));
  if (s) terraceSeats(b).forEach((st, i) => {
    const [lx, lz] = local(b, st.p);
    B.chair(lx, 0, lz, i % 2 ? Math.PI : 0, '#2E2A26');
    if (i % 2 === 0) B.table(lx, 0, lz + 0.8);
  });
  B.planter(-w / 2 + 1.2, d / 2 + 0.8, 2, '#C94F6A'); B.planter(w / 2 - 1.2, d / 2 + 0.8, 2, '#C94F6A');
  if (L === 2) { B.box(w * 0.55, 0.7, 0.3, '#123D2D', M.PLAIN, 0, 4.25, d / 2 + 0.2); B.box(w * 0.5, 0.08, 0.32, '#D4AF65', M.PLAIN, 0, 4.6, d / 2 + 0.21); }
}

/** cibles et piquets de distance sur l'aire de practice */
export function rangeDecor(b: Building): THREE.BufferGeometry {
  const B = new Builder(STYLES.campagne);
  const f = AXES[b.rot];
  const cols = ['#E25B4F', '#F2C14E', '#F5F7F2', '#4A78C9'];
  [50, 100, 150, 200].forEach((d, k) => {
    for (const lat of [-14, 14]) {
      const x = f[0] * d + (f[1] !== 0 ? lat : 0), z = f[1] * d + (f[0] !== 0 ? lat : 0);
      B.cyl(0.05, 2.2, '#F2F2EE', M.PLAIN, x, 0, z, 4);
      B.box(0.9, 0.6, 0.05, cols[k], M.PLAIN, x + 0.45, 1.6, z);
    }
    // green cible avec drapeau
    const tx = f[0] * d + (k % 2 ? 9 : -9) * (f[1] !== 0 ? 1 : 0), tz = f[1] * d + (k % 2 ? 9 : -9) * (f[0] !== 0 ? 1 : 0);
    B.push(new THREE.CylinderGeometry(5 - k * 0.5, 5.4 - k * 0.5, 0.12, 24), '#5CCC5C', M.PLAIN, new THREE.Matrix4().makeTranslation(tx, 0.06, tz));
    B.cyl(0.03, 2.2, '#F2F2EE', M.PLAIN, tx, 0, tz, 4); B.box(0.6, 0.4, 0.02, cols[k], M.PLAIN, tx + 0.3, 1.8, tz);
  });
  return B.build().solid;
}

export function baseHeight(s: GameState, b: Building) {
  let h = -Infinity;
  for (const [dx, dz] of [[0, 0], [-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) h = Math.max(h, heightAt(s.world, b.x + dx * (b.rot % 2 ? b.d : b.w), b.z + dz * (b.rot % 2 ? b.w : b.d)));
  return b.walkable ? heightAt(s.world, b.x, b.z) : h;
}
