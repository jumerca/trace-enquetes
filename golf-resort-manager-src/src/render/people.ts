// Personnages 3D articulés et instanciés (jambes, bassin, torse, bras, tête, casquette ou cheveux, sac, club) :
// marche, attente, adresse, swing complet (drive, fers), approche, sortie de bunker, putting, assis, travail,
// applaudissements. Une instance par partie du corps : quelques appels de dessin pour toute la foule.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Agent, Anim, GameState } from '../sim/state';
import { heightAt } from '../sim/world';
import { golferById } from '../sim/state';
import { ROLES } from '../data/staff';

const MAX = 420;
type Part = 'legL' | 'legR' | 'torso' | 'head' | 'cap' | 'hair' | 'armL' | 'armR' | 'bag' | 'club';
const PARTS: Part[] = ['legL', 'legR', 'torso', 'head', 'cap', 'hair', 'armL', 'armR', 'bag', 'club'];

function vc(g: THREE.BufferGeometry, top: [number, number, number], bottom: [number, number, number], split: number) {
  const p = g.attributes.position, n = p.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const t = p.getY(i) < split ? bottom : top; c[i * 3] = t[0]; c[i * 3 + 1] = t[1]; c[i * 3 + 2] = t[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

function geos(): Record<Part, THREE.BufferGeometry> {
  const leg = vc(new THREE.CylinderGeometry(0.07, 0.055, 0.88, 7).translate(0, -0.44, 0).toNonIndexed(), [1, 1, 1], [0.18, 0.18, 0.2], -0.82);
  const shoe = vc(new THREE.BoxGeometry(0.11, 0.07, 0.24).translate(0, -0.88, 0.05).toNonIndexed(), [0.95, 0.95, 0.95], [0.95, 0.95, 0.95], -9);
  const legG = mergeGeometries([leg, shoe])!;
  const torso = vc(mergeGeometries([
    new THREE.CylinderGeometry(0.19, 0.16, 0.56, 9).scale(1, 1, 0.62).translate(0, 0.3, 0).toNonIndexed(),
    new THREE.SphereGeometry(0.19, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 0.62).translate(0, 0.58, 0).toNonIndexed(),
  ])!, [1, 1, 1], [1, 1, 1], -1);
  const head = vc(mergeGeometries([new THREE.SphereGeometry(0.105, 10, 8).scale(0.92, 1.05, 1).translate(0, 0.16, 0).toNonIndexed(), new THREE.CylinderGeometry(0.045, 0.05, 0.08, 6).translate(0, 0.04, 0).toNonIndexed()])!, [1, 1, 1], [1, 1, 1], -1);
  const cap = vc(mergeGeometries([new THREE.SphereGeometry(0.112, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.19, 0).toNonIndexed(), new THREE.BoxGeometry(0.16, 0.015, 0.1).translate(0, 0.19, 0.12).toNonIndexed()])!, [1, 1, 1], [1, 1, 1], -1);
  const hair = vc(new THREE.SphereGeometry(0.114, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62).translate(0, 0.17, -0.012).toNonIndexed(), [1, 1, 1], [1, 1, 1], -1);
  const arm = vc(mergeGeometries([new THREE.CylinderGeometry(0.05, 0.04, 0.6, 6).translate(0, -0.3, 0).toNonIndexed(), new THREE.SphereGeometry(0.045, 6, 4).translate(0, -0.62, 0).toNonIndexed()])!, [1, 1, 1], [1, 1, 1], -1);
  const bag = vc(mergeGeometries([
    new THREE.CylinderGeometry(0.12, 0.11, 0.82, 8).translate(0, 0.41, 0).toNonIndexed(),
    ...[[-0.04, 0.03], [0.04, 0.02], [0, -0.05], [0.05, -0.03]].map(([x, z]) => new THREE.CylinderGeometry(0.012, 0.012, 0.3, 4).translate(x, 0.95, z).toNonIndexed()),
  ])!, [1, 1, 1], [1, 1, 1], -1);
  const club = vc(mergeGeometries([new THREE.CylinderGeometry(0.008, 0.012, 1.0, 4).translate(0, -0.5, 0).toNonIndexed(), new THREE.BoxGeometry(0.035, 0.05, 0.11).translate(0, -1.0, 0.035).toNonIndexed()])!, [0.75, 0.75, 0.78], [0.35, 0.35, 0.38], -0.96);
  return { legL: legG, legR: legG, torso, head, cap, hair, armL: arm, armR: arm, bag, club };
}

interface Pose {
  hip: number; legL: number; legR: number; twist: number; bend: number; armLX: number; armRX: number; armZ: number; armIn: number; headX: number; club: boolean; bag: boolean; sitting: boolean;
  /** rotation du bassin, transfert latéral, armé des poignets, rotation de tête, talon arrière levé */
  pelvis: number; shift: number; cock: number; headY: number; heel: number;
}

// Images clés d'un swing complet (u = fraction de la durée ; impact à u = 0,8, synchronisé avec le départ de la balle)
//        u      bras    épaules bassin  transfert armé   flexion
const KEYS: [number, number, number, number, number, number, number][] = [
  [0.00, 0.00, 0.00, 0.00, 0.00, 0.15, 0.42],
  [0.30, -1.20, 0.62, 0.22, -0.04, 0.75, 0.42],
  [0.60, -2.45, 1.25, 0.45, -0.06, 1.45, 0.40],
  [0.67, -2.35, 1.12, 0.22, 0.05, 1.55, 0.40],
  [0.80, 0.05, 0.10, -0.50, 0.11, 0.10, 0.40],
  [0.88, 1.55, -0.85, -0.95, 0.15, -0.45, 0.30],
  [1.00, 2.55, -1.45, -1.20, 0.16, -1.10, 0.10],
];
const SWING: Partial<Record<Anim, { amp: number; dur: number; body: number }>> = {
  drive: { amp: 1, dur: 1.875, body: 1 }, iron: { amp: 0.9, dur: 1.875, body: 0.9 }, bunker: { amp: 0.7, dur: 1.875, body: 0.6 }, chip: { amp: 0.36, dur: 1.875, body: 0.25 }, putt: { amp: 0.14, dur: 1.25, body: 0 },
};

function interp(u: number) {
  if (u <= 0) return KEYS[0];
  for (let i = 1; i < KEYS.length; i++) if (u <= KEYS[i][0]) {
    const A = KEYS[i - 1], B = KEYS[i];
    const t = (u - A[0]) / (B[0] - A[0]), e = 0.5 - 0.5 * Math.cos(t * Math.PI);
    return A.map((v, k) => v + (B[k] - v) * e) as typeof A;
  }
  return KEYS[KEYS.length - 1];
}

export function poseFor(a: Agent, time: number, walkPhase: number): Pose {
  const p: Pose = { hip: 0, legL: 0, legR: 0, twist: 0, bend: 0, armLX: 0, armRX: 0, armZ: 0, armIn: 0, headX: 0, club: false, bag: a.kind === 'golfer', sitting: false, pelvis: 0, shift: 0, cock: 0, headY: 0, heel: 0 };
  const t = time - a.animT;
  switch (a.anim) {
    case 'walk': {
      const s = Math.sin(walkPhase);
      p.legL = s * 0.5; p.legR = -s * 0.5; p.armLX = -s * 0.42; p.armRX = s * 0.42; p.hip = Math.abs(Math.cos(walkPhase)) * 0.03;
      p.twist = s * 0.08; p.pelvis = -s * 0.1; p.bend = 0.04;
      break;
    }
    case 'address': {
      // petits mouvements de préparation : waggle et regard vers la cible
      const w = Math.sin(t * 2.2) * 0.12 * Math.max(0, Math.sin(t * 0.5));
      p.bend = 0.42; p.armIn = 0.28; p.club = true; p.bag = false; p.headX = 0.3; p.legL = p.legR = 0.1;
      p.armZ = w; p.cock = 0.15 + w; p.headY = Math.max(0, Math.sin(t * 0.45 + 1)) > 0.85 ? 0.9 : 0; p.headX = p.headY ? 0.1 : 0.3;
      break;
    }
    case 'drive': case 'iron': case 'chip': case 'bunker': case 'putt': {
      const sw = SWING[a.anim]!;
      p.club = true; p.bag = false; p.armIn = 0.28; p.legL = p.legR = 0.1;
      if (a.anim === 'putt') {
        // pendule des épaules, corps immobile
        const u = Math.min(1, t / sw.dur);
        p.armZ = u < 0.45 ? -0.32 * Math.sin((u / 0.45) * Math.PI / 2) : u < 0.8 ? -0.32 * Math.cos(((u - 0.45) / 0.35) * Math.PI / 2) : 0.25 * Math.sin((Math.min(1, (u - 0.8) / 0.2) * Math.PI) / 2);
        p.bend = 0.58; p.headX = 0.42; p.cock = 0;
        break;
      }
      const u = t / sw.dur;
      const k = interp(Math.min(1, u));
      const hold = u > 1 ? Math.min(1, (u - 1) / 1.4) : 0; // finish tenu puis relâché
      p.armZ = k[1] * sw.amp * (1 - hold * 0.55);
      p.twist = k[2] * sw.body * (1 - hold * 0.3);
      p.pelvis = k[3] * sw.body;
      p.shift = k[4] * sw.body;
      p.cock = k[5] * Math.min(1, sw.amp * 1.2);
      p.bend = k[6] + (1 - sw.body) * 0.15;
      // la tête reste sur la balle jusqu'après l'impact
      p.headY = u < 0.84 ? -p.twist * 0.75 : -p.twist * 0.2;
      p.headX = u < 0.84 ? 0.32 : 0.05;
      p.heel = u > 0.8 ? Math.min(1, (u - 0.8) / 0.2) * sw.body : 0;
      p.legR = 0.1 + p.heel * 0.12;
      break;
    }
    case 'sit': p.sitting = true; p.hip = -0.44; p.legL = p.legR = -1.45; p.armLX = p.armRX = -0.6; p.bag = false; break;
    case 'work': { const s = Math.sin(time * 2.4 + a.id); p.bend = 0.18 + s * 0.08; p.armLX = -0.5 + s * 0.3; p.armRX = -0.4 - s * 0.3; p.bag = false; break; }
    case 'ride': p.sitting = true; p.hip = -0.2; p.legL = p.legR = -1.3; p.armLX = p.armRX = -0.9; p.bag = false; break;
    case 'clap': { const s = Math.sin(time * 14); p.armLX = -1.2; p.armRX = -1.2; p.armIn = 0.45 + s * 0.15; p.bag = false; break; }
    default: { const s = Math.sin(time * 0.7 + a.id) * 0.04; p.armLX = s; p.armRX = -s; p.headX = s; p.twist = Math.sin(time * 0.31 + a.id) * 0.06; }
  }
  if (a.kind !== 'golfer') p.bag = false;
  return p;
}

export class PeopleView {
  group = new THREE.Group();
  meshes: Record<Part, THREE.InstancedMesh>;
  private tmp = { m: new THREE.Matrix4(), b: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), v: new THREE.Vector3(), s: new THREE.Vector3(1, 1, 1), c: new THREE.Color() };
  private phase = new Map<number, { ph: number; x: number; z: number }>();
  /** positions affichées (pour la sélection) */
  shown: { id: number; x: number; y: number; z: number }[] = [];
  scale = 1.15;

  constructor(shadows: boolean) {
    const g = geos();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.meshes = {} as Record<Part, THREE.InstancedMesh>;
    for (const k of PARTS) {
      const m = new THREE.InstancedMesh(g[k], mat, MAX);
      m.count = 0; m.castShadow = shadows; m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.meshes[k] = m;
      this.group.add(m);
    }
  }

  update(s: GameState, time: number, ridersHidden = true) {
    const T = this.tmp;
    let n = 0;
    this.shown = [];
    const cols: Record<Part, string> = {} as Record<Part, string>;
    for (const a of s.agents) {
      if (a.anim === 'hidden' || n >= MAX) continue;
      if (ridersHidden && a.vehicle !== undefined && a.kind === 'golfer' && a.anim !== 'ride') continue;
      // apparence
      let skin = '#E8BE98', hair = '#4A3121', shirt = '#F5F7F2', trousers = '#1F2A38', cap = 'none', height = 1.76, bagC = '#173D4A';
      if (a.kind === 'staff') {
        const st = s.staff.find((x) => x.id === a.ref);
        if (st) {
          skin = st.look.skin; hair = st.look.hair;
          const r = st.role;
          const uni = ROLES[r].place === 'barn' ? ['#2E5E3A', '#6E6248', '#2E5E3A'] : r === 'rangehand' || r === 'instructor' ? ['#16A36D', '#1F2A38', '#F5F7F2'] : r === 'security' ? ['#1D1D1D', '#1D1D1D', 'none'] : r === 'cook' ? ['#F5F7F2', '#3A3A3A', 'none'] : ['#F5F7F2', '#123D2D', 'none'];
          shirt = uni[0]; trousers = uni[1]; cap = uni[2]; height = st.gender === 'f' ? 1.66 : 1.78;
        }
      } else {
        const g = golferById(s, a.ref);
        if (g) { skin = g.look.skin; hair = g.look.hair; shirt = g.look.shirt; trousers = g.look.trousers; cap = g.look.cap; height = g.look.height; bagC = ['#173D4A', '#E25B4F', '#123D2D', '#1D1D1D', '#F5F7F2', '#D4AF65'][g.id % 6]; }
      }
      cols.legL = trousers; cols.legR = trousers; cols.torso = shirt; cols.head = skin; cols.cap = cap === 'none' ? hair : cap; cols.hair = hair; cols.armL = skin; cols.armR = skin; cols.bag = bagC; cols.club = '#FFFFFF';
      // phase de marche selon la distance réellement parcourue
      let ph = this.phase.get(a.id);
      if (!ph) { ph = { ph: 0, x: a.x, z: a.z }; this.phase.set(a.id, ph); }
      const moved = Math.hypot(a.x - ph.x, a.z - ph.z);
      ph.ph += moved * 3.1; ph.x = a.x; ph.z = a.z;
      const pose = poseFor(a, time, ph.ph);
      const k = (height / 1.76) * this.scale;
      const y = heightAt(s.world, a.x, a.z) + (a.anim === 'ride' ? (a.kind === 'golfer' ? 0.42 : 0.62) : 0);
      this.shown.push({ id: a.id, x: a.x, y: y + 1, z: a.z });
      T.b.compose(T.v.set(a.x, y + (pose.sitting ? 0.06 : 0), a.z), T.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw), T.s.set(k, k, k));
      const hipY = 0.92 + pose.hip;
      const set = (part: Part, local: THREE.Matrix4, visible = true) => {
        const mesh = this.meshes[part];
        if (!visible) T.m.makeScale(0, 0, 0); else T.m.multiplyMatrices(T.b, local);
        mesh.setMatrixAt(n, T.m);
        mesh.setColorAt(n, T.c.set(cols[part]));
      };
      const L = new THREE.Matrix4();
      // jambes
      // transfert du poids : le bassin glisse vers la cible (+x local), les pieds restent au sol
      const sx = pose.shift, legTilt = Math.atan2(sx, 0.9);
      const pc = Math.cos(pose.pelvis * 0.5), ps = Math.sin(pose.pelvis * 0.5);
      set('legL', L.compose(T.v.set(sx + 0.1 * pc, hipY, -0.1 * ps), T.q.setFromEuler(T.e.set(-pose.legL, pose.pelvis * 0.25, 0.03 + legTilt)), T.s.set(1, 1, 1)));
      set('legR', L.compose(T.v.set(sx - 0.1 * pc, hipY, 0.1 * ps), T.q.setFromEuler(T.e.set(-pose.legR, pose.pelvis * 0.25, -0.03 + legTilt + pose.heel * 0.12)), T.s.set(1, 1, 1)));
      // torse : torsion puis flexion
      const torso = new THREE.Matrix4().compose(T.v.set(pose.shift, hipY, 0), T.q.setFromEuler(T.e.set(pose.bend, pose.twist + pose.pelvis * 0.35, -pose.shift * 0.6, 'XYZ')), T.s.set(1, 1, 1));
      set('torso', torso);
      const head = new THREE.Matrix4().multiplyMatrices(torso, new THREE.Matrix4().compose(T.v.set(0, 0.6, 0.01), T.q.setFromEuler(T.e.set(pose.headX, pose.headY, 0, 'YXZ')), T.s.set(1, 1, 1)));
      set('head', head);
      set('cap', head, cap !== 'none');
      set('hair', head, cap === 'none');
      // bras : balancier en marche ; pour les coups, les mains décrivent un plan de swing incliné contenant la ligne de jeu
      const shoulder = (side: number) => new THREE.Vector3(0.2 * side, 0.52, 0).applyMatrix4(torso);
      const DOWN = new THREE.Vector3(0, -1, 0);
      const armTo = (from: THREE.Vector3, to: THREE.Vector3) => {
        const d = to.clone().sub(from), len = d.length();
        return new THREE.Matrix4().compose(from, new THREE.Quaternion().setFromUnitVectors(DOWN, d.normalize()), new THREE.Vector3(1, len / 0.62, 1));
      };
      if (pose.club) {
        const putt = a.anim === 'putt';
        const d0 = new THREE.Vector3(0, -1, putt ? 0.3 : 0.6).normalize();          // bras à l'adresse : vers la balle
        const nrm = new THREE.Vector3(1, 0, 0).cross(d0).normalize();                   // normale du plan de swing
        const dirAt = (th: number) => d0.clone().multiplyScalar(Math.cos(th)).add(nrm.clone().cross(d0).multiplyScalar(Math.sin(th)));
        const th = -pose.armZ;                                                           // + = backswing (vers l'arrière)
        const mid = new THREE.Vector3(pose.shift * 0.5, hipY + 0.5 - pose.bend * 0.18, 0.05 + pose.bend * 0.3);
        const hands = mid.clone().add(dirAt(th).multiplyScalar(0.6));
        set('armL', armTo(shoulder(1), hands)); set('armR', armTo(shoulder(-1), hands));
        const cd = dirAt(th + pose.cock * 1.5);
        set('club', new THREE.Matrix4().compose(hands, new THREE.Quaternion().setFromUnitVectors(DOWN, cd), new THREE.Vector3(1, putt ? 0.8 : 0.92, 1)), true);
      } else {
        const swingArm = (side: 1 | -1) => {
          const sh = new THREE.Matrix4().compose(T.v.set(0.2 * side, 0.52, 0), new THREE.Quaternion(), T.s.set(1, 1, 1));
          const r = new THREE.Matrix4().makeRotationX(-(side > 0 ? pose.armLX : pose.armRX)).multiply(new THREE.Matrix4().makeRotationZ(0.08 * side + pose.armIn * -side));
          return new THREE.Matrix4().multiplyMatrices(torso, sh).multiply(r);
        };
        set('armL', swingArm(1)); set('armR', swingArm(-1));
        set('club', torso, false);
      }
      // sac porté à l'épaule
      set('bag', new THREE.Matrix4().compose(T.v.set(0.05, 0.68, -0.2), T.q.setFromEuler(T.e.set(-0.35, 0, 0.25)), T.s.set(1, 1, 1)), pose.bag);
      n++;
    }
    for (const k of PARTS) { const m = this.meshes[k]; m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    if (this.phase.size > 800) this.phase.clear();
  }
}
