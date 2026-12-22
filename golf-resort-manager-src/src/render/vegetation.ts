// Végétation instanciée : neuf essences modélisées (tronc + houppier), variations individuelles, couleurs
// saisonnières (floraison, feuillage d'automne, arbres nus en hiver), rochers et massifs fleuris. Découpage en
// régions pour l'élimination hors champ.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameState } from '../sim/state';
import { N, CELL, SN, SCELL, heightAt, treeHeight, treePos, NO_WATER, isBridge } from '../sim/world';
import { TREE_KINDS, TreeSpecies, DECIDUOUS } from '../data/environments';
import { Surf } from '../sim/surfaces';
import { season } from '../sim/calendar';
import { valueNoise, hash2 } from '../core/rng';

const REGION = 32; // cellules (128 m) : régions assez petites pour que l'élimination hors champ soit efficace

/** bosses douces (grandes ondulations, pas de bruit fin) : même relief à tous les niveaux de détail, sans à-coup au changement */
function lumps(g: THREE.BufferGeometry, amt: number, seed: number) {
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const l = v.length() || 1, x = v.x / l, y = v.y / l, z = v.z / l;
    const k = Math.sin(x * 3.1 + seed * 1.7) + Math.sin(y * 3.7 + seed * 2.3) + Math.sin(z * 3.4 + seed * 0.9);
    v.multiplyScalar(1 + (k / 3) * amt); p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function colored(g: THREE.BufferGeometry, c: THREE.Color, shade = 0, tones = false) {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const p = g.attributes.position as THREE.BufferAttribute;
  const nr = g.attributes.normal as THREE.BufferAttribute;
  const tn = g.attributes.tone as THREE.BufferAttribute | undefined;
  for (let i = 0; i < n; i++) {
    // ombrage interne : le bas du houppier est plus sombre
    let k = 1 - shade + shade * Math.min(1, Math.max(0, (p.getY(i) - 0.3) / 0.7));
    // feuillage : dessus éclairé, dessous dans l'ombre, chaque touffe sa nuance
    if (tones) k *= (0.8 + 0.36 * smooth(-0.55, 0.75, nr.getY(i))) * (tn ? tn.getX(i) : 1);
    col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const W = new THREE.Color(1, 1, 1);
/** boule à sommets partagés (cinq fois moins de sommets que l'icosaèdre d'origine) et normales de sphère */
function ball(r: number, det: number) {
  const g = new THREE.IcosahedronGeometry(r, det);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-4), p = m.attributes.position as THREE.BufferAttribute, nr = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); nr.set([v.x, v.y, v.z], i * 3); }
  m.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
  return m;
}
/** touffe : rayon, centre, étirement, graine */
type Puff = [number, number, number, number, number, number, number, number];
/** houppier : boules réunies, sans les faces enfouies dans une boule voisine (jamais visibles) */
function crownOf(puffs: Puff[], det: number, shade: number) {
  const parts = puffs.map(([r, x, y, z, sx, sy, sz, seed], me) => {
    const g = lumps(ball(r, det), 0.05, seed).scale(sx, sy, sz).translate(x, y, z);
    const p = g.attributes.position as THREE.BufferAttribute, idx = g.index!, keep: number[] = [];
    const buried = (i: number) => puffs.some(([R, X, Y, Z, a, b, c], o) => o !== me && ((p.getX(i) - X) / (R * a)) ** 2 + ((p.getY(i) - Y) / (R * b)) ** 2 + ((p.getZ(i) - Z) / (R * c)) ** 2 < 0.86);
    for (let i = 0; i < idx.count; i += 3) { const t = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]; if (!t.every(buried)) keep.push(...t); }
    g.setIndex(keep);
    g.setAttribute('tone', new THREE.BufferAttribute(new Float32Array(p.count).fill(0.93 + (seed % 3) * 0.06), 1));
    return g;
  });
  const g = colored(mergeGeometries(parts)!, W, shade, true);
  g.deleteAttribute('tone');
  return compact(g);
}
/** retire les sommets qu'aucune face n'utilise plus */
function compact(g: THREE.BufferGeometry) {
  const idx = g.index!, map = new Map<number, number>(), order: number[] = [], out: number[] = [];
  for (let i = 0; i < idx.count; i++) { const k = idx.getX(i); let m = map.get(k); if (m === undefined) { m = order.length; map.set(k, m); order.push(k); } out.push(m); }
  const r = new THREE.BufferGeometry();
  for (const [name, at] of Object.entries(g.attributes)) { const a = new Float32Array(order.length * 3); order.forEach((k, m) => { for (let q = 0; q < 3; q++) a[m * 3 + q] = (at as THREE.BufferAttribute).getComponent(k, q); }); r.setAttribute(name, new THREE.BufferAttribute(a, 3)); }
  r.setIndex(out);
  return r;
}
/** tronc tourné, sans faces de bouts : pied évasé de près, simple fût de loin */
const trunkOf = (r0: number, r1: number, h: number, c: string, lod: Lod) => {
  const prof = lod < 2 ? [[r0 * 1.15, 0], [r1, h]] : lod < 3 ? [[r0 * 1.5, 0], [r0, h * 0.2], [r1, h]] : [[r0 * 1.55, 0], [r0 * 1.08, h * 0.14], [(r0 + r1) / 2, h * 0.5], [r1, h]];
  return colored(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), [4, 5, 7, 10][lod]), new THREE.Color(c));
};

/** niveaux de détail : 0 de très loin (silhouette seule), 3 de près */
type Lod = 0 | 1 | 2 | 3;
const LODS: Lod[] = [0, 1, 2, 3];

/** tronc normalisé (hauteur d'arbre 1) */
function trunkGeo(sp: TreeSpecies, lod: Lod): THREE.BufferGeometry {
  switch (sp) {
    case 'birch': return trunkOf(0.027, 0.02, 0.62, '#EFEBE0', lod);
    case 'pine': return trunkOf(0.038, 0.026, 0.8, '#8A5A3C', lod);
    case 'fir': return trunkOf(0.034, 0.028, 0.3, '#8A5A3A', lod);
    case 'cypress': return trunkOf(0.03, 0.026, 0.18, '#8A5A3A', lod);
    case 'gorse': return trunkOf(0.02, 0.02, 0.05, '#8A5A3A', 0);
    case 'olive': return mergeGeometries([trunkOf(0.075, 0.055, 0.45, '#8C7355', lod).rotateZ(0.12), trunkOf(0.045, 0.04, 0.35, '#8C7355', lod).translate(0.07, 0.24, 0).rotateZ(-0.3)])!;
    case 'palm': {
      // stipe courbe à bagues
      const segs: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 7; k++) segs.push(colored(new THREE.CylinderGeometry(0.03, 0.036, 0.145, lod < 2 ? 5 : 8, 1, true).translate(Math.sin(k * 0.24) * 0.05, 0.07 + k * 0.13, 0), new THREE.Color(k % 2 ? '#A98658' : '#B8955F')));
      return mergeGeometries(segs)!;
    }
    default: return trunkOf(0.052, 0.04, 0.52, sp === 'chestnut' ? '#7E5236' : '#8F5E3C', lod);
  }
}

/** houppier normalisé (hauteur d'arbre 1) */
export function crownGeo(sp: TreeSpecies, lod: Lod): THREE.BufferGeometry {
  const pick = (all: Puff[], few: number) => (lod < 1 ? all.slice(0, few) : all);
  switch (sp) {
    case 'oak': return crownOf(pick([[0.26, 0, 0.7, 0, 1, 0.92, 1, 2], [0.2, 0.19, 0.57, 0.07, 1, 0.92, 1, 3], [0.2, -0.17, 0.58, -0.1, 1, 0.92, 1, 4], [0.19, -0.06, 0.56, 0.19, 1, 0.9, 1, 6], [0.18, 0.07, 0.58, -0.19, 1, 0.9, 1, 5]], 3), lod, 0.26);
    case 'chestnut': return crownOf(pick([[0.29, 0, 0.62, 0, 1, 0.95, 1, 5], [0.2, 0.05, 0.84, 0.02, 1, 0.85, 1, 7], [0.17, -0.19, 0.5, 0.08, 1, 0.9, 1, 3], [0.17, 0.2, 0.52, -0.06, 1, 0.9, 1, 4]], 2), lod, 0.26);
    case 'birch': return crownOf([[0.165, 0, 0.72, 0, 0.95, 1.5, 0.95, 6], [0.14, 0.05, 0.5, 0.03, 1.05, 1.15, 1.05, 7]], lod, 0.22);
    case 'pine': return crownOf(pick([[0.22, 0, 0.84, 0, 1.2, 0.62, 1.15, 8], [0.17, 0.15, 0.74, 0.06, 1.1, 0.66, 1, 9], [0.15, -0.13, 0.76, -0.08, 1.05, 0.66, 1, 11], [0.14, -0.05, 0.94, -0.03, 1, 0.65, 1, 10]], 2), lod, 0.26);
    case 'fir': {
      // jupes arrondies superposées
      const seg = [6, 8, 11, 16][lod], tiers = lod < 1 ? 3 : 4;
      const g = mergeGeometries(Array.from({ length: tiers }, (_, k) => {
        const f = k / (tiers - 1), r = 0.27 - f * 0.145, h = 0.36 - f * 0.05, y = 0.16 + f * 0.51;
        const prof = lod < 2 ? [[r, 0], [r * 0.88, 0.06], [0.0001, h]].slice(lod < 1 ? 1 : 0) : [[r * 0.6, 0.012], [r * 0.95, 0], [r * 0.98, 0.035], [r * 0.82, 0.085], [0.0001, h]];
        const l = new THREE.LatheGeometry(prof.map(([x, z]) => new THREE.Vector2(x, z)), seg).translate(0, y, 0);
        l.setAttribute('tone', new THREE.BufferAttribute(new Float32Array(l.attributes.position.count).fill(0.9 + f * 0.18), 1));
        return l;
      }))!;
      g.deleteAttribute('uv');
      const c = colored(g, W, 0.18, true); c.deleteAttribute('tone');
      // les pointes des cônes produisent des faces de surface nulle : retirées
      const p = c.attributes.position as THREE.BufferAttribute, ix = c.index!, keep: number[] = [], tip = (i: number) => Math.hypot(p.getX(i), p.getZ(i)) < 1e-3;
      for (let i = 0; i < ix.count; i += 3) { const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; if (t.filter(tip).length < 2) keep.push(...t); }
      c.setIndex(keep);
      return compact(c);
    }
    case 'cypress': return colored(ball(0.5, Math.min(3, lod + 1)).scale(0.21, 0.93, 0.21).translate(0, 0.56, 0), W, 0.24, true);
    case 'olive': return crownOf([[0.31, -0.02, 0.68, 0, 1.15, 0.62, 1.1, 12], [0.22, 0.24, 0.6, 0.08, 1, 0.68, 1, 13], [0.19, -0.2, 0.58, -0.12, 1, 0.68, 1, 10]], lod, 0.24);
    case 'palm': return palmCrown(lod);
    case 'gorse': return crownOf([[0.46, 0, 0.42, 0, 1.3, 0.9, 1.2, 14], [0.33, 0.45, 0.3, 0.2, 1, 0.85, 1, 15], [0.3, -0.42, 0.28, -0.16, 1, 0.85, 1, 16]], lod, 0.2);
  }
}

/** palmes arquées, larges au milieu et pointues au bout, avec un pli central ; visibles des deux côtés */
function palmCrown(lod: Lod) {
  const n = lod < 1 ? 7 : 9, m = [2, 4, 6, 8][lod];
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + (k % 2) * 0.12, up = k % 2 ? 0.16 : 0.05, L = 0.5 - (k % 2) * 0.05;
    const ca = Math.cos(a), sa = Math.sin(a);
    const at = (t: number, side: number) => {
      const w = 0.1 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.7;
      const d = 0.02 + L * t * (1 - 0.18 * t), y = 0.96 + up * Math.sin(t * 2.2) * 1.1 - 0.42 * t * t - Math.abs(side) * w * 0.55;
      return [0.05 + ca * d - sa * side * w, y, sa * d + ca * side * w];
    };
    for (const face of [1, -1]) for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= m; i++) for (const e of [0, side]) {
        const t = i / m; pos.push(...at(t, e));
        const tilt = 0.45 + t * 0.5, s = side * 0.35;
        const v = new THREE.Vector3(ca * tilt - sa * s, 1, sa * tilt + ca * s).normalize().multiplyScalar(face);
        nor.push(v.x, v.y, v.z);
        const c = (face > 0 ? 1.02 : 0.72) * (e ? 0.92 : 1.1) * (k % 2 ? 1.04 : 0.94); col.push(c, c, c);
      }
      for (let i = 0; i < m; i++) { const q = base + i * 2; const flip = (side > 0) === (face > 0); idx.push(...(flip ? [q, q + 1, q + 2, q + 1, q + 3, q + 2] : [q, q + 2, q + 1, q + 1, q + 2, q + 3])); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  // noix de coco : trois petites boules à la base des palmes
  const nuts = [0, 1, 2].map((k) => colored(ball(0.035, 1).translate(0.05 + Math.cos(k * 2.1) * 0.045, 0.915, Math.sin(k * 2.1) * 0.045), new THREE.Color('#9A6A3C')));
  return lod < 2 ? g : mergeGeometries([g, ...nuts])!;
}

/** teinte du feuillage selon l'essence, la saison et l'individu */
export function foliage(sp: TreeSpecies, se: string, k: number, out: THREE.Color) {
  // verts francs et lumineux (style dessin animé)
  const ev: Record<string, string> = { pine: '#3F9A4A', fir: '#2E8048', cypress: '#2F7D42', olive: '#8DB05E', palm: '#5DB040', gorse: '#6FA43A' };
  if (!DECIDUOUS.has(sp)) {
    out.set(ev[sp] ?? '#3F6B34');
    if (sp === 'gorse' && se === 'printemps') out.set(k > 0.35 ? '#F2C82E' : '#7AAE3E');
    if (se === 'hiver') out.multiplyScalar(0.86);
  } else if (se === 'printemps') out.set(k > 0.985 && sp !== 'pine' && sp !== 'fir' ? '#F4B6CE' : sp === 'birch' ? '#9AD255' : k > 0.5 ? '#6DBA45' : '#80C64A');
  else if (se === 'été') out.set(sp === 'birch' ? '#7FC24A' : sp === 'chestnut' ? '#4CA23E' : '#58AE40');
  else if (se === 'automne') out.set(k > 0.66 ? '#EC6A30' : k > 0.33 ? '#F4B43A' : sp === 'birch' ? '#F2D04A' : '#CF9236');
  else out.set(sp === 'birch' ? '#E6F0F4' : '#CFE0E8'); // hiver : houppiers givrés
  out.multiplyScalar(0.88 + k * 0.24);
  return out;
}

interface Batch { sp: TreeSpecies; trunk: THREE.InstancedMesh; crown: THREE.InstancedMesh; shadow: THREE.InstancedMesh; cells: number[]; cx: number; cz: number; lod: number }
/** houppier à chaque niveau de détail ; l'ombre utilise une version allégée de la même silhouette */
interface SpeciesGeo { trunk: THREE.BufferGeometry[]; crown: THREE.BufferGeometry[] }

export class VegetationView {
  group = new THREE.Group();
  private batches: Batch[] = [];
  private season = '';
  private rev = -1;
  private extras: THREE.InstancedMesh[] = [];
  /** rochers, buissons, fleurs : trois niveaux de détail pour tout le domaine, selon la distance de cadrage */
  private extraLods: { mesh: THREE.InstancedMesh; geos: THREE.BufferGeometry[] }[] = [];
  private extraLod = -1;
  private mats: { trunk: THREE.MeshLambertMaterial; crown: THREE.MeshLambertMaterial; shadow: THREE.MeshBasicMaterial };
  private geos = new Map<TreeSpecies, SpeciesGeo>();
  private view = { dist: 0, x: 0, z: 0 };

  constructor(private s: GameState, private quality: 'eco' | 'balanced' | 'ultra') {
    // le maillage d'ombre est dessiné dans la carte d'ombre seulement : invisible à l'écran (ni couleur ni profondeur)
    this.mats = { trunk: new THREE.MeshLambertMaterial({ vertexColors: true }), crown: new THREE.MeshLambertMaterial({ vertexColors: true }), shadow: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }) };
    this.rebuild();
    this.buildExtras();
  }

  /** dist : distance de cadrage, (x, z) : point visé ; chaque région choisit son niveau de détail selon sa taille à l'écran */
  update(dist = 0, x = 0, z = 0) {
    const V = this.view;
    if (Math.abs(dist - V.dist) > 4 || Math.abs(x - V.x) > 8 || Math.abs(z - V.z) > 8) { this.view = { dist, x, z }; for (const b of this.batches) this.setLod(b); }
    this.setExtraLod();
    if (this.rev !== this.s.world.rev.trees + this.s.world.rev.height * 7) this.rebuild();
    const se = season(this.s.time.day);
    if (se !== this.season) this.recolor(se);
  }

  private setExtraLod() {
    const d = this.view.dist, l = this.quality === 'eco' ? 0 : d < 70 ? 2 : d < 260 ? 1 : 0;
    if (l === this.extraLod) return;
    this.extraLod = l;
    for (const e of this.extraLods) e.mesh.geometry = e.geos[l];
  }

  private setLod(b: Batch) {
    // forêt dense : les arbres se cachent les uns les autres, on y passe plus tôt à la version allégée
    const V = this.view, d = (V.dist + Math.max(0, Math.hypot(b.cx - V.x, b.cz - V.z) - 90) * 1.2) * (1 + b.cells.length / 300);
    const l = Math.max(0, (d < 80 ? 3 : d < 175 ? 2 : d < 520 ? 1 : 0) - (this.quality === 'eco' ? 1 : 0));
    if (l === b.lod) return;
    b.lod = l;
    const G = this.geos.get(b.sp)!;
    b.trunk.geometry = G.trunk[l]; b.crown.geometry = G.crown[l]; b.shadow.geometry = G.crown[Math.max(0, l - 1)];
  }

  rebuild() {
    for (const b of this.batches) { this.group.remove(b.trunk, b.crown, b.shadow); b.trunk.dispose(); b.crown.dispose(); b.shadow.dispose(); }
    this.batches = [];
    const w = this.s.world;
    const low = this.quality === 'eco';
    const buckets = new Map<string, number[]>();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const t = w.trees[j * N + i];
      if (!t) continue;
      if (low && (i + j) % 2 === 1 && hash2(i, j, 3) > 0.5) continue;
      const key = `${t}:${Math.floor(i / REGION)}:${Math.floor(j / REGION)}`;
      (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(j * N + i);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const [key, cells] of buckets) {
      const sp = TREE_KINDS[Number(key.split(':')[0]) - 1];
      if (!this.geos.has(sp)) this.geos.set(sp, { trunk: LODS.map((l) => trunkGeo(sp, l)), crown: LODS.map((l) => crownGeo(sp, l)) });
      const G = this.geos.get(sp)!;
      const trunk = new THREE.InstancedMesh(G.trunk[0], this.mats.trunk, cells.length);
      const crown = new THREE.InstancedMesh(G.crown[0], this.mats.crown, cells.length);
      const shadow = new THREE.InstancedMesh(G.crown[0], this.mats.shadow, cells.length);
      const [, ri, rj] = key.split(':').map(Number);
      cells.forEach((k, n) => {
        const i = k % N, j = (k / N) | 0;
        const [x, z] = treePos(i, j);
        const h = treeHeight(TREE_KINDS.indexOf(sp) + 1, i, j);
        const r = hash2(i, j, 77);
        q.setFromAxisAngle(up, r * Math.PI * 2);
        const wide = 0.85 + hash2(i, j, 78) * 0.35;
        sc.set(h * wide, h, h * wide);
        p.set(x, heightAt(w, x, z) - 0.15, z);
        m.compose(p, q, sc);
        trunk.setMatrixAt(n, m); crown.setMatrixAt(n, m);
      });
      const shadows = this.quality !== 'eco';
      trunk.castShadow = shadows; crown.castShadow = false;
      shadow.instanceMatrix = crown.instanceMatrix; shadow.castShadow = shadows; shadow.visible = shadows;
      trunk.computeBoundingSphere(); crown.computeBoundingSphere(); shadow.computeBoundingSphere();
      this.group.add(trunk, crown, shadow);
      const b: Batch = { sp, trunk, crown, shadow, cells, cx: (ri + 0.5) * REGION * CELL, cz: (rj + 0.5) * REGION * CELL, lod: -1 };
      this.setLod(b);
      this.batches.push(b);
    }
    this.rev = w.rev.trees + w.rev.height * 7;
    this.season = '';
  }

  private recolor(se: string) {
    this.season = se;
    const c = new THREE.Color();
    const m = new THREE.Matrix4(), base = new THREE.Matrix4(), sc = new THREE.Matrix4();
    for (const b of this.batches) {
      const bare = DECIDUOUS.has(b.sp) && se === 'hiver';
      b.cells.forEach((k, n) => {
        const i = k % N, j = (k / N) | 0;
        foliage(b.sp, se, hash2(i, j, 91), c);
        b.crown.setColorAt(n, c);
        // en hiver, les feuillus perdent leurs feuilles : houppier réduit et branchages
        b.trunk.getMatrixAt(n, base);
        if (bare) { const p = new THREE.Vector3().setFromMatrixPosition(base); sc.makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeScale(0.72, 0.9, 0.72)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)); m.multiplyMatrices(sc, base); b.crown.setMatrixAt(n, m); }
        else b.crown.setMatrixAt(n, base);
      });
      b.crown.instanceMatrix.needsUpdate = true;
      if (b.crown.instanceColor) b.crown.instanceColor.needsUpdate = true;
    }
  }

  /** rochers et massifs fleuris instanciés */
  private buildExtras() {
    for (const e of this.extras) { this.group.remove(e); e.dispose(); }
    this.extras = []; this.extraLods = []; this.extraLod = -1;
    const w = this.s.world;
    const rocks: THREE.Matrix4[] = [], bushes: THREE.Matrix4[] = [], bushCol: THREE.Color[] = [], blooms: THREE.Matrix4[] = [], bloomCol: THREE.Color[] = [];
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const density = this.quality === 'eco' ? 0.5 : 1;
    for (let j = 0; j < SN; j += 2) for (let i = 0; i < SN; i += 2) {
      const s = w.surf[j * SN + i];
      const r = hash2(i, j, 31);
      if (r > density) continue;
      const x = (i + hash2(i, j, 32) * 2) * SCELL, z = (j + hash2(i, j, 33) * 2) * SCELL;
      if (w.water[Math.floor(z / CELL) * N + Math.floor(x / CELL)] !== NO_WATER) continue;
      if (s === Surf.Rock && r < 0.45) {
        const k = 0.6 + hash2(i, j, 34) * 2.2;
        q.setFromAxisAngle(up, r * 20);
        rocks.push(new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(w, x, z) - k * 0.25, z), q, new THREE.Vector3(k * 1.3, k * 0.8, k)));
      } else if (s === Surf.Flowers && r < 0.75) {
        // touffe fleurie : coussin de feuillage et fleurs de couleur au-dessus, couleurs par taches (massifs homogènes)
        const k = 0.45 + hash2(i, j, 35) * 0.45;
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(w, x, z), z), q.setFromAxisAngle(up, r * 9), new THREE.Vector3(k * 1.3, k, k * 1.3));
        blooms.push(m);
        const f = valueNoise(x * 0.06, z * 0.06, 37) * 0.75 + hash2(i, j, 36) * 0.25;
        bloomCol.push(new THREE.Color(f > 0.68 ? '#F2EEE4' : f > 0.55 ? '#D9566F' : f > 0.42 ? '#F0C64A' : f > 0.3 ? '#A177D1' : '#E98A4B'));
      } else if ((s === Surf.Meadow || s === Surf.DeepRough) && r < 0.012) {
        const k = 0.5 + hash2(i, j, 35) * 0.7;
        bushes.push(new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(w, x, z), z), q.setFromAxisAngle(up, r * 9), new THREE.Vector3(k * 1.3, k, k * 1.3)));
        bushCol.push(new THREE.Color('#4E9E3A'));
      }
    }
    // rochers : galets de dessin animé, un gros et un petit accolés, dessus clair et pied dans l'ombre
    const rockGeos = [0, 1, 2].map((det) => colored(mergeGeometries([lumps(ball(0.95, Math.max(1, det)), 0.16, 3), lumps(ball(0.5, det), 0.16, 8).translate(0.85, -0.25, 0.45)])!, W, 0.12, true));
    const rockM = new THREE.InstancedMesh(rockGeos[0], new THREE.MeshLambertMaterial({ color: '#BFC6CE', vertexColors: true }), Math.max(1, rocks.length));
    rocks.forEach((m, k) => rockM.setMatrixAt(k, m)); rockM.count = rocks.length; rockM.castShadow = this.quality === 'ultra'; rockM.receiveShadow = true;
    const bushGeos = [0, 1, 2].map((det) => crownOf([[0.62, 0, 0.5, 0, 1, 0.95, 1, 4], [0.45, 0.55, 0.34, 0.15, 1, 0.9, 1, 5], [0.42, -0.5, 0.32, 0.2, 1, 0.9, 1, 6]], det, 0.2));
    const bushM = new THREE.InstancedMesh(bushGeos[0], new THREE.MeshLambertMaterial({ vertexColors: true }), Math.max(1, bushes.length));
    bushes.forEach((m, k) => { bushM.setMatrixAt(k, m); bushM.setColorAt(k, bushCol[k]); }); bushM.count = bushes.length;
    rockM.computeBoundingSphere(); bushM.computeBoundingSphere();
    this.group.add(rockM, bushM);
    this.extras.push(rockM, bushM);
    this.extraLods.push({ mesh: rockM, geos: rockGeos }, { mesh: bushM, geos: bushGeos });
    if (blooms.length) {
      // coussin vert commun, fleurs teintées par touffe
      const cush = [0, 1, 2].map((det) => colored(lumps(ball(0.55, det), 0.12, 5).scale(1, 0.55, 1).translate(0, 0.2, 0), new THREE.Color('#5CB040'), 0.2, true));
      const heads = [0, 0, 1].map((det) => mergeGeometries(Array.from({ length: 9 }, (_, k) => { const a = k * 2.399, d = 0.12 + Math.sqrt(k / 9) * 0.38; return ball(0.1 + (k % 3) * 0.02, det).translate(Math.cos(a) * d, 0.42 - d * 0.35 + (k % 2) * 0.04, Math.sin(a) * d); }))!);
      const base = new THREE.InstancedMesh(cush[0], new THREE.MeshLambertMaterial({ vertexColors: true }), blooms.length);
      const head = new THREE.InstancedMesh(heads[0], new THREE.MeshLambertMaterial({ color: '#FFFFFF', emissive: '#FFFFFF', emissiveIntensity: 0.12 }), blooms.length);
      blooms.forEach((m, k) => { base.setMatrixAt(k, m); head.setMatrixAt(k, m); head.setColorAt(k, bloomCol[k]); });
      base.receiveShadow = true; head.receiveShadow = true;
      base.computeBoundingSphere(); head.computeBoundingSphere();
      this.group.add(base, head); this.extras.push(base, head);
      this.extraLods.push({ mesh: base, geos: cush }, { mesh: head, geos: heads });
    }
    this.buildWaterDecor();
  }

  /** bords de l'eau : touffes de roseaux sur les rives peu profondes, nénuphars sur les eaux calmes */
  private buildWaterDecor() {
    const w = this.s.world;
    const reeds: THREE.Matrix4[] = [], pads: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const wet = (i: number, j: number) => i >= 0 && j >= 0 && i < N && j < N && w.water[j * N + i] !== NO_WATER;
    const dens = this.quality === 'eco' ? 0.5 : 1;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const lv = w.water[j * N + i];
      if (lv === NO_WATER || isBridge(w, i, j)) continue;
      let dry = 0, ring = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (!wet(i + a, j + b)) dry++;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (!wet(i + a, j + b)) ring++;
      const r = hash2(i, j, 51);
      if (r > dens) continue;
      const x = (i + 0.2 + hash2(i, j, 52) * 0.6) * CELL, z = (j + 0.2 + hash2(i, j, 53) * 0.6) * CELL;
      const depth = lv - heightAt(w, x, z);
      if (dry > 0 && r < 0.6) {
        // les roseaux poussent contre la rive : décalés vers la terre la plus proche
        let dx = 0, dz = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (!wet(i + a, j + b)) { dx += a; dz += b; }
        const l = Math.hypot(dx, dz) || 1;
        const rx = (i + 0.5 + (dx / l) * 0.55) * CELL + (hash2(i, j, 56) - 0.5) * 2, rz = (j + 0.5 + (dz / l) * 0.55) * CELL + (hash2(i, j, 57) - 0.5) * 2;
        if (lv - heightAt(w, rx, rz) > 0.9) continue;
        const k = 1.3 + hash2(i, j, 54) * 0.8;
        reeds.push(new THREE.Matrix4().compose(new THREE.Vector3(rx, Math.max(lv - 0.1, heightAt(w, rx, rz) - 0.1), rz), q.setFromAxisAngle(up, r * 40), new THREE.Vector3(k, k, k)));
      } else if (ring === 0 && depth < 3 && r < 0.07) {
        const k = 0.7 + hash2(i, j, 55) * 0.7;
        pads.push(new THREE.Matrix4().compose(new THREE.Vector3(x, lv + 0.03, z), q.setFromAxisAngle(up, r * 90), new THREE.Vector3(k, 1, k)));
      }
    }
    // roseaux : brins fins et quelques massettes brunes
    const parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4, d = 0.15 + (k % 3) * 0.18, h = 1.1 + (k % 4) * 0.25;
      parts.push(colored(new THREE.ConeGeometry(0.05, h, 3).translate(Math.cos(a) * d, h / 2, Math.sin(a) * d).rotateZ((k % 2 ? 1 : -1) * 0.08).toNonIndexed(), new THREE.Color(k % 3 ? '#6CAE44' : '#8CC24E')));
      if (k % 3 === 0) parts.push(colored(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 5).translate(Math.cos(a) * d, h * 0.82, Math.sin(a) * d).toNonIndexed(), new THREE.Color('#6B4A2E')));
    }
    const reedGeo = mergeGeometries(parts)!;
    // nénuphars : feuilles rondes échancrées, une fleur sur certaines
    const lp: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1, d = k ? 0.9 : 0;
      lp.push(colored(new THREE.CircleGeometry(0.45 + k * 0.08, 10, 0.3, Math.PI * 2 - 0.6).rotateX(-Math.PI / 2).rotateY(a * 1.7).translate(Math.cos(a) * d, k * 0.005, Math.sin(a) * d).toNonIndexed(), new THREE.Color(k ? '#4FA443' : '#62B84C')));
    }
    lp.push(colored(ball(0.17, 1).scale(1, 0.6, 1).translate(0.05, 0.08, 0.02).toNonIndexed(), new THREE.Color('#FFB3CF')));
    const padGeo = mergeGeometries(lp.map((g) => { g.deleteAttribute('uv'); return g; }))!;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const mk = (g: THREE.BufferGeometry, list: THREE.Matrix4[]) => {
      if (g.attributes.uv) g.deleteAttribute('uv');
      const m = new THREE.InstancedMesh(g, mat, Math.max(1, list.length));
      list.forEach((x, k) => m.setMatrixAt(k, x)); m.count = list.length; m.computeBoundingSphere();
      this.group.add(m); this.extras.push(m);
    };
    mk(reedGeo, reeds); mk(padGeo, pads);
  }
}
