// Végétation instanciée : neuf essences modélisées (tronc + houppier), variations individuelles, couleurs
// saisonnières (floraison, feuillage d'automne, arbres nus en hiver), rochers et massifs fleuris. Découpage en
// régions pour l'élimination hors champ.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameState } from '../sim/state';
import { N, CELL, SN, SCELL, heightAt, treeHeight, treePos, NO_WATER, isBridge } from '../sim/world';
import { TREE_KINDS, TreeSpecies, DECIDUOUS } from '../data/environments';
import { Surf } from '../sim/surfaces';
import { season } from '../sim/calendar';
import { valueNoise, hash2 } from '../core/rng';

const REGION = 32; // cellules (128 m) : régions assez petites pour que l'élimination hors champ soit efficace

/** relief irrégulier ; avec smooth, les normales d'origine (arrondies) sont gardées : feuillage doux et rond */
function jitter(g: THREE.BufferGeometry, amt: number, seed: number, smooth = false) {
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = hash2(Math.round(x * 100), Math.round(y * 100 + z * 37), seed);
    const s = 1 + (k - 0.5) * amt;
    p.setXYZ(i, x * s, y * (1 + (k - 0.5) * amt * 0.5), z * s);
  }
  if (!smooth) g.computeVertexNormals();
  return g;
}
function colored(g: THREE.BufferGeometry, c: THREE.Color, shade = 0, tones = false) {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const p = g.attributes.position as THREE.BufferAttribute;
  const nr = g.attributes.normal as THREE.BufferAttribute;
  const tn = g.attributes.tone as THREE.BufferAttribute | undefined;
  for (let i = 0; i < n; i++) {
    // ombrage interne : le bas du houppier est plus sombre
    let k = 1 - shade + shade * Math.min(1, Math.max(0, (p.getY(i) - 0.3) / 0.7));
    // feuillage en deux ou trois tons : dessus éclairé, dessous dans l'ombre, chaque touffe sa nuance
    if (tones) { const ny = nr.getY(i); k *= (ny > 0.45 ? 1.1 : ny > -0.15 ? 0.97 : 0.8) * (tn ? tn.getX(i) : 1); }
    col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const W = new THREE.Color(1, 1, 1);
/** normales de sphère (la version allégée de l'icosaèdre a sinon des normales par face, d'où un aspect taillé) */
function roundNormals(g: THREE.BufferGeometry) {
  const p = g.attributes.position as THREE.BufferAttribute, nr = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); nr.set([v.x, v.y, v.z], i * 3); }
  g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
  return g;
}

/** géométries normalisées (hauteur 1) : [tronc, houppier] */
function speciesGeo(sp: TreeSpecies, lowPoly: boolean): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const det = lowPoly ? 0 : 1;
  const bark = new THREE.Color('#8A5A3A');
  // touffe de feuillage : boule ronde à peine bosselée, normales de sphère (ombrage doux même en version allégée),
  // nuance propre à chaque touffe
  const blob = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seed = 1) => {
    const g0 = roundNormals(new THREE.IcosahedronGeometry(r, det));
    const g = jitter(g0.scale(sx, sy, sz).translate(x, y, z), 0.1, seed, true);
    g.setAttribute('tone', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(0.9 + (seed % 3) * 0.08), 1));
    return g;
  };
  switch (sp) {
    case 'oak': case 'chestnut': {
      const tr = colored(new THREE.CylinderGeometry(0.035, 0.06, 0.5, 6).translate(0, 0.25, 0), bark);
      const parts = [blob(0.27, 0, 0.66, 0, 1, 0.85, 1, 2), blob(0.2, 0.16, 0.56, 0.08, 1, 0.9, 1, 3), blob(0.2, -0.14, 0.58, -0.1, 1, 0.9, 1, 4)];
      if (!lowPoly) parts.push(blob(0.18, 0.02, 0.82, 0.05, 1, 0.8, 1, 5));
      return [tr, colored(mergeGeometries(parts.map((g) => g.toNonIndexed()))!, W, 0.3, true)];
    }
    case 'birch': {
      const tr = colored(new THREE.CylinderGeometry(0.022, 0.03, 0.62, 6).translate(0, 0.31, 0), new THREE.Color('#E9E5DA'));
      return [tr, colored(mergeGeometries([blob(0.17, 0, 0.66, 0, 0.9, 1.6, 0.9, 6), blob(0.13, 0.06, 0.48, 0.03, 1, 1.2, 1, 7)].map((g) => g.toNonIndexed()))!, W, 0.25, true)];
    }
    case 'pine': {
      const tr = colored(new THREE.CylinderGeometry(0.025, 0.04, 0.78, 6).translate(0, 0.39, 0).rotateZ(0.04), new THREE.Color('#6A4A33'));
      return [tr, colored(mergeGeometries([blob(0.21, 0, 0.84, 0, 1.2, 0.6, 1.15, 8), blob(0.17, 0.13, 0.74, 0.06, 1.1, 0.65, 1, 9), blob(0.15, -0.1, 0.95, -0.05, 1, 0.65, 1, 10), blob(0.13, 0.02, 0.68, -0.14, 1, 0.6, 1, 11)].map((g) => g.toNonIndexed()))!, W, 0.3, true)];
    }
    case 'fir': {
      const tr = colored(new THREE.CylinderGeometry(0.02, 0.035, 0.3, 6).translate(0, 0.15, 0), bark);
      const tiers = [0, 1, 2, 3].map((k) => new THREE.ConeGeometry(0.26 - k * 0.055, 0.34, lowPoly ? 6 : 8).translate(0, 0.28 + k * 0.19, 0).toNonIndexed());
      return [tr, colored(jitter(mergeGeometries(tiers)!, 0.08, 10, true), W, 0.4, true)];
    }
    case 'cypress': {
      const tr = colored(new THREE.CylinderGeometry(0.02, 0.03, 0.15, 5).translate(0, 0.075, 0), bark);
      return [tr, colored(jitter(roundNormals(new THREE.IcosahedronGeometry(0.5, det)).scale(0.22, 1, 0.22).translate(0, 0.55, 0).toNonIndexed(), 0.06, 11, true), W, 0.3, true)];
    }
    case 'olive': {
      const tr = colored(mergeGeometries([new THREE.CylinderGeometry(0.06, 0.1, 0.45, 6).translate(0, 0.22, 0).rotateZ(0.12).toNonIndexed(), new THREE.CylinderGeometry(0.04, 0.06, 0.35, 5).translate(0.08, 0.4, 0).rotateZ(-0.3).toNonIndexed()])!, new THREE.Color('#6B5B48'));
      return [tr, colored(mergeGeometries([blob(0.32, 0, 0.66, 0, 1.2, 0.55, 1.1, 12), blob(0.22, 0.2, 0.58, 0.1, 1, 0.6, 1, 13)].map((g) => g.toNonIndexed()))!, W, 0.3, true)];
    }
    case 'palm': {
      const segs: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 6; k++) segs.push(new THREE.CylinderGeometry(0.026, 0.032, 0.16, 6).translate(Math.sin(k * 0.25) * 0.05, 0.08 + k * 0.15, 0).toNonIndexed());
      const tr = colored(mergeGeometries(segs)!, new THREE.Color('#8B7558'));
      const fronds: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 9; k++) {
        const f = new THREE.BoxGeometry(0.42, 0.012, 0.07).translate(0.21, 0, 0).rotateZ(-0.35 - (k % 2) * 0.25).rotateY((k / 9) * Math.PI * 2).translate(0.1, 0.94, 0);
        fronds.push(f.toNonIndexed());
      }
      return [tr, colored(mergeGeometries(fronds)!, W, 0)];
    }
    case 'gorse': {
      const tr = colored(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 4).translate(0, 0.02, 0), bark);
      return [tr, colored(mergeGeometries([blob(0.5, 0, 0.45, 0, 1.4, 0.9, 1.3, 14), blob(0.35, 0.4, 0.35, 0.2, 1, 0.8, 1, 15)].map((g) => g.toNonIndexed()))!, W, 0.25, true)];
    }
  }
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
  else out.set('#9A8670');
  out.multiplyScalar(0.88 + k * 0.24);
  return out;
}

interface Batch { sp: TreeSpecies; trunk: THREE.InstancedMesh; crown: THREE.InstancedMesh; shadow: THREE.InstancedMesh; cells: number[] }
/** proxy : silhouette d'ombre, la version allégée du houppier (mêmes boules, moins de faces) : ombres rondes et peu coûteuses */
interface SpeciesGeo { trunk: THREE.BufferGeometry; hi: THREE.BufferGeometry; lo: THREE.BufferGeometry; proxy: THREE.BufferGeometry }

export class VegetationView {
  group = new THREE.Group();
  private batches: Batch[] = [];
  private season = '';
  private rev = -1;
  private extras: THREE.InstancedMesh[] = [];
  private mats: { trunk: THREE.MeshLambertMaterial; crown: THREE.MeshLambertMaterial; shadow: THREE.MeshBasicMaterial };
  private geos = new Map<TreeSpecies, SpeciesGeo>();
  private far = false;

  constructor(private s: GameState, private quality: 'eco' | 'balanced' | 'ultra') {
    // le maillage d'ombre est dessiné dans la carte d'ombre seulement : invisible à l'écran (ni couleur ni profondeur)
    this.mats = { trunk: new THREE.MeshLambertMaterial({ vertexColors: true }), crown: new THREE.MeshLambertMaterial({ vertexColors: true }), shadow: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }) };
    this.rebuild();
    this.buildExtras();
  }

  /** dist : distance de cadrage de la caméra ; de loin, houppiers simplifiés (quatre fois moins de faces) */
  update(dist = 0) {
    const far = dist > 260;
    if (far !== this.far) { this.far = far; for (const b of this.batches) { const g = this.geos.get(b.sp)!; b.crown.geometry = far ? g.lo : g.hi; } }
    if (this.rev !== this.s.world.rev.trees + this.s.world.rev.height * 7) this.rebuild();
    const se = season(this.s.time.day);
    if (se !== this.season) this.recolor(se);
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
      if (!this.geos.has(sp)) {
        const [tg, hi] = speciesGeo(sp, low), lo = low ? hi : speciesGeo(sp, true)[1];
        this.geos.set(sp, { trunk: tg, hi, lo, proxy: lo });
      }
      const G = this.geos.get(sp)!;
      const trunk = new THREE.InstancedMesh(G.trunk, this.mats.trunk, cells.length);
      const crown = new THREE.InstancedMesh(this.far ? G.lo : G.hi, this.mats.crown, cells.length);
      const shadow = new THREE.InstancedMesh(G.proxy, this.mats.shadow, cells.length);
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
      this.batches.push({ sp, trunk, crown, shadow, cells });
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
    this.extras = [];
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
    const rockGeo = jitter(new THREE.DodecahedronGeometry(1, 0).toNonIndexed(), 0.4, 3);
    const rockM = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ color: '#AEB3B8', flatShading: true }), Math.max(1, rocks.length));
    rocks.forEach((m, k) => rockM.setMatrixAt(k, m)); rockM.count = rocks.length; rockM.castShadow = this.quality === 'ultra'; rockM.receiveShadow = true;
    const bushGeo = jitter(roundNormals(new THREE.IcosahedronGeometry(0.7, 1)).translate(0, 0.45, 0).toNonIndexed(), 0.12, 4, true);
    const bushM = new THREE.InstancedMesh(bushGeo, new THREE.MeshLambertMaterial({ color: '#FFFFFF' }), Math.max(1, bushes.length));
    bushes.forEach((m, k) => { bushM.setMatrixAt(k, m); bushM.setColorAt(k, bushCol[k]); }); bushM.count = bushes.length;
    rockM.computeBoundingSphere(); bushM.computeBoundingSphere();
    this.group.add(rockM, bushM);
    this.extras.push(rockM, bushM);
    if (blooms.length) {
      // coussin vert commun, fleurs teintées par touffe
      const cush = colored(jitter(new THREE.IcosahedronGeometry(0.55, 1).scale(1, 0.55, 1).translate(0, 0.2, 0).toNonIndexed(), 0.18, 5, true), new THREE.Color('#4E9E38'), 0.3, true);
      const fl: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 9; k++) { const a = k * 2.399, d = 0.12 + Math.sqrt(k / 9) * 0.38; fl.push(new THREE.IcosahedronGeometry(0.1 + (k % 3) * 0.02, 0).translate(Math.cos(a) * d, 0.42 - d * 0.35 + (k % 2) * 0.04, Math.sin(a) * d).toNonIndexed()); }
      const flGeo = mergeGeometries(fl)!; flGeo.deleteAttribute('uv');
      if (cush.attributes.uv) cush.deleteAttribute('uv');
      const base = new THREE.InstancedMesh(cush, new THREE.MeshLambertMaterial({ vertexColors: true }), blooms.length);
      const head = new THREE.InstancedMesh(flGeo, new THREE.MeshLambertMaterial({ color: '#FFFFFF', emissive: '#FFFFFF', emissiveIntensity: 0.12 }), blooms.length);
      blooms.forEach((m, k) => { base.setMatrixAt(k, m); head.setMatrixAt(k, m); head.setColorAt(k, bloomCol[k]); });
      base.receiveShadow = true; head.receiveShadow = true;
      base.computeBoundingSphere(); head.computeBoundingSphere();
      this.group.add(base, head); this.extras.push(base, head);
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
    lp.push(colored(new THREE.IcosahedronGeometry(0.16, 0).scale(1, 0.6, 1).translate(0.05, 0.08, 0.02).toNonIndexed(), new THREE.Color('#F2C6D6')));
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
