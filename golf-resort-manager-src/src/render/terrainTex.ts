// Texture couleur du terrain générée depuis la grille de surfaces : contours organiques, variations de teinte,
// saisons, état d'entretien de chaque trou, neige, zones hors domaine désaturées. Canal alpha = tontes rayées.
import { valueNoise, hash2, clamp } from '../core/rng';
import { Surf } from '../sim/surfaces';
import type { GameState } from '../sim/state';
import { SN, SCELL, WORLD, ownedAt, N, CELL, NO_WATER } from '../sim/world';
import { envById } from '../data/environments';
import { season } from '../sim/calendar';
import { route, projectOnRoute } from '../sim/course';

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const sm = (t: number) => { const u = clamp((t - 0.5) * 1.6 + 0.5, 0, 1); return u * u * (3 - 2 * u); };
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export interface TexResult { data: Uint8Array; size: number }

export function buildTerrainTexture(s: GameState, size: number, out?: Uint8Array): TexResult {
  const env = envById(s.envId);
  const P = env.palette;
  const se = season(s.time.day);
  const w = s.world;
  const data = out && out.length === size * size * 4 ? out : new Uint8Array(size * size * 4);
  // teintes saisonnières de l'herbe naturelle
  const seasonTint: Record<string, RGB> = { printemps: [1.0, 1.04, 0.92], 'été': [1.06, 1.02, 0.86], automne: [1.08, 0.98, 0.82], hiver: [0.92, 0.95, 0.9] };
  const tint = seasonTint[se];
  const dryness = se === 'été' ? clamp((env.climate.temp[6] - 20) / 8, 0, 1) * 0.55 : se === 'hiver' ? 0.25 : 0;
  const meadow = mix(mix(hex(P.meadow), hex(P.meadowDry), dryness), [118, 128, 70], 0.32);
  const C: Record<number, RGB> = {
    [Surf.Meadow]: meadow, [Surf.Rough]: mix(mix(hex(P.rough), hex(P.meadowDry), dryness * 0.5), [70, 110, 50], 0.25), [Surf.Fairway]: [104, 186, 74], [Surf.Green]: [92, 204, 92], [Surf.Fringe]: [96, 192, 80], [Surf.Tee]: [100, 194, 82],
    [Surf.Bunker]: hex(P.sand), [Surf.Water]: hex(P.deepWater), [Surf.Path]: [205, 190, 158], [Surf.Road]: [88, 91, 96], [Surf.Forest]: [76, 98, 52], [Surf.Rock]: hex(P.rock),
    [Surf.Flowers]: mix(meadow, [90, 140, 60], 0.3), [Surf.DeepRough]: mix([150, 152, 86], hex(P.meadowDry), 0.3), [Surf.Parking]: [112, 114, 118], [Surf.Sand]: hex(P.sand), [Surf.Range]: [104, 176, 76],
  };
  const dead: RGB = [168, 160, 92];
  const holes = s.holes;
  const routes = holes.map((h) => route(h));
  const snow = s.snowCover;
  const ratio = SN / size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = ((i + 0.5) / size) * WORLD, z = ((j + 0.5) / size) * WORLD;
    // contour organique : position d'échantillonnage légèrement perturbée
    const jx = (valueNoise(x * 0.35, z * 0.35, 11) - 0.5) * 1.7, jz = (valueNoise(x * 0.35 + 50, z * 0.35, 12) - 0.5) * 1.7;
    // mélange bilinéaire adouci des 4 surfaces voisines : contours lisses, sans escalier
    const fx = (x + jx) / SCELL - 0.5, fz = (z + jz) / SCELL - 0.5;
    const i0 = Math.max(0, Math.min(SN - 2, Math.floor(fx))), j0 = Math.max(0, Math.min(SN - 2, Math.floor(fz)));
    const tx = sm(clamp(fx - i0, 0, 1)), tz = sm(clamp(fz - j0, 0, 1));
    const s00 = w.surf[j0 * SN + i0], s10 = w.surf[j0 * SN + i0 + 1], s01 = w.surf[(j0 + 1) * SN + i0], s11 = w.surf[(j0 + 1) * SN + i0 + 1];
    const w00 = (1 - tx) * (1 - tz), w10 = tx * (1 - tz), w01 = (1 - tx) * tz, w11 = tx * tz;
    let sf = s00, bw = w00;
    if (w10 > bw) { sf = s10; bw = w10; } if (w01 > bw) { sf = s01; bw = w01; } if (w11 > bw) { sf = s11; bw = w11; }
    const pure = s00 === s10 && s00 === s01 && s00 === s11;
    let c: RGB;
    if (pure) c = C[sf] ?? meadow;
    else {
      const a = C[s00] ?? meadow, b = C[s10] ?? meadow, d = C[s01] ?? meadow, e = C[s11] ?? meadow;
      c = [a[0] * w00 + b[0] * w10 + d[0] * w01 + e[0] * w11, a[1] * w00 + b[1] * w10 + d[1] * w01 + e[1] * w11, a[2] * w00 + b[2] * w10 + d[2] * w01 + e[2] * w11];
    }
    let stripe = 0;
    const n1 = valueNoise(x * 0.08, z * 0.08, 3), n2 = valueNoise(x * 0.5, z * 0.5, 4), n3 = hash2(i, j, 5);
    let k = 1 + (n1 - 0.5) * 0.14 + (n2 - 0.5) * 0.08 + (n3 - 0.5) * 0.05;
    const grassy = sf === Surf.Meadow || sf === Surf.Rough || sf === Surf.Forest || sf === Surf.Flowers || sf === Surf.DeepRough;
    if (sf === Surf.Fairway || sf === Surf.Green || sf === Surf.Fringe || sf === Surf.Tee) {
      // état d'entretien du trou le plus proche
      let best = -1, bd = 60;
      for (let h = 0; h < holes.length; h++) { const p = projectOnRoute(routes[h], [x, z]); if (p.off < bd) { bd = p.off; best = h; } }
      if (best >= 0) {
        const hc = holes[best].cond;
        const cond = sf === Surf.Green || sf === Surf.Fringe ? hc.green : hc.fairway;
        c = mix(c, dead, clamp((70 - cond) / 70, 0, 0.85));
        const mowed = (holes[best] as { mowed?: number }).mowed;
        const fresh = mowed !== undefined ? clamp(1 - (s.time.day - mowed) / 4, 0.25, 1) : 0.45;
        stripe = sf === Surf.Green ? 255 : sf === Surf.Fringe ? 0 : Math.round(128 * fresh * clamp(cond / 80, 0.2, 1));
      }
      k = 1 + (n1 - 0.5) * 0.05 + (n3 - 0.5) * 0.025;
    } else if (sf === Surf.Range) stripe = 110;
    if (grassy) c = [c[0] * tint[0], c[1] * tint[1], c[2] * tint[2]];
    if (sf === Surf.Flowers) {
      const fl = hash2(Math.floor(x * 1.6), Math.floor(z * 1.6), 9);
      if (fl > 0.72) c = fl > 0.93 ? [236, 236, 228] : fl > 0.86 ? [220, 74, 92] : fl > 0.79 ? [244, 196, 60] : [150, 96, 196];
    }
    if (sf === Surf.Forest) { const d = hash2(Math.floor(x), Math.floor(z), 21); if (d > 0.7) c = mix(c, [110, 84, 52], 0.5); }
    if (sf === Surf.Bunker || sf === Surf.Sand) k = 1 + (n2 - 0.5) * 0.06 + (n3 - 0.5) * 0.06;
    if (sf === Surf.Road || sf === Surf.Parking) k = 1 + (n3 - 0.5) * 0.08;
    if (sf === Surf.Path) k = 1 + (n3 - 0.5) * 0.16 + (n2 - 0.5) * 0.06;
    // berges : la terre apparaît au bord de l'eau
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    if (sf !== Surf.Water && ci > 0 && cj > 0 && ci < N - 1 && cj < N - 1) {
      const wl = w.water[cj * N + ci + 1] !== NO_WATER || w.water[cj * N + ci - 1] !== NO_WATER || w.water[(cj + 1) * N + ci] !== NO_WATER || w.water[(cj - 1) * N + ci] !== NO_WATER;
      if (wl && grassy) c = mix(c, hex(P.soil), 0.35 + n2 * 0.3);
    }
    let r = c[0] * k, g = c[1] * k, b = c[2] * k;
    // neige en plaques
    if (snow > 0 && sf !== Surf.Water && sf !== Surf.Road) {
      const t = clamp((snow * 1.4 - (1 - n1) * 0.6 - n2 * 0.2) * 2.2, 0, 1);
      r += (245 - r) * t; g += (248 - g) * t; b += (252 - b) * t;
      if (t > 0.5) stripe = 0;
    }
    // hors du domaine : légèrement désaturé
    if (!ownedAt(w, x, z)) { const l = (r + g + b) / 3; r = (r * 0.8 + l * 0.2) * 0.93; g = (g * 0.8 + l * 0.2) * 0.93; b = (b * 0.8 + l * 0.2) * 0.93; }
    const o = (j * size + i) * 4;
    data[o] = clamp(r, 0, 255); data[o + 1] = clamp(g, 0, 255); data[o + 2] = clamp(b, 0, 255); data[o + 3] = stripe;
  }
  void ratio;
  return { data, size };
}
