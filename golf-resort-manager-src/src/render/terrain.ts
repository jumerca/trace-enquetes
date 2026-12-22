// Maillage 3D du relief par tuiles (niveau de détail selon la qualité), matériau éclairé avec détail procédural
// et tontes rayées, eau animée (rivière, étangs, mer) et sol lointain jusqu'à l'horizon.
import * as THREE from 'three';
import type { GameState } from '../sim/state';
import { N, CELL, WORLD, NO_WATER, hIdx, SN } from '../sim/world';
import { buildTerrainTexture, TurfMap, turfHealthValues, writeTurfIndex, MAX_HOLES } from './terrainTex';
import { buildMasks, Masks } from './masks';
import { envById } from '../data/environments';

const CHUNK = 64;

export class TerrainView {
  group = new THREE.Group();
  tex: THREE.DataTexture;
  texData: Uint8Array;
  texSize: number;
  turf: TurfMap;
  /** carte fixe des gazons (trou et nature) et santé de chaque trou : la mise à jour de l'entretien ne touche qu'aux valeurs */
  turfIdx: THREE.DataTexture;
  private health = new Float32Array(MAX_HOLES * 2);
  private healthU: THREE.Vector2[] = Array.from({ length: MAX_HOLES }, () => new THREE.Vector2(0.8, 0.8));
  material: THREE.MeshLambertMaterial;
  chunks: THREE.Mesh[] = [];
  water: THREE.Mesh | null = null;
  waterMat: THREE.ShaderMaterial;
  /** profondeur d'eau aux coins de la grille (0..255 ↔ -1..5 m) : rives et paliers de couleur lissés dans le shader */
  private wDepth = new THREE.DataTexture(new Uint8Array((N + 1) * (N + 1)), N + 1, N + 1, THREE.RedFormat);
  far: THREE.Mesh;
  private step: number;
  private revH = -1;
  private revS = -1;
  private revW = -1;
  uniforms = { uTime: { value: 0 } };
  private roughK = { value: new THREE.Vector3(1, 1, 1) };
  maskA: THREE.DataTexture;
  maskB: THREE.DataTexture;
  /** écart latéral à la ligne de tonte (bandes des fairways) */
  maskL: THREE.DataTexture;
  masks: Masks;
  terrainU: Record<string, THREE.IUniform>;

  constructor(private s: GameState, quality: 'eco' | 'balanced' | 'ultra') {
    this.step = quality === 'eco' ? 2 : 1;
    this.texSize = quality === 'eco' ? 768 : quality === 'balanced' ? 1024 : 1536;
    this.turf = { hole: new Int16Array(this.texSize * this.texSize).fill(-1), kind: new Uint8Array(this.texSize * this.texSize) };
    const t = buildTerrainTexture(s, this.texSize, undefined, this.turf);
    this.roughK.value.set(t.roughK[0], t.roughK[1], t.roughK[2]);
    this.texData = t.data;
    this.tex = new THREE.DataTexture(this.texData as Uint8Array<ArrayBuffer>, this.texSize, this.texSize, THREE.RGBAFormat);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tex.generateMipmaps = true;
    this.tex.anisotropy = quality === 'eco' ? 1 : 8;
    this.tex.needsUpdate = true;
    this.material = new THREE.MeshLambertMaterial({ map: this.tex });
    this.turfIdx = new THREE.DataTexture(writeTurfIndex(this.turf, new Uint8Array(this.texSize * this.texSize * 4)) as Uint8Array<ArrayBuffer>, this.texSize, this.texSize, THREE.RGBAFormat);
    this.turfIdx.magFilter = THREE.NearestFilter; this.turfIdx.minFilter = THREE.NearestFilter; this.turfIdx.generateMipmaps = false; this.turfIdx.needsUpdate = true;
    const mk = buildMasks(s);
    const mtex = (d: Uint8Array) => { const t = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, SN, SN, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
    this.maskA = mtex(mk.a); this.maskB = mtex(mk.b); this.masks = mk;
    this.maskL = new THREE.DataTexture(mk.lat as Uint16Array<ArrayBuffer>, SN, SN, THREE.RedFormat, THREE.HalfFloatType);
    this.maskL.magFilter = THREE.LinearFilter; this.maskL.minFilter = THREE.LinearFilter; this.maskL.generateMipmaps = false; this.maskL.needsUpdate = true;
    const P = envById(s.envId).palette;
    this.terrainU = {
      mA: { value: this.maskA }, mB: { value: this.maskB }, mL: { value: this.maskL }, uSand: { value: new THREE.Color(P.sand).lerp(new THREE.Color('#F7E0A0'), 0.6) }, uPath: { value: new THREE.Color('#E8D6AE') }, uRoad: { value: new THREE.Color('#525B6B') },
      uSnow: { value: 0 }, uFair: { value: new THREE.Color('#8FD866') }, uGreenCol: { value: new THREE.Color('#A4E77E') }, uTee: { value: new THREE.Color('#92DA68') }, uDead: { value: new THREE.Color('#B8A85E') }, uIdx: { value: this.turfIdx }, uHH: { value: this.healthU }, uRoughK: this.roughK, uTime: this.uniforms.uTime, uCloud: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) },
    };
    this.material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.terrainU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vWp;
uniform sampler2D mA; uniform sampler2D mB; uniform highp sampler2D mL; uniform sampler2D uIdx; uniform vec2 uHH[${MAX_HOLES}]; uniform vec3 uFair; uniform vec3 uGreenCol; uniform vec3 uTee; uniform vec3 uDead; uniform vec3 uSand; uniform vec3 uPath; uniform vec3 uRoad; uniform float uSnow; uniform vec3 uRoughK; uniform float uTime; uniform float uCloud; uniform vec2 uWind;
float edge(float v, float t){ float w = max(fwidth(v) * 0.8, 0.004); return smoothstep(t - w, t + w, v); }
// bandes filtrées : transition sur un pixel, fondu vers la moyenne quand elles deviennent plus fines qu'un pixel
float band(float v){ float w = fwidth(v); float t = abs(fract(v) - 0.5) * 2.0; float b = clamp((t - 0.5) / max(w * 2.0, 1e-4) + 0.5, 0.0, 1.0); return mix(b, 0.5, smoothstep(0.2, 0.45, w)); }
// atténuation d'un détail de fréquence f (cycles par mètre) selon la taille du pixel au sol
float lod(float pxm, float f){ return 1.0 - smoothstep(0.3, 0.65, pxm * f); }
float h21(vec2 p){ p = mod(p, 211.0); p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
{
  // ---- masques lissés : contours courbes et nets
  vec2 uv = vWp.xz / ${WORLD.toFixed(1)};
  vec4 A = texture2D(mA, uv), B = texture2D(mB, uv);
  float dirA = texture2D(mB, (floor(uv * ${SN}.0) + 0.5) / ${SN}.0).a * 3.14159265;
  vec2 ax = vec2(cos(dirA), sin(dirA)), px = vec2(-ax.y, ax.x);
  float pxm = max(fwidth(vWp.x), fwidth(vWp.z));
  float near = 1.0 - smoothstep(0.08, 0.6, pxm);
  float wob = (vn(vWp.xz * 0.23) - 0.5) * 0.12 + (vn(vWp.xz * 0.9) - 0.5) * 0.05;
  float mFair = edge(A.r, 0.5 + wob);
  float firstCut = edge(A.r, 0.3 + wob * 0.3) * (1.0 - mFair);
  float mGreen = edge(A.g, 0.5 + wob * 0.4);
  float collar = edge(B.b, 0.56 + wob * 0.3) * (1.0 - mGreen);
  float mTee = edge(B.r, 0.5);
  float mSand = edge(A.b, 0.5 + wob * 0.8);
  float mPath = edge(A.a, 0.36);
  float mRoad = edge(B.g, 0.5);
  // distance signée au contour (en mètres, positive à l'intérieur) : pente du masque mesurée sur 1 m
  vec2 e1 = vec2(1.0 / ${WORLD.toFixed(1)}, 0.0);
  vec4 gAx = texture2D(mA, uv + e1) - A, gAz = texture2D(mA, uv + e1.yx) - A;
  vec4 gBx = texture2D(mB, uv + e1) - B, gBz = texture2D(mB, uv + e1.yx) - B;
  vec4 gA = max(sqrt(gAx * gAx + gAz * gAz), vec4(0.012)), gB = max(sqrt(gBx * gBx + gBz * gBz), vec4(0.012));
  float sdFair = (A.r - (0.5 + wob)) / gA.r, sdCut = (A.r - (0.3 + wob * 0.3)) / gA.r;
  float sdGreen = (A.g - (0.5 + wob * 0.4)) / gA.g, sdCol = (B.b - (0.56 + wob * 0.3)) / gB.b;
  float sdTee = (B.r - 0.5) / gB.r, sdSand = (A.b - (0.5 + wob * 0.8)) / gA.b, sdPath = (A.a - 0.36) / gA.a, sdRoad = (B.g - 0.5) / gB.g;
  // trait de contour : au moins un pixel de large (lisible de loin comme une maquette), environ 25 cm de près ;
  // il s'efface en vue très lointaine pour ne pas griser l'image
  float lw = max(0.25, pxm * 1.15), lk = 1.0 - smoothstep(0.9, 2.2, pxm);
  #define LINE_IN(sd) (smoothstep(-pxm * 0.5, pxm * 0.5, sd) * (1.0 - smoothstep(lw - pxm * 0.5, lw + pxm * 0.5, sd)))
  #define LINE_OUT(sd) LINE_IN(-(sd))
  vec2 ti = texture2D(uIdx, vMapUv).rg;
  int hIx = clamp(int(ti.r * 255.0 + 0.5) - 1, 0, ${MAX_HOLES - 1}); int kd = int(ti.g * 255.0 + 0.5);
  float health = kd == 3 ? 0.9 : kd == 0 ? 0.0 : kd == 2 ? uHH[hIx].y : uHH[hIx].x;
  float hk = smoothstep(0.12, 0.72, health);
  // ---- herbe haute : touffes irrégulières (plus sombres et bleutées, ou plus claires et dorées), brins de près
  vec3 rough = diffuseColor.rgb;
  // semi-rough autour des gazons : teinte propre et bord net (champ lissé du canal alpha), ombre de la prairie plus haute
  {
    float rr = texture2D(map, vMapUv).a, tr = 0.5 + wob * 0.5;
    float mR = edge(rr, tr);
    float sdR = (rr - tr) / max(fwidth(rr) / max(pxm, 1e-3), 0.05);
    rough = mix(rough, rough * uRoughK, mR);
    rough *= 1.0 - LINE_IN(sdR) * 0.12 * lk;
  }
  {
    vec2 q = vWp.xz;
    float clump = (vn(q * 0.55 + vec2(3.1, 7.7)) - 0.5) * 0.45 * lod(pxm, 0.55);
    // détails fins calculés seulement de près (de loin ils seraient plus petits qu'un pixel)
    if (pxm < 0.55) {
      clump += (vn(q * 1.7 + vec2(11.0, 5.0)) - 0.5) * 0.3 * lod(pxm, 1.7) + (vn(q * 4.3) - 0.5) * 0.2 * lod(pxm, 4.3);
      // brins : traits fins orientés
      if (pxm < 0.08) rough *= 1.0 + (vn(vec2(q.x * 26.0 + q.y * 6.0, q.y * 3.0 - q.x * 1.5)) - 0.5) * 0.1 * lod(pxm, 13.0);
    }
    rough *= mix(vec3(1.0), clump < 0.0 ? vec3(0.88, 0.94, 0.98) : vec3(1.06, 1.05, 0.92), min(1.0, abs(clump) * 1.4));
  }
  // ---- gazons tondus : fairway, premier rough, avant-green, green, départ
  vec3 fair = mix(uDead, uFair, hk), green = mix(uDead, uGreenCol, hk), tee = mix(uDead, uTee, hk);
  float cAx = dot(vWp.xz, ax), cPx = dot(vWp.xz, px);
  float fband = band(texture2D(mL, uv).r / 7.5);                      // bandes qui suivent la ligne du trou, virages compris
  float gband = band((cAx + cPx) / 4.0) + band((cAx - cPx) / 4.0);    // croisillon des greens
  float tband = band(cAx / 2.2);
  float alive = step(0.02, health);
  vec3 col = rough;
  vec3 cut = mix(rough, fair, 0.5) * 0.97;
  col = mix(col, cut, firstCut * alive);
  col = mix(col, fair * (1.0 + (fband - 0.5) * 0.24 * health), mFair * alive * (1.0 - mTee));
  col = mix(col, tee * (1.0 + (tband - 0.5) * 0.14), mTee);
  col = mix(col, mix(fair, green, 0.55) * 0.95, collar);
  // green : croisillon de tonte et léger lustre au centre
  float gc = smoothstep(0.0, 6.0, sdGreen);
  col = mix(col, green * (1.0 + (gband - 1.0) * 0.06 * health) * (0.97 + gc * 0.06), mGreen);
  // contours de tonte : l'herbe plus haute fait une petite ombre sur la plus rase, la plus haute accroche la lumière
  float ln = 0.0;
  ln += LINE_IN(sdFair) * alive * (1.0 - mTee) * 0.16;
  ln += LINE_IN(sdCut) * alive * (1.0 - mFair) * 0.10;
  ln += LINE_IN(sdGreen) * 0.18 + LINE_IN(sdCol) * (1.0 - mGreen) * 0.12;
  ln += LINE_IN(sdTee) * 0.2;
  float lip = LINE_OUT(sdCut) * alive * 0.05 + LINE_OUT(sdCol) * (1.0 - mFair) * 0.05;
  col *= 1.0 - min(0.3, ln) * lk;
  col *= 1.0 + lip * lk;
  diffuseColor.rgb = col;
  // grain fin, plus discret sur les gazons tondus
  float d0 = (vn(vWp.xz * 1.7) - 0.5) * 0.6 * lod(pxm, 1.7) + (vn(vWp.xz * 5.3) - 0.5) * 0.4 * lod(pxm, 5.3) + 0.5;
  float mowed = max(max(mFair, mGreen), max(mTee, collar));
  diffuseColor.rgb *= 1.0 + (d0 - 0.5) * 0.05 * mowed;
  if (pxm < 0.12 && mowed > 0.01) {
    float blades = (vn(vec2(vWp.x * 7.0 + vWp.z * 2.0, vWp.z * 7.0 - vWp.x * 2.0)) - 0.5) * 0.55 * lod(pxm, 7.3) + (vn(vWp.xz * 19.0) - 0.5) * 0.45 * lod(pxm, 19.0);
    diffuseColor.rgb *= 1.0 + blades * 0.08 * near * mowed;
  }
  // bunkers : herbe plus sombre autour, rebord net (ombre du talus dans le sable), sable ratissé
  diffuseColor.rgb *= 1.0 - 0.22 * smoothstep(0.12, 0.5 + wob * 0.8, A.b) * (1.0 - mSand);
  float face = 1.0 - smoothstep(0.0, 2.5, sdSand);
  float grain = (vn(vWp.xz * 9.0) - 0.5) * lod(pxm, 9.0);
  float rake = (sin(cPx * 9.0 + vn(vWp.xz * 0.8) * 4.0) * 0.5) * lod(pxm, 1.5) + 0.5;
  vec3 sand = uSand * (1.0 - face * 0.2) * (1.0 + grain * 0.08 * near + (rake - 0.5) * 0.06 * near + (d0 - 0.5) * 0.05);
  sand *= 1.0 - LINE_IN(sdSand) * 0.28 * lk;
  diffuseColor.rgb *= 1.0 + LINE_OUT(sdSand) * 0.1 * lk * (1.0 - mSand);
  diffuseColor.rgb = mix(diffuseColor.rgb, sand, mSand);
  // allées : gravier clair au centre, bordure tassée plus sombre, herbe foulée le long du bord
  float pebble = (vn(vWp.xz * 6.0) - 0.5) * lod(pxm, 6.0);
  float pcore = smoothstep(0.2, 1.4, sdPath);
  vec3 path = uPath * (0.86 + pcore * 0.16) * (1.0 + pebble * 0.18 * near + (d0 - 0.5) * 0.08);
  path *= 1.0 - LINE_IN(sdPath) * 0.2 * lk;
  diffuseColor.rgb *= 1.0 - LINE_OUT(sdPath) * 0.12 * lk * (1.0 - mPath);
  diffuseColor.rgb = mix(diffuseColor.rgb, path, mPath);
  vec3 road = uRoad * (1.0 + grain * 0.1 * near + (d0 - 0.5) * 0.06) * (1.0 - LINE_IN(sdRoad) * 0.25 * lk);
  diffuseColor.rgb *= 1.0 - LINE_OUT(sdRoad) * 0.12 * lk * (1.0 - mRoad);
  diffuseColor.rgb = mix(diffuseColor.rgb, road, mRoad);
  // ombres de nuages : grandes taches douces qui glissent avec le vent (temps réel, lent)
  if (uCloud > 0.01) {
    vec2 cq = (vWp.xz - uWind * uTime * 7.0) / 210.0;
    float cl = vn(cq) * 0.65 + vn(cq * 2.1 + 3.7) * 0.35;
    diffuseColor.rgb *= 1.0 - uCloud * 0.28 * smoothstep(0.52, 0.68, cl);
  }
  // neige : la texture d'ensemble garde la main
  diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv).rgb, uSnow * smoothstep(0.75, 0.95, dot(texture2D(map, vMapUv).rgb, vec3(0.333))));
}`);
    };
    this.wDepth.magFilter = THREE.LinearFilter; this.wDepth.minFilter = THREE.LinearFilter; this.wDepth.generateMipmaps = false;
    this.waterMat = makeWaterMaterial(s, this.uniforms, this.wDepth);
    this.far = makeFarGround(s);
    this.group.add(this.far);
    this.rebuild();
  }

  rebuild() {
    const s = this.s;
    if (this.revH !== s.world.rev.height) { this.buildChunks(); this.revH = s.world.rev.height; this.revW = -1; }
    if (this.revW !== s.world.rev.water + s.world.rev.height) { this.buildWater(); this.revW = s.world.rev.water + s.world.rev.height; }
    if (this.revS !== s.world.rev.surf + s.world.rev.owned * 1000) { this.refreshTexture(); this.revS = s.world.rev.surf + s.world.rev.owned * 1000; }
  }

  /** santé du gazon seule (tontes, usure quotidienne) : quelques millisecondes */
  refreshHealth() {
    turfHealthValues(this.s, this.health);
    for (let k = 0; k < MAX_HOLES; k++) this.healthU[k].set(this.health[k * 2], this.health[k * 2 + 1]);
  }

  /** reconstruction complète (surfaces modifiées, saison, neige) */
  refreshTexture() {
    const t = buildTerrainTexture(this.s, this.texSize, this.texData, this.turf);
    this.roughK.value.set(t.roughK[0], t.roughK[1], t.roughK[2]);
    this.tex.needsUpdate = true;
    if (this.turfIdx) { writeTurfIndex(this.turf, this.turfIdx.image.data as Uint8Array); this.turfIdx.needsUpdate = true; }
    this.refreshHealth();
    buildMasks(this.s, this.masks);
    this.maskA.needsUpdate = true; this.maskB.needsUpdate = true; this.maskL.needsUpdate = true;
    this.terrainU.uSnow.value = this.s.snowCover;
  }

  private buildChunks() {
    for (const c of this.chunks) { this.group.remove(c); c.geometry.dispose(); }
    this.chunks = [];
    const H = this.s.world.heights;
    const st = this.step;
    for (let cj = 0; cj < N; cj += CHUNK) for (let ci = 0; ci < N; ci += CHUNK) {
      const n = CHUNK / st + 1;
      const pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
        const i = Math.min(N, ci + a * st), j = Math.min(N, cj + b * st);
        const k = b * n + a;
        const h = H[hIdx(i, j)];
        pos[k * 3] = i * CELL; pos[k * 3 + 1] = h; pos[k * 3 + 2] = j * CELL;
        const hl = H[hIdx(Math.max(0, i - 1), j)], hr = H[hIdx(Math.min(N, i + 1), j)], hu = H[hIdx(i, Math.max(0, j - 1))], hd = H[hIdx(i, Math.min(N, j + 1))];
        const nx = (hl - hr) / (2 * CELL), nz = (hu - hd) / (2 * CELL), l = Math.hypot(nx, 1, nz);
        nor[k * 3] = nx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = nz / l;
        uv[k * 2] = (i * CELL) / WORLD; uv[k * 2 + 1] = (j * CELL) / WORLD;
      }
      const idx: number[] = [];
      for (let b = 0; b < n - 1; b++) for (let a = 0; a < n - 1; a++) { const k = b * n + a; idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.material);
      m.receiveShadow = true;
      m.userData.chunk = [ci, cj];
      this.chunks.push(m); this.group.add(m);
    }
  }

  private buildWater() {
    if (this.water) { this.group.remove(this.water); this.water.geometry.dispose(); }
    const w = this.s.world;
    // plan d'eau continu, débordant sous les berges : la rive est la courbe où le relief recoupe l'eau
    const D = 3, lvAt = new Float32Array((N + 1) * (N + 1)).fill(NaN);
    const near = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (w.water[j * N + i] !== NO_WATER) {
      for (let b = -D; b <= D; b++) for (let a = -D; a <= D; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < N && jj < N) near[jj * N + ii] = 1; }
    }
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      // niveau de l'eau la plus proche (recherche en anneaux)
      for (let r = 0; r <= D + 1 && Number.isNaN(lvAt[j * (N + 1) + i]); r++) {
        let best = -Infinity;
        for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
          if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
          const ii = i + a - (a > 0 ? 1 : 0), jj = j + b - (b > 0 ? 1 : 0);
          if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
          const l = w.water[jj * N + ii]; if (l !== NO_WATER && l > best) best = l;
        }
        if (best > -Infinity) lvAt[j * (N + 1) + i] = best;
      }
    }
    const pos: number[] = [], depth: number[] = [];
    const wetCorner = (i: number, j: number) => { for (const [a, b] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < N && jj < N && w.water[jj * N + ii] !== NO_WATER) return true; } return false; };
    // hors du bassin réel, l'eau est masquée : pas de nappe qui flotte au-dessus d'un creux voisin
    const cornerDepth = (i: number, j: number) => { const L = lvAt[j * (N + 1) + i]; if (Number.isNaN(L)) return -0.8; const d = L - w.heights[hIdx(i, j)]; return wetCorner(i, j) ? d : Math.min(d, -0.8); };
    const vert = (i: number, j: number) => { const L = lvAt[j * (N + 1) + i]; const y = Number.isNaN(L) ? -999 : L; pos.push(i * CELL, y, j * CELL); depth.push(cornerDepth(i, j)); };
    const wd = this.wDepth.image.data as Uint8Array;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) wd[j * (N + 1) + i] = Math.max(0, Math.min(255, Math.round((cornerDepth(i, j) + 1) / 6 * 255)));
    this.wDepth.needsUpdate = true;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (!near[j * N + i]) continue;
      if ([lvAt[j * (N + 1) + i], lvAt[j * (N + 1) + i + 1], lvAt[(j + 1) * (N + 1) + i], lvAt[(j + 1) * (N + 1) + i + 1]].some(Number.isNaN)) continue;
      vert(i, j); vert(i, j + 1); vert(i + 1, j); vert(i + 1, j); vert(i, j + 1); vert(i + 1, j + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
    g.computeBoundingSphere();
    this.water = new THREE.Mesh(g, this.waterMat);
    this.water.renderOrder = 2;
    this.group.add(this.water);
  }

}

/** couleur d'eau « dessin animé » : plus claire et plus saturée que la palette naturaliste de l'environnement */
function vividColor(hex: string, sat: number, light: number) {
  const c = new THREE.Color(hex), h = { h: 0, s: 0, l: 0 };
  c.getHSL(h, THREE.SRGBColorSpace);
  return new THREE.Color().setHSL(h.h, Math.min(1, h.s * sat), Math.min(0.85, h.l * light), THREE.SRGBColorSpace);
}

function makeWaterMaterial(s: GameState, u: { uTime: { value: number } }, wDepth: THREE.DataTexture) {
  const P = envById(s.envId).palette;
  return new THREE.ShaderMaterial({
    // l'eau écrit sa profondeur : contours et ombrage de la passe stylisée suivent la surface, pas le lit
    transparent: true, depthWrite: true,
    uniforms: { ...u, uWD: { value: wDepth }, uShallow: { value: vividColor(P.water, 1.35, 1.25) }, uDeep: { value: vividColor(P.deepWater, 1.3, 1.45) }, uSandW: { value: new THREE.Color(P.sand) }, uSky: { value: new THREE.Color(P.sky) }, uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, uLight: { value: 1 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1e5 } },
    vertexShader: `attribute float depth; varying float vD; varying vec3 vW; varying float vFogDepth;
      void main(){ vD = depth; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vFogDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uTime; uniform sampler2D uWD; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uSandW; uniform vec3 uSky; uniform vec3 uSun; uniform float uLight; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;
      varying float vD; varying vec3 vW; varying float vFogDepth;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      // B-spline cubique en quatre lectures bilinéaires : un champ très lisse, des rives tout en courbes
      float wd(vec2 uv){ return texture2D(uWD, uv).r * 6.0 - 1.0; }
      float bspline(vec2 g){
        vec2 st = g - 0.5, i = floor(st), f = st - i;
        vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
        vec2 w2 = (1.0 + 3.0 * f + 3.0 * f * f - 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0;
        vec2 s0 = w0 + w1, s1 = w2 + w3, o0 = i - 0.5 + w1 / s0, o1 = i + 1.5 + w3 / s1;
        float R = ${(N + 1).toFixed(1)};
        return s0.y * (s0.x * wd((vec2(o0.x, o0.y) + 0.5) / R) + s1.x * wd((vec2(o1.x, o0.y) + 0.5) / R))
             + s1.y * (s0.x * wd((vec2(o0.x, o1.y) + 0.5) / R) + s1.x * wd((vec2(o1.x, o1.y) + 0.5) / R));
      }
      void main(){
        if (vD < -0.9) discard;
        vec2 p = vW.xz;
        float t = uTime;
        // profondeur lissée entre les coins de la grille : rives et paliers en courbes douces, sans facettes
        vec2 g = p / ${CELL.toFixed(1)};
        float dLin = wd((g + 0.5) / ${(N + 1).toFixed(1)});
        float dS = bspline(g + 0.5) + (vn(p * 0.45) - 0.5) * 0.1;
        float fw = max(fwidth(dLin), 1e-3);
        // la rive visible est la courbe lissée, un peu en retrait : entre les deux, le lit (sable, terre) affleure
        float shore = 0.1;
        float cover = smoothstep(shore - fw * 0.5, shore + fw * 0.5, dS);
        if (cover < 0.01) discard;
        vec3 n = normalize(vec3(
          0.05 * (cos(p.x * 0.35 + t * 1.1) + 0.6 * cos(p.x * 0.9 - p.y * 0.4 + t * 1.7)),
          1.0,
          0.05 * (sin(p.y * 0.31 - t * 0.9) + 0.6 * sin(p.y * 0.8 + p.x * 0.5 + t * 1.5))));
        vec3 v = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        // eau de maquette : bord clair transparent, eau moyenne, fond profond, transitions nettes mais courbes
        vec3 lagoon = mix(uShallow * vec3(0.7, 1.2, 1.05), vec3(0.3, 0.86, 0.82), 0.5);
        float b1 = smoothstep(0.6 - fw, 0.6 + fw, dS), b2 = smoothstep(1.7 - fw * 1.5, 1.7 + fw * 1.5, dS);
        vec3 col = mix(lagoon, uShallow, b1);
        col = mix(col, uDeep, b2 * (0.78 + 0.22 * clamp((dS - 1.7) / 3.0, 0.0, 1.0)));
        // liseré sombre au passage vers le fond : le palier se lit comme une marche
        col *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, fw * 2.0, abs(dS - 1.7)));
        col = mix(col, uSky, fres * 0.3);
        // vaguelettes dessinées : courts traits clairs qui dérivent lentement
        vec2 q = p * 0.32 + vec2(t * 0.06, t * 0.035);
        float wv = vn(q) * 0.65 + vn(q * 2.3 + 7.0) * 0.35;
        float wl = abs(fract(wv * 5.0) - 0.5);
        float wfw = max(fwidth(wv * 5.0), 1e-3);
        float line = (1.0 - smoothstep(0.035, 0.035 + wfw * 1.2, wl)) * smoothstep(0.55, 0.75, vn(p * 0.09 + t * 0.02)) * b1 * (1.0 - smoothstep(0.06, 0.16, wfw));
        col = mix(col, col * 1.22 + 0.05, line * 0.5);
        vec3 r = reflect(-normalize(uSun), n);
        float spec = pow(max(dot(r, v), 0.0), 80.0);
        col = col * uLight + spec * vec3(1.0, 0.97, 0.9) * uLight;
        // écume : un trait blanc fin (environ deux pixels) contre la rive, et une onde fine qui va et vient
        float rim = 1.0 - smoothstep(shore + fw * 1.6, shore + fw * 2.8, dS);
        float ring = 0.3 + 0.07 * sin(t * 1.3 + vn(p * 0.2) * 6.0);
        float wave = (1.0 - smoothstep(fw * 0.6, fw * 1.4, abs(dS - ring))) * step(0.55, vn(p * 0.7 + t * 0.1));
        col = mix(col, vec3(0.96, 0.99, 0.98) * uLight, max(rim * 0.85, wave * 0.45));
        float a = (mix(0.8, 0.96, smoothstep(0.1, 0.9, dS)) + fres * 0.04) * cover;
        a = max(a, rim * 0.85 * cover);
        float f = smoothstep(fogNear, fogFar, vFogDepth);
        gl_FragColor = vec4(mix(col, fogColor, f), a);
        #include <colorspace_fragment>
      }`,
  });
}

/** flancs du diorama : coupe de terrain stratifiée sous les bords de la carte */
function makeFarGround(s: GameState) {
  const env = envById(s.envId);
  const H = s.world.heights;
  let minH = Infinity; for (let k = 0; k < H.length; k += 7) minH = Math.min(minH, H[k]);
  const bottom = Math.min(minH, env.terrain.sea !== 'none' ? -8 : minH) - 38;
  const pos: number[] = [], col: number[] = [];
  const soil = new THREE.Color(env.palette.soil), top = soil.clone().multiplyScalar(0.72), clay = soil.clone().lerp(new THREE.Color(env.palette.sand), 0.35);
  const grass = new THREE.Color(env.palette.rough).multiplyScalar(0.85), rock = new THREE.Color(env.palette.rock).multiplyScalar(0.78);
  // socle de présentation : liseré or et plateau vert sombre aux couleurs de la marque
  const gold = new THREE.Color('#D4AF65'), board = new THREE.Color('#123D2D');
  const edge = (i: number, j: number) => [i * CELL, H[hIdx(i, j)], j * CELL] as const;
  const sides: [number, number][][] = [[], [], [], []];
  const outs: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let k = 0; k <= N; k++) { sides[0].push([k, 0]); sides[1].push([N, k]); sides[2].push([N - k, N]); sides[3].push([0, N - k]); }
  // limites de strates ondulées, comme une vraie coupe de terrain
  const wav = (x: number, z: number, f: number, a: number) => Math.sin((x + z) * f) * a + Math.sin((x - z) * f * 2.3 + 1.7) * a * 0.5;
  const quad = (ax: number, az: number, a0: number, a1: number, bx: number, bz: number, b0: number, b1: number, c: THREE.Color, ox = 0, oz = 0) => {
    // a0/b0 en haut, a1/b1 en bas
    pos.push(ax + ox, a0, az + oz, bx + ox, b0, bz + oz, ax + ox, a1, az + oz, bx + ox, b0, bz + oz, bx + ox, b1, bz + oz, ax + ox, a1, az + oz);
    for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b);
  };
  sides.forEach((side, si) => {
    const [ox, oz] = outs[si];
    for (let k = 0; k < side.length - 1; k++) {
      const [ax, ay, az] = edge(side[k][0], side[k][1]), [bx, by, bz] = edge(side[k + 1][0], side[k + 1][1]);
      const sa = 2.5 + wav(ax, az, 0.02, 1.2), sb = 2.5 + wav(bx, bz, 0.02, 1.2);
      const ca = 9 + wav(ax, az, 0.013, 2.5), cb = 9 + wav(bx, bz, 0.013, 2.5);
      const ra = 16 + wav(ax, az, 0.009, 3.5), rb = 16 + wav(bx, bz, 0.009, 3.5);
      quad(ax, az, ay, ay - 0.8, bx, bz, by, by - 0.8, grass);
      quad(ax, az, ay - 0.8, ay - sa, bx, bz, by - 0.8, by - sb, top);
      quad(ax, az, ay - sa, ay - ca, bx, bz, by - sb, by - cb, soil);
      quad(ax, az, ay - ca, ay - ra, bx, bz, by - cb, by - rb, clay);
      quad(ax, az, ay - ra, bottom, bx, bz, by - rb, bottom, rock);
      // plateau : dépasse de 4 m, liseré or sur le dessus et sur la tranche
      // aux extrémités, le plateau est prolongé pour fermer les angles
      const o = 4, dx = (bx - ax) / CELL, dz = (bz - az) / CELL;
      const pax = ax + ox * o - (k === 0 ? dx * o : 0), paz = az + oz * o - (k === 0 ? dz * o : 0);
      const pbx = bx + ox * o + (k === side.length - 2 ? dx * o : 0), pbz = bz + oz * o + (k === side.length - 2 ? dz * o : 0);
      pos.push(ax, bottom, az, bx, bottom, bz, pax, bottom, paz, bx, bottom, bz, pbx, bottom, pbz, pax, bottom, paz);
      for (let q = 0; q < 6; q++) col.push(gold.r, gold.g, gold.b);
      quad(pax, paz, bottom, bottom - 0.9, pbx, pbz, bottom, bottom - 0.9, gold);
      quad(pax, paz, bottom - 0.9, bottom - 9, pbx, pbz, bottom - 0.9, bottom - 9, board);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // les flancs à l'ombre ne tombent jamais dans le noir : une part de leur couleur reste toujours visible
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.32;'); };
  m.customProgramCacheKey = () => 'socle1';
  return new THREE.Mesh(g, m);
}
