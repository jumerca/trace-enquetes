// Page de développement : rendu du moteur sans interface (captures de contrôle visuel).
import { newGame } from './sim/state';
import { step } from './sim/tick';
import { Engine } from './render/engine';
import { canPlace, placeBuilding } from './sim/editor';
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
while (s.time.sec < until) step(s, 1);
// ?clock=22 : avance l'horloge sans simuler (contrôle de l'éclairage de nuit)
if (q.get('clock')) s.time.sec = Number(q.get('clock')) * 3600;
const e = new Engine(document.getElementById('c') as HTMLCanvasElement, s, (q.get('q') as 'ultra') ?? 'balanced');
e.resize();
const r = e.rig;
let fx = q.get('x'), fz = q.get('z');
if (q.get('hole')) { const h = s.holes[Number(q.get('hole')) - 1]; fx = String((h.tee[0] + h.green[0]) / 2); fz = String((h.tee[1] + h.green[1]) / 2); if (q.get('end') === 'green') { fx = String(h.green[0]); fz = String(h.green[1]); } if (q.get('end') === 'tee') { fx = String(h.tee[0]); fz = String(h.tee[1]); } }
if (q.get('focuscart')) { const v = s.vehicles.find((x) => x.kind === 'cart' && x.flight !== undefined); if (v) { fx = String(v.x); fz = String(v.z); } }
if (q.get('veh')) { const v = s.vehicles.filter((x) => x.kind === q.get('veh'))[Number(q.get('vi') ?? 0)]; if (v) { fx = String(v.x); fz = String(v.z); } }
if (q.get('water')) { const w = s.world; let bi = -1, bd = -1; for (let k = 0; k < w.water.length; k++) if (w.water[k] !== -9999) { const i = k % 384, j = (k / 384) | 0; let c = 0; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const kk = (j + b) * 384 + i + a; if (kk >= 0 && kk < w.water.length && w.water[kk] !== -9999) c++; } if (c > bd) { bd = c; bi = k; } } if (bi >= 0) { fx = String((bi % 384) * 4 + 2); fz = String(((bi / 384) | 0) * 4 + 2); } }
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
const live = q.get('live') === '1';
function loop() { if (live) step(s, 1 / 60 * 4);
  if (pose === 'walk') { const a = s.agents.find((x) => x.state === 'frozen'); if (a) { a.z += 0.03; } } e.frame(); n++; if (n === 30) (window as unknown as { ready: boolean }).ready = true; requestAnimationFrame(loop); }
loop();
(window as unknown as { S: unknown }).S = s;
