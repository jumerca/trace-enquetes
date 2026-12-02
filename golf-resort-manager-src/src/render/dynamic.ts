// Éléments animés : voitures, tondeuses, voiturette de practice, drapeaux flottant au vent, repères de départ,
// balles au repos et en vol avec leur trajectoire, balles du practice.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameState } from '../sim/state';
import { heightAt, N, SN, SCELL, NO_WATER } from '../sim/world';
import { Surf } from '../sim/surfaces';
import { teeBoxes, teeFurniture, greenSide, TEE_COLORS, route, polyLen, pointAlong, holeLength } from '../sim/course';
import { courseHoles } from '../sim/state';
import { now } from '../sim/flights';
import { findB, AXES } from '../sim/places';
import type { TP } from '../sim/golf';
import { currentConditions } from '../sim/weather';

/** BODY : teinte de carrosserie (prend la couleur de l'instance) ; les autres couleurs restent fixes */
const BODY = '#FFFFFF';
function paint(g: THREE.BufferGeometry, c: string, tint = c === BODY) {
  const geo = g.index ? g.toNonIndexed() : g;
  const col = new THREE.Color(c), n = geo.attributes.position.count, a = new Float32Array(n * 3), t = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; t[i] = tint ? 1 : 0; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  geo.setAttribute('aTint', new THREE.BufferAttribute(t, 1));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  if (geo.attributes.uv2) geo.deleteAttribute('uv2');
  return geo;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, rx = 0, ry = 0) =>
  paint(new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).translate(x, y, z), c);
const cylX = (r: number, w: number, x: number, y: number, z: number, c: string, seg = 12) => paint(new THREE.CylinderGeometry(r, r, w, seg).rotateZ(Math.PI / 2).translate(x, y, z), c);
/** roue : pneu, jante, moyeu */
const wheel = (x: number, z: number, r = 0.33, w = 0.22, rim = '#C9CDD1') => mergeGeometries([
  cylX(r, w, x, r, z, '#1C1C1C', 14),
  cylX(r * 0.62, w + 0.02, x, r, z, rim, 10),
  cylX(r * 0.2, w + 0.05, x, r, z, '#55595D', 6),
])!;
/** profil latéral (z, y) extrudé sur la largeur (x) avec chanfrein */
function profile(pts: [number, number][], width: number, c: string, bevel = 0.04) {
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);
  return paint(g, c);
}

function carGeo() {
  // berline compacte : caisse galbée, capot plongeant, pavillon vitré, boucliers, optiques, rétroviseurs
  const body = profile([[-2.1, 0.32], [2.08, 0.32], [2.16, 0.5], [2.12, 0.7], [1.95, 0.8], [1.0, 0.93], [-1.75, 0.98], [-2.05, 0.92], [-2.16, 0.68]], 1.78, BODY, 0.06);
  const glass = profile([[-1.78, 0.94], [0.98, 0.92], [0.3, 1.38], [-1.05, 1.42], [-1.62, 1.12]], 1.6, '#24313B', 0.04);
  const roof = profile([[0.22, 1.4], [0.32, 1.42], [-1.05, 1.47], [-1.2, 1.44]], 1.5, BODY, 0.03);
  return mergeGeometries([
    body, glass, roof,
    box(0.08, 0.46, 0.14, -0.81, 1.16, -0.38, BODY), box(0.08, 0.46, 0.14, 0.81, 1.16, -0.38, BODY),       // montants
    box(1.86, 0.2, 0.22, 0, 0.42, 2.06, '#2C2F33'), box(1.86, 0.22, 0.22, 0, 0.42, -2.08, '#2C2F33'),     // boucliers
    box(0.42, 0.1, 0.06, -0.62, 0.72, 2.1, '#F4F2E4'), box(0.42, 0.1, 0.06, 0.62, 0.72, 2.1, '#F4F2E4'), // phares
    box(0.5, 0.1, 0.06, 0, 0.6, 2.12, '#1E2226'),                                                         // calandre
    box(0.4, 0.12, 0.06, -0.64, 0.8, -2.12, '#B5261E'), box(0.4, 0.12, 0.06, 0.64, 0.8, -2.12, '#B5261E'), // feux
    box(0.4, 0.12, 0.06, 0, 0.55, -2.18, '#E8E8E0'),                                                     // plaque
    box(0.18, 0.1, 0.08, -0.95, 1.0, 0.75, BODY), box(0.18, 0.1, 0.08, 0.95, 1.0, 0.75, BODY),           // rétros
    box(1.8, 0.1, 3.0, 0, 0.27, 0, '#1E1E1E'),
    wheel(-0.8, 1.32), wheel(0.8, 1.32), wheel(-0.8, -1.3), wheel(0.8, -1.3),
  ])!;
}
function mowerGeo() {
  // tondeuse autoportée à cylindres : capot, siège, arceau, volant, cinq unités de coupe
  const units: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[-0.9, 1.55], [0, 1.75], [0.9, 1.55], [-0.55, 0.95], [0.55, 0.95]]) {
    units.push(cylX(0.17, 0.72, x, 0.2, z, '#3A3E42', 10), box(0.78, 0.08, 0.42, x, 0.42, z, BODY), box(0.06, 0.3, 0.42, x - 0.38, 0.22, z, '#2B2B2B'), box(0.06, 0.3, 0.42, x + 0.38, 0.22, z, '#2B2B2B'));
  }
  const hood = profile([[-1.05, 0.45], [0.25, 0.45], [0.25, 0.85], [-0.2, 1.0], [-0.95, 1.0], [-1.05, 0.8]], 1.0, BODY, 0.05);
  return mergeGeometries([
    hood, ...units,
    box(1.0, 0.18, 1.7, 0, 0.42, -0.2, '#2B2B2B'),
    box(0.55, 0.12, 0.5, 0, 1.05, 0.25, '#1E1E1E'), box(0.55, 0.45, 0.1, 0, 1.25, 0.02, '#1E1E1E'),       // siège
    paint(new THREE.TorusGeometry(0.17, 0.025, 4, 10).rotateX(-1.0).translate(0, 1.35, 0.72), '#1E1E1E'),
    paint(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 4).rotateX(0.5).translate(0, 1.1, 0.62), '#1E1E1E'),
    box(0.07, 1.3, 0.07, -0.5, 1.45, -0.15, '#2B2B2B'), box(0.07, 1.3, 0.07, 0.5, 1.45, -0.15, '#2B2B2B'), box(1.07, 0.07, 0.07, 0, 2.1, -0.15, '#2B2B2B'), // arceau
    box(0.8, 0.05, 0.08, 0, 0.62, 0.38, '#F2C14E'),
    wheel(-0.55, 0.45, 0.4, 0.32, '#2B2B2B'), wheel(0.55, 0.45, 0.4, 0.32, '#2B2B2B'), wheel(-0.48, -0.85, 0.26, 0.2), wheel(0.48, -0.85, 0.26, 0.2),
  ])!;
}
function cartGeo() {
  // voiturette : capot avant galbé, plancher, banquette, pare-brise, toit sur montants, porte-sacs et deux sacs
  const posts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.6, 0.6]) {
    posts.push(paint(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 5).rotateX(-0.22).translate(sx, 1.55, 0.62), '#2B2B2B'));
    posts.push(paint(new THREE.CylinderGeometry(0.025, 0.025, 1.18, 5).translate(sx, 1.5, -0.62), '#2B2B2B'));
  }
  const cowl = profile([[0.55, 0.3], [1.28, 0.3], [1.32, 0.55], [1.18, 0.78], [0.62, 0.86], [0.55, 0.8]], 1.24, BODY, 0.05);
  const rear = profile([[-1.3, 0.3], [-0.2, 0.3], [-0.2, 0.7], [-1.2, 0.72], [-1.32, 0.55]], 1.24, BODY, 0.05);
  return mergeGeometries([
    cowl, rear, ...posts,
    box(1.2, 0.08, 0.8, 0, 0.32, 0.2, '#2E3236'),                                                       // plancher
    box(1.15, 0.14, 0.62, 0, 0.78, -0.48, '#E9E4D6'), box(1.15, 0.46, 0.12, 0, 0.98, -0.8, '#E9E4D6'),   // banquette
    box(1.2, 0.62, 0.04, 0, 1.3, 0.72, '#B9CCD6', 0.22),                                                 // pare-brise
    box(1.36, 0.07, 2.0, 0, 2.12, -0.05, BODY), box(1.4, 0.04, 2.04, 0, 2.08, -0.05, '#2B2B2B'),         // toit
    paint(new THREE.TorusGeometry(0.16, 0.022, 4, 10).rotateX(-1.1).translate(-0.3, 1.05, 0.3), '#1E1E1E'),
    paint(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 4).rotateX(0.45).translate(-0.3, 0.85, 0.4), '#1E1E1E'),
    box(1.1, 0.06, 0.4, 0, 0.75, -1.3, '#2B2B2B'),                                                       // porte-sacs
    paint(new THREE.CylinderGeometry(0.15, 0.14, 0.9, 8).rotateX(0.25).translate(-0.27, 1.15, -1.25), '#173D4A'),
    paint(new THREE.CylinderGeometry(0.15, 0.14, 0.9, 8).rotateX(0.25).translate(0.27, 1.15, -1.25), '#7A2E2A'),
    paint(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 8).rotateX(0.25).translate(-0.27, 1.61, -1.13), '#1E1E1E'),
    paint(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 8).rotateX(0.25).translate(0.27, 1.61, -1.13), '#1E1E1E'),
    box(0.3, 0.08, 0.04, -0.4, 0.66, 1.3, '#F4F2E4'), box(0.3, 0.08, 0.04, 0.4, 0.66, 1.3, '#F4F2E4'),
    wheel(-0.58, 0.85, 0.23, 0.2), wheel(0.58, 0.85, 0.23, 0.2), wheel(-0.58, -0.85, 0.23, 0.2), wheel(0.58, -0.85, 0.23, 0.2),
  ])!;
}
function pickerGeo() {
  // tracteur compact protégé par une cage grillagée, ramasseur de balles attelé
  const cage: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 6; k++) cage.push(box(0.03, 1.15, 0.03, -0.62, 1.55, -0.6 + k * 0.24, '#2B2B2B'), box(0.03, 1.15, 0.03, 0.62, 1.55, -0.6 + k * 0.24, '#2B2B2B'));
  for (let k = 0; k < 5; k++) cage.push(box(0.03, 0.03, 1.25, -0.62 + k * 0.31, 2.12, 0, '#2B2B2B'));
  const hood = profile([[0.2, 0.55], [1.35, 0.55], [1.4, 0.85], [1.2, 1.12], [0.2, 1.15]], 0.9, BODY, 0.06);
  const gang: THREE.BufferGeometry[] = [];
  for (const x of [-1.0, 0, 1.0]) gang.push(cylX(0.22, 0.85, x, 0.22, -1.9, '#4A4E52', 10), box(0.9, 0.06, 0.5, x, 0.5, -1.9, '#E0B83A'));
  return mergeGeometries([
    hood, ...cage, ...gang,
    box(1.1, 0.3, 2.4, 0, 0.55, -0.1, '#2B2B2B'),
    box(1.3, 0.06, 1.4, 0, 2.15, 0, BODY),
    box(0.55, 0.12, 0.5, 0, 1.1, -0.35, '#1E1E1E'), box(0.55, 0.42, 0.1, 0, 1.3, -0.58, '#1E1E1E'),
    box(0.06, 0.06, 1.0, 0, 0.45, -1.35, '#2B2B2B'), box(2.9, 0.08, 0.08, 0, 0.5, -1.65, '#2B2B2B'),
    wheel(-0.62, -0.55, 0.42, 0.3, '#E0B83A'), wheel(0.62, -0.55, 0.42, 0.3, '#E0B83A'), wheel(-0.55, 0.95, 0.3, 0.22, '#E0B83A'), wheel(0.55, 0.95, 0.3, 0.22, '#E0B83A'),
  ])!;
}
/** matériau des véhicules : seules les pièces de carrosserie prennent la couleur de l'instance */
function vehicleMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTint;')
      .replace('#include <color_vertex>', `#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
vColor.xyz *= mix( vec3( 1.0 ), instanceColor.xyz, aTint );
#endif`);
  };
  m.customProgramCacheKey = () => 'veh1';
  return m;
}

export class DynamicView {
  group = new THREE.Group();
  private cars: THREE.InstancedMesh;
  private mowers: THREE.InstancedMesh;
  private pickers: THREE.InstancedMesh;
  private carts: THREE.InstancedMesh;
  private flags: THREE.Group = new THREE.Group();
  private flagCloth: THREE.Mesh[] = [];
  private tees: THREE.InstancedMesh;
  private balls: THREE.InstancedMesh;
  private trails: THREE.Line[] = [];
  private trailMat = new THREE.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.8 });
  private holesKey = '';
  /** balle suivie par la caméra (position courante) */
  followedBall: THREE.Vector3 | null = null;
  shownVehicles: { id: number; x: number; y: number; z: number }[] = [];

  constructor(shadows: boolean) {
    const mat = vehicleMaterial();
    this.cars = new THREE.InstancedMesh(carGeo(), mat, 140);
    this.mowers = new THREE.InstancedMesh(mowerGeo(), mat, 12);
    this.pickers = new THREE.InstancedMesh(pickerGeo(), mat, 4);
    this.carts = new THREE.InstancedMesh(cartGeo(), mat, 40);
    const ballGeo = new THREE.SphereGeometry(0.11, 8, 6);
    this.balls = new THREE.InstancedMesh(ballGeo, new THREE.MeshBasicMaterial({ color: '#FFFFFF' }), 400);
    this.tees = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshLambertMaterial({ color: '#FFFFFF' }), 160);
    for (const m of [this.cars, this.mowers, this.pickers, this.carts, this.balls, this.tees]) { m.count = 0; m.frustumCulled = false; m.castShadow = shadows && m !== this.balls; this.group.add(m); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.group.add(this.flags);
  }

  /** drapeaux et repères de départ (reconstruits si le parcours change) */
  private buildCourse(s: GameState) {
    this.flags.clear(); this.flagCloth = [];
    const pole = new THREE.CylinderGeometry(0.025, 0.025, 2.4, 5).translate(0, 1.2, 0);
    const poleMat = new THREE.MeshLambertMaterial({ color: '#F2F2EE' });
    const holes = courseHoles(s);
    holes.forEach((h) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(pole, poleMat));
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.45, 6, 1).translate(0.35, 2.15, 0), new THREE.MeshLambertMaterial({ color: h.number % 2 ? '#E25B4F' : '#F2C14E', side: THREE.DoubleSide }));
      cloth.userData.base = (cloth.geometry.attributes.position.array as Float32Array).slice();
      g.add(cloth); this.flagCloth.push(cloth);
      g.userData.hole = h.id;
      this.flags.add(g);
    });
    // aires de départ en relief, repères, mobilier côté allée, bornes de trou, plaques de distance, passerelles
    const furn: THREE.BufferGeometry[] = [];
    const W = s.world;
    const gy = (x: number, z: number) => heightAt(W, x, z);
    const quad = (p: number[][], col: string) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]], 3));
      g.computeVertexNormals();
      return paint(g, col);
    };
    const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0) => furn.push(g.rotateY(yaw).translate(x, y, z));
    holes.forEach((h, hi) => {
      const boxes = teeBoxes(h);
      // aires de départ : dalle tondue rayée aux bords nets, talus enherbé
      for (const b of boxes) {
        const d = b.dir, px = [-d[1], d[0]];
        const P = (u: number, v: number, y?: number) => { const x = b.c[0] + d[0] * u + px[0] * v, z = b.c[1] + d[1] * u + px[1] * v; return [x, y ?? gy(x, z), z]; };
        let top = -Infinity;
        for (const [u, v] of [[-b.hl, -b.hw], [b.hl, -b.hw], [b.hl, b.hw], [-b.hl, b.hw], [0, 0]]) top = Math.max(top, P(u, v)[1]);
        top += 0.06;
        const nb = Math.max(3, Math.round((2 * b.hl) / 1.6));
        for (let k = 0; k < nb; k++) {
          const u0 = -b.hl + (k * 2 * b.hl) / nb, u1 = -b.hl + ((k + 1) * 2 * b.hl) / nb;
          furn.push(quad([P(u0, -b.hw, top), P(u1, -b.hw, top), P(u1, b.hw, top), P(u0, b.hw, top)], k % 2 ? '#80CA5C' : '#79C557'));
        }
        const m = 1.1, seg = 4;
        const edge = (ua: number, va: number, ub: number, vb: number) => {
          for (let k = 0; k < seg; k++) {
            const t0 = k / seg, t1 = (k + 1) / seg;
            const a0 = [ua + (ub - ua) * t0, va + (vb - va) * t0], a1 = [ua + (ub - ua) * t1, va + (vb - va) * t1];
            const o = (p: number[]) => [p[0] + Math.sign(p[0]) * m * (Math.abs(p[0]) >= b.hl - 1e-3 ? 1 : 0), p[1] + Math.sign(p[1]) * m * (Math.abs(p[1]) >= b.hw - 1e-3 ? 1 : 0)];
            const b0 = o(a0), b1 = o(a1);
            const g0 = P(b0[0], b0[1]), g1 = P(b1[0], b1[1]); g0[1] -= 0.04; g1[1] -= 0.04;
            furn.push(quad([P(a0[0], a0[1], top), P(a1[0], a1[1], top), g1, g0], '#5E9E43'));
          }
        };
        edge(-b.hl, -b.hw, b.hl, -b.hw); edge(b.hl, -b.hw, b.hl, b.hw); edge(b.hl, b.hw, -b.hl, b.hw); edge(-b.hl, b.hw, -b.hl, -b.hw);
        // repères (paire de blocs colorés)
        for (const sd of [-1, 1]) { const [x, , z] = P(b.hl * 0.2, sd * b.hw * 0.42); put(paint(new THREE.BoxGeometry(0.26, 0.2, 0.26).translate(0, 0.1, 0), TEE_COLORS[b.color]), x, top, z, Math.atan2(d[0], d[1]) + Math.PI / 4); }
      }
      // mobilier côté allée (calculé avec le même côté que les chemins)
      const prev = hi > 0 ? greenSide(holes[hi - 1]) : undefined;
      const f = teeFurniture(h, prev);
      const back = boxes[0], d = back.dir;
      const faceTee = Math.atan2(d[1] * f.side, -d[0] * f.side); // +z du banc vers le départ
      const bench = [paint(new THREE.BoxGeometry(1.7, 0.07, 0.45).translate(0, 0.45, 0), '#8A5A3B'), paint(new THREE.BoxGeometry(1.7, 0.4, 0.06).translate(0, 0.78, -0.22), '#8A5A3B'),
        paint(new THREE.BoxGeometry(0.07, 0.45, 0.45).translate(-0.75, 0.22, 0), '#2F3436'), paint(new THREE.BoxGeometry(0.07, 0.45, 0.45).translate(0.75, 0.22, 0), '#2F3436')];
      for (const g of bench) put(g, f.bench[0], gy(f.bench[0], f.bench[1]), f.bench[1], faceTee);
      // lave-balles et poubelle
      put(paint(new THREE.CylinderGeometry(0.045, 0.045, 0.95, 6).translate(0, 0.47, 0), '#2B2B2B'), f.washer[0], gy(f.washer[0], f.washer[1]), f.washer[1]);
      put(paint(new THREE.BoxGeometry(0.28, 0.34, 0.22).translate(0, 1.08, 0), '#123D2D'), f.washer[0], gy(f.washer[0], f.washer[1]), f.washer[1], faceTee);
      put(paint(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 6).rotateZ(Math.PI / 2).translate(0.2, 1.12, 0), '#C9A65C'), f.washer[0], gy(f.washer[0], f.washer[1]), f.washer[1], faceTee);
      put(paint(new THREE.CylinderGeometry(0.24, 0.22, 0.75, 10).translate(0, 0.37, 0), '#1F4A38'), f.bin[0], gy(f.bin[0], f.bin[1]), f.bin[1]);
      put(paint(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 10).translate(0, 0.77, 0), '#2B2B2B'), f.bin[0], gy(f.bin[0], f.bin[1]), f.bin[1]);
      // borne du trou : bloc de pierre bas avec plaque (numéro, par, distance)
      const sy = gy(f.sign[0], f.sign[1]), signYaw = Math.atan2(-d[0], -d[1]); // plaque tournée vers l'arrivée (derrière le départ)
      put(paint(new THREE.BoxGeometry(1.1, 0.8, 0.32).translate(0, 0.4, 0), '#B8AE9A'), f.sign[0], sy, f.sign[1], signYaw);
      put(paint(new THREE.BoxGeometry(1.2, 0.08, 0.4).translate(0, 0.84, 0), '#9C9280'), f.sign[0], sy, f.sign[1], signYaw);
      const c = document.createElement('canvas'); c.width = 128; c.height = 80;
      const x2 = c.getContext('2d')!;
      x2.fillStyle = '#123D2D'; x2.fillRect(0, 0, 128, 80);
      x2.strokeStyle = '#D4AF65'; x2.lineWidth = 4; x2.strokeRect(3, 3, 122, 74);
      x2.fillStyle = '#F5F7F2'; x2.textAlign = 'center'; x2.textBaseline = 'middle';
      x2.font = 'bold 40px Outfit, sans-serif'; x2.fillText(String(h.number), 40, 40);
      x2.font = 'bold 17px Outfit, sans-serif'; x2.fillStyle = '#D4AF65'; x2.fillText(`PAR ${h.par}`, 92, 27);
      x2.fillStyle = '#F5F7F2'; x2.fillText(`${Math.round(holeLength(h))} m`, 92, 53);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.58), new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) }));
      plate.position.set(f.sign[0] - Math.sin(signYaw) * -0.17, sy + 0.42, f.sign[1] - Math.cos(signYaw) * -0.17);
      plate.rotation.y = signYaw;
      plate.userData.sign = true;
      this.flags.add(plate);
      // plaques de distance au centre du fairway (rouge 100 m, blanc 150 m, bleu 200 m du centre du green)
      const pl = route(h), len = polyLen(pl);
      if (h.par >= 4) [[200, '#3E6FC6'], [150, '#F5F7F2'], [100, '#E25B4F']].forEach(([mm, col]) => {
        const at = len - (mm as number); if (at < 60) return;
        const p = pointAlong(pl, at);
        put(paint(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 14).translate(0, 0.02, 0), col as string), p[0], gy(p[0], p[1]), p[1]);
      });
    });
    // passerelles en bois sur les allées qui franchissent l'eau
    for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
      if (W.surf[j * SN + i] !== Surf.Path) continue;
      const wl = W.water[(j >> 1) * N + (i >> 1)];
      if (wl === NO_WATER) continue;
      const x = (i + 0.5) * SCELL, z = (j + 0.5) * SCELL, y = wl + 0.75;
      furn.push(paint(new THREE.BoxGeometry(SCELL + 0.02, 0.14, SCELL + 0.02).translate(x, y, z), '#9A7350'));
      const isP = (a: number, b2: number) => a >= 0 && b2 >= 0 && a < SN && b2 < SN && W.surf[b2 * SN + a] === Surf.Path;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (isP(i + di, j + dj)) continue;
        const ex = x + di * SCELL * 0.46, ez = z + dj * SCELL * 0.46;
        furn.push(paint(new THREE.BoxGeometry(di ? 0.09 : SCELL, 0.08, dj ? 0.09 : SCELL).translate(ex, y + 0.95, ez), '#7B5A3E'));
        furn.push(paint(new THREE.BoxGeometry(0.1, 0.95, 0.1).translate(ex, y + 0.47, ez), '#7B5A3E'));
      }
      if ((i + j) % 3 === 0) furn.push(paint(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 6).translate(x, wl - 0.5, z), '#6B5038'));
    }
    if (furn.length) { const fm = new THREE.Mesh(mergeGeometries(furn)!, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); fm.castShadow = true; fm.receiveShadow = true; this.flags.add(fm); }
  }

  update(s: GameState, realTime: number, followFlight: number | null, camDist = 200) {
    const key = s.holes.map((h) => `${h.id}:${h.tee.join()}:${h.green.join()}:${h.side}`).join('|') + ':' + s.world.rev.height + ':' + s.world.rev.water;
    if (key !== this.holesKey) { this.buildCourse(s); this.holesKey = key; }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    const wind = currentConditions(s).wind;
    // drapeaux : position du jour, tissu ondulant dans le sens du vent
    const holes = courseHoles(s);
    let fi = 0;
    for (const g of this.flags.children) {
      if (g.userData.hole === undefined) continue;
      const h = holes.find((x) => x.id === g.userData.hole);
      if (!h) continue;
      g.position.set(h.pin[0], heightAt(s.world, h.pin[0], h.pin[1]), h.pin[1]);
      g.rotation.y = -wind.dir;
      const cloth = this.flagCloth[fi++];
      const base = cloth.userData.base as Float32Array, pos = cloth.geometry.attributes.position as THREE.BufferAttribute;
      const amp = Math.min(0.18, 0.03 + wind.speed * 0.012);
      for (let i = 0; i < pos.count; i++) { const x = base[i * 3]; pos.setZ(i, Math.sin(realTime * (3 + wind.speed * 0.4) + x * 6) * amp * x * 1.6); }
      pos.needsUpdate = true;
    }
    // véhicules
    let nc = 0, nm = 0, np = 0, nk = 0;
    this.shownVehicles = [];
    for (const veh of s.vehicles) {
      const y = heightAt(s.world, veh.x, veh.z);
      q.setFromAxisAngle(up, veh.yaw);
      m.compose(v.set(veh.x, y, veh.z), q, one);
      this.shownVehicles.push({ id: veh.id, x: veh.x, y: y + 1, z: veh.z });
      if (veh.kind === 'car' && nc < 140) { this.cars.setMatrixAt(nc, m); this.cars.setColorAt(nc, c.set(veh.color)); nc++; }
      else if ((veh.kind === 'mower' || veh.kind === 'greensmower') && nm < 12) { this.mowers.setMatrixAt(nm, m); this.mowers.setColorAt(nm, c.set(veh.color)); nm++; }
      else if (veh.kind === 'cart' && nk < 40) { this.carts.setMatrixAt(nk, m); this.carts.setColorAt(nk, c.set(veh.color)); nk++; }
      else if (veh.kind === 'picker' && np < 4) { this.pickers.setMatrixAt(np, m); this.pickers.setColorAt(np, c.set(veh.color)); np++; }
    }
    this.cars.count = nc; this.mowers.count = nm; this.pickers.count = np; this.carts.count = nk;
    for (const mm of [this.cars, this.mowers, this.pickers, this.carts]) { mm.instanceMatrix.needsUpdate = true; if (mm.instanceColor) mm.instanceColor.needsUpdate = true; }
    this.tees.count = 0;
    // balles
    let nb = 0;
    const t = now(s);
    const bs = Math.max(1, Math.min(3, camDist / 40)); // grossies avec le dézoom pour rester visibles
    this.followedBall = null;
    let trail = 0;
    for (const f of s.flights) {
      f.balls.forEach((b, i) => {
        if (b.holed || nb >= 400) return;
        const inFlight = f.shot && f.shot.member === i && f.shot.phase === 'flight' && f.shot.shot;
        if (inFlight) return;
        m.compose(v.set(b.x, heightAt(s.world, b.x, b.z) + 0.11 * bs, b.z), q.identity(), new THREE.Vector3(bs, bs, bs));
        this.balls.setMatrixAt(nb++, m);
      });
      if (f.shot && f.shot.phase === 'flight' && f.shot.shot) {
        const p = samplePath(f.shot.shot.path, t - f.shot.start);
        m.compose(v.set(p.x, p.y + 0.11 * bs, p.z), q.identity(), new THREE.Vector3(bs, bs, bs));
        this.balls.setMatrixAt(nb++, m);
        if (followFlight === f.id) this.followedBall = new THREE.Vector3(p.x, p.y, p.z);
        // traînée du coup
        if (f.shot.shot.kind !== 'putt') this.setTrail(trail++, f.shot.shot.path, t - f.shot.start, followFlight === f.id);
      }
    }
    // balles du practice
    const pr = findB(s, 'practice');
    if (pr) {
      const dir = AXES[pr.rot];
      for (const a of s.agents) {
        if (a.state !== 'practice' || (a.anim !== 'iron' && a.anim !== 'drive') || nb >= 400) continue;
        const dt = t - a.animT - 1.1;
        if (dt < 0 || dt > 5) continue;
        const L = a.anim === 'drive' ? 190 + (a.id % 30) : 120 + (a.id % 40);
        const u = dt / 5, lat = ((a.id * 13) % 21) - 10;
        const x = a.x + dir[0] * L * u + -dir[1] * lat * u, z = a.z + dir[1] * L * u + dir[0] * lat * u;
        const y = heightAt(s.world, a.x, a.z) + 1 + 4 * (L / 6) * u * (1 - u);
        m.compose(v.set(x, y, z), q.identity(), new THREE.Vector3(bs, bs, bs));
        this.balls.setMatrixAt(nb++, m);
      }
    }
    this.balls.count = nb; this.balls.instanceMatrix.needsUpdate = true;
    for (let k = trail; k < this.trails.length; k++) this.trails[k].visible = false;
  }

  private setTrail(k: number, path: TP[], t: number, strong: boolean) {
    let line = this.trails[k];
    if (!line) { line = new THREE.Line(new THREE.BufferGeometry(), this.trailMat); line.frustumCulled = false; this.trails.push(line); this.group.add(line); }
    const pts: number[] = [];
    for (const p of path) { if (p.t > t) break; pts.push(p.x, p.y + 0.2, p.z); }
    const cur = samplePath(path, t); pts.push(cur.x, cur.y + 0.2, cur.z);
    line.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    line.geometry.computeBoundingSphere();
    line.visible = true;
    (line.material as THREE.LineBasicMaterial).opacity = strong ? 0.95 : 0.6;
  }
}

export function samplePath(path: TP[], t: number) {
  if (t <= path[0].t) return path[0];
  for (let i = 1; i < path.length; i++) if (path[i].t >= t) {
    const a = path[i - 1], b = path[i], u = (t - a.t) / Math.max(1e-6, b.t - a.t);
    return { t, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
  }
  return path[path.length - 1];
}
