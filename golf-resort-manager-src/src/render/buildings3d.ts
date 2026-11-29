// Architecture procédurale : chaque type de bâtiment possède un modèle volumique par niveau, décliné selon
// le style régional (pierre calcaire et ardoise, granit et lauzes, enduit ocre et tuiles, chalet bois, stuc).
// Les vitrages s'illuminent la nuit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Building, GameState } from '../sim/state';
import { heightAt } from '../sim/world';
import { parkingSpots, practiceBays, terraceSeats, AXES } from '../sim/places';

export interface Style { wall: string; trim: string; roof: string; roofKind: 'gable' | 'hip'; pitch: number; wood: string; frame: string; shutter: string; overhang: number }
export const STYLES: Record<string, Style> = {
  campagne: { wall: '#E9E0CC', trim: '#CBBFA6', roof: '#4E5863', roofKind: 'gable', pitch: 0.85, wood: '#7B5A3E', frame: '#F4F1EA', shutter: '#6F8FA0', overhang: 0.5 },
  correze: { wall: '#BDB6AA', trim: '#9C958A', roof: '#3E434A', roofKind: 'hip', pitch: 1.0, wood: '#6B4A33', frame: '#EFEBE3', shutter: '#7A3E2E', overhang: 0.45 },
  mediterranee: { wall: '#EBCB9E', trim: '#D9B482', roof: '#C0643E', roofKind: 'hip', pitch: 0.42, wood: '#8A6440', frame: '#F6EFE3', shutter: '#4F8C8A', overhang: 0.6 },
  ecosse: { wall: '#ABA79E', trim: '#8E8A82', roof: '#454B52', roofKind: 'gable', pitch: 0.95, wood: '#5A4636', frame: '#F7F7F2', shutter: '#2F3B46', overhang: 0.3 },
  alpes: { wall: '#A29D92', trim: '#8A5A35', roof: '#4A3A30', roofKind: 'gable', pitch: 0.55, wood: '#8A5A35', frame: '#E9DFC8', shutter: '#3E5A3A', overhang: 1.4 },
  floride: { wall: '#F3F0E7', trim: '#E2DDD0', roof: '#4E8F8C', roofKind: 'hip', pitch: 0.4, wood: '#C9B79A', frame: '#FFFFFF', shutter: '#3F7E9B', overhang: 0.9 },
};

class Builder {
  wallColor = '#D8D0C0';
  solid: THREE.BufferGeometry[] = [];
  glass: THREE.BufferGeometry[] = [];
  private c = new THREE.Color();
  add(g: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0, ry = 0) {
    const geo = (g.index ? g.toNonIndexed() : g);
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    this.c.set(color);
    const n = geo.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = this.c.r; col[i * 3 + 1] = this.c.g; col[i * 3 + 2] = this.c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (geo.attributes.uv) geo.deleteAttribute('uv');
    this.solid.push(geo);
    return this;
  }
  box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, ry = 0) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, ry); }
  win(w: number, h: number, x: number, y: number, z: number, face: 'z' | '-z' | 'x' | '-x', frame: string) {
    const t = 0.12;
    const [gw, gd] = face === 'z' || face === '-z' ? [w, t] : [t, w];
    const off = face === 'z' ? [0, 0.04] : face === '-z' ? [0, -0.04] : face === 'x' ? [0.04, 0] : [-0.04, 0];
    this.box(gw + (gw > t ? 0.24 : 0.05), h + 0.24, gd + (gd > t ? 0.24 : 0.05), frame, x, y - 0.12, z);
    const g = new THREE.BoxGeometry(gw, h, gd).toNonIndexed();
    g.translate(x + off[0], y + h / 2, z + off[1]);
    if (g.attributes.uv) g.deleteAttribute('uv');
    this.glass.push(g);
    return this;
  }
  /** toit à deux pans (faîtage selon x) ou à quatre pans */
  roof(w: number, d: number, h: number, kind: 'gable' | 'hip', color: string, x: number, y: number, z: number, over: number, ry = 0) {
    const W = w / 2 + over, D = d / 2 + over;
    const ridge = kind === 'hip' ? Math.max(0, W - D) : W;
    const v: number[] = [];
    const tri = (a: number[], b: number[], c: number[]) => v.push(...a, ...b, ...c);
    const A = [-W, 0, -D], B = [W, 0, -D], Cc = [W, 0, D], Dd = [-W, 0, D], R1 = [-ridge, h, 0], R2 = [ridge, h, 0];
    tri(A, R1, R2); tri(A, R2, B); tri(Dd, R2, R1); tri(Dd, Cc, R2);
    if (kind === 'hip') { tri(A, Dd, R1); tri(B, R2, Cc); } else { tri(A, Dd, R1); tri(B, R2, Cc); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    // épaisseur de la couverture
    this.add(g, color, x, y, z, ry);
    if (kind === 'gable') {
      // pignons maçonnés
      const p = new THREE.BufferGeometry();
      const gw = w / 2;
      p.setAttribute('position', new THREE.Float32BufferAttribute([-gw, 0, -d / 2, -gw, 0, d / 2, -gw, h * (1 - over / D), 0, gw, 0, d / 2, gw, 0, -d / 2, gw, h * (1 - over / D), 0], 3));
      p.computeVertexNormals();
      this.add(p, this.wallColor, x, y, z, ry);
    }
    return this;
  }
  cyl(r: number, h: number, color: string, x: number, y: number, z: number, seg = 8, r2 = r) { return this.add(new THREE.CylinderGeometry(r2, r, h, seg), color, x, y + h / 2, z); }
  umbrella(x: number, y: number, z: number, color: string) {
    this.cyl(0.04, 2.3, '#DDDDDD', x, y, z, 5);
    this.add(new THREE.ConeGeometry(1.35, 0.45, 8), color, x, y + 2.35, z);
    this.cyl(0.45, 0.06, '#F2F2EE', x, y + 0.72, z, 10);
    this.cyl(0.05, 0.72, '#B9B9B9', x, y, z, 5);
  }
  chair(x: number, y: number, z: number, ry: number, color: string) {
    this.box(0.45, 0.06, 0.45, color, x, y + 0.42, z, ry);
    this.box(0.45, 0.5, 0.06, color, x + Math.sin(ry) * -0.2, y + 0.45, z + Math.cos(ry) * -0.2, ry);
    this.box(0.4, 0.42, 0.4, color, x, y, z, ry);
  }
  build(): { solid: THREE.BufferGeometry; glass: THREE.BufferGeometry | null } {
    return { solid: mergeGeometries(this.solid)!, glass: this.glass.length ? mergeGeometries(this.glass)! : null };
  }
}

/** modèle d'un bâtiment dans son repère local (façade = +z) */
export function buildingModel(b: Building, styleId: string, s?: GameState): { solid: THREE.BufferGeometry; glass: THREE.BufferGeometry | null } {
  const S = STYLES[styleId] ?? STYLES.campagne;
  const B = new Builder();
  B.wallColor = b.type === 'barn' ? (b.level === 2 ? '#8E9C94' : '#7E8C78') : b.type === 'staffroom' ? '#D8D4CA' : S.wall;
  const w = b.w, d = b.d, L = b.level;
  switch (b.type) {
    case 'clubhouse': {
      const floors = L >= 3 ? 2 : 1;
      const H = floors * 3.6 + 0.6;
      const mw = L === 1 ? w : w * 0.72, md = d * 0.78;
      B.box(mw + 0.4, 0.6, md + 0.4, S.trim, 0, 0, 0);
      B.box(mw, H, md, S.wall, 0, 0.5, 0);
      B.roof(mw, md, md * 0.5 * S.pitch, S.roofKind, S.roof, 0, H + 0.5, 0, S.overhang);
      if (S.trim !== S.wall) B.box(mw + 0.1, 0.35, md + 0.1, S.trim, 0, H + 0.2, 0);
      // fenêtres façade et arrière (vue sur le parcours)
      for (let f = 0; f < floors; f++) for (let k = -2; k <= 2; k++) {
        const x = (k * mw) / 5.6;
        if (f === 0 && k === -1) continue;
        B.win(1.3, 1.6, x, 1.6 + f * 3.6, md / 2, 'z', S.frame);
        B.win(L >= 3 && f === 0 ? 2.6 : 1.6, L >= 3 && f === 0 ? 2.6 : 1.7, x, 1.3 + f * 3.6, -md / 2, '-z', S.frame);
        if (styleId !== 'floride') { B.box(0.35, 1.7, 0.08, S.shutter, x - 0.9, 1.55 + f * 3.6, md / 2 + 0.06); B.box(0.35, 1.7, 0.08, S.shutter, x + 0.9, 1.55 + f * 3.6, md / 2 + 0.06); }
      }
      for (const sx of [-1, 1]) B.win(1.2, 1.5, (sx * mw) / 2, 1.7, 0, sx > 0 ? 'x' : '-x', S.frame);
      // entrée et auvent
      const dx = -w * 0.18;
      B.box(1.6, 2.4, 0.2, '#5A3D2A', dx, 0.5, md / 2 + 0.05);
      B.box(3.6, 0.18, 2.6, S.roof, dx, 3.2, md / 2 + 1.2);
      B.cyl(0.12, 2.7, S.wood, dx - 1.6, 0.5, md / 2 + 2.3); B.cyl(0.12, 2.7, S.wood, dx + 1.6, 0.5, md / 2 + 2.3);
      B.box(3.2, 0.5, 0.12, '#123D2D', dx + 4.5, 3.1, md / 2 + 0.1); // enseigne
      B.box(2.9, 0.08, 0.14, '#D4AF65', dx + 4.5, 3.3, md / 2 + 0.12);
      B.cyl(0.35, 2.2, S.trim, mw * 0.32, H + 0.5 + md * 0.25 * S.pitch, -md * 0.1, 6); // cheminée
      // aile supplémentaire (niveaux 2 et 3)
      if (L >= 2) {
        const ww = w - mw, wd = d * 0.6;
        const wx = mw / 2 + ww / 2 - 0.2;
        B.box(ww, 3.8, wd, S.wall, wx, 0.5, -d * 0.08);
        B.roof(ww, wd, wd * 0.5 * S.pitch, S.roofKind, S.roof, wx, 4.3, -d * 0.08, S.overhang * 0.8, 0);
        for (let k = -1; k <= 1; k++) { B.win(1.4, 1.7, wx + (k * ww) / 3.4, 1.4, -d * 0.08 + wd / 2, 'z', S.frame); B.win(1.4, 1.7, wx + (k * ww) / 3.4, 1.4, -d * 0.08 - wd / 2, '-z', S.frame); }
      }
      if (L >= 3) { B.box(4.5, 10.5, 4.5, S.wall, -mw * 0.38, 0.5, 0); B.roof(4.5, 4.5, 3.5, 'hip', S.roof, -mw * 0.38, 11, 0, 0.4); B.win(1.4, 2, -mw * 0.38, 8, 2.25, 'z', S.frame); }
      // terrasse côté parcours
      const tz = -d / 2 - 4.6;
      B.box(w * 0.92, 0.35, 8.4, S.wood, 0, 0, tz + 0.6);
      for (let k = 0; k <= 12; k++) B.box(0.08, 0.9, 0.08, '#F2F2EE', -w * 0.46 + (k * w * 0.92) / 12, 0.35, tz - 3.5);
      B.box(w * 0.92, 0.07, 0.07, '#F2F2EE', 0, 1.2, tz - 3.5);
      if (s) {
        const seats = terraceSeats(b);
        const cols = ['#F4EFE2', '#16A36D', '#F4EFE2', '#D4AF65'];
        seats.forEach((st, i) => {
          const lx = (st.p[0] - b.x) * Math.cos((b.rot * Math.PI) / 2) - (st.p[1] - b.z) * Math.sin((b.rot * Math.PI) / 2);
          const lz = (st.p[0] - b.x) * Math.sin((b.rot * Math.PI) / 2) + (st.p[1] - b.z) * Math.cos((b.rot * Math.PI) / 2);
          B.chair(lx, 0.35, lz, i % 2 ? Math.PI : 0, '#3B3B3B');
          if (i % 2 === 0) B.umbrella(lx, 0.35, lz + (i % 2 ? -0.8 : 0.8), cols[(i / 2) % 4 | 0]);
        });
      }
      // comptoir du bar extérieur
      B.box(4, 1.1, 0.7, S.wood, w * 0.25, 0.35, -d / 2 - 0.9);
      B.box(4.2, 0.08, 0.9, '#2B2B2B', w * 0.25, 1.45, -d / 2 - 0.9);
      // mât et drapeau
      B.cyl(0.06, 8, '#F2F2EE', w / 2 + 2, 0, d / 2 + 2, 6);
      B.box(1.6, 1, 0.04, '#16A36D', w / 2 + 2.8, 6.8, d / 2 + 2);
      // massifs devant la façade
      for (let k = -3; k <= 3; k++) if (k !== -1) B.add(new THREE.IcosahedronGeometry(0.55, 0), k % 2 ? '#C94F6A' : '#4E7F34', (k * w) / 7.5, 0.4, md / 2 + 1);
      break;
    }
    case 'parking': {
      if (s) for (const sp of parkingSpots(b)) {
        const lx = (sp.p[0] - b.x) * Math.cos((b.rot * Math.PI) / 2) - (sp.p[1] - b.z) * Math.sin((b.rot * Math.PI) / 2);
        const lz = (sp.p[0] - b.x) * Math.sin((b.rot * Math.PI) / 2) + (sp.p[1] - b.z) * Math.cos((b.rot * Math.PI) / 2);
        B.box(0.12, 0.03, 4.6, '#F2F2EE', lx - 1.4, 0.02, lz);
      }
      for (const [x, z] of [[-w / 2 + 1, -d / 2 + 1], [w / 2 - 1, -d / 2 + 1], [-w / 2 + 1, d / 2 - 1], [w / 2 - 1, d / 2 - 1], [0, -d / 2 + 1], [0, d / 2 - 1]]) {
        B.cyl(0.08, 4.5, '#3A3F44', x, 0, z, 6); B.box(0.9, 0.15, 0.35, '#3A3F44', x, 4.4, z);
      }
      for (let k = 0; k < 10; k++) B.add(new THREE.IcosahedronGeometry(0.8, 0), '#4E7F34', -w / 2 + (k * w) / 9, 0.6, -d / 2 - 1);
      break;
    }
    case 'practice': {
      const H = 3.4;
      B.box(w, 0.25, d, '#C9C4B8', 0, 0, 0);
      B.box(w, 3.2, 0.3, S.wall, 0, 0.25, -d / 2 + 0.15);
      for (let k = 0; k <= 6; k++) B.cyl(0.13, H, S.wood, -w / 2 + 0.4 + (k * (w - 0.8)) / 6, 0.25, d / 2 - 0.5, 6);
      B.add(new THREE.BoxGeometry(w + 1, 0.22, d + 1.2).rotateX(-0.12), S.roof, 0, H + 0.6, 0.2);
      if (s) practiceBays(b).forEach((bay) => {
        const lx = (bay.p[0] - b.x) * Math.cos((b.rot * Math.PI) / 2) - (bay.p[1] - b.z) * Math.sin((b.rot * Math.PI) / 2);
        B.box(1.5, 0.05, 1.5, '#2E7D4F', lx, 0.25, d / 2 - 2.4);
        B.box(0.08, 1.2, 1.2, '#E9E9E4', lx + 1.1, 0.25, d / 2 - 2.6);
        B.cyl(0.16, 0.6, '#8A8A8A', lx - 0.6, 0.25, d / 2 - 3.4, 6);
      });
      B.box(2, 2, 1.4, '#173D4A', w / 2 - 1.5, 0.25, -d / 2 + 1.2);
      break;
    }
    case 'putting': {
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; B.cyl(0.02, 1.2, '#F2F2EE', Math.cos(a) * 5, 0, Math.sin(a) * 4, 4); B.box(0.35, 0.22, 0.02, '#F2C14E', Math.cos(a) * 5 + 0.18, 0.95, Math.sin(a) * 4); }
      B.box(2, 0.45, 0.5, S.wood, 0, 0, d / 2 - 0.5);
      break;
    }
    case 'barn': {
      const H = L === 2 ? 6.2 : 5.2;
      B.box(w, H, d, L === 2 ? '#8E9C94' : '#7E8C78', 0, 0, 0);
      B.roof(w, d, d * 0.28, 'gable', '#5E6A66', 0, H, 0, 0.4);
      for (let k = 0; k < (L === 2 ? 3 : 2); k++) B.box(4, 4, 0.1, '#2B2F30', -w / 2 + 3.5 + k * 5, 0, d / 2 + 0.02);
      B.add(new THREE.CylinderGeometry(0.9, 0.9, 3, 10).rotateZ(Math.PI / 2), '#C9C9C2', w / 2 + 2, 1.3, -d / 4);
      B.add(new THREE.ConeGeometry(2.2, 1.5, 7), '#E6D7A6', -w / 2 - 3, 0.75, d / 4);
      B.add(new THREE.ConeGeometry(1.8, 1.2, 7), '#6B5236', -w / 2 - 3, 0.6, -d / 4);
      break;
    }
    case 'proshop': {
      B.box(w, 3.6, d, S.wall, 0, 0, 0);
      B.roof(w, d, d * 0.4 * S.pitch, S.roofKind, S.roof, 0, 3.6, 0, S.overhang);
      B.win(w * 0.62, 2.1, 0, 0.7, d / 2, 'z', '#2B2B2B');
      for (let k = 0; k < 8; k++) B.box(w * 0.08, 0.06, 1.3, k % 2 ? '#F5F7F2' : '#16A36D', -w * 0.32 + (k * w * 0.64) / 7.5, 3.0, d / 2 + 0.6);
      B.box(2.6, 0.5, 0.1, '#123D2D', 0, 3.2, d / 2 + 0.05);
      if (L === 2) B.win(w * 0.5, 1.6, 0, 1, -d / 2, '-z', S.frame);
      break;
    }
    case 'brasserie': {
      B.box(w, 4, d, S.wall, 0, 0, 0);
      B.roof(w, d, d * 0.45 * S.pitch, S.roofKind, S.roof, 0, 4, 0, S.overhang);
      for (let k = -2; k <= 2; k++) { B.win(1.8, 2.2, (k * w) / 5.5, 0.8, d / 2, 'z', S.frame); B.win(1.4, 1.6, (k * w) / 5.5, 1.3, -d / 2, '-z', S.frame); }
      B.cyl(0.4, 2.5, S.trim, w * 0.3, 4 + d * 0.2 * S.pitch, 0, 6);
      // pergola
      for (let k = 0; k <= 5; k++) { B.cyl(0.1, 2.8, S.wood, -w / 2 + (k * w) / 5, 0, -d / 2 - 7.2, 6); B.box(0.12, 0.12, 7, S.wood, -w / 2 + (k * w) / 5, 2.8, -d / 2 - 3.8); }
      B.box(w, 0.12, 0.12, S.wood, 0, 2.8, -d / 2 - 7.2);
      if (s) terraceSeats(b).forEach((st, i) => {
        const lx = (st.p[0] - b.x) * Math.cos((b.rot * Math.PI) / 2) - (st.p[1] - b.z) * Math.sin((b.rot * Math.PI) / 2);
        const lz = (st.p[0] - b.x) * Math.sin((b.rot * Math.PI) / 2) + (st.p[1] - b.z) * Math.cos((b.rot * Math.PI) / 2);
        B.chair(lx, 0, lz, i % 2 ? Math.PI : 0, '#2E2A26');
        if (i % 2 === 0) { B.cyl(0.5, 0.05, '#F2EFE6', lx, 0.72, lz + 0.8, 10); B.cyl(0.05, 0.72, '#555', lx, 0, lz + 0.8, 5); }
      });
      if (L === 2) { B.box(w * 0.5, 0.6, 0.3, '#123D2D', 0, 4.1, d / 2 + 0.2); }
      break;
    }
    case 'cartbarn': {
      B.box(w, 2.8, 0.3, S.wall, 0, 0, -d / 2 + 0.15);
      for (let k = 0; k <= 4; k++) B.cyl(0.12, 2.8, S.wood, -w / 2 + (k * w) / 4, 0, d / 2 - 0.3, 6);
      B.add(new THREE.BoxGeometry(w + 0.8, 0.2, d + 0.8).rotateX(-0.1), S.roof, 0, 3, 0);
      const n = L === 2 ? 12 : 7;
      for (let k = 0; k < n; k++) {
        const x = -w / 2 + 1.2 + (k * (w - 2.4)) / Math.max(1, n - 1);
        B.box(1.1, 0.7, 2.2, '#F4F4F0', x, 0.25, 0); B.box(1.1, 0.06, 1.6, '#2B2B2B', x, 1.8, -0.2);
        for (const zz of [-0.6, 0.6]) B.cyl(0.04, 1.1, '#2B2B2B', x - 0.5, 0.7, zz, 4);
      }
      break;
    }
    case 'staffroom': {
      B.box(w, 3, d, '#D8D4CA', 0, 0, 0);
      B.roof(w, d, 1.2, 'gable', S.roof, 0, 3, 0, 0.3);
      for (let k = -1; k <= 1; k++) B.win(1.1, 1.1, (k * w) / 3.5, 1.4, d / 2, 'z', S.frame);
      B.box(1, 2.1, 0.1, '#6A5446', w / 2 - 1.2, 0, d / 2 + 0.02);
      break;
    }
    case 'reservoir': {
      B.box(w, 1.4, d, '#B9B5AA', 0, -0.4, 0);
      B.box(w - 1.2, 0.05, d - 1.2, '#3E8FA6', 0, 0.9, 0);
      B.box(2.4, 2.2, 2.4, S.wall, w / 2 + 1.6, 0, 0); B.roof(2.4, 2.4, 0.9, 'hip', S.roof, w / 2 + 1.6, 2.2, 0, 0.2);
      break;
    }
    case 'solar': {
      for (let r = 0; r < 3; r++) for (let k = 0; k < 5; k++) {
        const x = -w / 2 + 2 + k * ((w - 4) / 4), z = -d / 2 + 2 + r * ((d - 4) / 2);
        B.cyl(0.06, 1.1, '#9A9A9A', x, 0, z, 4);
        B.add(new THREE.BoxGeometry(3.6, 0.08, 2).rotateX(-0.5), '#1E2D4A', x, 1.4, z);
      }
      break;
    }
    case 'halfway': {
      B.box(w * 0.6, 2.6, d * 0.6, S.wood, 0, 0, 0);
      B.roof(w * 0.6, d * 0.6, 1.4, 'hip', S.roof, 0, 2.6, 0, 1.2);
      B.box(w * 0.5, 1.1, 0.5, S.trim, 0, 0, d * 0.3 + 0.3);
      for (const x of [-w / 2, w / 2]) B.box(1.8, 0.45, 0.45, S.wood, x, 0, d * 0.4);
      break;
    }
  }
  return B.build();
}

/** marqueurs de distance sur l'aire de practice */
export function rangeDecor(b: Building): THREE.BufferGeometry {
  const B = new Builder();
  const f = AXES[b.rot];
  const cols = ['#E25B4F', '#F2C14E', '#F5F7F2', '#4A78C9'];
  [50, 100, 150, 200].forEach((d, k) => {
    for (const lat of [-12, 12]) {
      const x = f[0] * d + -f[1] * lat * 0 + (f[1] !== 0 ? lat : 0), z = f[1] * d + (f[0] !== 0 ? lat : 0);
      B.cyl(0.05, 2.2, '#F2F2EE', x, 0, z, 4);
      B.box(0.9, 0.6, 0.05, cols[k], x + 0.45, 1.6, z);
    }
    B.add(new THREE.TorusGeometry(3.5 - k * 0.4, 0.15, 4, 18).rotateX(Math.PI / 2), cols[k], f[0] * d, 0.1, f[1] * d);
  });
  return B.build().solid;
}

export function baseHeight(s: GameState, b: Building) {
  let h = -Infinity;
  for (const [dx, dz] of [[0, 0], [-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) h = Math.max(h, heightAt(s.world, b.x + dx * (b.rot % 2 ? b.d : b.w), b.z + dz * (b.rot % 2 ? b.w : b.d)));
  return b.walkable ? heightAt(s.world, b.x, b.z) : h;
}
