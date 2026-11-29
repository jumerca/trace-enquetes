// Calendrier : la carrière commence le 1er mars 2027 ; saisons, jours de la semaine, lever / coucher du soleil.
import { START_YEAR } from './state';

const BASE = Date.UTC(START_YEAR, 2, 1);
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export function dateOf(day: number) {
  const d = new Date(BASE + day * 86400000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() };
}
export const monthName = (m: number) => MONTHS[m];
export const weekdayName = (wd: number) => DAYS[wd];
export function fmtDate(day: number, long = false) {
  const t = dateOf(day);
  return long ? `${weekdayName(t.wd)} ${t.d} ${MONTHS[t.m]} ${t.y}` : `${t.d} ${MONTHS[t.m].slice(0, 4)}${MONTHS[t.m].length > 4 ? '.' : ''} ${t.y}`;
}
export function fmtTime(sec: number) {
  const m = Math.floor(sec / 60);
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export const isWeekend = (day: number) => { const wd = dateOf(day).wd; return wd === 0 || wd === 6; };
export function season(day: number): 'printemps' | 'été' | 'automne' | 'hiver' {
  const m = dateOf(day).m;
  return m >= 2 && m <= 4 ? 'printemps' : m >= 5 && m <= 7 ? 'été' : m >= 8 && m <= 10 ? 'automne' : 'hiver';
}
/** 0..1 sur l'année (0 = 1er janvier) */
export function yearFrac(day: number) { const t = dateOf(day); return (t.m + (t.d - 1) / 30.5) / 12; }
/** heures de lever / coucher (latitude moyenne de la France) */
export function sunTimes(day: number) {
  const f = yearFrac(day);
  const len = 12 + 3.9 * Math.sin((f - 0.22) * Math.PI * 2);
  return { rise: 13.6 - len / 2, set: 13.6 + len / 2 };
}
