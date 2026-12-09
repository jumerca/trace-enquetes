// Personnages 3D au style « chibi » des jeux de gestion dessinés : tête énorme (près de la moitié de la hauteur)
// avec coiffure volumineuse, grands yeux ovales à reflet, sourcils et grand sourire ; petit corps lisse d'un seul
// tenant ; bras et jambes courts et fins, d'épaisseur constante, dont les articulations ne se voient pas (chaque
// segment se termine par une demi-sphère centrée sur l'articulation) ; petites chaussures arrondies.
// Membres pilotés par cinématique inverse (coudes et genoux qui plient, pieds posés au sol), swing dans un plan
// incliné, sac posé pendant le jeu. Une instance par pièce : quelques dizaines d'appels de dessin pour toute la foule.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Agent, Anim, GameState } from '../sim/state';
import { heightAt } from '../sim/world';
import { golferById } from '../sim/state';
import { ROLES } from '../data/staff';

const MAX = 420;
const PARTS = ['pelvis', 'torso', 'head', 'eyes', 'hair', 'hairF', 'hairC', 'cap', 'skirt', 'upperL', 'upperR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'shoeL', 'shoeR', 'bag', 'club'] as const;
type Part = (typeof PARTS)[number];

function paint(g: THREE.BufferGeometry, c = '#FFFFFF') {
  const geo = g.index ? g.toNonIndexed() : g;
  const col = new THREE.Color(c), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}
/** segment de membre d'épaisseur constante : les demi-sphères des bouts sont centrées sur les articulations,
 *  si bien que deux segments voisins de même rayon se raccordent sans pincement (pas d'effet « boudin ») */
const limb = (r: number, L: number) => paint(new THREE.CapsuleGeometry(r, L, 3, 8).translate(0, -L / 2, 0));
function lathe(profile: [number, number][], seg = 16) { return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg); }

// proportions chibi : environ 2,3 têtes de haut
const UPPER = 0.125, FORE = 0.12, THIGH = 0.165, SHIN = 0.165;
/** rayon des bras et des jambes */
const ARM_R = 0.04, LEG_R = 0.054;
/** hauteur du bassin debout et assis, rayon de la tête */
const HIP = 0.43, SIT_HIP = 0.33, HR = 0.3;
/** échelle de la tête (un peu plus large que haute) et position de son centre au-dessus de la base du cou */
const HS = new THREE.Vector3(1.04, 0.95, 0.94), HEADC = HR * 0.84;
/** haut du buste (base de la tête) et épaules, dans le repère du buste */
const NECK = 0.32, SHY = 0.27, SHX = 0.15;
/** hauteur des épaules au-dessus du bassin, allonge des bras tendus (swing) */
const CHEST = 0.03 + SHY, REACH = 0.19;
/** longueur du club ramenée à la taille du personnage (la tête de club touche le sol à l'adresse) */
const CLUBK = 0.72;

/** point de la surface du visage (ellipsoïde de la tête) devant (x, y) */
const faceZ = (x: number, y: number) => HS.z * HR * Math.sqrt(Math.max(0, 1 - (x / (HS.x * HR)) ** 2 - ((y - HEADC) / (HS.y * HR)) ** 2));

/** calotte de cheveux épousant la tête : la limite (angle depuis le sommet) dépend de la direction autour de la tête,
 *  front dégagé avec mèche de côté, tempes au-dessus des oreilles, nuque couverte */
function hairCap(limit: (phi: number) => number, puff = 0.075, cols = 22, rows = 7) {
  const pos: number[] = [];
  const P = (phi: number, t: number) => {
    const th = limit(phi) * t;
    // gonflant sur le dessus, collé à la tête au bord
    const r = HR * (1.0 + puff * (1 - t ** 3) + 0.012);
    return [Math.sin(th) * Math.sin(phi) * r * HS.x, HEADC + Math.cos(th) * r * HS.y, Math.sin(th) * Math.cos(phi) * r * HS.z];
  };
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const p0 = (i / cols) * Math.PI * 2, p1 = ((i + 1) / cols) * Math.PI * 2, t0 = j / rows, t1 = (j + 1) / rows;
    const a = P(p0, t0), b = P(p1, t0), c = P(p1, t1), d = P(p0, t1);
    pos.push(...a, ...d, ...c, ...a, ...c, ...b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // normales lisses (gradient de l'ellipsoïde) : pas de facettes
  const nrm = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    const v = new THREE.Vector3(pos[i] / (HS.x * HS.x), (pos[i + 1] - HEADC) / (HS.y * HS.y), pos[i + 2] / (HS.z * HS.z)).normalize();
    nrm[i] = v.x; nrm[i + 1] = v.y; nrm[i + 2] = v.z;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return g;
}
/** mèche : ellipsoïde lisse posé sur la tête, orienté par (rx, ry, rz) */
const lock = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  paint(new THREE.SphereGeometry(r, 10, 6).scale(sx, sy, sz).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z));
/** limite de la chevelure : phi = 0 devant, PI derrière ; mèche plus basse d'un côté */
const hairLimit = (front: number, side: number, back: number, fringe: number) => (phi: number) => {
  const c = Math.cos(phi), fr = Math.max(0, c);
  const base = c >= 0 ? side + (front - side) * fr ** 1.6 : side + (back - side) * (-c) ** 1.2;
  return base + fringe * Math.max(0, Math.sin(phi + 0.5)) * fr ** 2;
};

function geos(): Record<Part, THREE.BufferGeometry> {
  // petit buste lisse, légèrement évasé vers le bas, épaules arrondies
  const torso = paint(lathe([[0.001, -0.04], [0.135, -0.04], [0.152, 0.0], [0.158, 0.08], [0.152, 0.17], [0.14, 0.23], [0.115, 0.285], [0.07, 0.315], [0.001, 0.325]]).scale(1, 1, 0.8));
  const collar = paint(new THREE.TorusGeometry(0.07, 0.018, 5, 14).rotateX(Math.PI / 2).scale(1, 1, 0.85).translate(0, 0.305, 0.005), '#EDEDED');
  // tête : grande sphère sans cou, petit nez, oreilles
  const head = mergeGeometries([
    paint(new THREE.SphereGeometry(HR, 20, 13).scale(HS.x, HS.y, HS.z).translate(0, HEADC, 0)),
    paint(new THREE.SphereGeometry(HR * 0.085, 8, 6).scale(1.2, 0.9, 0.8).translate(0, HEADC - HR * 0.2, faceZ(0, HEADC - HR * 0.2) - 0.006)),
    ...[-1, 1].map((sx) => paint(new THREE.SphereGeometry(HR * 0.16, 8, 6).scale(0.45, 1, 0.75).translate(sx * HR * HS.x * 0.97, HEADC - HR * 0.06, -0.01))),
  ])!;
  // visage : grands yeux ovales noirs avec gros reflet, sourcils épais, grand sourire ouvert avec dents
  const EY = HEADC - HR * 0.04, EX = HR * 0.3;
  const eyes = mergeGeometries([
    ...[-1, 1].map((sx) => paint(new THREE.SphereGeometry(HR * 0.15, 10, 6).scale(0.72, 1.15, 0.4).translate(sx * EX, EY, faceZ(EX, EY) - 0.006), '#1B1C22')),
    ...[-1, 1].map((sx) => paint(new THREE.SphereGeometry(HR * 0.055, 6, 4).translate(sx * EX + HR * 0.035, EY + HR * 0.07, faceZ(EX, EY + HR * 0.07) + 0.004), '#FFFFFF')),
    ...[-1, 1].map((sx) => paint(new THREE.CapsuleGeometry(HR * 0.035, HR * 0.17, 2, 5).rotateZ(Math.PI / 2 - sx * 0.22).translate(sx * EX, EY + HR * 0.25, faceZ(EX, EY + HR * 0.25) - 0.008), '#3B2B22')),
    // bouche : demi-ellipse sombre, rangée de dents en haut
    paint(new THREE.SphereGeometry(HR * 0.2, 10, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.62, 0.32).translate(0, HEADC - HR * 0.4, faceZ(0, HEADC - HR * 0.4) - 0.012), '#7A2630'),
    paint(new THREE.SphereGeometry(HR * 0.17, 10, 2, 0, Math.PI * 2, Math.PI / 2, Math.PI * 0.16).scale(1, 0.62, 0.36).translate(0, HEADC - HR * 0.4 + 0.002, faceZ(0, HEADC - HR * 0.4) - 0.008), '#FFFFFF'),
  ])!;
  // coiffures : courte avec mèche (hommes), plus couvrante avec chignon (femmes)
  // hommes : calotte, houppe relevée sur le devant, mèche balayée sur le côté, volume au-dessus des oreilles
  const hair = mergeGeometries([
    paint(hairCap(hairLimit(Math.PI * 0.3, Math.PI * 0.47, Math.PI * 0.62, Math.PI * 0.08))),
    lock(HR * 0.5, 1.25, 0.55, 0.8, -HR * 0.12, HEADC + HR * 0.86, HR * 0.42, -0.55, 0.15, 0.25),
    lock(HR * 0.42, 1.1, 0.5, 0.75, HR * 0.32, HEADC + HR * 0.74, HR * 0.5, -0.75, -0.2, -0.45),
    ...[-1, 1].map((sx) => lock(HR * 0.3, 0.55, 0.85, 1.25, sx * HR * 0.9, HEADC + HR * 0.32, -HR * 0.08)),
  ])!;
  // femmes : chevelure couvrant la nuque, frange, mèches sur les côtés jusqu'à la mâchoire, chignon haut
  const hairF = mergeGeometries([
    paint(hairCap(hairLimit(Math.PI * 0.29, Math.PI * 0.6, Math.PI * 0.74, Math.PI * 0.12), 0.09)),
    lock(HR * 0.5, 1.3, 0.5, 0.8, -HR * 0.1, HEADC + HR * 0.82, HR * 0.48, -0.65, 0.1, 0.3),
    ...[-1, 1].map((sx) => lock(HR * 0.32, 0.6, 1.5, 1.1, sx * HR * 0.92, HEADC - HR * 0.05, -HR * 0.12, 0, 0, sx * 0.12)),
    lock(HR * 0.38, 1, 1, 1, 0, HEADC + HR * 0.78, -HR * 0.62),
  ])!;
  // sous une casquette : cheveux ras sur la nuque et les tempes, sans mèche sur le dessus
  const hairC = mergeGeometries([
    paint(hairCap(hairLimit(Math.PI * 0.36, Math.PI * 0.5, Math.PI * 0.64, 0), 0.03)),
    ...[-1, 1].map((sx) => lock(HR * 0.26, 0.5, 0.8, 1.2, sx * HR * 0.92, HEADC + HR * 0.2, -HR * 0.12)),
  ])!;
  // casquette : calotte bombée au-dessus des cheveux, bouton, visière arrondie bien visible
  const cap = mergeGeometries([
    paint(new THREE.SphereGeometry(HR * 1.1, 20, 6, 0, Math.PI * 2, 0, Math.PI * 0.44).scale(HS.x, HS.y * 1.04, HS.z).translate(0, HEADC + HR * 0.04, 0)),
    paint(new THREE.SphereGeometry(HR * 0.08, 8, 5).translate(0, HEADC + HR * 1.08, 0)),
    paint(new THREE.CylinderGeometry(HR * 0.62, HR * 0.62, 0.03, 16, 1, false, -Math.PI / 2, Math.PI).scale(1.05, 1, 1.15).rotateX(0.14).translate(0, HEADC + HR * 0.33, HR * 0.78)),
  ])!;
  const pelvis = paint(lathe([[0.001, -0.1], [0.095, -0.1], [0.132, -0.065], [0.14, 0.0], [0.135, 0.05], [0.001, 0.06]]).scale(1, 1, 0.8));
  const skirt = paint(lathe([[0.138, 0.04], [0.17, -0.07], [0.2, -0.17]], 18).scale(1, 1, 0.82));
  // petites mains rondes, chaussures arrondies
  const hand = paint(new THREE.SphereGeometry(0.05, 8, 6).scale(0.95, 1, 0.85).translate(0, -0.035, 0));
  const shoe = paint(new THREE.SphereGeometry(0.06, 8, 5).scale(1, 0.72, 1.55).translate(0, 0.035, 0.035));
  const bag = mergeGeometries([
    paint(new THREE.CylinderGeometry(0.12, 0.105, 0.86, 10).translate(0, 0.43, 0)),
    paint(new THREE.CylinderGeometry(0.125, 0.125, 0.06, 10).translate(0, 0.86, 0), '#2B2B2B'),
    paint(new THREE.TorusGeometry(0.08, 0.012, 4, 8, Math.PI).rotateY(Math.PI / 2).translate(0.12, 0.55, 0), '#2B2B2B'),
    ...[[-0.04, 0.03, '#E2E2E2'], [0.045, 0.02, '#1E1E1E'], [0, -0.05, '#E25B4F'], [0.05, -0.04, '#E2E2E2']].map(([x, z, c]) => paint(new THREE.SphereGeometry(0.035, 6, 4).scale(1, 1.4, 1).translate(x as number, 1.0, z as number), c as string)),
    ...[[-0.04, 0.03], [0.045, 0.02], [0, -0.05], [0.05, -0.04]].map(([x, z]) => paint(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 4).translate(x, 0.92, z), '#9A9A9A')),
  ])!.scale(0.62, 0.62, 0.62);
  const club = mergeGeometries([paint(new THREE.CylinderGeometry(0.012, 0.016, 1.0, 5).translate(0, -0.5, 0), '#B9BCC2'), paint(new THREE.CylinderGeometry(0.02, 0.017, 0.22, 6).translate(0, -0.08, 0), '#1E1E1E'), paint(new THREE.BoxGeometry(0.06, 0.08, 0.16).translate(0, -1.0, 0.05), '#5B5E64')])!;
  // avant-bras et jambes un peu plus fins : la manche et la cuisse les recouvrent proprement au coude et au genou
  const arm = limb(ARM_R, UPPER), fore = limb(ARM_R * 0.9, FORE), thigh = limb(LEG_R, THIGH), shin = limb(LEG_R * 0.94, SHIN);
  return {
    pelvis, torso: mergeGeometries([torso, collar])!, head, eyes, hair, hairF, hairC, cap, skirt, upperL: arm, upperR: arm, foreL: fore, foreR: fore,
    handL: hand, handR: hand, thighL: thigh, thighR: thigh, shinL: shin, shinR: shin, shoeL: shoe, shoeR: shoe, bag, club,
  };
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


const DOWN = new THREE.Vector3(0, -1, 0);
const tmpQ = new THREE.Quaternion();
/** cinématique inverse à deux os : renvoie la position du coude / genou */
function ik(root: THREE.Vector3, target: THREE.Vector3, a: number, b: number, pole: THREE.Vector3) {
  const d = target.clone().sub(root);
  const L = Math.min(Math.max(d.length(), 0.05), a + b - 0.002);
  d.normalize();
  const cosA = (a * a + L * L - b * b) / (2 * a * L);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const perp = pole.clone().sub(d.clone().multiplyScalar(pole.dot(d)));
  if (perp.lengthSq() < 1e-6) perp.set(0, 0, 1);
  perp.normalize();
  return root.clone().add(d.multiplyScalar(a * cosA)).add(perp.multiplyScalar(a * sinA));
}
/** oriente une pièce (pendue selon -y) de A vers B */
function seg(out: THREE.Matrix4, A: THREE.Vector3, B: THREE.Vector3, twist: THREE.Quaternion | null, scaleY = 1) {
  const dir = B.clone().sub(A).normalize();
  tmpQ.setFromUnitVectors(DOWN, dir);
  if (twist) tmpQ.multiply(twist);
  return out.compose(A, tmpQ, new THREE.Vector3(1, scaleY, 1));
}

interface Look { skin: string; hair: string; shirt: string; trousers: string; cap: string; shoes: string; height: number; build: number; female: boolean; skirt: boolean; shorts: boolean; bag: string; long: boolean }

export class PeopleView {
  group = new THREE.Group();
  meshes: Record<Part, THREE.InstancedMesh>;
  private phase = new Map<number, { ph: number; x: number; z: number }>();
  shown: { id: number; x: number; y: number; z: number }[] = [];
  scale = 1.3;
  private c = new THREE.Color();

  constructor(shadows: boolean) {
    const g = geos();
    // part d'auto-éclairage : couleurs franches et visages lumineux même à contre-jour, comme un dessin
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.55;'); };
    mat.customProgramCacheKey = () => 'people-glow';
    this.meshes = {} as Record<Part, THREE.InstancedMesh>;
    for (const k of PARTS) {
      const m = new THREE.InstancedMesh(g[k], mat, MAX);
      m.count = 0; m.castShadow = shadows && (k === 'torso' || k === 'pelvis' || k === 'thighL' || k === 'thighR' || k === 'shinL' || k === 'shinR' || k === 'head' || k === 'hair' || k === 'hairF' || k === 'hairC' || k === 'cap' || k === 'bag');
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.meshes[k] = m;
      this.group.add(m);
    }
  }

  private look(s: GameState, a: Agent): Look {
    if (a.kind === 'staff') {
      const st = s.staff.find((x) => x.id === a.ref);
      const r = st?.role;
      const uni = !r ? ['#F5F7F2', '#123D2D', 'none'] : ROLES[r].place === 'barn' ? ['#2E5E3A', '#6E6248', '#2E5E3A'] : r === 'rangehand' || r === 'instructor' ? ['#16A36D', '#1F2A38', '#F5F7F2'] : r === 'security' ? ['#1D1D1D', '#1D1D1D', 'none'] : r === 'cook' ? ['#F5F7F2', '#3A3A3A', 'none'] : ['#F5F7F2', '#123D2D', 'none'];
      const female = st?.gender === 'f';
      return { skin: st?.look.skin ?? '#E8BE98', hair: st?.look.hair ?? '#4A3121', shirt: uni[0], trousers: uni[1], cap: uni[2], shoes: '#2B2B2B', height: female ? 1.66 : 1.78, build: 1, female, skirt: female && (r === 'receptionist' || r === 'waiter'), shorts: false, bag: '#000', long: !r || (ROLES[r].place !== 'barn' && r !== 'rangehand' && r !== 'instructor') };
    }
    const g = golferById(s, a.ref);
    if (!g) return { skin: '#E8BE98', hair: '#4A3121', shirt: '#F5F7F2', trousers: '#1F2A38', cap: 'none', shoes: '#F2F2F2', height: 1.76, build: 1, female: false, skirt: false, shorts: false, bag: '#173D4A', long: false };
    const female = g.gender === 'f';
    return {
      skin: g.look.skin, hair: g.look.hair, shirt: g.look.shirt, trousers: g.look.trousers, cap: g.look.cap, shoes: g.id % 3 ? '#F2F2F2' : '#3B2A20', height: g.look.height, build: g.look.build,
      female, skirt: female && g.id % 2 === 0, shorts: !female && g.id % 4 === 1, bag: ['#173D4A', '#E25B4F', '#123D2D', '#1D1D1D', '#F5F7F2', '#D4AF65'][g.id % 6], long: false,
    };
  }

  update(s: GameState, time: number, ridersHidden = true) {
    let n = 0;
    this.shown = [];
    const M = new THREE.Matrix4(), B = new THREE.Matrix4(), L = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3();
    // une instance par pièce réellement portée : coiffures, casquette, jupe, sac et club absents ne coûtent rien
    const idx = {} as Record<Part, number>;
    for (const k of PARTS) idx[k] = 0;
    const put = (part: Part, local: THREE.Matrix4 | null, color: string) => {
      if (!local) return;
      const mesh = this.meshes[part], i = idx[part]++;
      M.multiplyMatrices(B, local);
      mesh.setMatrixAt(i, M);
      mesh.setColorAt(i, this.c.set(color));
    };
    for (const a of s.agents) {
      if (a.anim === 'hidden' || n >= MAX) continue;
      if (ridersHidden && a.vehicle !== undefined && a.kind === 'golfer' && a.anim !== 'ride') continue;
      const lk = this.look(s, a);
      let ph = this.phase.get(a.id);
      if (!ph) { ph = { ph: 0, x: a.x, z: a.z }; this.phase.set(a.id, ph); }
      const moved = Math.hypot(a.x - ph.x, a.z - ph.z);
      ph.ph += Math.min(moved, 3) * 6.5; ph.x = a.x; ph.z = a.z;
      const pose = poseFor(a, time, ph.ph);
      // vue éloignée : les silhouettes sont grossies pour rester lisibles (sauf assis dans une voiturette)
      const k = (lk.height / 1.76) * (a.anim === 'ride' ? 1.12 : this.scale);
      // dans une voiturette ou sur une tondeuse : assise à la même hauteur qu'avant malgré les jambes plus courtes
      const y = heightAt(s.world, a.x, a.z) + (a.anim === 'ride' ? (a.kind === 'golfer' ? 0.42 : 0.62) + (0.47 - SIT_HIP) * 1.12 : 0);
      this.shown.push({ id: a.id, x: a.x, y: y + 1, z: a.z });
      B.compose(V.set(a.x, y, a.z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw), new THREE.Vector3(k * lk.build, k, k));
      const walking = a.anim === 'walk';
      const bob = walking ? Math.abs(Math.cos(ph.ph)) * 0.025 : 0;
      const sitting = pose.sitting;
      const hipY = (sitting ? SIT_HIP : HIP - (pose.legL > 0.05 && !walking ? 0.02 : 0)) + bob;
      // bassin et buste
      const pelvis = new THREE.Matrix4().compose(V.set(pose.shift * 0.9, hipY, 0), Q.setFromEuler(E.set(0, pose.pelvis * 0.45, 0)), new THREE.Vector3(1, 1, 1));
      put('pelvis', pelvis, lk.trousers);
      put('skirt', lk.skirt && !sitting ? pelvis : null, lk.trousers);
      // buste : repère sans échelle (la tête n'en hérite pas), puis carrure du buste seul
      const torsoRT = new THREE.Matrix4().compose(V.set(pose.shift, hipY + 0.03, 0), Q.setFromEuler(E.set(pose.bend, pose.twist + pose.pelvis * 0.35, -pose.shift * 0.6, 'XYZ')), new THREE.Vector3(1, 1, 1));
      const torso = torsoRT.clone().multiply(new THREE.Matrix4().makeScale(lk.female ? 0.94 : 1.02, 1, lk.female ? 0.96 : 1.02));
      put('torso', torso, lk.shirt);
      const head = new THREE.Matrix4().multiplyMatrices(torsoRT, new THREE.Matrix4().compose(V.set(0, NECK, 0.01), Q.setFromEuler(E.set(pose.headX * 0.8, pose.headY, 0, 'YXZ')), new THREE.Vector3(1, 1, 1)));
      put('head', head, lk.skin);
      put('eyes', head, '#FFFFFF');
      put('cap', lk.cap !== 'none' ? head : null, lk.cap === 'none' ? lk.hair : lk.cap);
      const capped = lk.cap !== 'none';
      put('hair', lk.female || capped ? null : head, lk.hair);
      put('hairF', lk.female && !capped ? head : null, lk.hair);
      put('hairC', capped ? head : null, lk.hair);
      // jambes : pieds au sol, genoux par cinématique inverse
      const fwdBody = new THREE.Vector3(0, 0, 1);
      for (const side of [1, -1] as const) {
        const hip = new THREE.Vector3(0.068 * side, -0.05, 0).applyMatrix4(pelvis);
        let foot: THREE.Vector3, pole: THREE.Vector3;
        if (sitting) { foot = new THREE.Vector3(0.085 * side, hipY - 0.27, 0.2); pole = new THREE.Vector3(0, 1, 1); }
        else if (walking) {
          const p = ph.ph + (side > 0 ? 0 : Math.PI);
          const sw = Math.sin(p), lift = Math.max(0, Math.cos(p)) * 0.07;
          foot = new THREE.Vector3(0.075 * side, 0.065 + lift, sw * 0.12); pole = fwdBody;
        } else {
          const stance = pose.club ? (a.anim === 'putt' ? 0.11 : 0.14) : 0.08;
          foot = new THREE.Vector3(stance * side, 0.065, 0); pole = fwdBody;
          if (side < 0 && pose.heel > 0) { foot.y += pose.heel * 0.05; foot.x += pose.heel * 0.09; }
        }
        const knee = ik(hip, foot, THIGH, SHIN, pole);
        put(side > 0 ? 'thighL' : 'thighR', seg(L.clone(), hip, knee, null), lk.trousers);
        put(side > 0 ? 'shinL' : 'shinR', seg(L.clone(), knee, foot, null), lk.shorts ? lk.skin : lk.trousers);
        const shoe = new THREE.Matrix4().compose(V.set(foot.x, foot.y - 0.065, foot.z), Q.setFromEuler(E.set(sitting ? -0.5 : 0, side < 0 ? pose.heel * 0.6 + pose.pelvis * 0.3 : 0, 0)), new THREE.Vector3(1, 1, 1));
        put(side > 0 ? 'shoeL' : 'shoeR', shoe, lk.shoes);
      }
      // bras
      const shoulder = (side: number) => new THREE.Vector3(SHX * side, SHY, 0).applyMatrix4(torso);
      const wrists: THREE.Vector3[] = [];
      let clubM: THREE.Matrix4 | null = null;
      if (pose.club) {
        const putt = a.anim === 'putt';
        const d0 = new THREE.Vector3(0, -1, putt ? 0.3 : 0.6).normalize();
        const nrm = new THREE.Vector3(1, 0, 0).cross(d0).normalize();
        const dirAt = (th: number) => d0.clone().multiplyScalar(Math.cos(th)).add(nrm.clone().cross(d0).multiplyScalar(Math.sin(th)));
        const th = -pose.armZ;
        const mid = new THREE.Vector3(pose.shift * 0.5, hipY + CHEST - pose.bend * 0.12, pose.bend * 0.3);
        const hands = mid.clone().add(dirAt(th).multiplyScalar(REACH));
        const cd = dirAt(th + pose.cock * 1.5);
        wrists.push(hands.clone(), hands.clone().add(cd.clone().multiplyScalar(0.05)));
        clubM = new THREE.Matrix4().compose(hands, new THREE.Quaternion().setFromUnitVectors(DOWN, cd), new THREE.Vector3(1, (putt ? 0.8 : 0.92) * CLUBK, 1));
      } else {
        for (const side of [1, -1]) {
          const sh = shoulder(side);
          const swing = side > 0 ? pose.armLX : pose.armRX;
          let w: THREE.Vector3;
          if (a.anim === 'clap') w = new THREE.Vector3(0.025 * side, hipY + 0.2, 0.17).add(new THREE.Vector3(0, 0, Math.sin(time * 14) * 0.02 * side));
          else if (sitting || a.anim === 'ride') w = new THREE.Vector3(0.13 * side, hipY + 0.06, 0.16);
          else w = sh.clone().add(new THREE.Vector3(0.06 * side, -Math.cos(swing) * 0.225, Math.sin(swing) * 0.2));
          wrists.push(w);
        }
      }
      for (const side of [1, -1]) {
        const sh = shoulder(side);
        const w = wrists[side > 0 ? 0 : 1];
        const pole = pose.club ? new THREE.Vector3(side * 0.4, -1, -0.6) : new THREE.Vector3(side * 0.25, -0.2, -1);
        const el = ik(sh, w, UPPER, FORE, pole);
        put(side > 0 ? 'upperL' : 'upperR', seg(L.clone(), sh, el, null), lk.shirt);
        put(side > 0 ? 'foreL' : 'foreR', seg(L.clone(), el, w, null), lk.long ? lk.shirt : lk.skin);
        const fdir = w.clone().sub(el).normalize();
        put(side > 0 ? 'handL' : 'handR', new THREE.Matrix4().compose(w, new THREE.Quaternion().setFromUnitVectors(DOWN, fdir), new THREE.Vector3(1, 1, 1)), side > 0 && pose.club ? '#F4F4F0' : lk.skin);
      }
      put('club', clubM, '#FFFFFF');
      // sac : sur le dos en marchant, posé à côté pendant le jeu
      if (a.kind === 'golfer' && !sitting && a.anim !== 'ride') {
        if (pose.bag) put('bag', new THREE.Matrix4().compose(V.set(0.05, hipY - 0.12, -0.2), Q.setFromEuler(E.set(-0.35, 0, 0.3)), new THREE.Vector3(1, 1, 1)), lk.bag);
        else put('bag', new THREE.Matrix4().compose(V.set(-0.42, 0, -0.8), Q.setFromEuler(E.set(0.32, 0.4, 0)), new THREE.Vector3(1, 1, 1)), lk.bag);
      } else put('bag', null, lk.bag);
      n++;
    }
    for (const k of PARTS) { const m = this.meshes[k]; m.count = idx[k]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    if (this.phase.size > 900) this.phase.clear();
  }
}
