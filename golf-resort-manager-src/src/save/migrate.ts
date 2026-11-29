// Migrations de sauvegardes : chaque version du format peut être relue par les versions suivantes.
import { SCHEMA } from '../sim/state';

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** migrations successives : MIGRATIONS[n] transforme le schéma n en n+1 */
const MIGRATIONS: Record<number, (o: Raw) => Raw> = {
  // 1 → 2 : (exemple pour les versions futures) ajouter ici les nouveaux champs avec leur valeur par défaut
};

export function migrate(o: Raw): Raw {
  let v = typeof o.schema === 'number' ? o.schema : 1;
  if (v > SCHEMA) throw new Error(`Sauvegarde créée par une version plus récente du jeu (format ${v})`);
  while (v < SCHEMA) { const f = MIGRATIONS[v]; if (f) o = f(o); v++; o.schema = v; }
  // valeurs par défaut défensives (champs ajoutés en cours de développement)
  o.prestige ??= 0;
  o.reviews ??= [];
  o.tournaments ??= [];
  o.candidates ??= [];
  o.holeStats ??= {};
  o.wetness ??= 0.2;
  o.snowCover ??= 0;
  o.settings ??= { irrigation: 1, maintenance: 1, greenSpeed: 9, pinChange: true, marketing: {} };
  o.settings.marketing ??= {};
  o.today = { ...{ visitors: 0, rounds: 0, members: 0, turnedAway: 0, satSum: 0, satN: 0, waitSum: 0, waitN: 0, rev: 0, exp: 0, schedule: [], lastStart: -1e9, opened: false }, ...(o.today ?? {}) };
  return o;
}
