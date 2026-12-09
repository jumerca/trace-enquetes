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
const HARD = new Set<number>([Surf.Bunker, Surf.Sand, Surf.Path, Surf.Road, Surf.Parking]);
const sm = (t: number) => { const u = clamp((t - 0.5) * 1.6 + 0.5, 0, 1); return u * u * (3 - 2 * u); };
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** couleur « dessin animé » : saturation et clarté relevées (teinte conservée, chaque environnement garde son caractère) */
export function vivid(c: RGB, sat: number, light: number, hue = 0): RGB {
  const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < 1e-6) return [c[0] * light, c[1] * light, c[2] * light];
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = h / 6 + hue; h -= Math.floor(h);
  const s0 = d / (1 - Math.abs(2 * l - 1)), S = clamp(s0 * sat, 0, 1), L = clamp(l * light, 0, 1);
  const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs(((h * 6) % 2) - 1)), m = L - C / 2;
  const k = Math.floor(h * 6) % 6, [R, G, B] = k === 0 ? [C, X, 0] : k === 1 ? [X, C, 0] : k === 2 ? [0, C, X] : k === 3 ? [0, X, C] : k === 4 ? [X, 0, C] : [C, 0, X];
  return [(R + m) * 255, (G + m) * 255, (B + m) * 255];
}

/** roughK : teinte du semi-rough relative à la prairie (le shader la dessine avec un contour net, canal alpha) */
export interface TexResult { data: Uint8Array; size: number; roughK: RGB }
/** pour chaque texel : trou le plus proche et nature du gazon tondu (0 aucun, 1 fairway/départ, 2 green, 3 practice) */
export interface TurfMap { hole: Int16Array; kind: Uint8Array }

/** santé du gazon (canal alpha) seule : rapide, à chaque tonte ou chaque jour, sans recalculer les couleurs */
export function writeTurfHealth(s: GameState, data: Uint8Array, turf: TurfMap) {
  const holes = s.holes;
  const hv = holes.map((h) => {
    const mowed = (h as { mowed?: number }).mowed;
    const fresh = mowed !== undefined ? clamp(1 - (s.time.day - mowed) / 5, 0.6, 1) : 0.8;
    return [Math.max(8, Math.round(255 * clamp(h.cond.fairway / 100, 0, 1) * fresh)), Math.max(8, Math.round(255 * clamp(h.cond.green / 100, 0, 1) * fresh))];
  });
  const n = turf.kind.length;
  for (let p = 0; p < n; p++) {
    const k = turf.kind[p];
    if (k === 0) continue;
    if (k === 3) { data[p * 4 + 3] = 230; continue; }
    const h = turf.hole[p];
    data[p * 4 + 3] = h >= 0 && hv[h] ? hv[h][k - 1] : 204;
  }
}

/** santé du gazon par trou, [fairway, green] de 0 à 1 : envoyée au shader comme simple tableau de valeurs */
export const MAX_HOLES = 64;
export function turfHealthValues(s: GameState, out: Float32Array) {
  out.fill(0.8);
  s.holes.forEach((h, k) => {
    if (k >= MAX_HOLES) return;
    const mowed = (h as { mowed?: number }).mowed;
    const fresh = mowed !== undefined ? clamp(1 - (s.time.day - mowed) / 5, 0.6, 1) : 0.8;
    out[k * 2] = Math.max(8, 255 * clamp(h.cond.fairway / 100, 0, 1) * fresh) / 255;
    out[k * 2 + 1] = Math.max(8, 255 * clamp(h.cond.green / 100, 0, 1) * fresh) / 255;
  });
  return out;
}

/** carte fixe des gazons tondus : R = numéro du trou + 1, G = nature (0 aucun, 1 fairway/départ, 2 green, 3 practice) */
export function writeTurfIndex(turf: TurfMap, out: Uint8Array) {
  const n = turf.kind.length;
  for (let p = 0; p < n; p++) { const k = turf.kind[p]; out[p * 4] = k === 0 || k === 3 ? 0 : Math.min(255, turf.hole[p] + 1); out[p * 4 + 1] = k; }
  return out;
}

export function buildTerrainTexture(s: GameState, size: number, out?: Uint8Array, turf?: TurfMap): TexResult {
  const env = envById(s.envId);
  const P = env.palette;
  const se = season(s.time.day);
  const w = s.world;
  const data = out && out.length === size * size * 4 ? out : new Uint8Array(size * size * 4);
  // teintes saisonnières de l'herbe naturelle
  const seasonTint: Record<string, RGB> = { printemps: [1.0, 1.04, 0.92], 'été': [1.06, 1.02, 0.86], automne: [1.08, 0.98, 0.82], hiver: [0.92, 0.95, 0.9] };
  const tint = seasonTint[se];
  const dryness = se === 'été' ? clamp((env.climate.temp[6] - 20) / 8, 0, 1) * 0.55 : se === 'hiver' ? 0.25 : 0;
  // herbe franche et lumineuse (style dessin animé) ; la saison et le climat ne font que la nuancer
  // (teinte légèrement poussée vers le vert franc, moins jaune)
  const meadow = vivid(mix(hex(P.meadow), hex(P.meadowDry), dryness * 0.7), 1.0, 1.06, 0.035);
  const roughC = vivid(mix(hex(P.rough), hex(P.meadowDry), dryness * 0.3), 1.0, 0.98, 0.03);
  const roughK: RGB = [roughC[0] / meadow[0], roughC[1] / meadow[1], roughC[2] / meadow[2]];
  // le semi-rough prend ici la couleur de la prairie : le shader le teinte d'après le canal alpha, avec un bord net
  const C: Record<number, RGB> = {
    [Surf.Meadow]: meadow, [Surf.Rough]: meadow, [Surf.Fairway]: [104, 186, 74], [Surf.Green]: [92, 204, 92], [Surf.Fringe]: [96, 192, 80], [Surf.Tee]: [100, 194, 82],
    [Surf.Bunker]: hex(P.sand), [Surf.Water]: mix(mix(hex(P.soil), hex(P.sand), 0.55), hex(P.rough), 0.25), // berges et lit : terre et herbe, jamais de bleu peint sur la rive
    [Surf.Path]: [236, 220, 184], [Surf.Road]: [84, 92, 108], [Surf.Forest]: mix(roughC, [60, 110, 50], 0.35), [Surf.Rock]: vivid(hex(P.rock), 1.1, 1.08),
    [Surf.Flowers]: mix(meadow, [110, 180, 70], 0.3), [Surf.DeepRough]: vivid(mix([150, 162, 80], hex(P.meadowDry), 0.3), 1.2, 1.04), [Surf.Parking]: [100, 108, 122], [Surf.Sand]: vivid(hex(P.sand), 1.3, 1.04), [Surf.Range]: [124, 200, 84],
  };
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
    // les surfaces « dures » (sable, chemins, routes) sont dessinées nettes par le shader : ici on ne mélange
    // que les gazons, sans halo de sable ou de gravier autour des bunkers et des chemins
    // les gazons tondus sont aussi dessinés par le shader (masques nets) : la texture garde dessous la couleur du
    // rough voisin, sans halo clair autour des greens et des fairways
    const TURFC = (q: number) => q === Surf.Fairway || q === Surf.Green || q === Surf.Fringe || q === Surf.Tee || q === Surf.Range;
    const hard = (q: number) => HARD.has(q) || TURFC(q);
    const soft = [s00, s10, s01, s11].find((q) => !hard(q)) ?? Surf.Rough;
    const cc = (q: number) => C[hard(q) ? soft : q] ?? meadow;
    if (pure && !hard(sf)) c = C[sf] ?? meadow;
    else {
      const a = cc(s00), b = cc(s10), d = cc(s01), e = cc(s11);
      c = [a[0] * w00 + b[0] * w10 + d[0] * w01 + e[0] * w11, a[1] * w00 + b[1] * w10 + d[1] * w01 + e[1] * w11, a[2] * w00 + b[2] * w10 + d[2] * w01 + e[2] * w11];
    }
    // canal alpha : présence du semi-rough (et des gazons qu'il entoure), champ lissé que le shader seuille
    const RG = (q: number) => q === Surf.Rough || TURFC(q) || q === Surf.Bunker;
    let stripe = Math.round(255 * ((RG(s00) ? w00 : 0) + (RG(s10) ? w10 : 0) + (RG(s01) ? w01 : 0) + (RG(s11) ? w11 : 0)));
    const n1 = valueNoise(x * 0.08, z * 0.08, 3), n2 = valueNoise(x * 0.5, z * 0.5, 4), n3 = hash2(i, j, 5);
    // variations douces : de grandes plaques, très peu de grain (aplats propres)
    let k = 1 + (n1 - 0.5) * 0.1 + (n2 - 0.5) * 0.04 + (n3 - 0.5) * 0.02;
    const grassy = sf === Surf.Meadow || sf === Surf.Rough || sf === Surf.Forest || sf === Surf.Flowers || sf === Surf.DeepRough;
    const TURF = (q: number) => q === Surf.Fairway || q === Surf.Green || q === Surf.Fringe || q === Surf.Tee;
    // la santé du gazon est aussi écrite un peu au-delà des zones tondues (pas de liseré au bord)
    // le practice est vu « en bonne santé » un peu au-delà de son bord (pas de dents de scie le long du contour lissé)
    const nearSurf = (q: number) => {
      if (s00 === q || s10 === q || s01 === q || s11 === q) return true;
      for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]]) {
        const ii = Math.min(SN - 1, Math.max(0, i0 + ox)), jj = Math.min(SN - 1, Math.max(0, j0 + oz));
        if (w.surf[jj * SN + ii] === q) return true;
      }
      return false;
    };
    let nearTurf = TURF(s00) || TURF(s10) || TURF(s01) || TURF(s11);
    if (!nearTurf) for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]]) {
      const ii = Math.min(SN - 1, Math.max(0, i0 + ox)), jj = Math.min(SN - 1, Math.max(0, j0 + oz));
      if (TURF(w.surf[jj * SN + ii])) { nearTurf = true; break; }
    }
    if (nearTurf) {
      // canal alpha = santé du gazon tondu du trou le plus proche (le shader en déduit sa couleur, avec des bords nets)
      let best = -1, bd = 70;
      for (let h = 0; h < holes.length; h++) { const p = projectOnRoute(routes[h], [x, z]); if (p.off < bd) { bd = p.off; best = h; } }
      const turfAt = TURF(sf) ? sf : [s00, s10, s01, s11].find(TURF) ?? Surf.Fairway;
      const hc = best >= 0 ? holes[best].cond : { green: 80, fairway: 80 };
      const cond = turfAt === Surf.Green || turfAt === Surf.Fringe ? hc.green : hc.fairway;
      const mowed = best >= 0 ? (holes[best] as { mowed?: number }).mowed : undefined;
      const fresh = mowed !== undefined ? clamp(1 - (s.time.day - mowed) / 5, 0.6, 1) : 0.8;
      void cond; void fresh;
      if (turf) { turf.hole[j * size + i] = best; turf.kind[j * size + i] = turfAt === Surf.Green || turfAt === Surf.Fringe ? 2 : 1; }
      if (TURF(sf)) k = 1 + (n1 - 0.5) * 0.05 + (n3 - 0.5) * 0.025;
    } else if (nearSurf(Surf.Range)) { if (turf) turf.kind[j * size + i] = 3; }
    else if (turf) turf.kind[j * size + i] = 0;
    if (grassy) {
      c = [c[0] * tint[0], c[1] * tint[1], c[2] * tint[2]];
      // prairie vivante : grandes plaques plus claires ou plus sombres, zones plus sèches et dorées
      const n0 = valueNoise(x * 0.025, z * 0.025, 7), hz = valueNoise(x * 0.012 + 9, z * 0.012, 8);
      k *= 0.94 + n0 * 0.12;
      c = mix(c, [c[0] * 1.12, c[1] * 1.05, c[2] * 0.8], clamp((hz - 0.45) * 1.6, 0, 0.35));
    }
    // massifs fleuris : les fleurs sont des touffes en relief (végétation), le sol reste un vert de prairie un peu plus frais

    if (sf === Surf.Forest) { const d = hash2(Math.floor(x / 2), Math.floor(z / 2), 21); if (d > 0.85) c = mix(c, [130, 104, 66], 0.35); }
    if (sf === Surf.Bunker || sf === Surf.Sand) k = 1 + (n2 - 0.5) * 0.06 + (n3 - 0.5) * 0.06;
    if (sf === Surf.Road || sf === Surf.Parking) k = 1 + (n3 - 0.5) * 0.08;
    if (sf === Surf.Path) k = 1 + (n3 - 0.5) * 0.06 + (n2 - 0.5) * 0.04;
    // berges : la terre apparaît au bord de l'eau
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    if (sf !== Surf.Water && ci > 0 && cj > 0 && ci < N - 1 && cj < N - 1) {
      const wl = w.water[cj * N + ci + 1] !== NO_WATER || w.water[cj * N + ci - 1] !== NO_WATER || w.water[(cj + 1) * N + ci] !== NO_WATER || w.water[(cj - 1) * N + ci] !== NO_WATER;
      void wl;
    }
    let r = c[0] * k, g = c[1] * k, b = c[2] * k;
    // neige en plaques
    if (snow > 0 && sf !== Surf.Water && sf !== Surf.Road) {
      const t = clamp((snow * 1.4 - (1 - n1) * 0.6 - n2 * 0.2) * 2.2, 0, 1);
      r += (245 - r) * t; g += (248 - g) * t; b += (252 - b) * t;
      if (t > 0.5) { stripe = 0; if (turf) turf.kind[j * size + i] = 0; }
    }
    // hors du domaine : légèrement désaturé
    if (!ownedAt(w, x, z)) { const l = (r + g + b) / 3; r = (r * 0.8 + l * 0.2) * 0.93; g = (g * 0.8 + l * 0.2) * 0.93; b = (b * 0.8 + l * 0.2) * 0.93; }
    const o = (j * size + i) * 4;
    data[o] = clamp(r, 0, 255); data[o + 1] = clamp(g, 0, 255); data[o + 2] = clamp(b, 0, 255); data[o + 3] = stripe;
  }
  void ratio;
  return { data, size, roughK };
}
