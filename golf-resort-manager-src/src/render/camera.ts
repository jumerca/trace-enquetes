// Caméra de gestion : déplacement libre, zoom très rapproché à vue d'ensemble, rotation, inclinaison,
// contrôles tactiles (1 doigt : déplacer, 2 doigts : zoom/rotation/inclinaison), souris et clavier, suivi.
import * as THREE from 'three';
import { WORLD } from '../sim/world';

export type CamMode = 'free' | 'follow' | 'behind' | 'aerial' | 'tv' | 'side' | 'green';

/** focale de la vue de gestion « maquette » (quasi isométrique) et focale des vues rapprochées */
export const ISO_FOV = 8;
export const NEAR_FOV = 32;
const tanHalf = (f: number) => Math.tan((f / 2) * Math.PI / 180);
/** angle de rotation par cran : huitième de tour */
const STEP = Math.PI / 4;

export class CameraRig {
  cam: THREE.PerspectiveCamera;
  target = new THREE.Vector3(WORLD / 2, 0, WORLD / 2);
  yaw = 0.7;
  pitch = 0.82;
  /** distance de cadrage (équivalente à une focale de 32°) : la caméra réelle recule d'autant que la focale est longue */
  dist = 520;
  /** distance réelle caméra → cible */
  camDist = 520;
  fov = ISO_FOV;
  goal = { target: new THREE.Vector3(WORLD / 2, 0, WORLD / 2), yaw: 0.7, pitch: 0.82, dist: 520 };
  mode: CamMode = 'free';
  /** hauteur visée au-dessus du sol (vues rapprochées des joueurs) */
  lift = 0;
  /** hauteur ajoutée pour accompagner une balle en vol (vue TV) */
  air = 0;
  /** faux tant que la caméra n'a pas été posée une première fois sur le relief */
  private placed = false;
  groundAt: (x: number, z: number) => number = () => 0;
  onTap: (x: number, y: number) => void = () => undefined;
  onHover: (x: number, y: number) => void = () => undefined;
  onDrag: ((x: number, y: number, phase: 'start' | 'move' | 'end') => boolean) | null = null;
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; button: number }>();
  private keys = new Set<string>();
  private moved = 0;
  private dragging = false;
  private el: HTMLElement;
  private last2: { d: number; a: number; mx: number; my: number } | null = null;
  private rotating = false;

  constructor(el: HTMLElement) {
    this.el = el;
    this.cam = new THREE.PerspectiveCamera(ISO_FOV, 1, 0.5, 20000);
    el.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
    el.addEventListener('wheel', this.wheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
    window.addEventListener('blur', () => this.keys.clear());
  }

  dispose() {
    this.el.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.up);
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('keyup', this.ku);
  }

  private kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    this.keys.add(e.code);
    // rotation par crans de 45°
    if (!e.repeat && (e.code === 'KeyQ' || e.code === 'KeyE')) { this.goal.yaw = snapYaw(this.goal.yaw) + (e.code === 'KeyQ' ? STEP : -STEP); this.leaveFollow(); }
  };
  private ku = (e: KeyboardEvent) => { this.keys.delete(e.code); };

  private down = (e: PointerEvent) => {
    this.el.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button });
    if (this.pointers.size === 1) { this.moved = 0; this.dragging = false; if (this.onDrag && e.button === 0 && this.onDrag(e.clientX, e.clientY, 'start')) this.dragging = true; }
    if (this.pointers.size === 2) { this.last2 = null; if (this.dragging && this.onDrag) { this.onDrag(e.clientX, e.clientY, 'end'); this.dragging = false; } }
  };

  private move = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) { if (e.target === this.el || this.el.contains(e.target as Node)) this.onHover(e.clientX, e.clientY); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    this.moved += Math.abs(dx) + Math.abs(dy);
    if (this.pointers.size === 1) {
      if (this.dragging && this.onDrag) { this.onDrag(e.clientX, e.clientY, 'move'); return; }
      if (p.button === 2 || e.shiftKey) { this.rotating = true; this.goal.yaw -= dx * 0.006; this.goal.pitch = clampPitch(this.goal.pitch + dy * 0.004); this.leaveFollow(); }
      else if (p.button === 1) { this.goal.pitch = clampPitch(this.goal.pitch + dy * 0.004); }
      else this.pan(dx, dy);
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (this.last2) {
        this.goal.dist = clampDist(this.goal.dist * (this.last2.d / Math.max(10, d)));
        let da = ang - this.last2.a; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
        this.goal.yaw += da; if (Math.abs(da) > 0.002) this.rotating = true;
        const vy = my - this.last2.my;
        // deux doigts qui glissent ensemble verticalement : inclinaison
        if (Math.abs(d - this.last2.d) < 3 && Math.abs(vy) > 1.5) this.goal.pitch = clampPitch(this.goal.pitch + vy * 0.005);
        else this.pan(mx - this.last2.mx, my - this.last2.my);
      }
      this.last2 = { d, a: ang, mx, my };
    }
  };

  private up = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (this.dragging && this.onDrag) { this.onDrag(e.clientX, e.clientY, 'end'); this.dragging = false; return; }
    if (this.pointers.size === 0 && this.moved < 8 && p.button === 0) this.onTap(e.clientX, e.clientY);
    // fin d'un geste de rotation : la vue se cale sur le cran le plus proche
    if (this.rotating && this.pointers.size === 0) { this.rotating = false; if (this.mode === 'free') this.goal.yaw = snapYaw(this.goal.yaw); }
    this.last2 = null;
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    const k = Math.exp(e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0012));
    this.goal.dist = clampDist(this.goal.dist * k);
  };

  private pan(dx: number, dy: number) {
    const h = this.el.clientHeight || 800;
    const k = (this.dist * 0.95) / h;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    // déplacement dans le plan du sol, relatif à l'orientation de la caméra
    const fx = -sy, fz = -cy, rx = cy, rz = -sy;
    const t = this.goal.target;
    t.x -= (rx * dx - fx * dy / Math.max(0.35, Math.sin(this.pitch))) * k;
    t.z -= (rz * dx - fz * dy / Math.max(0.35, Math.sin(this.pitch))) * k;
    clampTarget(t);
    this.leaveFollow();
  }

  leaveFollow() { if (this.mode !== 'free') this.mode = 'free'; }

  focus(x: number, z: number, dist?: number) {
    this.goal.target.set(x, this.groundAt(x, z), z);
    if (dist) this.goal.dist = clampDist(dist);
  }

  update(dt: number) {
    // clavier
    const sp = this.dist * 0.9 * dt;
    // touches physiques : ZQSD (AZERTY) = WASD (QWERTY)
    const K = this.keys;
    if (K.has('KeyW') || K.has('ArrowUp')) this.pan(0, sp * 2);
    if (K.has('KeyS') || K.has('ArrowDown')) this.pan(0, -sp * 2);
    if (K.has('KeyA') || K.has('ArrowLeft')) this.pan(sp * 2, 0);
    if (K.has('KeyD') || K.has('ArrowRight')) this.pan(-sp * 2, 0);
    if (K.has('KeyR')) this.goal.pitch = clampPitch(this.goal.pitch + dt * 0.8);
    if (K.has('KeyF')) this.goal.pitch = clampPitch(this.goal.pitch - dt * 0.8);
    if (K.has('Equal') || K.has('NumpadAdd') || K.has('PageUp')) this.goal.dist = clampDist(this.goal.dist * (1 - dt * 1.5));
    if (K.has('Minus') || K.has('NumpadSubtract') || K.has('Digit6') || K.has('PageDown')) this.goal.dist = clampDist(this.goal.dist * (1 + dt * 1.5));
    // vue de gestion : inclinaison bornée pour garder l'effet maquette (les vues de suivi restent libres)
    if (this.mode === 'free' && this.goal.dist > 45) this.goal.pitch = Math.max(0.5, Math.min(1.25, this.goal.pitch));
    const k = 1 - Math.exp(-dt * 9);
    // seuls x et z suivent la cible demandée : l'altitude vient uniquement du sol. (L'attirer aussi vers goal.target.y,
    // souvent nul, faisait trembler l'image dès que le terrain était haut.)
    this.target.x += (this.goal.target.x - this.target.x) * k;
    this.target.z += (this.goal.target.z - this.target.z) * k;
    this.yaw += (this.goal.yaw - this.yaw) * k;
    this.pitch += (this.goal.pitch - this.pitch) * k;
    this.dist += (this.goal.dist - this.dist) * k;
    const gy = this.groundAt(this.target.x, this.target.z) + this.lift * Math.max(0, 1 - this.dist / 60) + this.air;
    if (this.placed) this.target.y += (gy - this.target.y) * k;
    else { this.target.y = gy; this.placed = true; }
    // focale : longue (quasi isométrique) en vue de gestion, normale de près et dans les vues « caméra »
    const close = this.mode === 'behind' || this.mode === 'side' || this.mode === 'tv' || this.mode === 'green';
    const u = close ? 1 : Math.max(0, Math.min(1, (70 - this.dist) / 45));
    const fGoal = ISO_FOV + (NEAR_FOV - ISO_FOV) * u * u * (3 - 2 * u);
    this.fov += (fGoal - this.fov) * k;
    if (Math.abs(fGoal - this.fov) < 0.01) this.fov = fGoal;
    this.camDist = this.dist * tanHalf(NEAR_FOV) / tanHalf(this.fov);
    const cd = this.camDist;
    const cp = Math.cos(this.pitch);
    this.cam.fov = this.fov;
    this.cam.position.set(this.target.x + Math.sin(this.yaw) * cp * cd, this.target.y + Math.sin(this.pitch) * cd, this.target.z + Math.cos(this.yaw) * cp * cd);
    // la caméra ne passe jamais sous le relief
    const floor = this.groundAt(this.cam.position.x, this.cam.position.z) + 2;
    if (this.cam.position.y < floor) this.cam.position.y = floor;
    this.cam.lookAt(this.target);
    this.cam.near = Math.max(0.3, cd - this.dist * 3);
    this.cam.far = Math.max(12000, cd + this.dist * 12);
    this.cam.updateProjectionMatrix();
  }

  resize(w: number, h: number) { this.cam.aspect = w / Math.max(1, h); this.cam.updateProjectionMatrix(); }
}

const snapYaw = (y: number) => Math.round(y / STEP) * STEP;
const clampPitch = (p: number) => Math.max(0.12, Math.min(1.5, p));
const clampDist = (d: number) => Math.max(6, Math.min(2300, d));
function clampTarget(t: THREE.Vector3) { t.x = Math.max(-50, Math.min(WORLD + 50, t.x)); t.z = Math.max(-50, Math.min(WORLD + 50, t.z)); }
