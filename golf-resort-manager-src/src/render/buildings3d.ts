// Architecture procédurale détaillée : volumes, socles, chaînes d'angle, fenêtres encadrées (croisillons, appuis,
// linteaux, volets), portes à seuil, toitures épaisses (débords, bordures, faîtages, lucarnes), cheminées, gouttières,
// terrasses, pergolas, mobilier. Chaque pièce porte un matériau (pierre, enduit, tuiles, ardoises, bois, tôle)
// dessiné par le shader des bâtiments. Styles régionaux.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Building, GameState } from '../sim/state';
import { heightAt } from '../sim/world';
import { parkingSpots, practiceBays, terraceSeats, AXES } from '../sim/places';

/** matériaux reconnus par le shader des bâtiments */
export const M = { PLAIN: 0, STONE: 1, TILE: 2, WOOD: 3, METAL: 4, RENDER: 5, SLATE: 6 } as const;

export interface Style { wall: string; wallMat: number; trim: string; roof: string; roofMat: number; roofKind: 'gable' | 'hip'; pitch: number; wood: string; frame: string; shutter: string; overhang: number; quoins: boolean; plinth: string }
// couleurs « dessin animé » : murs clairs et chauds, toits francs, volets vifs (chaque région garde son caractère)
export const STYLES: Record<string, Style> = {
  campagne: { wall: '#FFF4E2', wallMat: M.STONE, trim: '#EFDCBB', roof: '#D9583E', roofMat: M.TILE, roofKind: 'gable', pitch: 0.66, wood: '#9A6440', frame: '#FFFFFF', shutter: '#4FA6DB', overhang: 0.45, quoins: true, plinth: '#E0CDAA' },
  correze: { wall: '#F3E9D6', wallMat: M.STONE, trim: '#E0D2B8', roof: '#566C96', roofMat: M.SLATE, roofKind: 'hip', pitch: 0.78, wood: '#8A5A3A', frame: '#FFFFFF', shutter: '#D9553F', overhang: 0.4, quoins: true, plinth: '#D2C3A6' },
  mediterranee: { wall: '#FFE6BF', wallMat: M.RENDER, trim: '#F6D19C', roof: '#EC7A48', roofMat: M.TILE, roofKind: 'hip', pitch: 0.42, wood: '#A0703F', frame: '#FFFFFF', shutter: '#33B5AE', overhang: 0.55, quoins: false, plinth: '#E8C590' },
  ecosse: { wall: '#F2EEE6', wallMat: M.STONE, trim: '#DCD6CC', roof: '#4F6B95', roofMat: M.SLATE, roofKind: 'gable', pitch: 0.76, wood: '#7A5A40', frame: '#FFFFFF', shutter: '#2F78B5', overhang: 0.28, quoins: true, plinth: '#C9C2B6' },
  alpes: { wall: '#F7F0E3', wallMat: M.STONE, trim: '#B0703F', roof: '#B35A3A', roofMat: M.TILE, roofKind: 'gable', pitch: 0.55, wood: '#B0703F', frame: '#FFF6E2', shutter: '#4FA34A', overhang: 1.3, quoins: false, plinth: '#C9C0B0' },
  floride: { wall: '#FFFFFF', wallMat: M.RENDER, trim: '#EAF4F4', roof: '#35B8C8', roofMat: M.METAL, roofKind: 'hip', pitch: 0.4, wood: '#E0C89E', frame: '#FFFFFF', shutter: '#FF8A5C', overhang: 0.9, quoins: false, plinth: '#E6E0D2' },
};

/** panneau à texte : fond coloré, pictogramme et nom, dessinés sur une texture par le moteur */
export type SignIcon = 'flag' | 'ball' | 'fork' | 'cart' | 'cup' | 'wrench' | 'mug' | 'drop' | 'bolt' | 'none';
export interface SignLabel { text: string; icon: SignIcon; color: string; w: number; h: number; m: THREE.Matrix4 }
/** mobilier de terrasse : couleurs gaies */
const SEATS = ['#FF8A4C', '#35B5C6', '#F7C340', '#6DBF62'];

export class Builder {
  labels: SignLabel[] = [];
  /** globes de lampes (allumés la nuit) et leur position au sol, avec le rayon éclairé */
  lampG: THREE.BufferGeometry[] = [];
  pools: { p: THREE.Vector3; r: number }[] = [];
  lamp(r: number, x: number, y: number, z: number, light = 5, sy = 1) {
    const g = new THREE.SphereGeometry(r, 12, 9).scale(1, sy, 1).toNonIndexed(); g.deleteAttribute('uv');
    g.translate(x, y, z).applyMatrix4(this.T); this.lampG.push(g);
    this.pools.push({ p: new THREE.Vector3(x, 0, z).applyMatrix4(this.T), r: light });
  }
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
  /** boîte aux arêtes arrondies */
  rb(w: number, h: number, d: number, color: string, x: number, y: number, z: number, r = 0.1, ry = 0, rx = 0, mat: number = M.PLAIN) {
    return this.push(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)), color, mat, new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(1, 1, 1)));
  }
  ball(r: number, color: string, x: number, y: number, z: number, sy = 1, seg = 12) {
    return this.push(new THREE.SphereGeometry(r, seg, Math.max(5, Math.round(seg * 0.7))).scale(1, sy, 1), color, M.PLAIN, new THREE.Matrix4().makeTranslation(x, y, z));
  }
  /** barre ronde entre deux points */
  bar(a: [number, number, number], b: [number, number, number], r: number, color: string, mat: number = M.PLAIN, seg = 8) {
    const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), L = D.length();
    return this.push(new THREE.CylinderGeometry(r, r, L, seg), color, mat, new THREE.Matrix4().compose(A.addScaledVector(D, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.normalize()), new THREE.Vector3(1, 1, 1)));
  }
  /** grande enseigne à cadre clair, lisible des deux côtés (la caméra tourne librement) */
  board(text: string, icon: SignIcon, color: string, w: number, h: number, x: number, y: number, z: number, ry = 0, both = true, frame = '#FFE9B0') {
    this.at(x, y, z, ry, () => {
      this.rb(w + 0.36, h + 0.36, 0.24, frame, 0, -0.18, 0, 0.12);
      if (w > 2) for (const sx of [-1, 1]) this.box(0.16, 0.7, 0.16, '#F4F6F8', M.PLAIN, sx * w * 0.36, -0.75, -0.02);
      for (const side of both ? [0, Math.PI] : [0]) this.labels.push({ text, icon, color, w, h, m: this.T.clone().multiply(new THREE.Matrix4().makeRotationY(side)).multiply(new THREE.Matrix4().makeTranslation(0, h / 2, 0.135)) });
    });
  }
  /** store rayé à festons (façade vers +z) */
  awning(w: number, depth: number, x: number, y: number, z: number, a: string, b = '#FFFFFF') {
    const n = Math.max(4, Math.round(w / 0.8)) | 1, sw = w / n;
    for (let k = 0; k < n; k++) {
      const c = k % 2 ? b : a, px = x - w / 2 + (k + 0.5) * sw;
      this.box(sw, 0.08, depth, c, M.PLAIN, px, y, z + depth / 2, 0, 0.32);
      this.push(new THREE.CylinderGeometry(sw / 2, sw / 2, 0.08, 10, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), c, M.PLAIN, new THREE.Matrix4().makeTranslation(px, y - Math.sin(0.32) * depth / 2 + 0.03, z + depth * 0.975));
    }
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
    if (S.quoins) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let k = 0; k < Math.floor((h - 0.7) / 0.55); k++) {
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
    const TH = 0.32; // épaisseur du toit
    for (const lift of [TH, 0]) {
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
      for (const sz of [-1, 1]) this.box(0.18, TH + 0.1, L + 0.1, S.wood === S.trim ? S.wood : S.frame, M.PLAIN, x + sx * W, yE + (h + h * over / (d / 2)) / 2 - 0.04, z + sz * D / 2, 0, sz * Math.atan2(h + h * over / (d / 2), D));
    }
    // faîtage, bordures et gouttières
    const yR = y + h + TH;
    this.bar([x - ridge - 0.06, yR, z], [x + ridge + 0.06, yR, z], 0.17, color);
    if (kind === 'hip') for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.bar([x + sx * W, yE + TH, z + sz * D], [x + sx * ridge, yR, z], 0.13, color, M.PLAIN, 6);
    for (const sz of [-1, 1]) this.box(W * 2 + 0.12, TH + 0.08, 0.14, S.frame, M.PLAIN, x, yE - 0.04, z + sz * D);
    if (kind === 'hip') for (const sx of [-1, 1]) this.box(0.14, TH + 0.08, D * 2 + 0.12, S.frame, M.PLAIN, x + sx * W, yE - 0.04, z);
    if (yE > 1.5 && over > 0.2) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.cyl(0.06, yE - 0.05, '#F4F6F8', M.PLAIN, x + sx * (W - over + 0.1), 0.05, z + sz * (D - over + 0.08), 8);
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
      if (opts.shutters && !opts.door) {
        this.rb(w + 0.16, 0.26, 0.3, '#C9713F', 0, -0.3, 0.2, 0.06);
        for (let k = 0; k < 3; k++) this.ball(0.17, ['#FF6F91', '#5CB040', '#FFC93C'][(k + Math.round(Math.abs(x) + y)) % 3], (k - 1) * w * 0.34, 0.02, 0.22, 0.85, 8);
      }
      if (opts.shutters) for (const sx of [-1, 1]) {
        this.box(w * 0.52, h + 0.04, 0.05, S.shutter, M.WOOD, sx * (w * 0.79), -0.02, 0.06);
        this.box(w * 0.5, 0.06, 0.07, S.shutter, M.PLAIN, sx * (w * 0.79), h * 0.25, 0.08);
        this.box(w * 0.5, 0.06, 0.07, S.shutter, M.PLAIN, sx * (w * 0.79), h * 0.72, 0.08);
      }
    });
  }
  door(w: number, h: number, x: number, z: number, ry: number, color = '#E08A3C') {
    const S = this.S;
    this.at(x, 0, z, ry, () => {
      this.box(w + 0.7, 0.18, 0.9, S.plinth, M.STONE, 0, 0, 0.45);
      this.box(w + 0.3, h + 0.25, 0.12, S.trim, M.STONE, 0, 0.18, 0.02);
      this.box(w, h, 0.1, color, M.WOOD, 0, 0.18, 0.06);
      this.glassPane(w * 0.6, h * 0.35, 0, 0.18 + h * 0.55, 0.12);
      this.ball(0.07, '#FFD75E', w * 0.35, 0.2 + h * 0.45, 0.16, 1, 8);
    });
  }
  chimney(x: number, z: number, y0: number, h: number) {
    const S = this.S;
    this.box(0.9, h, 0.72, '#D4785A', M.STONE, x, y0, z);
    this.rb(1.16, 0.26, 0.98, S.trim, x, y0 + h, z, 0.08);
    for (const sx of [-1, 1]) this.cyl(0.13, 0.34, '#E88A5A', M.PLAIN, x + sx * 0.23, y0 + h + 0.24, z, 10, 0.1);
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
  /** parasol à quartiers de deux couleurs, avec festons */
  umbrella(x: number, y: number, z: number, color: string) {
    this.cyl(0.045, 2.35, '#FFFFFF', M.PLAIN, x, y, z, 6);
    for (let k = 0; k < 8; k++) {
      const c = k % 2 ? '#FFFFFF' : color, a = (k * Math.PI) / 4;
      this.push(new THREE.ConeGeometry(1.4, 0.55, 2, 1, true, a, Math.PI / 4), c, M.PLAIN, new THREE.Matrix4().makeTranslation(x, y + 2.46, z));
      this.push(new THREE.CylinderGeometry(1.4, 1.42, 0.2, 2, 1, true, a, Math.PI / 4), c, M.PLAIN, new THREE.Matrix4().makeTranslation(x, y + 2.09, z));
    }
    this.ball(0.09, color, x, y + 2.78, z, 1, 8);
  }
  table(x: number, y: number, z: number) { this.cyl(0.48, 0.07, '#FFFFFF', M.PLAIN, x, y + 0.7, z, 16); this.cyl(0.055, 0.72, '#D9DEE4', M.PLAIN, x, y, z, 6); this.cyl(0.24, 0.05, '#D9DEE4', M.PLAIN, x, y, z, 10); }
  chair(x: number, y: number, z: number, ry: number, color: string) {
    this.at(x, y, z, ry, () => {
      this.rb(0.5, 0.1, 0.48, color, 0, 0.4, 0, 0.05);
      this.rb(0.5, 0.5, 0.09, color, 0, 0.5, -0.22, 0.045);
      for (const [a, b] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) this.box(0.05, 0.42, 0.05, '#F4F1EA', M.PLAIN, a, 0, b);
    });
  }
  planter(x: number, z: number, w: number, flowers = '#FF6F91', ry = 0) {
    this.at(x, 0, z, ry, () => {
      this.rb(w, 0.5, 0.7, '#E9D7B5', 0, 0, 0, 0.1);
      const n = Math.max(2, Math.round(w / 0.6));
      for (let k = 0; k < n; k++) {
        const px = -w / 2 + 0.35 + (k * (w - 0.7)) / (n - 1);
        this.ball(0.36, k % 2 ? '#6CC04A' : '#58B045', px, 0.62, 0, 0.9, 10);
        for (const [a, b, c] of [[-0.13, 0.27, 0.12], [0.14, 0.24, 0.16], [0.02, 0.33, -0.1]]) this.ball(0.1, k % 2 ? '#FFFFFF' : flowers, px + a, 0.62 + b, c, 1, 7);
      }
    });
  }
  lantern(x: number, z: number) {
    this.cyl(0.18, 0.2, '#3E8E6B', M.PLAIN, x, 0, z, 10);
    this.cyl(0.07, 2.6, '#3E8E6B', M.PLAIN, x, 0, z, 8);
    this.cyl(0.2, 0.1, '#3E8E6B', M.PLAIN, x, 2.55, z, 10);
    this.lamp(0.27, x, 2.86, z, 4.5);
    this.push(new THREE.ConeGeometry(0.24, 0.18, 10), '#3E8E6B', M.PLAIN, new THREE.Matrix4().makeTranslation(x, 3.16, z));
  }
  /** voiturette garée (forme simplifiée de celles du parcours) */
  cart(x: number, z: number, ry = 0) {
    this.at(x, 0, z, ry, () => {
      this.rb(1.15, 0.42, 2.3, '#FFFFFF', 0, 0.32, 0, 0.18);
      this.box(1.18, 0.09, 1.7, '#35B56E', M.PLAIN, 0, 0.5, 0);
      this.rb(1.05, 0.34, 0.6, '#FFFFFF', 0, 0.62, 0.85, 0.15);
      this.rb(1.0, 0.16, 0.6, '#F2C27A', 0, 0.78, -0.25, 0.07); this.rb(1.0, 0.5, 0.14, '#F2C27A', 0, 0.86, -0.58, 0.07);
      this.rb(1.3, 0.12, 2.0, '#FFFFFF', 0, 1.95, -0.05, 0.06);
      for (const zz of [-0.85, 0.65]) for (const sx of [-0.52, 0.52]) this.cyl(0.035, 1.2, '#E9EDF0', M.PLAIN, sx, 0.75, zz, 6);
      for (const zz of [-0.72, 0.78]) for (const sx of [-0.55, 0.55]) this.push(new THREE.CylinderGeometry(0.27, 0.27, 0.2, 12).rotateZ(Math.PI / 2), '#3A3F4B', M.PLAIN, new THREE.Matrix4().makeTranslation(sx, 0.27, zz));
    });
  }
  build() { return { solid: mergeGeometries(this.solid)!, glass: this.glass.length ? mergeGeometries(this.glass)! : null, labels: this.labels, lamps: this.lampG.length ? mergeGeometries(this.lampG)! : null, pools: this.pools }; }
}

const local = (b: Building, p: [number, number]): [number, number] => {
  const t = (b.rot * Math.PI) / 2, dx = p[0] - b.x, dz = p[1] - b.z;
  return [dx * Math.cos(t) - dz * Math.sin(t), dx * Math.sin(t) + dz * Math.cos(t)];
};

/** modèle d'un bâtiment dans son repère local (façade = +z) */
export function buildingModel(b: Building, styleId: string, s?: GameState): { solid: THREE.BufferGeometry; glass: THREE.BufferGeometry | null; labels: SignLabel[]; lamps: THREE.BufferGeometry | null; pools: { p: THREE.Vector3; r: number }[] } {
  const S = STYLES[styleId] ?? STYLES.campagne;
  const B = new Builder(S);
  const w = b.w, d = b.d, L = b.level;
  switch (b.type) {
    case 'clubhouse': clubhouse(B, b, S, s); break;
    case 'parking': {
      if (s) for (const sp of parkingSpots(b)) { const [lx, lz] = local(b, sp.p); B.box(0.18, 0.1, 4.8, '#FFFFFF', M.PLAIN, lx - 1.4, 0.02, lz); }
      // bordures et îlots plantés
      for (const sz of [-1, 1]) B.box(w, 0.15, 0.25, '#F1ECE0', M.STONE, 0, 0, sz * (d / 2));
      for (const sx of [-1, 1]) B.box(0.25, 0.15, d, '#F1ECE0', M.STONE, sx * (w / 2), 0, 0);
      B.rb(w - 8, 0.28, 2.0, '#EDE7DA', 0, -0.02, 0, 0.1); B.rb(w - 8.5, 0.2, 1.5, '#5FBE3C', 0, 0.12, 0, 0.09);
      for (let k = 0; k < 6; k++) { const x = -w / 2 + 5 + (k * (w - 10)) / 5; B.ball(0.62, k % 2 ? '#6CC04A' : '#58B045', x, 0.72, 0, 0.92, 14); for (const [a, h, c] of [[-0.25, 0.42, 0.25], [0.3, 0.38, 0.1], [0.02, 0.55, -0.12]]) B.ball(0.12, k % 2 ? '#FF7FA0' : '#FFD24A', x + a, 0.72 + h, c, 1, 7); }
      for (const [x, z] of [[-w / 2 + 1, -d / 2 + 1], [w / 2 - 1, -d / 2 + 1], [-w / 2 + 1, d / 2 - 1], [w / 2 - 1, d / 2 - 1], [0, -d / 2 + 1], [0, d / 2 - 1]]) {
        const sz = z < 0 ? 1 : -1;
        B.cyl(0.2, 0.3, '#FFD24A', M.PLAIN, x, 0, z, 10); B.cyl(0.08, 4.6, '#F4F6F8', M.PLAIN, x, 0, z, 8);
        B.bar([x, 4.5, z], [x, 4.75, z + sz * 0.9], 0.07, '#F4F6F8'); B.lamp(0.32, x, 4.68, z + sz * 1.0, 7, 0.8); B.cyl(0.36, 0.1, '#F4F6F8', M.PLAIN, x, 4.86, z + sz * 1.0, 12, 0.2);
      }
      // grand panneau « P » à l'angle, lisible des deux côtés
      B.cyl(0.09, 2.6, '#F4F6F8', M.PLAIN, w / 2 - 3, 0, d / 2 - 0.7, 8);
      B.board('P', 'none', '#3D8EE0', 1.5, 1.5, w / 2 - 3, 2.6, d / 2 - 0.7, 0, true, '#FFFFFF');
      break;
    }
    case 'practice': practice(B, b, S, s); break;
    case 'putting': {
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; const c = ['#FF6B4A', '#FFC93C', '#3FA9E8', '#FF7FA0', '#7A6FE0'][k]; B.cyl(0.03, 1.2, '#FFFFFF', M.PLAIN, Math.cos(a) * 5, 0, Math.sin(a) * 4, 6); B.box(0.42, 0.28, 0.03, c, M.PLAIN, Math.cos(a) * 5 + 0.22, 0.88, Math.sin(a) * 4); }
      B.chair(-3, 0, d / 2 - 0.4, Math.PI, SEATS[0]); B.chair(-2.3, 0, d / 2 - 0.4, Math.PI, SEATS[1]);
      B.board('PUTTING', 'flag', '#2FA866', 2.6, 0.8, 3, 0.75, d / 2 - 0.3, 0, true);
      break;
    }
    case 'barn': barn(B, b, S); break;
    case 'proshop': {
      B.wallBlock(w, 3.8, d, 0, 0);
      B.roof(w, d, 0, 3.8, 0);
      for (let k = -1; k <= 1; k++) B.window(w * 0.24, 2.3, (k * w) / 3.4, 0.55, d / 2, 0, { door: k === 0 });
      B.awning(w * 0.9, 1.5, 0, 3.0, d / 2 + 0.05, '#2FB36F');
      B.board('PRO SHOP', 'ball', '#2FA866', L === 2 ? 10 : 8, L === 2 ? 1.9 : 1.6, 0, 4.25, d / 2 + 0.25);
      // balle géante sur son tee, au faîte du toit
      { const y = 3.8 + (d / 2) * S.pitch + 0.2, r = L === 2 ? 1.25 : 1.0; B.push(new THREE.CylinderGeometry(0.62, 0.16, 1.0, 14), '#FF6B4A', M.PLAIN, new THREE.Matrix4().makeTranslation(0, y + 0.5, 0)); B.ball(r, '#FFFFFF', 0, y + 0.95 + r * 0.82, 0, 1, 22); }
      B.planter(-w / 2 + 1, d / 2 + 1, 1.6, '#FFC93C'); B.planter(w / 2 - 1, d / 2 + 1, 1.6, '#FFC93C');
      for (let k = -1; k <= 1; k += 2) B.window(1.4, 1.5, k * w * 0.25, 1.0, -d / 2, Math.PI, {});
      break;
    }
    case 'brasserie': brasserie(B, b, S, s); break;
    case 'cartbarn': {
      B.wallBlock(w, 3.0, 0.4, 0, -d / 2 + 0.2, 0, S.wood, M.WOOD);
      for (let k = 0; k <= 5; k++) { const x = -w / 2 + 0.2 + (k * (w - 0.4)) / 5; B.box(0.22, 3.0, 0.22, S.wood, M.WOOD, x, 0, d / 2 - 0.3); B.box(0.12, 0.12, 1.2, S.wood, M.WOOD, x, 2.55, d / 2 - 0.9, 0, -0.7); }
      B.roof(w, d, 0, 3.0, 0, 'gable', 0.32, 0.5);
      B.box(w - 0.4, 0.06, d - 0.4, '#E4DECF', M.STONE, 0, 0, 0);
      B.board('VOITURETTES', 'cart', '#F08A2E', 9.5, 1.5, 0, 3.35, d / 2 + 0.3);
      const n = L === 2 ? 12 : 7;
      for (let k = 0; k < n; k++) {
        const x = -w / 2 + 1.4 + (k * (w - 2.8)) / Math.max(1, n - 1);
        B.cart(x, d / 2 - 2.4);
        B.rb(0.42, 1.3, 0.3, '#3FA9E8', x, 0, -d / 2 + 0.6, 0.08); B.box(0.24, 0.24, 0.04, '#D8FF9A', M.PLAIN, x, 0.85, -d / 2 + 0.76);
      }
      break;
    }
    case 'staffroom': {
      B.wallBlock(w, 3.0, d, 0, 0);
      B.roof(w, d, 0, 3.0, 0, 'gable', 0.6, 0.3);
      for (let k = -1; k <= 1; k++) B.window(1.1, 1.2, (k * w) / 3.6, 0.95, d / 2, 0, { shutters: true });
      B.door(0.95, 2.05, w / 2 - 1.1, d / 2, 0);
      B.board('PERSONNEL', 'mug', '#7A6FE0', 6, 1.2, 0, 3.3, d / 2 + 0.2);
      break;
    }
    case 'reservoir': {
      B.box(w, 0.3, d, '#D9D3C4', M.STONE, 0, -0.3, 0);
      for (const sz of [-1, 1]) B.rb(w, 1.45, 0.8, '#EFE8D8', 0, -0.3, sz * (d / 2 - 0.4), 0.16, 0, 0, M.STONE);
      for (const sx of [-1, 1]) B.rb(0.8, 1.45, d, '#EFE8D8', sx * (w / 2 - 0.4), -0.3, 0, 0.16, 0, 0, M.STONE);
      // eau : bord clair, fond profond, deux rides
      B.box(w - 1.5, 0.05, d - 1.5, '#8CE3F5', M.PLAIN, 0, 0.7, 0); B.rb(w - 2.6, 0.06, d - 2.6, '#38B9EA', 0, 0.71, 0, 0.03);
      for (const [x, z, l] of [[-3, -2.5, 3], [2.5, 1.5, 3.6], [-1.5, 4, 2.4], [4, -4.5, 2.2]]) B.rb(l, 0.04, 0.2, '#D6F6FF', x, 0.76, z, 0.02);
      for (const sz of [-1, 1]) { for (let k = 0; k <= 6; k++) B.cyl(0.05, 0.95, '#FFFFFF', M.PLAIN, -w / 2 + 0.4 + (k * (w - 0.8)) / 6, 1.1, sz * (d / 2 - 0.4), 6); for (const y of [1.55, 2.0]) B.bar([-w / 2 + 0.4, y, sz * (d / 2 - 0.4)], [w / 2 - 0.4, y, sz * (d / 2 - 0.4)], 0.05, '#FFFFFF'); }
      // local de pompage et conduite
      B.wallBlock(2.6, 2.4, 2.6, w / 2 + 1.8, 0); B.roof(2.6, 2.6, w / 2 + 1.8, 2.4, 0, 'hip', 0.7, 0.25);
      B.door(0.8, 1.8, w / 2 + 1.8, 1.3, 0);
      B.board('EAU', 'drop', '#2F9FE0', 2.4, 0.85, w / 2 + 1.8, 2.75, 1.65);
      B.bar([w / 2 - 1.2, 1.35, -0.7], [w / 2 + 0.6, 1.35, -0.7], 0.17, '#3FA9E8', M.PLAIN, 10); B.bar([w / 2 - 1.2, 1.35, -0.7], [w / 2 - 1.2, 0.5, -0.7], 0.17, '#3FA9E8', M.PLAIN, 10); B.ball(0.18, '#3FA9E8', w / 2 - 1.2, 1.35, -0.7);
      break;
    }
    case 'solar': {
      for (let r = 0; r < 3; r++) for (let k = 0; k < 5; k++) {
        const x = -w / 2 + 2.2 + k * ((w - 4.4) / 4), z = -d / 2 + 2 + r * ((d - 4) / 2), a = 0.5;
        for (const sx of [-1.3, 1.3]) { B.cyl(0.08, 0.75, '#F4F6F8', M.PLAIN, x + sx, 0, z + 0.75, 6); B.cyl(0.08, 1.6, '#F4F6F8', M.PLAIN, x + sx, 0, z - 0.75, 6); }
        // cadre blanc, cellules bleues séparées par de fins joints clairs
        B.rb(4.1, 0.14, 2.6, '#FFFFFF', x, 1.12, z, 0.06, 0, a);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
          const u = -1.44 + i * 0.96, v = -0.6 + j * 1.2;
          B.box(0.88, 0.05, 1.1, (i + j) % 2 ? '#3E86F0' : '#2F74E0', M.PLAIN, x + u, 1.165 + 0.085 * Math.cos(a) - v * Math.sin(a), z + v * Math.cos(a) + 0.085 * Math.sin(a), 0, a);
        }
      }
      B.rb(1.1, 1.5, 0.7, '#F4F6F8', w / 2 + 0.6, 0, d / 2 - 1, 0.12);
      B.labels.push({ text: '', icon: 'bolt', color: '#FFC93C', w: 0.8, h: 0.8, m: new THREE.Matrix4().makeTranslation(w / 2 + 0.6, 0.85, d / 2 - 0.64) });
      break;
    }
    case 'halfway': {
      const bw = w * 0.62, bd = d * 0.6;
      B.box(w, 0.12, d, '#E9D7B5', M.STONE, 0, 0, 0);
      B.wallBlock(bw, 2.8, bd, 0, 0, 0, '#FFF1D6', M.PLAIN);
      B.roof(bw, bd, 0, 2.8, 0, 'hip', 0.6, 0.35);
      // comptoir, ouverture de service et store rayé
      B.rb(bw * 0.94, 1.1, 0.7, '#E08A3C', 0, 0, bd / 2 + 0.3, 0.1, 0, 0, M.WOOD); B.rb(bw, 0.12, 0.9, '#FFFFFF', 0, 1.1, bd / 2 + 0.32, 0.05);
      B.box(bw * 0.84, 1.15, 0.05, '#5B3A29', M.PLAIN, 0, 1.25, bd / 2 + 0.01);
      for (let k = 0; k < 4; k++) B.cyl(0.09, 0.3, ['#FF6B4A', '#FFC93C', '#3FA9E8', '#6DBF62'][k], M.PLAIN, -bw * 0.3 + k * bw * 0.2, 1.22, bd / 2 + 0.3, 8);
      B.awning(bw, 1.3, 0, 2.5, bd / 2 + 0.02, '#FF6B4A');
      B.board('BUVETTE', 'cup', '#FF6B4A', 3.8, 0.95, 0, 3.15, bd / 2 + 0.35);
      // gobelet géant avec sa paille, sur le toit
      { const y = 2.8 + (bd / 2) * 0.6 + 0.2; B.push(new THREE.CylinderGeometry(0.72, 0.5, 1.5, 18), '#FF6B4A', M.PLAIN, new THREE.Matrix4().makeTranslation(0, y + 0.75, 0)); B.push(new THREE.CylinderGeometry(0.655, 0.59, 0.42, 18).scale(1.02, 1, 1.02), '#FFFFFF', M.PLAIN, new THREE.Matrix4().makeTranslation(0, y + 0.8, 0)); B.cyl(0.8, 0.16, '#FFFFFF', M.PLAIN, 0, y + 1.48, 0, 18); B.bar([0.1, y + 1.6, 0], [0.42, y + 2.6, 0], 0.09, '#3FA9E8'); }
      B.umbrella(-w / 2 + 0.2, 0, d * 0.5, '#2FB36F'); B.table(-w / 2 + 0.2, 0, d * 0.5);
      B.chair(-w / 2 + 1.1, 0, d * 0.5, -Math.PI / 2, SEATS[0]); B.chair(w / 2 - 0.6, 0, d * 0.42, 0, SEATS[1]); B.chair(w / 2 + 0.2, 0, d * 0.42, 0, SEATS[2]);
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
  });
  B.door(1.6, 2.4, 0, md / 2, 0);
  B.board('CLUB-HOUSE', 'flag', '#D9483B', L === 1 ? 10.5 : 10, 1.9, 0, H + (floors === 1 ? 1.0 : 0.5), md / 2 + 0.2);
  B.lantern(-3.2, md / 2 + 4); B.lantern(3.2, md / 2 + 4);
  for (const sx of L >= 3 ? [1] : [-1, 1]) B.planter(sx * (mw / 2 - 2.6), md / 2 + 0.6, 2.6, sx > 0 ? '#FF6F91' : '#FFC93C');
  // lucarnes et cheminées
  if (S.roofKind === 'gable' && rh > 2.5) for (const sx of L >= 3 ? [1] : [-1, 1]) { const dz = md * 0.24; B.dormer(sx * mw * 0.27, H + rh * (1 - (dz + 0.45) / (md / 2)) - 0.15, dz, 0); }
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
    const tx = -mw * 0.36, tz = md / 2 - 1, th = 13.5;
    B.wallBlock(4.6, th, 4.6, tx, tz);
    B.roof(4.6, 4.6, tx, th, tz, 'hip', 1.3, 0.35);
    // horloge sur les quatre faces
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) B.at(tx, 0, tz, r, () => {
      const disc = (q: number, y: number, dz: number, c: string) => B.push(new THREE.CylinderGeometry(q, q, 0.12, 24).rotateX(Math.PI / 2), c, M.PLAIN, new THREE.Matrix4().makeTranslation(0, y, dz));
      disc(1.35, th - 1.9, 2.33, '#FFC93C'); disc(1.12, th - 1.9, 2.38, '#FFFFFF');
      B.box(0.13, 0.85, 0.05, '#33507A', M.PLAIN, 0, th - 1.95, 2.46); B.box(0.62, 0.13, 0.05, '#33507A', M.PLAIN, 0.27, th - 1.96, 2.46);
      if (r === 0) B.window(1.2, 1.8, 0, 5.6, 2.3, 0, {});
    });
    B.cyl(0.07, 2.4, '#FFFFFF', M.PLAIN, tx, th + 3.0, tz, 8); B.box(1.3, 0.8, 0.05, '#2FB36F', M.PLAIN, tx + 0.7, th + 4.5, tz); B.ball(0.14, '#FFD75E', tx, th + 5.45, tz, 1, 8);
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
    const cols = ['#FF6B4A', '#2FB36F', '#3FA9E8', '#FFC93C'];
    terraceSeats(b).forEach((st, i) => {
      const [lx, lz] = local(b, st.p);
      B.chair(lx, 0.4, lz, i % 2 ? Math.PI : 0, SEATS[(i >> 1) % 4]);
      if (i % 2 === 0) { B.table(lx, 0.4, lz + 0.8); if (lz < tz + 1.5 && (L < 3 || (i / 2) % 2 === 0)) B.umbrella(lx, 0.4, lz + 0.8, cols[(i / 2) % 4 | 0]); }
    });
  }
  // bar extérieur
  B.box(4.2, 1.1, 0.8, S.wood, M.WOOD, w * 0.25, 0.4, -d / 2 - 0.9);
  B.rb(4.5, 0.14, 1.1, '#FFFFFF', w * 0.25, 1.48, -d / 2 - 0.9, 0.06);
  // mâts et drapeaux
  for (const [k, c] of [[0, '#2FB36F'], [1, '#3D8EE0'], [2, '#FFC93C']] as [number, string][]) { const x = w / 2 + 2 + k * 1.4; B.cyl(0.09, 8, '#FFFFFF', M.PLAIN, x, 0, d / 2 + 3, 8); B.ball(0.16, '#FFD75E', x, 8.1, d / 2 + 3, 1, 10); B.box(1.2, 1.0, 0.05, c, M.PLAIN, x + 0.68, 6.85, d / 2 + 3); }
}

function practice(B: Builder, b: Building, S: Style, s?: GameState) {
  const w = b.w, d = b.d;
  B.box(w, 0.25, d, '#EADFC8', M.STONE, 0, 0, 0);
  B.wallBlock(w, 3.4, 0.35, 0, -d / 2 + 0.18, 0, '#F3C98B', M.WOOD);
  for (let k = 1; k < 6; k++) B.box(0.22, 2.7, 0.1, '#FFFFFF', M.PLAIN, -w / 2 + (k * w) / 6, 0.5, -d / 2 - 0.03);
  const n = Math.round(w / 4.2);
  for (let k = 0; k <= n; k++) {
    const x = -w / 2 + 0.3 + (k * (w - 0.6)) / n;
    B.box(0.24, 3.4, 0.24, S.wood, M.WOOD, x, 0.25, d / 2 - 0.5);
    B.box(0.16, 0.26, d + 1.2, S.wood, M.WOOD, x, 3.62, 0.3, 0, -0.12);
  }
  B.box(w + 0.6, 0.12, d + 1.4, S.roof, S.roofMat === M.SLATE ? M.SLATE : M.METAL, 0, 3.86, 0.3, 0, -0.12);
  const yb = (z: number) => 3.92 - (0.3 - z) * 0.1206; // hauteur du toit incliné
  for (const z of [d / 2 + 1.02, -d / 2 - 0.42]) B.box(w + 0.8, 0.36, 0.14, S.frame, M.PLAIN, 0, yb(z) - 0.18, z);
  for (const sx of [-1, 1]) B.box(0.14, 0.36, d + 1.44, S.frame, M.PLAIN, sx * (w / 2 + 0.33), 3.74, 0.3, 0, -0.12);
  if (s) practiceBays(b).forEach((bay, i) => {
    const [lx] = local(b, bay.p);
    B.box(1.6, 0.04, 1.6, '#4CC06A', M.PLAIN, lx, 0.25, d / 2 - 2.4);
    B.box(0.5, 0.04, 0.7, '#8BE07A', M.PLAIN, lx, 0.29, d / 2 - 2.2);
    B.rb(0.12, 1.4, 1.6, '#FFFFFF', lx + 1.15, 0.25, d / 2 - 2.6, 0.05);
    // seau de balles
    B.cyl(0.2, 0.42, ['#FF6B4A', '#FFC93C', '#3FA9E8'][i % 3], M.PLAIN, lx - 0.75, 0.25, d / 2 - 3.3, 12, 0.27); B.ball(0.24, '#FFFFFF', lx - 0.75, 0.68, d / 2 - 3.3, 0.6, 10);
  });
  // distributeur de balles et enseigne
  B.rb(1.4, 2.0, 1.0, '#FF6B4A', w / 2 - 1.3, 0.25, -d / 2 + 1.1, 0.14);
  B.rb(0.8, 0.7, 0.08, '#E6F7FF', w / 2 - 1.3, 1.25, -d / 2 + 1.62, 0.03);
  B.board('PRACTICE', 'ball', '#3D8EE0', 8.5, 1.6, 0, 3.95, -d / 2 - 0.4, Math.PI, true);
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
    // portes à croisillons
    for (const sx of [-1, 1]) { const cx = x + sx * 1.05; for (const e of [-1, 1]) { B.box(0.18, 4.2, 0.08, clad, M.PLAIN, cx + e * 0.93, 0.4, d / 2 + 0.1); B.bar([cx - 0.85, e > 0 ? 0.6 : 4.4, d / 2 + 0.1], [cx + 0.85, e > 0 ? 4.4 : 0.6, d / 2 + 0.1], 0.08, clad, M.PLAIN, 4); } for (const y of [0.4, 4.42]) B.box(2.04, 0.18, 0.08, clad, M.PLAIN, cx, y, d / 2 + 0.1); }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.4, H, 0.4, '#FFFFFF', M.PLAIN, sx * w / 2, 0.4, sz * d / 2);
  B.board('ENTRETIEN', 'wrench', '#3D7FC4', 8, 1.5, 0, H + 0.75, d / 2 + 0.3);
  B.door(0.9, 2.1, w / 2 - 1.4, d / 2, 0);
  for (let k = 0; k < 4; k++) B.glassPane(1.0, 0.5, -w / 2 + 2.5 + k * (w - 5) / 3, H - 0.8, -d / 2 - 0.02, Math.PI);
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 + 0.03), y = H - 0.2;
    B.push(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 24).rotateZ(Math.PI / 2), '#FFFFFF', M.PLAIN, new THREE.Matrix4().makeTranslation(x, y, 0));
    B.push(new THREE.CylinderGeometry(0.75, 0.75, 0.14, 24).rotateZ(Math.PI / 2), '#8FD6F2', M.PLAIN, new THREE.Matrix4().makeTranslation(x, y, 0));
    B.box(0.18, 1.6, 0.13, '#FFFFFF', M.PLAIN, x, y - 0.8, 0); B.box(0.18, 0.13, 1.6, '#FFFFFF', M.PLAIN, x, y - 0.065, 0);
  }
  // appentis, cuve, aires de stockage
  B.box(4, 3, d * 0.6, clad, M.METAL, -w / 2 - 2, 0, 0);
  B.box(4.4, 0.12, d * 0.6 + 0.6, '#6E7F99', M.METAL, -w / 2 - 2, 3.05, 0, 0, 0);
  B.push(new THREE.CylinderGeometry(0.9, 0.9, 3, 20).rotateZ(Math.PI / 2), '#FFC93C', M.PLAIN, new THREE.Matrix4().makeTranslation(w / 2 + 2.2, 1.3, -d / 4));
  for (const sx of [-1, 1]) B.box(0.3, 0.9, 1.2, '#F4F6F8', M.PLAIN, w / 2 + 2.2 + sx * 1.1, 0, -d / 4);
  // casiers à sable, terre et gravier derrière le hangar (devant, ils gênaient les machines garées)
  for (const [i, c] of [[0, '#FFE39A'], [1, '#A8703F'], [2, '#C3CAD2']] as [number, string][]) {
    const z = -d / 2 - 2.4, x = -w / 2 + 3 + i * 3.5;
    for (const sx of [-1, 1]) B.rb(0.34, 1.2, 3.2, '#EFE8D8', x + sx * 1.6, 0, z, 0.08);
    B.rb(3.5, 1.2, 0.34, '#EFE8D8', x, 0, z + 1.6, 0.08);
    B.ball(1.4, c, x, 0, z, 0.75, 18);
  }
}

function brasserie(B: Builder, b: Building, S: Style, s?: GameState) {
  const w = b.w, d = b.d, L = b.level;
  B.wallBlock(w, 4.2, d, 0, 0);
  const rh = B.roof(w, d, 0, 4.2, 0);
  for (let k = -2; k <= 2; k++) B.window(1.5, 2.2, (k * w) / 5.4, 0.7, d / 2, 0, { shutters: k !== 0, door: k === 0 });
  B.chimney(w * 0.3, -d * 0.1, 4.2 + rh * 0.4, rh * 0.7 + 1);
  B.board(L === 2 ? 'RESTAURANT' : 'BRASSERIE', 'fork', '#C4384A', L === 2 ? 12 : 10, 1.8, 0, 4.75, d / 2 + 0.25);
  B.awning(2.6, 1.2, 0, 3.15, d / 2 + 0.1, '#C4384A');
  // toque géante au faîte du toit
  { const y = 4.2 + (d / 2) * S.pitch + 0.25, x = -w * 0.22; B.cyl(0.95, 1.1, '#FFFFFF', M.PLAIN, x, y, 0, 20, 1.02); B.cyl(1.0, 0.24, '#C4384A', M.PLAIN, x, y + 0.06, 0, 20); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; B.ball(0.62, '#FFFFFF', x + Math.cos(a) * 0.72, y + 1.45, Math.sin(a) * 0.72, 0.95, 12); } B.ball(0.95, '#FFFFFF', x, y + 1.7, 0, 0.75, 16); }
  // véranda vitrée côté terrasse
  B.at(0, 0, -d / 2, Math.PI, () => {
    B.box(w * 0.8, 0.35, 4.2, S.plinth, M.STONE, 0, 0, 2.1);
    for (let k = 0; k <= 6; k++) B.box(0.1, 3, 0.1, '#FFFFFF', M.PLAIN, -w * 0.4 + (k * w * 0.8) / 6, 0.35, 4.15);
    for (let k = 0; k < 6; k++) B.glassPane(w * 0.8 / 6 - 0.1, 2.9, -w * 0.4 + (k + 0.5) * (w * 0.8 / 6), 0.4, 4.15);
    B.box(w * 0.82, 0.15, 4.6, '#BFEBFA', M.PLAIN, 0, 3.4, 2.1, 0, 0.12);
    for (let k = 0; k <= 8; k++) B.box(0.14, 0.24, 4.7, '#FFFFFF', M.PLAIN, -w * 0.41 + (k * w * 0.82) / 8, 3.37, 2.1, 0, 0.12);
  });
  // pergola et vigne
  const pz = -d / 2 - 8.5;
  for (let k = 0; k <= 5; k++) { B.box(0.18, 2.8, 0.18, S.wood, M.WOOD, -w / 2 + (k * w) / 5, 0, pz); B.box(0.14, 0.16, 4.2, S.wood, M.WOOD, -w / 2 + (k * w) / 5, 2.8, pz + 2.1); }
  B.box(w, 0.16, 0.18, S.wood, M.WOOD, 0, 2.8, pz);
  for (let k = 0; k < 12; k++) { const x = -w / 2 + (k * w) / 11, z = pz + 1 + (k % 3); B.ball(0.68, k % 2 ? '#6CC04A' : '#58B045', x, 3.1, z, 0.75, 12); if (k % 2) for (const [a, h] of [[0, 0], [0.13, 0.16], [-0.13, 0.16], [0, 0.3]]) B.ball(0.12, '#8E5BC7', x + a, 2.4 + h, z + 0.35, 1, 7); }
  if (s) terraceSeats(b).forEach((st, i) => {
    const [lx, lz] = local(b, st.p);
    B.chair(lx, 0, lz, i % 2 ? Math.PI : 0, SEATS[(i >> 1) % 4]);
    if (i % 2 === 0) { B.table(lx, 0, lz + 0.8); B.cyl(0.5, 0.16, ['#C4384A', '#FFFFFF'][(i / 2) % 2 | 0], M.PLAIN, lx, 0.63, lz + 0.8, 16); }
  });
  B.planter(-w / 2 + 1.2, d / 2 + 0.8, 2, '#FF6F91'); B.planter(w / 2 - 1.2, d / 2 + 0.8, 2, '#FF6F91');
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
