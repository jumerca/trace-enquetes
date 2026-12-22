// Masques lissés des surfaces de jeu : pour chaque matière, un champ adouci (flou gaussien approché) que le shader
// seuille pour obtenir des contours courbes et nets, sans escalier de grille. Un canal porte l'axe du trou le plus
// proche (orientation des tontes).
import type { GameState } from '../sim/state';
import { SN, SCELL } from '../sim/world';
import { Surf } from '../sim/surfaces';
import { DataUtils } from 'three';
import { route, mowLine, lateral } from '../sim/course';
import { AXES, findB } from '../sim/places';

/** lat : écart latéral à la ligne de tonte, en mètres (demi-précision) ; ses courbes de niveau sont les bandes de tonte */
export interface Masks { a: Uint8Array; b: Uint8Array; lat: Uint16Array }

/** flou boîte séparable (deux passes ≈ gaussien) sur un canal entrelacé */
function blur(src: Float32Array, n: number, r: number, passes: number) {
  const tmp = new Float32Array(src.length);
  let a = src, b = tmp;
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < n; j++) {
      let acc = 0; const row = j * n;
      for (let i = -r; i <= r; i++) acc += a[row + Math.min(n - 1, Math.max(0, i))];
      for (let i = 0; i < n; i++) {
        b[row + i] = acc / (2 * r + 1);
        acc += a[row + Math.min(n - 1, i + r + 1)] - a[row + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < n; i++) {
      let acc = 0;
      for (let j = -r; j <= r; j++) acc += b[Math.min(n - 1, Math.max(0, j)) * n + i];
      for (let j = 0; j < n; j++) {
        a[j * n + i] = acc / (2 * r + 1);
        acc += b[Math.min(n - 1, j + r + 1) * n + i] - b[Math.max(0, j - r) * n + i];
      }
    }
  }
  return a;
}

export function buildMasks(s: GameState, out?: Masks): Masks {
  const n = SN, N2 = n * n;
  const w = s.world;
  const ch: Float32Array[] = Array.from({ length: 7 }, () => new Float32Array(N2));
  // 0 fairway+practice, 1 green, 2 sable, 3 allée, 4 départ, 5 route/parking, 6 avant-green
  for (let k = 0; k < N2; k++) {
    switch (w.surf[k]) {
      case Surf.Fairway: case Surf.Range: ch[0][k] = 1; break;
      case Surf.Green: ch[1][k] = 1; ch[6][k] = 1; break;
      case Surf.Bunker: case Surf.Sand: ch[2][k] = 1; break;
      case Surf.Path: ch[3][k] = 1; break;
      case Surf.Tee: ch[4][k] = 1; ch[0][k] = 0.6; break;
      case Surf.Road: case Surf.Parking: ch[5][k] = 1; break;
      case Surf.Fringe: ch[6][k] = 1; break;
    }
  }
  const sm = ch.map((c, i) => blur(c, n, i === 3 || i === 5 ? 1 : 2, i === 3 ? 1 : 2));
  const a = out?.a ?? new Uint8Array(N2 * 4), b = out?.b ?? new Uint8Array(N2 * 4), lat = out?.lat ?? new Uint16Array(N2);
  // orientation : segment de trou le plus proche (angle 0..π)
  const segs: [number, number, number, number, number][] = [];
  for (const h of s.holes) { const pl = route(h); for (let i = 1; i < pl.length; i++) segs.push([pl[i - 1][0], pl[i - 1][1], pl[i][0], pl[i][1], Math.atan2(pl[i][1] - pl[i - 1][1], pl[i][0] - pl[i - 1][0])]); }
  const pr = findB(s, 'practice');
  // lignes de tonte arrondies, avec leur boîte englobante pour écarter vite les trous lointains
  const lines = s.holes.map((h) => { const pl = mowLine(h), xs = pl.map((p) => p[0]), zs = pl.map((p) => p[1]); return { pl, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; });
  const rangeAng = pr ? Math.atan2(AXES[pr.rot][1], AXES[pr.rot][0]) : 0;
  for (let k = 0; k < N2; k++) {
    const o = k * 4;
    a[o] = sm[0][k] * 255; a[o + 1] = sm[1][k] * 255; a[o + 2] = sm[2][k] * 255; a[o + 3] = sm[3][k] * 255;
    b[o] = sm[4][k] * 255; b[o + 1] = sm[5][k] * 255; b[o + 2] = sm[6][k] * 255;
    let ang = 0, off = 0;
    if (sm[0][k] > 0.01 || sm[1][k] > 0.01 || sm[4][k] > 0.01 || sm[6][k] > 0.01 || sm[2][k] > 0.01) {
      const x = ((k % n) + 0.5) * SCELL, z = (Math.floor(k / n) + 0.5) * SCELL;
      // practice, y compris ses bords adoucis : bandes droites dans l'axe
      if (pr && (w.surf[k] === Surf.Range || (w.surf[k] !== Surf.Fairway && nearRange(w.surf, k)))) { ang = rangeAng; off = (z - pr.z) * Math.cos(rangeAng) - (x - pr.x) * Math.sin(rangeAng); }
      else {
        let best = Infinity;
        for (const l of lines) {
          const ex = Math.max(l.x0 - x, 0, x - l.x1), ez = Math.max(l.z0 - z, 0, z - l.z1);
          if (ex * ex + ez * ez >= best) continue;
          const q = lateral(l.pl, x, z);
          if (q.d2 < best) { best = q.d2; off = q.lat; }
        }
        let bd = Infinity;
        for (const [ax, az, bx, bz, an] of segs) {
          const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
          const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
          const d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
          if (d < bd) { bd = d; ang = an; }
        }
      }
    }
    lat[k] = DataUtils.toHalfFloat(Math.max(-2000, Math.min(2000, off)));
    b[o + 3] = Math.round(((ang % Math.PI) + Math.PI) % Math.PI / Math.PI * 255);
  }
  return { a, b, lat };
}

/** une cellule de practice à moins de trois cellules ? */
function nearRange(surf: Uint8Array, k: number) {
  const i = k % SN, j = (k / SN) | 0;
  for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const x = i + a, z = j + b; if (x >= 0 && z >= 0 && x < SN && z < SN && surf[z * SN + x] === Surf.Range) return true; }
  return false;
}
