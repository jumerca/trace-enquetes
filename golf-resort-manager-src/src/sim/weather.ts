// Météo dynamique : génération quotidienne selon le climat de l'environnement, évolution horaire,
// vent, humidité du sol, gel, canicule, orages et neige.
import { Rng, clamp } from '../core/rng';
import { envById } from '../data/environments';
import { dateOf } from './calendar';
import type { GameState, Weather, WeatherKind } from './state';
import type { Wind } from './golf';

export const WEATHER_LABEL: Record<WeatherKind, string> = { sun: 'Ensoleillé', cloud: 'Nuageux', rain: 'Pluie', storm: 'Orages', fog: 'Brouillard', frost: 'Gel matinal', heat: 'Canicule', snow: 'Neige' };
export const WEATHER_ICON: Record<WeatherKind, string> = { sun: '☀️', cloud: '⛅', rain: '🌧️', storm: '⛈️', fog: '🌫️', frost: '❄️', heat: '🔥', snow: '🌨️' };

export function genWeather(s: GameState, day: number, prev?: Weather): Weather {
  const env = envById(s.envId);
  const rng = new Rng(s.seed * 7919 + day * 104729);
  const m = dateOf(day).m;
  const C = env.climate;
  const mean = C.temp[m] + rng.gauss() * 2.6 + (prev ? (prev.tMax - 5 - C.temp[m]) * 0.35 : 0);
  const tMax = mean + 5 + rng.range(-1, 2), tMin = mean - 5 + rng.range(-2, 1);
  const rainP = C.rain[m] * (prev && (prev.kind === 'rain' || prev.kind === 'storm') ? 1.35 : 0.9);
  let kind: WeatherKind = 'sun';
  let rain = 0, storm: [number, number] | null = null;
  const r = rng.next();
  if (tMax < 2 && rng.chance(C.snow * 0.9)) { kind = 'snow'; rain = rng.range(3, 15); }
  else if (r < rainP) {
    if (tMax > 22 && rng.chance(0.4)) { kind = 'storm'; rain = rng.range(8, 30); const st = rng.range(13, 18); storm = [st, st + rng.range(1, 3)]; }
    else { kind = 'rain'; rain = rng.range(2, 14); }
  } else if (r < rainP + 0.28) kind = 'cloud';
  if (kind === 'sun' && tMax > 32) kind = 'heat';
  if ((kind === 'sun' || kind === 'cloud') && tMin < -0.5) kind = 'frost';
  const fogMorning = (kind === 'cloud' || kind === 'sun') && rng.chance(m >= 9 || m <= 2 ? 0.28 : 0.08);
  if (fogMorning && kind === 'cloud' && rng.chance(0.3)) kind = 'fog';
  const windBase = clamp(C.wind[m] * (0.55 + rng.next() * 0.9) * (kind === 'storm' ? 1.6 : 1), 0.5, 16);
  const windDir = prev ? prev.windDir + rng.gauss() * 0.6 : rng.range(0, Math.PI * 2);
  return { day, kind, tMin: Math.round(tMin), tMax: Math.round(tMax), rain: Math.round(rain), windBase, windDir, fogMorning, storm, snow: kind === 'snow' };
}

/** assure 7 jours de prévisions à partir du jour courant */
export function ensureForecast(s: GameState) {
  s.weather = s.weather.filter((w) => w.day >= s.time.day);
  let last = s.weather[s.weather.length - 1];
  for (let d = s.time.day; d < s.time.day + 7; d++) {
    if (s.weather.find((w) => w.day === d)) continue;
    last = genWeather(s, d, last);
    s.weather.push(last);
  }
  s.weather.sort((a, b) => a.day - b.day);
}

export const todayWeather = (s: GameState) => s.weather.find((w) => w.day === s.time.day) ?? genWeather(s, s.time.day);

/** conditions à l'heure courante */
export function currentConditions(s: GameState) {
  const w = todayWeather(s);
  const h = s.time.sec / 3600;
  const tday = w.tMin + (w.tMax - w.tMin) * clamp(Math.sin(((h - 6) / 14) * Math.PI), 0, 1);
  let kind: WeatherKind = w.kind;
  if (w.fogMorning && h < 10.5) kind = 'fog';
  if (w.kind === 'storm' && w.storm) kind = h >= w.storm[0] && h <= w.storm[1] ? 'storm' : h < w.storm[0] ? 'cloud' : 'rain';
  if (w.kind === 'frost' && h > 10.5) kind = 'sun';
  const gust = 1 + 0.25 * Math.sin(s.time.sec / 97) + 0.15 * Math.sin(s.time.sec / 23);
  const wind: Wind = { speed: w.windBase * gust * (kind === 'storm' ? 1.5 : 1), dir: w.windDir + 0.25 * Math.sin(s.time.sec / 1800) };
  const raining = kind === 'rain' || kind === 'storm' || (kind === 'snow');
  const fog = kind === 'fog' ? clamp(1 - (h - 7.5) / 3.5, 0.25, 1) : 0;
  return { kind, temp: Math.round(tday), wind, raining, fog, frost: w.kind === 'frost' && h < 10.5, storm: kind === 'storm', snow: w.snow };
}

/** le parcours est-il jouable maintenant ? */
export function courseOpen(s: GameState) {
  const c = currentConditions(s);
  if (c.storm) return { open: false, reason: 'Orage : parcours évacué' };
  if (c.frost) return { open: false, reason: 'Gel : départs retardés' };
  if (s.snowCover > 0.3) return { open: false, reason: 'Parcours enneigé' };
  return { open: true, reason: '' };
}
