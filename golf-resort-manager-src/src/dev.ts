// Page de développement : rendu du moteur sans interface (captures de contrôle visuel).
import { newGame } from './sim/state';
import { step } from './sim/tick';
import { Engine } from './render/engine';
const q = new URLSearchParams(location.search);
const s = newGame({ envId: q.get('env') ?? 'campagne', seed: Number(q.get('seed') ?? 42), name: 'Dev', mode: 'career' });
const until = Number(q.get('h') ?? 10) * 3600;
while (s.time.sec < until) step(s, 1);
const e = new Engine(document.getElementById('c') as HTMLCanvasElement, s, (q.get('q') as 'ultra') ?? 'balanced');
e.resize();
const r = e.rig;
let fx = q.get('x'), fz = q.get('z');
if (q.get('golfer')) { const a = s.agents.find((x) => x.state === 'play'); if (a) { fx = String(a.x); fz = String(a.z); } }
const hub = s.buildings[0];
r.goal.target.set(fx ? Number(fx) : hub.x, 0, fz ? Number(fz) : hub.z);
r.goal.dist = Number(q.get('d') ?? 600); r.goal.pitch = Number(q.get('p') ?? 0.8); r.goal.yaw = Number(q.get('y') ?? 0.7);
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
function loop() { if (live) step(s, 1 / 60 * 4); e.frame(); n++; if (n === 30) (window as unknown as { ready: boolean }).ready = true; requestAnimationFrame(loop); }
loop();
(window as unknown as { S: unknown }).S = s;
