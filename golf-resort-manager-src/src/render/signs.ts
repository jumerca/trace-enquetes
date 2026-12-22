// Enseignes des bâtiments : pictogramme et nom dessinés sur une texture (une seule par enseigne différente), éclairées la nuit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SignIcon, SignLabel } from './buildings3d';

const cache = new Map<string, THREE.MeshLambertMaterial>();

/** pictogrammes dans un carré de côté 1 centré en (0, 0) */
function icon(g: CanvasRenderingContext2D, k: SignIcon) {
  const disc = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const poly = (c: string, ...p: number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  const bar = (c: string, x: number, y: number, w: number, h: number, r = 0.04) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  switch (k) {
    case 'ball': disc(0, -0.08, 0.32, '#FFFFFF'); for (const [x, y] of [[-0.12, -0.18], [0.04, -0.22], [-0.02, -0.06], [0.14, -0.1], [-0.16, -0.02], [0.08, 0.06]]) disc(x, y, 0.035, '#C9D6E2'); poly('#FFC93C', -0.15, 0.26, 0.15, 0.26, 0.04, 0.46, -0.04, 0.46); break;
    case 'flag': bar('#FFFFFF', -0.2, -0.42, 0.07, 0.86); poly('#FFC93C', -0.13, -0.4, 0.34, -0.2, -0.13, 0.0); g.fillStyle = '#FFFFFF'; g.beginPath(); g.ellipse(-0.05, 0.4, 0.34, 0.07, 0, 0, Math.PI * 2); g.fill(); break;
    case 'fork': bar('#FFFFFF', -0.23, -0.05, 0.09, 0.48); for (const x of [-0.33, -0.215, -0.1]) bar('#FFFFFF', x, -0.42, 0.055, 0.3); bar('#FFFFFF', -0.33, -0.18, 0.285, 0.13, 0.06); bar('#FFFFFF', 0.16, -0.05, 0.09, 0.48); g.fillStyle = '#FFFFFF'; g.beginPath(); g.ellipse(0.2, -0.2, 0.12, 0.24, 0, 0, Math.PI * 2); g.fill(); break;
    case 'cart': bar('#FFFFFF', -0.32, -0.36, 0.6, 0.08); bar('#FFFFFF', -0.27, -0.32, 0.05, 0.4); bar('#FFFFFF', 0.17, -0.32, 0.05, 0.4); bar('#FFFFFF', -0.38, 0.02, 0.76, 0.22, 0.09); disc(-0.2, 0.27, 0.12, '#3A3F4B'); disc(0.22, 0.27, 0.12, '#3A3F4B'); disc(-0.2, 0.27, 0.05, '#FFFFFF'); disc(0.22, 0.27, 0.05, '#FFFFFF'); break;
    case 'cup': poly('#FFFFFF', -0.24, -0.16, 0.24, -0.16, 0.16, 0.42, -0.16, 0.42); bar('#FFFFFF', -0.29, -0.24, 0.58, 0.1, 0.05); g.save(); g.rotate(0.22); bar('#FFC93C', 0.0, -0.5, 0.07, 0.3); g.restore(); break;
    case 'mug': bar('#FFFFFF', -0.28, -0.2, 0.42, 0.52, 0.08); g.strokeStyle = '#FFFFFF'; g.lineWidth = 0.08; g.beginPath(); g.arc(0.16, 0.05, 0.14, -Math.PI / 2, Math.PI / 2); g.stroke(); for (const x of [-0.18, -0.04]) bar('#FFFFFF', x, -0.42, 0.05, 0.16); break;
    case 'wrench': g.save(); g.rotate(Math.PI / 4); bar('#FFFFFF', -0.07, -0.22, 0.14, 0.6, 0.07); g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(0, -0.26, 0.2, -Math.PI * 0.28, Math.PI * 1.28); g.lineTo(-0.06, -0.24); g.lineTo(0.06, -0.24); g.closePath(); g.fill(); g.restore(); break;
    case 'drop': g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(0, -0.42); g.bezierCurveTo(0.12, -0.18, 0.28, -0.02, 0.28, 0.16); g.arc(0, 0.16, 0.28, 0, Math.PI); g.bezierCurveTo(-0.28, -0.02, -0.12, -0.18, 0, -0.42); g.fill(); break;
    case 'bolt': poly('#FFFFFF', 0.08, -0.42, -0.26, 0.08, -0.03, 0.08, -0.1, 0.42, 0.26, -0.1, 0.03, -0.1); break;
  }
}

function draw(c: HTMLCanvasElement, l: SignLabel) {
  const g = c.getContext('2d')!, W = c.width, H = c.height;
  // fond uni, plus clair en haut (deux aplats francs, sans dégradé)
  g.fillStyle = l.color; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(0, 0, W, H * 0.42);
  const s = H * 0.74, hasIcon = l.icon !== 'none';
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
  let px = H * 0.66;
  const room = W - H * 0.36 - (hasIcon && l.text ? s * 0.95 : 0);
  g.font = `700 ${px}px Fredoka, Outfit, sans-serif`;
  const tw0 = g.measureText(l.text).width;
  if (tw0 > room) { px *= room / tw0; g.font = `700 ${px}px Fredoka, Outfit, sans-serif`; }
  const tw = g.measureText(l.text).width, gap = l.text && hasIcon ? H * 0.12 : 0, total = tw + gap + (hasIcon ? s * 0.8 : 0);
  let x = (W - total) / 2;
  if (hasIcon) { g.save(); g.translate(x + s * 0.4, H / 2); g.scale(s, s); icon(g, l.icon); g.restore(); x += s * 0.8 + gap; }
  g.strokeStyle = 'rgba(20,30,60,0.55)'; g.lineWidth = px * 0.16; g.strokeText(l.text, x, H * 0.54);
  g.fillStyle = '#FFFFFF'; g.fillText(l.text, x, H * 0.54);
}

export function signMaterial(l: SignLabel): THREE.MeshLambertMaterial {
  const key = [l.text, l.icon, l.color, l.w, l.h].join('|');
  const known = cache.get(key);
  if (known) return known;
  const c = document.createElement('canvas');
  c.height = 128; c.width = Math.max(64, Math.round((128 * l.w) / l.h));
  draw(c, l);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshLambertMaterial({ map: t, emissive: '#FFFFFF', emissiveMap: t, emissiveIntensity: 0.25 });
  cache.set(key, m);
  // la police peut arriver après la première image : on redessine alors le texte
  document.fonts?.load('700 64px Fredoka', l.text || 'A').then(() => { draw(c, l); t.needsUpdate = true; }).catch(() => undefined);
  return m;
}

/** night : 0 le jour, 1 en pleine nuit */
export function lightSigns(night: number) { for (const m of cache.values()) m.emissiveIntensity = 0.25 + night * 0.65; }

/** halos de lumière au sol sous les lampes */
export function poolMaterial() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,214,130,1)'); gr.addColorStop(0.5, 'rgba(255,190,100,0.45)'); gr.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
}
export function lightPools(pools: { p: THREE.Vector3; r: number }[], mat: THREE.Material) {
  const g = mergeGeometries(pools.map(({ p, r }) => new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2).translate(p.x, 0, p.z)))!;
  const m = new THREE.Mesh(g, mat); m.renderOrder = 3;
  return m;
}
