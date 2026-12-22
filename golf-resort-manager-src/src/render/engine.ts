// Moteur de rendu 3D (Three.js / WebGL) à caméra isométrique orientable : terrain, eau, végétation, architecture,
// personnages, véhicules, balles ; cycle jour / nuit, ciel, brouillard, pluie, neige ; sélection et outils.
import * as THREE from 'three';
import type { GameState, Building } from '../sim/state';
import { heightAt, WORLD, PARCEL, CELL, PN } from '../sim/world';
import { TerrainView } from './terrain';
import { VegetationView } from './vegetation';
import { buildingModel, rangeDecor, baseHeight } from './buildings3d';
import { gardenModel } from './garden3d';
import { gardenOf } from '../sim/garden';
import { signMaterial, lightSigns, lightPools, poolMaterial } from './signs';
import { PeopleView } from './people';
import { DynamicView } from './dynamic';
import { CameraRig, CamMode } from './camera';
import { StylePass } from './post';
import { sunTimes, season } from '../sim/calendar';
import { currentConditions } from '../sim/weather';
import { envById } from '../data/environments';
import { now, holeAt } from '../sim/flights';
import { agentById } from '../sim/state';

export type Quality = 'eco' | 'balanced' | 'ultra';

export interface Pick { kind: 'agent' | 'building' | 'vehicle' | 'ground'; id?: number; x: number; z: number }

const MOON = new THREE.Color(0.62, 0.76, 1);

export class Engine {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  rig: CameraRig;
  terrain!: TerrainView;
  veg!: VegetationView;
  people: PeopleView;
  dyn: DynamicView;
  private sun = new THREE.DirectionalLight('#FFF4E0', 2.4);
  // ciel clair et sol vert lumineux : faces à l'ombre colorées, jamais sombres (rendu « dessin animé »)
  private hemi = new THREE.HemisphereLight('#DDEEFF', '#9DBB6E', 1.6);
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private bGroup = new THREE.Group();
  private bMeshes = new Map<number, { key: string; obj: THREE.Group }>();
  // vitres bleu ciel lumineuses (dessin animé), éclairées en jaune la nuit
  private glassMat = new THREE.MeshLambertMaterial({ color: '#7CC6E6', emissive: '#FFC870', emissiveIntensity: 0 });
  private bMat = buildingMaterial();
  private lampMat = new THREE.MeshLambertMaterial({ color: '#FFF1B8', emissive: '#FFD27A', emissiveIntensity: 0.15 });
  private poolMat = poolMaterial();
  private rain: THREE.LineSegments;
  private snow: THREE.Points;
  private ghost: THREE.Mesh;
  private brush: THREE.Mesh;
  private parcels: THREE.LineSegments | null = null;
  private selRing: THREE.Mesh;
  private s: GameState;
  private clock = new THREE.Clock();
  private realT = 0;
  quality: Quality;
  /** rendu stylisé « maquette » (absent en qualité économique ou si l'appareil ne le permet pas) */
  post: StylePass | null = null;
  follow: { kind: 'agent' | 'flight'; id: number } | null = null;
  selected: { kind: 'agent' | 'building' | 'vehicle'; id: number } | null = null;
  fps = 60;
  private fpsAcc = 0; private fpsN = 0;
  private envId: string;
  private lastTex = { day: -1, rev: -1, snow: 0, season: '', t: 0, cond: 0 };

  constructor(private canvas: HTMLCanvasElement, s: GameState, quality: Quality) {
    this.s = s; this.quality = quality; this.envId = s.envId;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // réponse neutre : couleurs franches et saturées conservées (l'ACES les assombrissait et les ternissait)
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = quality !== 'eco';
    // carte d'ombre recalculée une image sur deux (voir frame)
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = quality === 'ultra' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.rig = new CameraRig(canvas);
    this.rig.groundAt = (x, z) => heightAt(this.s.world, x, z);
    const env = envById(s.envId);
    this.scene.fog = new THREE.Fog(env.palette.fog, 800, 4000);
    this.sun.castShadow = quality !== 'eco';
    this.sun.shadow.mapSize.set(quality === 'ultra' ? 4096 : 2048, quality === 'ultra' ? 4096 : 2048);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    // ombres aux bords doux
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#5FA8E0') }, horizon: { value: new THREE.Color(env.palette.sky) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color('#FFF2D0') } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vD; void main(){ float h = clamp(vD.y, -0.2, 1.0); vec3 c = mix(horizon, top, pow(max(h, 0.0), 0.55)); float s = max(dot(normalize(vD), normalize(sunDir)), 0.0); c += sunCol * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.18); gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}',
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 24, 12), this.skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    this.people = new PeopleView(quality !== 'eco');
    this.dyn = new DynamicView(quality === 'ultra');
    this.scene.add(this.people.group, this.dyn.group, this.bGroup);
    // pluie et neige autour de la caméra (sans profondeur : le trait d'encre les cernait de noir)
    const rp = new Float32Array(1800 * 6);
    for (let i = 0; i < 1800; i++) { const x = Math.random() * 160 - 80, y = Math.random() * 80, z = Math.random() * 160 - 80; rp.set([x, y, z, x + 0.15, y - 1.4, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#E6F5FF', transparent: true, opacity: 0.7, depthWrite: false }));
    this.rain.frustumCulled = false; this.rain.visible = false;
    const sp = new Float32Array(1400 * 3);
    for (let i = 0; i < 1400; i++) sp.set([Math.random() * 160 - 80, Math.random() * 70, Math.random() * 160 - 80], i * 3);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#FFFFFF', size: 0.4, transparent: true, opacity: 0.95, depthWrite: false }));
    this.snow.frustumCulled = false; this.snow.visible = false;
    this.scene.add(this.rain, this.snow);
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#16A36D', transparent: true, opacity: 0.42, depthWrite: false }));
    this.ghost.visible = false; this.scene.add(this.ghost);
    this.brush = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#F5F7F2', transparent: true, opacity: 0.85, depthTest: false }));
    this.brush.visible = false; this.brush.renderOrder = 10; this.scene.add(this.brush);
    this.selRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#D4AF65', transparent: true, opacity: 0.95, depthTest: false }));
    this.selRing.visible = false; this.selRing.renderOrder = 11; this.scene.add(this.selRing);
    this.setupPost();
    this.setState(s);
  }

  private setupPost() {
    const want = this.quality !== 'eco' && StylePass.supported(this.renderer);
    if (want && !this.post) { const p = new StylePass(); if (p.works(this.renderer)) this.post = p; else p.dispose(); }
    if (!want && this.post) { this.post.dispose(); this.post = null; }
  }

  setState(s: GameState) {
    this.s = s;
    if (this.terrain) { this.scene.remove(this.terrain.group); }
    if (this.veg) this.scene.remove(this.veg.group);
    for (const [, b] of this.bMeshes) this.bGroup.remove(b.obj);
    this.bMeshes.clear();
    for (const [, g] of this.gardens) if (g.obj) this.dropGarden(g.obj);
    this.gardens.clear(); this.gardenKey = '';
    this.terrain = new TerrainView(s, this.quality);
    this.veg = new VegetationView(s, this.quality);
    this.scene.add(this.terrain.group, this.veg.group);
    this.envId = s.envId;
    const env = envById(s.envId);
    (this.scene.fog as THREE.Fog).color.set(env.palette.fog);
    this.syncBuildings();
    this.lastTex = { day: s.time.day, rev: -1, snow: s.snowCover, season: season(s.time.day), t: 0, cond: 0 };
  }

  private syncBuildings() {
    const s = this.s;
    const seen = new Set<number>();
    for (const b of s.buildings) {
      seen.add(b.id);
      const key = `${b.type}:${b.level}:${b.x}:${b.z}:${b.rot}:${s.world.rev.height}`;
      const cur = this.bMeshes.get(b.id);
      if (cur && cur.key === key) continue;
      if (cur) this.bGroup.remove(cur.obj);
      this.bMeshes.set(b.id, { key, obj: this.makeBuilding(b) });
    }
    for (const [id, b] of this.bMeshes) if (!seen.has(id)) { this.bGroup.remove(b.obj); this.bMeshes.delete(id); }
    this.syncGardens();
  }

  /** décor des abords : recalculé si le sol, les arbres ou les bâtiments changent, reconstruit seulement s'il diffère */
  private gardens = new Map<number, { sig: string; obj: THREE.Group | null }>();
  private gardenKey = '';
  private syncGardens() {
    const s = this.s, R = s.world.rev;
    const key = `${R.surf}:${R.height}:${R.water}:${R.trees}:${R.owned}:${s.buildings.map((b) => `${b.id}.${b.level}.${b.x}.${b.z}`).join()}`;
    if (key === this.gardenKey) return;
    this.gardenKey = key;
    const seen = new Set<number>();
    for (const b of s.buildings) {
      seen.add(b.id);
      const items = gardenOf(s.world, b, s.buildings.filter((o) => o !== b)), sig = items.map((i) => `${i.kind}${i.x.toFixed(1)},${i.z.toFixed(1)},${i.y.toFixed(2)},${i.size}`).join('|');
      const cur = this.gardens.get(b.id);
      if (cur && cur.sig === sig) continue;
      if (cur?.obj) this.dropGarden(cur.obj);
      const g = gardenModel(items, this.envId, this.quality !== 'eco');
      let obj: THREE.Group | null = null;
      if (g) {
        obj = new THREE.Group(); obj.position.copy(g.origin);
        const m = new THREE.Mesh(g.solid, this.bMat); m.castShadow = this.quality !== 'eco'; m.receiveShadow = true; obj.add(m);
        if (g.lamps) { obj.add(new THREE.Mesh(g.lamps, this.lampMat)); const lp = lightPools(g.pools, this.poolMat); lp.position.y = 0.3; obj.add(lp); }
        obj.userData.building = b.id;
        this.bGroup.add(obj);
      }
      this.gardens.set(b.id, { sig, obj });
    }
    for (const [id, g] of this.gardens) if (!seen.has(id)) { if (g.obj) this.dropGarden(g.obj); this.gardens.delete(id); }
  }
  private dropGarden(o: THREE.Group) { this.bGroup.remove(o); o.traverse((c) => { if (c instanceof THREE.Mesh) c.geometry.dispose(); }); }

  private makeBuilding(b: Building) {
    const g = new THREE.Group();
    const { solid, glass, labels, lamps, pools } = buildingModel(b, this.envId, this.s);
    const m = new THREE.Mesh(solid, this.bMat); m.castShadow = this.quality !== 'eco'; m.receiveShadow = true; g.add(m);
    for (const l of labels) { const p = new THREE.Mesh(new THREE.PlaneGeometry(l.w, l.h), signMaterial(l)); p.applyMatrix4(l.m); p.receiveShadow = true; g.add(p); }
    if (lamps) { g.add(new THREE.Mesh(lamps, this.lampMat)); const lp = lightPools(pools, this.poolMat); lp.position.y = 0.3; g.add(lp); }
    if (glass) { const gm = new THREE.Mesh(glass, this.glassMat); g.add(gm); }
    // socle maçonné pour les terrains en pente
    if (!b.walkable) {
      const base = baseHeight(this.s, b);
      let low = base; for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) low = Math.min(low, heightAt(this.s.world, b.x + dx * (b.rot % 2 ? b.d : b.w), b.z + dz * (b.rot % 2 ? b.w : b.d)));
      if (base - low > 0.15) { const p = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.6, base - low + 0.4, b.d + 0.6), new THREE.MeshLambertMaterial({ color: '#D8CBB2' })); p.position.y = -(base - low) / 2 - 0.1; g.add(p); }
    }
    if (b.type === 'practice') { const dg = rangeDecor(b); const dm = new THREE.Mesh(dg, this.bMat); dm.position.y = 0; g.add(dm); }
    g.position.set(b.x, baseHeight(this.s, b), b.z);
    g.rotation.y = (b.rot * Math.PI) / 2;
    g.userData.building = b.id;
    this.bGroup.add(g);
    return g;
  }

  /** résolution de rendu : celle de l'écran (plafonnée), réduite seulement si l'appareil est vraiment trop lent */
  private resScale = 1;
  /** allègement quand l'appareil peine vraiment, par paliers sans retour en arrière pendant la partie (une image
   *  qui change d'aspect toutes les quelques secondes est pire qu'une image un peu plus simple mais stable) :
   *  1 sans occlusion ambiante, 2 et 3 résolution 85 % puis 75 %, 4 sans rendu stylisé */
  degrade = 0;
  private perf = { t: 0, n: 0, sim: 0, bad: 0, warm: 4 };
  /** part de la résolution de l'écran réellement rendue (en %) */
  get resPct() { return Math.round((this.renderer.getPixelRatio() / (window.devicePixelRatio || 1)) * 100); }
  private pixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    const cap = this.quality === 'ultra' ? 2.5 : this.quality === 'balanced' ? 2 : 1.5;
    const base = Math.min(dpr, cap);
    return Math.max(Math.min(1, base), base * this.resScale);
  }
  /** reprend la mesure de zéro (chargement, retour dans l'onglet, changement de taille) */
  rewarm(sec = 3) { const P = this.perf; P.t = 0; P.n = 0; P.sim = 0; P.bad = 0; P.warm = Math.max(P.warm, sec); }
  private adaptResolution(dt: number) {
    const P = this.perf;
    if (document.hidden || dt <= 0) return;
    if (dt >= 0.25) { this.rewarm(2); return; }
    if (P.warm > 0) { P.warm -= dt; return; }
    P.t += dt; P.n++;
    if (P.t < 2) return;
    // cadence du seul affichage : le temps passé à calculer la simulation (vitesses rapides) n'est pas compté
    const fps = P.n / Math.max(0.2, P.t - P.sim);
    P.t = 0; P.n = 0; P.sim = 0;
    // seuil bas : un téléphone bridé à 30 images/s (économie d'énergie) ne doit pas faire baisser la qualité
    if (fps >= 26 || this.degrade >= 4 || this.quality === 'eco') { P.bad = 0; return; }
    if (++P.bad < 2) return;
    P.bad = 0;
    this.degrade++;
    if (this.degrade === 1 && !this.post) this.degrade = 2;
    if (this.degrade === 2) this.resScale = 0.85;
    if (this.degrade === 3) this.resScale = 0.75;
    const r = this.pixelRatio();
    if (Math.abs(r - this.renderer.getPixelRatio()) > 0.01) { this.renderer.setPixelRatio(r); this.resize(); }
    P.warm = 2;
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);
    this.rig.resize(w, h);
    this.rewarm(2);
  }

  setQuality(q: Quality) {
    if (q === this.quality) return;
    this.quality = q;
    this.renderer.shadowMap.enabled = q !== 'eco';
    this.sun.castShadow = q !== 'eco';
    this.resScale = 1; this.degrade = 0; this.rewarm(3);
    this.setupPost();
    this.renderer.setPixelRatio(this.pixelRatio());
    this.setState(this.s);
    this.resize();
  }

  /** une image */
  /** simMs : temps passé à calculer la simulation juste avant cette image (exclu de la mesure de cadence) */
  frame(simMs = 0) {
    const rawDt = this.clock.getDelta(), dt = Math.min(0.1, rawDt);
    this.perf.sim += simMs / 1000;
    this.realT += dt;
    const s = this.s;
    this.fpsAcc += dt; this.fpsN++;
    this.adaptResolution(rawDt);
    if (this.fpsAcc > 1) { this.fps = Math.round(this.fpsN / this.fpsAcc); this.fpsAcc = 0; this.fpsN = 0; }
    // suivi
    let air = 0;
    if (this.follow) {
      const p = this.followPos();
      if (p) {
        const r = this.rig;
        if (r.mode === 'follow' || r.mode === 'tv' || r.mode === 'behind' || r.mode === 'side' || r.mode === 'green' || r.mode === 'aerial') {
          r.goal.target.set(p.x, heightAt(s.world, p.x, p.z), p.z);
          const aim = this.followAim();
          if (r.mode === 'behind' && aim) { r.goal.yaw = Math.atan2(-aim[0], -aim[1]); r.goal.pitch = 0.2; r.goal.dist = Math.min(r.goal.dist, 18); }
          if (r.mode === 'side' && aim) { r.goal.yaw = Math.atan2(-aim[1], aim[0]); r.goal.pitch = 0.18; r.goal.dist = 14; }
          if (r.mode === 'aerial') { const h = this.followHole(); if (h) { r.goal.target.set((h.tee[0] + h.green[0]) / 2, 0, (h.tee[1] + h.green[1]) / 2); r.goal.pitch = 1.35; r.goal.dist = Math.max(180, Math.hypot(h.green[0] - h.tee[0], h.green[1] - h.tee[1]) * 1.5); } }
          if (r.mode === 'green') { const h = this.followHole(); if (h) { r.goal.target.set(h.pin[0], 0, h.pin[1]); r.goal.pitch = 0.42; r.goal.dist = 32; } }
          if (r.mode === 'tv' && this.dyn.followedBall) { const b = this.dyn.followedBall; r.goal.target.set(b.x, 0, b.z); air = Math.max(0, b.y - heightAt(s.world, b.x, b.z)) * 0.4; r.goal.dist = Math.max(40, r.goal.dist); }
        }
      } else this.follow = null;
    }
    this.rig.air = air;
    this.rig.lift = this.follow || this.rig.dist < 20 ? 1.0 : 0.4;
    const P = Engine.prof, T = P ? () => performance.now() : () => 0;
    let t0 = T();
    const mark = (k: string) => { if (!P) return; const t = T(); const e = P[k] ?? (P[k] = []); e.push(t - t0); t0 = t; };
    this.rig.update(dt);
    this.lighting();
    mark('cam+light');
    // textures et maillages à jour
    this.terrain.rebuild();
    // couleurs : reconstruites seulement au changement de saison ou de neige ; santé du gazon mise à jour à part
    const se = season(s.time.day);
    if (se !== this.lastTex.season || Math.abs(s.snowCover - this.lastTex.snow) > 0.08) { this.terrain.refreshTexture(); this.lastTex.season = se; this.lastTex.snow = s.snowCover; this.lastTex.day = s.time.day; }
    else if (this.realT - this.lastTex.t > 0.5) {
      this.lastTex.t = this.realT;
      let ck = s.time.day * 1e6;
      for (const h of s.holes) ck += h.cond.fairway * 3.1 + h.cond.green * 7.3 + ((h as { mowed?: number }).mowed ?? 0) * 13.7 + h.id;
      if (Math.abs(ck - this.lastTex.cond) > 0.4) { this.terrain.refreshHealth(); this.lastTex.cond = ck; }
    }
    mark('terrain');
    this.veg.update(this.rig.dist, this.rig.target.x, this.rig.target.z);
    this.syncBuildings();
    mark('veg+bld');
    this.terrain.uniforms.uTime.value = this.realT;
    this.people.scale = 1.3 * Math.min(1.7, Math.max(1, 1 + (this.rig.dist - 50) / 160));
    this.people.update(s, now(s) + (this.realT % 1) * 0);
    mark('people');
    this.dyn.update(s, this.realT, this.follow?.kind === 'flight' ? this.follow.id : this.followFlightId(), this.rig.dist);
    mark('dyn');
    this.selection();
    this.weatherFx(dt);
    // ombres recalculées à chaque image : un coût régulier donne une cadence régulière (une image sur deux
    // alternait images lourdes et légères, d'où des à-coups)
    this.renderer.shadowMap.needsUpdate = true;
    if (this.post && this.degrade < 4) {
      const d = this.rig.dist;
      // encre plus marquée en vue de gestion, plus discrète dans les vues rapprochées
      const iso = Math.max(0, Math.min(1, (this.rig.fov - 32) / (8 - 32)));
      const hpx = this.renderer.getContext().drawingBufferHeight || 800;
      const mpp = (2 * this.rig.camDist * Math.tan((this.rig.fov / 2) * Math.PI / 180)) / hpx;
      this.post.render(this.renderer, this.scene, this.rig.cam, { edge: 0.12 + d * 0.004, ink: (0.7 + 0.25 * iso) * (1 - 0.35 * Math.min(1, Math.max(0, (d - 300) / 600))), ao: this.degrade >= 1 ? 0 : 1, mpp });
    } else this.renderer.render(this.scene, this.rig.cam);
    mark('render');
  }
  /** profilage optionnel (outil de mesure) */
  static prof: Record<string, number[]> | null = null;

  private followPos(): { x: number; z: number } | null {
    if (!this.follow) return null;
    if (this.follow.kind === 'agent') { const a = agentById(this.s, this.follow.id); if (!a) return null; if (this.rig.mode === 'tv' && this.dyn.followedBall) return { x: this.dyn.followedBall.x, z: this.dyn.followedBall.z }; return a; }
    const f = this.s.flights.find((x) => x.id === this.follow!.id);
    if (!f) return null;
    if (this.dyn.followedBall) return { x: this.dyn.followedBall.x, z: this.dyn.followedBall.z };
    const a = agentById(this.s, f.members[f.shot?.member ?? 0]);
    return a ?? null;
  }
  private followFlightId() { if (this.follow?.kind !== 'agent') return null; const a = agentById(this.s, this.follow.id); return a?.flight ?? null; }
  private followHole() {
    const fid = this.follow?.kind === 'flight' ? this.follow.id : this.followFlightId();
    const f = this.s.flights.find((x) => x.id === fid);
    return f ? holeAt(this.s, f.holeIdx) : null;
  }
  private followAim(): [number, number] | null {
    const h = this.followHole();
    const p = this.followPos();
    if (!h || !p) return null;
    const dx = h.pin[0] - p.x, dz = h.pin[1] - p.z, d = Math.hypot(dx, dz) || 1;
    return [dx / d, dz / d];
  }

  setCameraMode(m: CamMode) { this.rig.mode = m; if (m === 'follow') this.rig.goal.dist = Math.min(this.rig.goal.dist, 60); }

  private lighting() {
    const s = this.s;
    const h = s.time.sec / 3600;
    // jour « de jeu » : le domaine ouvre toujours à la lumière du matin, même en hiver (la simulation garde les vraies heures)
    const sunT = sunTimes(s.time.day), rise = Math.min(sunT.rise, 6.4), set = Math.max(sunT.set, 19.6);
    const dayT = (h - rise) / (set - rise);
    const elev = Math.sin(Math.max(-0.15, Math.min(1.15, dayT)) * Math.PI) * 0.95;
    const az = Math.PI * (0.15 + dayT * 0.7);
    const c = currentConditions(s);
    const overcast = c.kind === 'rain' || c.kind === 'storm' || c.kind === 'snow' ? 0.45 : c.kind === 'cloud' || c.kind === 'fog' ? 0.72 : 1;
    const day = Math.max(0, Math.min(1, elev * 5 + 0.62));
    // soleil « de studio » toujours assez haut : ombres courtes et propres sous les objets, à toute heure
    const le = Math.max(0.08, 0.66 + Math.max(0, elev) * 0.42);
    const sd = new THREE.Vector3(Math.cos(az) * Math.cos(le), Math.sin(le), Math.sin(az) * Math.cos(le) * 0.6 + 0.3).normalize();
    const t = this.rig.target;
    // zone d'ombre par paliers et centre calé sur la grille des texels : pas de scintillement quand la caméra bouge
    const span = Math.min(520, 60 * Math.pow(1.3, Math.ceil(Math.log(Math.max(60, this.rig.dist * 1.1) / 60) / Math.log(1.3))));
    const texel = (2 * span) / this.sun.shadow.mapSize.x;
    const fwd = sd.clone().negate(), right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize(), upv = new THREE.Vector3().crossVectors(right, fwd);
    const cr = Math.round(t.dot(right) / texel) * texel, cu = Math.round(t.dot(upv) / texel) * texel, cf = t.dot(fwd);
    const tc = right.multiplyScalar(cr).add(upv.multiplyScalar(cu)).add(fwd.multiplyScalar(cf));
    this.sun.position.set(tc.x + sd.x * 900, tc.y + sd.y * 900, tc.z + sd.z * 900);
    this.sun.target.position.copy(tc);
    const sc = this.sun.shadow.camera as THREE.OrthographicCamera;
    if (sc.right !== span) { sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 100; sc.far = 2200; sc.updateProjectionMatrix(); }
    const warm = Math.max(0, 1 - elev * 2.5);
    this.sun.color.setRGB(1, 0.93 - warm * 0.25, 0.82 - warm * 0.4);
    // nuit de dessin animé : clair de lune bleuté, on voit toujours son domaine
    this.sun.color.lerp(MOON, 1 - day);
    this.sun.intensity = 2.3 * day * overcast + 0.7 * (1 - day);
    this.hemi.intensity = 1.15 + 0.55 * day * (0.65 + overcast * 0.35);
    this.hemi.color.setRGB(0.5 + 0.4 * day, 0.66 + 0.22 * day, 0.98);
    const env = envById(this.envId);
    const fogC = new THREE.Color(env.palette.fog).multiplyScalar(0.25 + 0.75 * day);
    if (overcast < 1) fogC.lerp(new THREE.Color('#9AA4AA').multiplyScalar(0.3 + 0.7 * day), 0.6);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(fogC);
    const d = this.rig.dist;
    const fogK = c.fog > 0 ? 1 - c.fog * 0.85 : c.raining ? 0.6 : 1;
    // le brouillard se compte depuis la caméra réelle, qui recule avec la focale longue
    const extra = this.rig.camDist - d;
    fog.near = extra + (d * 1.4 + 300) * fogK; fog.far = extra + (d * 5 + 2600) * fogK;
    const top = new THREE.Color('#4F9BDA').lerp(new THREE.Color('#8E9AA3'), 1 - overcast).multiplyScalar(0.15 + 0.85 * day);
    this.skyMat.uniforms.top.value.copy(top);
    this.skyMat.uniforms.horizon.value.copy(fogC);
    this.skyMat.uniforms.sunDir.value.copy(sd);
    this.skyMat.uniforms.sunCol.value.setRGB(1, 0.9 - warm * 0.3, 0.7 - warm * 0.4).multiplyScalar(overcast > 0.9 ? 1 : 0.2);
    this.sky.position.copy(this.rig.cam.position);
    this.glassMat.emissiveIntensity = Math.max(0, 1 - day * 1.6) * 1.4;
    const night = Math.max(0, 1 - day * 1.6);
    lightSigns(night);
    this.lampMat.emissiveIntensity = 0.15 + night * 1.6;
    this.poolMat.opacity = night * 0.55; this.poolMat.visible = night > 0.02;
    const wm = this.terrain.waterMat;
    wm.uniforms.uSun.value.copy(sd); wm.uniforms.uLight.value = 0.35 + 0.65 * day * (0.5 + overcast * 0.5);
    wm.uniforms.uSky.value.copy(top).lerp(fogC, 0.5);
    wm.uniforms.fogColor.value.copy(fog.color); wm.uniforms.fogNear.value = fog.near; wm.uniforms.fogFar.value = fog.far;
    this.renderer.toneMappingExposure = 0.8 + 0.25 * day;
    // ombres de nuages au sol : seulement avec un soleil franc (par temps couvert la lumière est déjà diffuse)
    const tu = this.terrain.terrainU;
    const cloudGoal = (c.kind === 'cloud' ? 0.9 : c.kind === 'sun' || c.kind === 'heat' || c.kind === 'frost' ? 0.35 : 0) * day;
    tu.uCloud.value += (cloudGoal - tu.uCloud.value) * 0.02;
    (tu.uWind.value as THREE.Vector2).set(Math.cos(c.wind.dir), Math.sin(c.wind.dir)).multiplyScalar(0.6 + Math.min(1.4, c.wind.speed / 20));
  }

  private weatherFx(dt: number) {
    const c = currentConditions(this.s);
    const t = this.rig.target;
    const near = this.rig.dist < 500;
    this.rain.visible = near && (c.kind === 'rain' || c.kind === 'storm');
    this.snow.visible = near && c.kind === 'snow';
    const fall = (g: THREE.BufferGeometry, speed: number, stride: number) => {
      const p = g.attributes.position as THREE.BufferAttribute, arr = p.array as Float32Array;
      for (let i = 0; i < arr.length; i += stride) {
        arr[i + 1] -= speed * dt * (stride === 6 ? 1 : 0.15 + ((i * 7) % 10) / 30);
        if (stride === 6) arr[i + 4] -= speed * dt;
        if (arr[i + 1] < 0) { arr[i + 1] += 80; if (stride === 6) arr[i + 4] += 80; }
        if (stride === 3) arr[i] += Math.sin(this.realT + i) * dt * 0.3;
      }
      p.needsUpdate = true;
    };
    if (this.rain.visible) { fall(this.rain.geometry, 38, 6); this.rain.position.set(t.x, t.y, t.z); }
    if (this.snow.visible) { fall(this.snow.geometry, 9, 3); this.snow.position.set(t.x, t.y, t.z); }
  }

  private selection() {
    const sel = this.selected;
    this.selRing.visible = false;
    if (!sel) return;
    let x = 0, z = 0, r = 1.2;
    if (sel.kind === 'agent') { const a = agentById(this.s, sel.id); if (!a || a.anim === 'hidden') return; x = a.x; z = a.z; }
    else if (sel.kind === 'building') { const b = this.s.buildings.find((q) => q.id === sel.id); if (!b) return; x = b.x; z = b.z; r = Math.max(b.w, b.d) * 0.62; }
    else { const v = this.s.vehicles.find((q) => q.id === sel.id); if (!v) return; x = v.x; z = v.z; r = 3; }
    this.selRing.visible = true;
    const pulse = 1 + Math.sin(this.realT * 5) * 0.06;
    this.selRing.scale.set(r * pulse, 1, r * pulse);
    this.selRing.position.set(x, heightAt(this.s.world, x, z) + 0.15, z);
  }

  // ---------------------------------------------------------------- sélection à l'écran
  screenToGround(cx: number, cy: number): [number, number] | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.rig.cam);
    const o = ray.ray.origin, d = ray.ray.direction;
    const stepBase = Math.max(0.5, this.rig.dist / 200);
    let prev = Math.max(0, this.rig.camDist - this.rig.dist * 3);
    for (let t = prev; t < this.rig.camDist + this.rig.dist * 8; t += stepBase) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y <= heightAt(this.s.world, x, z)) {
        // affinage par dichotomie
        let a = prev, b = t;
        for (let k = 0; k < 12; k++) { const m = (a + b) / 2; const mx = o.x + d.x * m, my = o.y + d.y * m, mz = o.z + d.z * m; if (my <= heightAt(this.s.world, mx, mz)) b = m; else a = m; }
        const px = o.x + d.x * b, pz = o.z + d.z * b;
        if (px < -1 || pz < -1 || px > WORLD + 1 || pz > WORLD + 1) return null;
        return [px, pz];
      }
      prev = t;
    }
    return null;
  }

  pick(cx: number, cy: number): Pick | null {
    const rect = this.canvas.getBoundingClientRect();
    const px = cx - rect.left, py = cy - rect.top;
    const v = new THREE.Vector3();
    let best: Pick | null = null, bd = 26;
    const test = (kind: 'agent' | 'vehicle', id: number, x: number, y: number, z: number) => {
      v.set(x, y, z).project(this.rig.cam);
      if (v.z > 1) return;
      const sx = ((v.x + 1) / 2) * rect.width, sy = ((1 - v.y) / 2) * rect.height;
      const d = Math.hypot(sx - px, sy - py);
      if (d < bd) { bd = d; best = { kind, id, x, z }; }
    };
    for (const p of this.people.shown) test('agent', p.id, p.x, p.y, p.z);
    for (const p of this.dyn.shownVehicles) test('vehicle', p.id, p.x, p.y, p.z);
    if (best) return best;
    const g = this.screenToGround(cx, cy);
    if (!g) return null;
    for (const b of this.s.buildings) {
      const [hw, hd] = b.rot % 2 ? [b.d / 2, b.w / 2] : [b.w / 2, b.d / 2];
      if (Math.abs(g[0] - b.x) <= hw + 2 && Math.abs(g[1] - b.z) <= hd + 2) return { kind: 'building', id: b.id, x: b.x, z: b.z };
    }
    return { kind: 'ground', x: g[0], z: g[1] };
  }

  /** aperçu de construction */
  setGhost(g: { x: number; z: number; w: number; d: number; rot: number; ok: boolean } | null) {
    if (!g) { this.ghost.visible = false; return; }
    const [w, d] = g.rot % 2 ? [g.d, g.w] : [g.w, g.d];
    this.ghost.visible = true;
    this.ghost.scale.set(w, 5, d);
    this.ghost.position.set(g.x, heightAt(this.s.world, g.x, g.z) + 2.5, g.z);
    (this.ghost.material as THREE.MeshBasicMaterial).color.set(g.ok ? '#16A36D' : '#E25B4F');
  }

  setBrush(b: { x: number; z: number; r: number; color?: string } | null) {
    if (!b) { this.brush.visible = false; return; }
    this.brush.visible = true;
    this.brush.scale.set(b.r, 1, b.r);
    this.brush.position.set(b.x, heightAt(this.s.world, b.x, b.z) + 0.3, b.z);
    (this.brush.material as THREE.MeshBasicMaterial).color.set(b.color ?? '#F5F7F2');
  }

  /** grille des parcelles (achat de terrain) */
  showParcels(on: boolean) {
    if (this.parcels) { this.scene.remove(this.parcels); this.parcels.geometry.dispose(); this.parcels = null; }
    if (!on) return;
    const w = this.s.world, pos: number[] = [], col: number[] = [];
    const S = PARCEL * CELL;
    const owned = (i: number, j: number) => i >= 0 && j >= 0 && i < PN && j < PN && w.owned[j * PN + i] === 1;
    for (let j = 0; j < PN; j++) for (let i = 0; i < PN; i++) {
      const o = owned(i, j), adj = !o && (owned(i - 1, j) || owned(i + 1, j) || owned(i, j - 1) || owned(i, j + 1));
      if (!o && !adj) continue;
      const c = o ? [0.09, 0.64, 0.43] : [0.83, 0.69, 0.4];
      const x0 = i * S, z0 = j * S, x1 = x0 + S, z1 = z0 + S;
      const seg = (ax: number, az: number, bx: number, bz: number) => {
        for (let k = 0; k < 8; k++) {
          const t0 = k / 8, t1 = (k + 1) / 8;
          const xa = ax + (bx - ax) * t0, za = az + (bz - az) * t0, xb = ax + (bx - ax) * t1, zb = az + (bz - az) * t1;
          pos.push(xa, heightAt(w, xa, za) + 0.6, za, xb, heightAt(w, xb, zb) + 0.6, zb); col.push(...c, ...c);
        }
      };
      if (!(o && owned(i, j - 1))) seg(x0, z0, x1, z0);
      if (!(o && owned(i, j + 1))) seg(x0, z1, x1, z1);
      if (!(o && owned(i - 1, j))) seg(x0, z0, x0, z1);
      if (!(o && owned(i + 1, j))) seg(x1, z0, x1, z1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.parcels = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.9 }));
    this.parcels.renderOrder = 9;
    this.scene.add(this.parcels);
  }

  /** image de la carte pour la mini-carte (texture du terrain) */
  minimapData() { return { data: this.terrain.texData, size: this.terrain.texSize }; }

  dispose() {
    this.rig.dispose();
    this.post?.dispose();
    this.renderer.dispose();
  }
}

/** matériau des bâtiments : motifs procéduraux selon aMat (pierre, tuiles, bois, tôle, enduit, ardoise) */
function buildingMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMat;\nvarying float vMat;\nvarying vec3 vWp;\nvarying vec3 vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWn = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vMat;
varying vec3 vWp;
varying vec3 vWn;
float bh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(bh(i), bh(i+vec2(1,0)), f.x), mix(bh(i+vec2(0,1)), bh(i+vec2(1,1)), f.x), f.y); }
// coordonnée horizontale le long de la face
float faceU(vec3 n, vec3 p){ return abs(n.x) > abs(n.z) ? p.z : p.x; }
float pattern(float mt, vec3 p, vec3 n){
  float k = 1.0;
  float up = abs(n.y);
  float u = faceU(n, p);
  if (mt < 0.5) return 1.0;
  if (mt < 1.5) { // pierre : assises irrégulières, joints clairs
    vec2 q = vec2(u, p.y);
    if (up > 0.7) q = p.xz;
    float row = floor(q.y / 0.32);
    float off = bh(vec2(row, 3.0)) * 0.7;
    float len = 0.45 + bh(vec2(row, 9.0)) * 0.35;
    float col = floor((q.x + off) / len);
    vec2 f = vec2(fract((q.x + off) / len) * len, fract(q.y / 0.32) * 0.32);
    float j = min(min(f.x, len - f.x), min(f.y, 0.32 - f.y));
    float w = fwidth(q.y) * 1.5 + 0.012;
    float joint = smoothstep(0.0, w + 0.02, j);
    float tint = 0.82 + bh(vec2(col, row)) * 0.3;
    float fade = clamp(1.0 - fwidth(q.y) * 6.0, 0.0, 1.0);
    k = mix(1.0, mix(1.12, tint, joint) * (0.94 + bn(q * 6.0) * 0.1), fade);
  } else if (mt < 2.5 || (mt > 5.5 && mt < 6.5)) { // tuiles / ardoises : rangs selon la hauteur
    float slate = step(5.5, mt);
    float rowH = mix(0.24, 0.2, slate);
    float row = floor(p.y / rowH * (1.0 + up));
    float fy = fract(p.y / rowH * (1.0 + up));
    float uu = (abs(n.x) > abs(n.z) ? p.z : p.x);
    float tw = mix(0.26, 0.34, slate);
    float fx = fract(uu / tw + mod(row, 2.0) * 0.5);
    float shade = 0.72 + 0.28 * smoothstep(0.0, 0.85, fy);
    float gap = mix(0.85 + 0.15 * smoothstep(0.0, 0.12, min(fx, 1.0 - fx)), 0.9 + 0.1 * smoothstep(0.0, 0.05, min(fx, 1.0 - fx)), slate);
    float tint = 0.88 + bh(vec2(floor(uu / tw + mod(row, 2.0) * 0.5), row)) * 0.22;
    float fade = clamp(1.0 - fwidth(p.y) * 8.0, 0.0, 1.0);
    k = mix(1.0, shade * gap * tint, fade);
  } else if (mt < 3.5) { // bois : lames verticales (horizontales sur les sols)
    float x = up > 0.7 ? p.x : u;
    float y = up > 0.7 ? p.z : p.y;
    float pl = 0.16;
    float f = fract(x / pl);
    float fade = clamp(1.0 - fwidth(x) * 8.0, 0.0, 1.0);
    float grain = 0.92 + bn(vec2(x * 40.0, y * 2.0)) * 0.14;
    float tint = 0.9 + bh(vec2(floor(x / pl), 1.0)) * 0.18;
    k = mix(1.0, grain * tint * (0.8 + 0.2 * smoothstep(0.0, 0.1, min(f, 1.0 - f))), fade);
  } else if (mt < 4.5) { // tôle ondulée
    float x = up > 0.7 ? p.x + p.z : u;
    float fade = clamp(1.0 - fwidth(x) * 10.0, 0.0, 1.0);
    k = mix(1.0, 0.86 + 0.14 * (0.5 + 0.5 * sin(x * 6.2831 / 0.15)), fade) * (0.96 + bn(p.xy * 0.8 + p.z) * 0.08);
  } else if (mt < 5.5) { // enduit
    k = 0.93 + bn(vec2(u, p.y) * 3.0) * 0.08 + bn(vec2(u, p.y) * 0.4) * 0.06;
  }
  // motifs adoucis : de la matière, sans le grain d'une photo (rendu « dessin animé »)
  float amt = mt < 1.5 ? 0.45 : (mt < 2.5 || (mt > 5.5 && mt < 6.5)) ? 0.75 : mt < 3.5 ? 0.7 : mt < 4.5 ? 0.6 : 0.4;
  return mix(1.0, k, amt);
}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= pattern(vMat, vWp, normalize(vWn));');
  };
  m.customProgramCacheKey = () => 'bmat2';
  return m;
}
