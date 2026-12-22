// Page de développement : rendu du moteur sans interface (captures de contrôle visuel).
import '@fontsource/fredoka/latin-600.css';
import type * as THREE from 'three';
import { newGame } from './sim/state';
import { step } from './sim/tick';
import { Engine } from './render/engine';
import { canPlace, placeBuilding, upgradeBuilding } from './sim/editor';
import { BUILDINGS } from './data/buildings';
import { planExpansion, applyExpansion } from './sim/expand';
const q = new URLSearchParams(location.search);
const s = newGame({ envId: q.get('env') ?? 'campagne', seed: Number(q.get('seed') ?? 42), name: 'Dev', mode: 'career' });
const until = Number(q.get('h') ?? 10) * 3600;
if (q.get('carts')) {
  const ch = s.buildings[0];
  for (let r = 40, ok = false; r < 200 && !ok; r += 6) for (let a = 0; a < 6.28 && !ok; a += 0.35) {
    const x = Math.round((ch.x + Math.cos(a) * r) / 2) * 2, z = Math.round((ch.z + Math.sin(a) * r) / 2) * 2;
    if (canPlace(s, 'cartbarn', x, z, 0).ok) ok = placeBuilding(s, 'cartbarn', x, z, 0) === null;
  }
  if (q.get('expand')) { s.mode = 'sandbox'; const p = planExpansion(s); if (typeof p !== 'string') applyExpansion(s, p); }
}
if (q.get('day')) s.time.day = Number(q.get('day')); // saison
// ?place=proshop&lvl=2 : pose un bâtiment près du club-house (contrôle visuel de chaque modèle), à filmer avec &b=proshop
if (q.get('place')) {
  s.cash = 1e8;
  const ch = s.buildings[0], ty = q.get('place') as never;
  for (let r = 50, ok = s.buildings.some((b) => b.type === ty); r < 320 && !ok; r += 6) for (let a = 0; a < 6.28 && !ok; a += 0.3) {
    const x = Math.round((ch.x + Math.cos(a) * r) / 2) * 2, z = Math.round((ch.z + Math.sin(a) * r) / 2) * 2;
    if (canPlace(s, ty, x, z, 0).ok) ok = placeBuilding(s, ty, x, z, 0) === null;
  }
  const b = s.buildings.find((x) => x.type === ty), L = BUILDINGS[ty as 'proshop'].levels[Number(q.get('lvl') ?? 1) - 1];
  if (b && L) { b.level = Number(q.get('lvl') ?? 1); b.w = L.w; b.d = L.d; } else console.error('bâtiment non posé');
}
while (s.time.sec < until) step(s, 1);
// ?clock=22 : avance l'horloge sans simuler (contrôle de l'éclairage de nuit)
// ?up=1 : bâtiments de départ à leur dernier niveau
if (q.get('up')) { s.mode = 'sandbox'; for (const b of s.buildings) while (b.level < BUILDINGS[b.type].levels.length) { const r = upgradeBuilding(s, b.id); if (r) { console.error(b.type, r); break; } } }
if (q.get('clock')) s.time.sec = Number(q.get('clock')) * 3600;
const e = new Engine(document.getElementById('c') as HTMLCanvasElement, s, (q.get('q') as 'ultra') ?? 'balanced');
e.resize();
const r = e.rig;
let fx = q.get('x'), fz = q.get('z');
if (q.get('hole')) { const h = s.holes[Number(q.get('hole')) - 1]; fx = String((h.tee[0] + h.green[0]) / 2); fz = String((h.tee[1] + h.green[1]) / 2); if (q.get('end') === 'green') { fx = String(h.green[0]); fz = String(h.green[1]); } if (q.get('end') === 'tee') { fx = String(h.tee[0]); fz = String(h.tee[1]); } }
if (q.get('focuscart')) { const v = s.vehicles.find((x) => x.kind === 'cart' && x.flight !== undefined); if (v) { fx = String(v.x); fz = String(v.z); } }
if (q.get('veh')) { const v = s.vehicles.filter((x) => x.kind === q.get('veh'))[Number(q.get('vi') ?? 0)]; if (v) { fx = String(v.x); fz = String(v.z); } }
if (q.get('water')) { const w = s.world; let bi = -1, bd = -1; for (let k = 0; k < w.water.length; k++) if (w.water[k] !== -9999) { const i = k % 384, j = (k / 384) | 0; let c = 0; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const kk = (j + b) * 384 + i + a; if (kk >= 0 && kk < w.water.length && w.water[kk] !== -9999) c++; } if (c > bd) { bd = c; bi = k; } } if (bi >= 0) { fx = String((bi % 384) * 4 + 2); fz = String(((bi / 384) | 0) * 4 + 2); } }
// ?crowd=1 : centre sur l'endroit le plus fréquenté (contrôle visuel d'un groupe de personnages)
if (q.get('crowd')) { let best = -1; for (const a of s.agents) { if (a.anim === 'hidden') continue; const c = s.agents.filter((b) => b.anim !== 'hidden' && Math.hypot(b.x - a.x, b.z - a.z) < 12).length; if (c > best) { best = c; fx = String(a.x); fz = String(a.z); } } }
if (q.get('ride')) { const a = s.agents.find((x) => x.anim === 'ride' && x.kind === q.get('ride')) ?? s.agents.find((x) => x.anim === 'ride'); if (a) { fx = String(a.x); fz = String(a.z); } else console.warn('aucun passager'); }
if (q.get('golfer')) { const a = s.agents.find((x) => x.state === 'play'); if (a) { fx = String(a.x); fz = String(a.z); } }
const hub = s.buildings.find((b) => b.type === (q.get('b') ?? 'clubhouse')) ?? s.buildings[0];
r.goal.target.set(fx ? Number(fx) : hub.x, 0, fz ? Number(fz) : hub.z);
r.goal.dist = Number(q.get('d') ?? 600); r.goal.pitch = Number(q.get('p') ?? 0.8); r.goal.yaw = Number(q.get('y') ?? 0.7);
// comparaison : ?post=0 coupe le rendu stylisé
if (q.get('post') === '0') e.post = null;
// mesures de coût : ?sh=0 sans ombres, ?ts=0 arbres sans ombre portée, ?veg=0 sans végétation
if (q.get('sh') === '0') { (e as unknown as { renderer: { shadowMap: { enabled: boolean } } }).renderer.shadowMap.enabled = false; }
if (q.get('ts') === '0') e.veg.group.traverse((o) => { o.castShadow = false; });
if (q.get('veg') === '0') e.veg.group.visible = false;
Object.assign(r, { target: r.goal.target.clone(), dist: r.goal.dist, pitch: r.goal.pitch, yaw: r.goal.yaw });
let n = 0;
// pose figée d'un golfeur pour contrôler les animations : ?pose=drive&t=1.2
const pose = q.get('pose');
if (pose) {
  const a = s.agents.find((x) => x.state === 'play') ?? s.agents.find((x) => x.kind === 'golfer')!;
  s.agents = s.agents.filter((x) => x === a || x.kind !== 'golfer');
  const now = s.time.day * 86400 + s.time.sec;
  a.anim = pose as never; a.animT = now - Number(q.get('t') ?? 0); a.yaw = 0; a.state = 'frozen';
  s.flights = [];
  r.goal.target.set(a.x, 0, a.z + 0.6); r.goal.dist = Number(q.get('d') ?? 6.5); r.goal.pitch = Number(q.get('p') ?? 0.3); r.goal.yaw = Number(q.get('y') ?? 0);
  Object.assign(r, { target: r.goal.target.clone(), dist: r.goal.dist, pitch: r.goal.pitch, yaw: r.goal.yaw });
}
// ?lineup=1 : personnages variés alignés face à la caméra (golfeurs, golfeuses, personnel)
if (q.get('lineup')) {
  const h = s.holes[0], x0 = (h.tee[0] + h.green[0]) / 2, z0 = (h.tee[1] + h.green[1]) / 2;
  const gs = s.agents.filter((x) => x.kind === 'golfer');
  const pick = [...gs.filter((_, i) => i % 2 === 0).slice(0, 3), ...s.agents.filter((x) => x.kind === 'staff').slice(0, 3), ...gs.filter((_, i) => i % 2 === 1).slice(0, 3)].slice(0, Number(q.get('lineup')) > 1 ? Number(q.get('lineup')) : 7);
  pick.forEach((a, i) => { a.x = x0 + (i - (pick.length - 1) / 2) * 1.5; a.z = z0; a.yaw = 0; a.anim = 'idle' as never; a.state = 'frozen' as never; a.vehicle = undefined; });
  s.agents = pick; s.flights = [];
  r.goal.target.set(x0, 0, z0 + 0.4); r.goal.dist = Number(q.get('d') ?? 9); r.goal.pitch = Number(q.get('p') ?? 0.22); r.goal.yaw = Number(q.get('y') ?? 0);
  Object.assign(r, { target: r.goal.target.clone(), dist: r.goal.dist, pitch: r.goal.pitch, yaw: r.goal.yaw });
}
// ?seat=1 (avec &carts=1) : deux golfeurs assis dans une voiturette et un jardinier sur une tondeuse, côte à côte
if (q.get('seat')) {
  const c = s.vehicles.find((v) => v.kind === 'cart'), mw = s.vehicles.find((v) => v.kind === 'mower');
  const gs = s.agents.filter((x) => x.kind === 'golfer').slice(0, 2), st = s.agents.find((x) => x.kind === 'staff');
  if (c) {
    const h1 = s.holes[0]; c.x = (h1.tee[0] + h1.green[0]) / 2; c.z = (h1.tee[1] + h1.green[1]) / 2;
    c.yaw = 0; c.path = null; c.state = 'parked';
    gs.forEach((m, i) => { const side = i % 2 ? -0.42 : 0.42; m.x = c.x + side; m.z = c.z - 0.1; m.yaw = 0; m.anim = 'ride'; m.state = 'frozen' as never; m.vehicle = c.id; });
    if (mw && st) { mw.x = c.x + 3.2; mw.z = c.z; mw.yaw = 0; mw.path = null; mw.state = 'parked'; st.x = mw.x; st.z = mw.z; st.yaw = 0; st.anim = 'ride'; st.state = 'frozen' as never; st.vehicle = mw.id; }
    s.agents = [...gs, ...(st ? [st] : [])]; s.flights = [];
    r.goal.target.set(c.x + 1.5, 0, c.z); r.goal.dist = Number(q.get('d') ?? 8); r.goal.pitch = Number(q.get('p') ?? 0.3); r.goal.yaw = Number(q.get('y') ?? 0.5);
    Object.assign(r, { target: r.goal.target.clone(), dist: r.goal.dist, pitch: r.goal.pitch, yaw: r.goal.yaw });
  }
}
const live = q.get('live') === '1';
function loop() { if (live) step(s, 1 / 60 * 4);
  if (pose === 'walk') { const a = s.agents.find((x) => x.state === 'frozen'); if (a) { a.z += 0.03; } } e.frame(); n++; if (n === 30) (window as unknown as { ready: boolean }).ready = true; requestAnimationFrame(loop); }
loop();
(window as unknown as { S: unknown }).S = s;
(window as unknown as { RIG: unknown }).RIG = r; // contrôle de la stabilité de la caméra
// mesure de charge : triangles et appels de dessin de la dernière image, nombre d'arbres
(window as unknown as { INFO: unknown }).INFO = () => {
  const i = (e as unknown as { renderer: THREE.WebGLRenderer }).renderer.info;
  i.autoReset = false; i.reset(); e.frame(); const r = `arbres ${s.world.trees.reduce((n: number, t: number) => n + (t ? 1 : 0), 0)} tris ${i.render.triangles} calls ${i.render.calls}`; i.autoReset = true;
  return r;
};
