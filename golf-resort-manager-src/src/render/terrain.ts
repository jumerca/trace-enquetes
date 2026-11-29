// Maillage 3D du relief par tuiles (niveau de détail selon la qualité), matériau éclairé avec détail procédural
// et tontes rayées, eau animée (rivière, étangs, mer) et sol lointain jusqu'à l'horizon.
import * as THREE from 'three';
import type { GameState } from '../sim/state';
import { N, CELL, WORLD, NO_WATER, hIdx } from '../sim/world';
import { buildTerrainTexture } from './terrainTex';
import { envById } from '../data/environments';

const CHUNK = 64;

export class TerrainView {
  group = new THREE.Group();
  tex: THREE.DataTexture;
  texData: Uint8Array;
  texSize: number;
  material: THREE.MeshLambertMaterial;
  chunks: THREE.Mesh[] = [];
  water: THREE.Mesh | null = null;
  waterMat: THREE.ShaderMaterial;
  far: THREE.Mesh;
  private step: number;
  private revH = -1;
  private revS = -1;
  private revW = -1;
  uniforms = { uTime: { value: 0 } };
  surfTex: THREE.DataTexture;
  terrainU: Record<string, THREE.IUniform>;

  constructor(private s: GameState, quality: 'eco' | 'balanced' | 'ultra') {
    this.step = quality === 'eco' ? 2 : 1;
    this.texSize = quality === 'eco' ? 768 : quality === 'balanced' ? 1024 : 1536;
    const t = buildTerrainTexture(s, this.texSize);
    this.texData = t.data;
    this.tex = new THREE.DataTexture(this.texData as Uint8Array<ArrayBuffer>, this.texSize, this.texSize, THREE.RGBAFormat);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tex.generateMipmaps = true;
    this.tex.anisotropy = quality === 'eco' ? 1 : 8;
    this.tex.needsUpdate = true;
    this.material = new THREE.MeshLambertMaterial({ map: this.tex });
    this.surfTex = new THREE.DataTexture(s.world.surf as Uint8Array<ArrayBuffer>, 768, 768, THREE.RedFormat, THREE.UnsignedByteType);
    this.surfTex.magFilter = THREE.NearestFilter; this.surfTex.minFilter = THREE.NearestFilter; this.surfTex.generateMipmaps = false; this.surfTex.needsUpdate = true;
    const P = envById(s.envId).palette;
    this.terrainU = { surfTex: { value: this.surfTex }, uSand: { value: new THREE.Color(P.sand) }, uPath: { value: new THREE.Color('#CDBE9E') }, uRoad: { value: new THREE.Color('#5E6166') }, uSnow: { value: 0 }, uFair: { value: new THREE.Color('#68BA4A') }, uGreenCol: { value: new THREE.Color('#5CCC5C') }, uDead: { value: new THREE.Color('#A8A05C') } };
    this.material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.terrainU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vWp;
uniform sampler2D surfTex; uniform vec3 uFair; uniform vec3 uGreenCol; uniform vec3 uDead; uniform vec3 uSand; uniform vec3 uPath; uniform vec3 uRoad; uniform float uSnow;
float sid(vec2 cell){ return floor(texture2D(surfTex, (clamp(cell, 0.0, 767.0) + 0.5) / 768.0).r * 255.0 + 0.5); }
float isC(float v, float p, float q, float r){ return (abs(v - p) < 0.1 || abs(v - q) < 0.1 || abs(v - r) < 0.1) ? 1.0 : 0.0; }
float cov(float a, float b, float d, float e, vec2 f, float p, float q, float r){ return mix(mix(isC(a,p,q,r), isC(b,p,q,r), f.x), mix(isC(d,p,q,r), isC(e,p,q,r), f.x), f.y); }
float edge(float v, float t){ float w = max(fwidth(v) * 0.75, 0.01); return smoothstep(t - w, t + w, v); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
{
  // ---- contours nets à partir de la grille des surfaces (cases de 2 m)
  vec2 c = vWp.xz / 2.0 - 0.5;
  vec2 i0 = floor(c); vec2 f = c - i0;
  float a = sid(i0), b = sid(i0 + vec2(1.0, 0.0)), d = sid(i0 + vec2(0.0, 1.0)), e = sid(i0 + vec2(1.0, 1.0));
  float pxm = max(fwidth(vWp.x), fwidth(vWp.z));                 // mètres par pixel
  float near = 1.0 - smoothstep(0.08, 0.6, pxm);                  // détail visible de près seulement
  float wob = (vn(vWp.xz * 0.9) - 0.5) * 0.34 + (vn(vWp.xz * 3.1) - 0.5) * 0.12;
  float sandC = cov(a, b, d, e, f, 5.0, 14.0, -1.0);
  float pathC = cov(a, b, d, e, f, 7.0, -1.0, -1.0);
  float roadC = cov(a, b, d, e, f, 8.0, 13.0, -1.0);
  float greenC = cov(a, b, d, e, f, 3.0, -1.0, -1.0);
  float fairC = cov(a, b, d, e, f, 2.0, 15.0, 4.0) + cov(a, b, d, e, f, 16.0, -1.0, -1.0);
  float mSand = edge(sandC, 0.5 + wob);
  float mPath = edge(pathC, 0.5 + wob * 0.6);
  float mRoad = edge(roadC, 0.5 + wob * 0.15);
  float mGreen = edge(greenC, 0.5 + wob * 0.5);
  float mFair = edge(fairC, 0.5 + wob * 0.7);
  float health = texture2D(map, vMapUv).a;
  // gazon tondu : couleur nette selon la santé du trou (jaunit quand l'entretien manque)
  float fringe = edge(cov(a, b, d, e, f, 16.0, -1.0, -1.0), 0.5 + wob * 0.5) * (1.0 - mGreen);
  vec3 turf = mix(uFair, uGreenCol, mGreen) * (1.0 - fringe * 0.05);
  turf = mix(uDead, turf, smoothstep(0.12, 0.72, health));
  float isTurf = max(mFair, mGreen) * step(0.02, health);
  diffuseColor.rgb = mix(diffuseColor.rgb, turf * (0.97 + vn(vWp.xz * 0.11) * 0.06), isTurf);
  float band = step(0.5, fract((vWp.x * 0.7 + vWp.z * 0.7) / 9.0));
  float band2 = step(0.5, fract((vWp.x * 0.7 - vWp.z * 0.7) / 3.2)) * step(0.5, fract((vWp.x * 0.7 + vWp.z * 0.7) / 3.2));
  float k = 1.0 + (band - 0.5) * 0.14 * mFair * (1.0 - mGreen) * (1.0 - fringe) * health + (band2 - 0.25) * 0.1 * mGreen * health;
  k *= 1.0 - (1.0 - mFair) * (1.0 - mGreen) * 0.025;
  float blades = vn(vec2(vWp.x * 7.0 + vWp.z * 2.0, vWp.z * 7.0 - vWp.x * 2.0)) * 0.55 + vn(vWp.xz * 19.0) * 0.45;
  float d0 = vn(vWp.xz * 1.7) * 0.6 + vn(vWp.xz * 5.3) * 0.4;
  k *= 0.95 + d0 * 0.1 + (blades - 0.5) * 0.16 * near * (1.0 - mGreen * 0.6);
  diffuseColor.rgb *= k;
  // lèvre d'herbe plus sombre autour des bunkers
  diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.18, 0.5 + wob, sandC) * (1.0 - mSand);
  // ---- matières dures
  float grain = h21(floor(vWp.xz * 14.0)) - 0.5;
  vec3 sand = uSand * (1.0 + grain * 0.12 * near + sin((vWp.x + vWp.z) * 5.0 + vn(vWp.xz * 2.0) * 3.0) * 0.035 * near + (d0 - 0.5) * 0.08);
  float pebble = h21(floor(vWp.xz * 7.0)) - 0.5;
  vec3 path = uPath * (1.0 + pebble * 0.28 * near + (d0 - 0.5) * 0.12);
  vec3 road = uRoad * (1.0 + grain * 0.1 * near + (d0 - 0.5) * 0.06);
  diffuseColor.rgb = mix(diffuseColor.rgb, sand, mSand);
  diffuseColor.rgb = mix(diffuseColor.rgb, path, mPath);
  diffuseColor.rgb = mix(diffuseColor.rgb, road, mRoad);
  // neige : la texture d'ensemble garde la main
  diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv).rgb, uSnow * smoothstep(0.75, 0.95, dot(texture2D(map, vMapUv).rgb, vec3(0.333))));
}`);
    };
    this.waterMat = makeWaterMaterial(s, this.uniforms);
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

  refreshTexture() {
    buildTerrainTexture(this.s, this.texSize, this.texData);
    this.tex.needsUpdate = true;
    if (this.surfTex.image.data !== this.s.world.surf) this.surfTex.image.data = this.s.world.surf as Uint8Array<ArrayBuffer>;
    this.surfTex.needsUpdate = true;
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
    const pos: number[] = [], depth: number[] = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const lv = w.water[j * N + i];
      if (lv === NO_WATER) continue;
      // les bords tournés vers la terre débordent pour se cacher sous la berge (pas de recouvrement entre cases d'eau)
      const isW = (ii: number, jj: number) => ii >= 0 && jj >= 0 && ii < N && jj < N && w.water[jj * N + ii] !== NO_WATER;
      const x0 = i * CELL - (isW(i - 1, j) ? 0 : 2), z0 = j * CELL - (isW(i, j - 1) ? 0 : 2), x1 = (i + 1) * CELL + (isW(i + 1, j) ? 0 : 2), z1 = (j + 1) * CELL + (isW(i, j + 1) ? 0 : 2);
      const y = lv;
      const dd = (ii: number, jj: number) => Math.max(0, lv - w.heights[hIdx(Math.min(N, ii), Math.min(N, jj))]);
      const d00 = dd(i, j), d10 = dd(i + 1, j), d01 = dd(i, j + 1), d11 = dd(i + 1, j + 1);
      pos.push(x0, y, z0, x0, y, z1, x1, y, z0, x1, y, z0, x0, y, z1, x1, y, z1);
      depth.push(d00, d01, d10, d10, d01, d11);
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

function makeWaterMaterial(s: GameState, u: { uTime: { value: number } }) {
  const P = envById(s.envId).palette;
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...u, uShallow: { value: new THREE.Color(P.water) }, uDeep: { value: new THREE.Color(P.deepWater) }, uSky: { value: new THREE.Color(P.sky) }, uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, uLight: { value: 1 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1e5 } },
    vertexShader: `attribute float depth; varying float vD; varying vec3 vW; varying float vFogDepth;
      void main(){ vD = depth; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vFogDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uSky; uniform vec3 uSun; uniform float uLight; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;
      varying float vD; varying vec3 vW; varying float vFogDepth;
      float h(vec2 p){ return sin(p.x) * cos(p.y); }
      void main(){
        vec2 p = vW.xz;
        float t = uTime;
        vec3 n = normalize(vec3(
          0.06 * (cos(p.x * 0.35 + t * 1.1) + 0.6 * cos(p.x * 0.9 - p.y * 0.4 + t * 1.7) + 0.3 * cos(p.y * 2.1 + t * 2.3)),
          1.0,
          0.06 * (sin(p.y * 0.31 - t * 0.9) + 0.6 * sin(p.y * 0.8 + p.x * 0.5 + t * 1.5) + 0.3 * sin(p.x * 1.9 - t * 2.1))));
        vec3 v = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        float dk = clamp(vD / 2.2, 0.0, 1.0);
        vec3 col = mix(uShallow, uDeep, dk);
        col = mix(col, uSky, fres * 0.55);
        vec3 r = reflect(-normalize(uSun), n);
        float spec = pow(max(dot(r, v), 0.0), 80.0) * 1.2;
        col = col * uLight + spec * vec3(1.0, 0.97, 0.9) * uLight;
        float foam = smoothstep(0.35, 0.0, vD) * (0.55 + 0.45 * sin(p.x * 1.3 + p.y * 1.1 + t * 2.0));
        col = mix(col, vec3(0.93, 0.96, 0.95) * uLight, foam * 0.55);
        float a = mix(0.55, 0.92, dk) + fres * 0.08;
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
  const soil = new THREE.Color(env.palette.soil), deep = new THREE.Color(env.palette.soil).multiplyScalar(0.55), grass = new THREE.Color(env.palette.rough).multiplyScalar(0.85), rock = new THREE.Color(env.palette.rock).multiplyScalar(0.7);
  const edge = (i: number, j: number) => [i * CELL, H[hIdx(i, j)], j * CELL] as const;
  const sides: [number, number][][] = [[], [], [], []];
  for (let k = 0; k <= N; k++) { sides[0].push([k, 0]); sides[1].push([N, k]); sides[2].push([N - k, N]); sides[3].push([0, N - k]); }
  for (const side of sides) for (let k = 0; k < side.length - 1; k++) {
    const [ax, ay, az] = edge(side[k][0], side[k][1]), [bx, by, bz] = edge(side[k + 1][0], side[k + 1][1]);
    // trois strates : herbe, terre, roche profonde
    const layers = [[ay, by, ay - 0.8, by - 0.8, grass], [ay - 0.8, by - 0.8, ay - 9, by - 9, soil], [ay - 9, by - 9, bottom, bottom, rock], [bottom, bottom, bottom - 6, bottom - 6, deep]] as const;
    for (const [t0, t1, b0, b1, c] of layers) {
      pos.push(ax, t0, az, bx, t1, bz, ax, b0, az, bx, t1, bz, bx, b1, bz, ax, b0, az);
      for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}
