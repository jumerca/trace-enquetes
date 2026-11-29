// Analyse automatique du parcours par simulation : évaluation (course rating / slope), difficulté de chaque trou,
// jouabilité, sécurité et cohérence, conseils de l'architecte.
import { Rng } from '../core/rng';
import { generateGolfer } from './golfer';
import { playHole, ShotEnv } from './golf';
import type { GameState } from './state';
import { courseHoles } from './state';
import { Hole, holeLength, autoPar, route, pointAlong, polyLen, dist } from './course';
import { surfAt, heightAt, waterAt, NO_WATER, ownedAt } from './world';
import { Surf } from './surfaces';
import { stimpOf } from './flights';

export interface HoleReport {
  id: number; number: number; par: number; length: number; drop: number; scratch: number; bogey: number; index: number; fairwayW: number; water: boolean; bunkers: number; issues: string[];
}
export interface CourseReport { cr: number; slope: number; bogey: number; par: number; length: number; holes: HoleReport[]; advice: string[]; quality: number }

/** fait jouer un golfeur « scratch » et un golfeur « bogey » plusieurs fois sur chaque trou */
export function analyzeCourse(s: GameState, rounds = 14): CourseReport {
  const rng = new Rng(4242);
  const holes = courseHoles(s);
  const scratch = generateGolfer(rng, -1, 'occasional', { hcp: 0 });
  const bogey = generateGolfer(rng, -2, 'occasional', { hcp: 20 });
  for (const k of Object.keys(scratch.attrs) as (keyof typeof scratch.attrs)[]) { scratch.attrs[k] = 82; bogey.attrs[k] = 56; }
  scratch.personality.risk = bogey.personality.risk = 0.5;
  const reports: HoleReport[] = [];
  for (const h of holes) {
    let sc = 0, bg = 0;
    for (let r = 0; r < rounds; r++) {
      const env: ShotEnv = { w: s.world, hole: h, wind: { speed: 3.5, dir: r }, wet: 0.25, stimp: stimpOf(s, h.cond.green), pressure: 0, proRules: false, rng };
      sc += playHole(scratch, env).strokes;
      bg += playHole(bogey, env).strokes;
    }
    reports.push({ ...holeFacts(s, h), scratch: sc / rounds, bogey: bg / rounds, index: 0 });
  }
  // index de difficulté : écart moyen au par du golfeur bogey
  [...reports].sort((a, b) => (b.bogey - b.par) - (a.bogey - a.par)).forEach((r, i) => { r.index = i + 1; });
  const par = reports.reduce((a, r) => a + r.par, 0);
  const k = 18 / Math.max(1, holes.length);
  const cr = reports.reduce((a, r) => a + r.scratch, 0) * k;
  const br = reports.reduce((a, r) => a + r.bogey, 0) * k;
  const slope = Math.round(Math.max(55, Math.min(155, (br - cr) * 5.381)));
  const length = reports.reduce((a, r) => a + r.length, 0);
  const advice = architectAdvice(s, reports);
  const issues = reports.reduce((a, r) => a + r.issues.length, 0);
  const quality = Math.max(0, Math.min(100, 55 + (slope - 110) * 0.25 + Math.min(10, (length - 2400) / 120) - issues * 4 + reports.filter((r) => r.water).length * 2));
  s.rating = { cr: Math.round(cr * 10) / 10, slope, bogey: Math.round(br * 10) / 10, day: s.time.day, perHole: reports.map((r) => r.index) };
  return { cr: Math.round(cr * 10) / 10, slope, bogey: br, par, length, holes: reports, advice, quality: Math.round(quality) };
}

function holeFacts(s: GameState, h: Hole): Omit<HoleReport, 'scratch' | 'bogey' | 'index'> {
  const w = s.world;
  const len = holeLength(h);
  const pl = route(h);
  const issues: string[] = [];
  if (surfAt(w, h.tee[0], h.tee[1]) !== Surf.Tee) issues.push('Le départ n\'est pas sur une aire de départ tondue.');
  if (surfAt(w, h.pin[0], h.pin[1]) !== Surf.Green) issues.push('Le drapeau n\'est pas sur un green.');
  if (autoPar(len) !== h.par) issues.push(`Longueur de ${Math.round(len)} m inhabituelle pour un par ${h.par} (par ${autoPar(len)} conseillé).`);
  let water = false, fw = 0, n = 0, ob = 0;
  for (let d = 0; d < polyLen(pl); d += 8) {
    const p = pointAlong(pl, d);
    if (waterAt(w, p[0], p[1]) !== NO_WATER) water = true;
    if (!ownedAt(w, p[0] + 25, p[1]) || !ownedAt(w, p[0] - 25, p[1]) || !ownedAt(w, p[0], p[1] + 25) || !ownedAt(w, p[0], p[1] - 25)) ob++;
    if (d > 100 && d < len - 40) {
      // largeur de fairway mesurée perpendiculairement
      let c = 0; for (let o = -30; o <= 30; o += 2) if (surfAt(w, p[0] + o * 0.7, p[1] + o * 0.7) === Surf.Fairway) c++;
      fw += c * 2; n++;
    }
  }
  if (ob > 3) issues.push('Hors limites très proche du couloir de jeu.');
  // sécurité : un autre trou trop proche de la zone d'impact du drive
  const landing = pointAlong(pl, Math.min(230, len * 0.7));
  for (const o of courseHoles(s)) if (o.id !== h.id) {
    const opl = route(o);
    for (let d = 0; d < polyLen(opl); d += 15) if (dist(pointAlong(opl, d), landing) < 32) { issues.push(`Danger : le trou n°${o.number} passe dans la zone de réception des drives.`); d = 1e9; }
  }
  let bunkers = 0;
  for (let a = 0; a < 6.28; a += 0.5) if (surfAt(w, h.green[0] + Math.cos(a) * (h.greenR + 5), h.green[1] + Math.sin(a) * (h.greenR + 5)) === Surf.Bunker) bunkers++;
  const drop = heightAt(w, h.green[0], h.green[1]) - heightAt(w, h.tee[0], h.tee[1]);
  return { id: h.id, number: h.number, par: h.par, length: Math.round(len), drop: Math.round(drop * 10) / 10, fairwayW: n ? Math.round(fw / n) : 0, water, bunkers, issues };
}

function architectAdvice(s: GameState, r: HoleReport[]): string[] {
  const out: string[] = [];
  const easy = r.filter((x) => x.scratch < x.par - 0.15);
  const hard = r.filter((x) => x.bogey > x.par + 2.1);
  if (easy.length) out.push(`Trou${easy.length > 1 ? 's' : ''} ${easy.map((x) => 'n°' + x.number).join(', ')} trop facile${easy.length > 1 ? 's' : ''} pour les bons joueurs : ajoutez un bunker de fairway ou rétrécissez la zone d'impact.`);
  if (hard.length) out.push(`Trou${hard.length > 1 ? 's' : ''} ${hard.map((x) => 'n°' + x.number).join(', ')} très punitif${hard.length > 1 ? 's' : ''} pour les amateurs : élargissez le fairway ou ajoutez un départ avancé.`);
  const pars3 = r.filter((x) => x.par === 3).length, pars5 = r.filter((x) => x.par === 5).length;
  if (pars3 === 0) out.push('Aucun par 3 : un parcours équilibré en compte deux par neuf trous.');
  if (pars5 === 0 && r.length >= 9) out.push('Aucun par 5 : un long trou offre des occasions de birdie appréciées.');
  if (!r.some((x) => x.water)) out.push('Aucun obstacle d\'eau : un étang devant un green donne du caractère au parcours.');
  const narrow = r.filter((x) => x.par > 3 && x.fairwayW > 0 && x.fairwayW < 22);
  if (narrow.length) out.push(`Fairways étroits (${narrow.map((x) => 'n°' + x.number).join(', ')}) : beaucoup de balles perdues chez les débutants.`);
  const mean = s.holes.reduce((a, h) => a + h.cond.green, 0) / Math.max(1, s.holes.length);
  if (mean < 60) out.push('L\'état des greens pénalise la note du parcours : renforcez l\'équipe de greenkeepers.');
  if (!out.length) out.push('Parcours cohérent et équilibré. Prochaine étape : passer à 18 trous pour viser les compétitions régionales.');
  return out;
}
