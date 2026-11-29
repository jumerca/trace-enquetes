// Économie : grand livre mensuel en euros, demande de la clientèle, charges, emprunts, impôts, faillite.
import { clamp } from '../core/rng';
import { envById } from '../data/environments';
import { BUILDINGS } from '../data/buildings';
import { dateOf, isWeekend, sunTimes } from './calendar';
import type { GameState, LedgerMonth, Weather } from './state';
import { msg, nextId } from './state';

export const REV_LABEL: Record<string, string> = {
  greenfees: 'Green fees', members: 'Abonnements', range: 'Practice', rental: 'Location de matériel', carts: 'Voiturettes', lessons: 'Cours particuliers',
  bar: 'Bar', restaurant: 'Restauration', shop: 'Boutique', halfway: 'Buvette', tournaments: 'Compétitions', sponsors: 'Sponsoring', tickets: 'Billetterie', subsidies: 'Subventions', other: 'Divers',
};
export const EXP_LABEL: Record<string, string> = {
  salaries: 'Masse salariale', maintenance: 'Entretien du parcours', water: 'Eau', power: 'Électricité', upkeep: 'Entretien des bâtiments', insurance: 'Assurances',
  supplies: 'Fournisseurs (bar, boutique)', marketing: 'Marketing', interest: 'Intérêts d\'emprunt', taxes: 'Impôts', construction: 'Investissements', land: 'Achat de terrain', prizes: 'Dotations de compétitions', other: 'Divers',
};

export function ledger(s: GameState): LedgerMonth {
  const t = dateOf(s.time.day);
  let L = s.ledger[s.ledger.length - 1];
  if (!L || L.y !== t.y || L.m !== t.m) { L = { y: t.y, m: t.m, rev: {}, exp: {} }; s.ledger.push(L); if (s.ledger.length > 600) s.ledger.shift(); }
  return L;
}

export function earn(s: GameState, cat: string, amount: number) {
  if (!(amount > 0)) return;
  const L = ledger(s);
  L.rev[cat] = (L.rev[cat] ?? 0) + amount;
  s.cash += amount; s.today.rev += amount;
}

export function spend(s: GameState, cat: string, amount: number) {
  if (!(amount > 0)) return;
  const L = ledger(s);
  L.exp[cat] = (L.exp[cat] ?? 0) + amount;
  s.cash -= amount; s.today.exp += amount;
}

export const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

/** campagnes marketing disponibles (coût hebdomadaire et effet sur la demande) */
export const CAMPAIGNS: { id: string; label: string; weekly: number; boost: number; segment: string; minRep: number }[] = [
  { id: 'press', label: 'Annonces dans la presse locale', weekly: 220, boost: 0.08, segment: 'Clientèle locale', minRep: 0 },
  { id: 'web', label: 'Site web et réservation en ligne', weekly: 140, boost: 0.07, segment: 'Tous', minRep: 0 },
  { id: 'tourism', label: 'Partenariat office de tourisme', weekly: 260, boost: 0.1, segment: 'Touristes', minRep: 80 },
  { id: 'corporate', label: 'Démarchage des entreprises', weekly: 380, boost: 0.09, segment: 'Entreprises', minRep: 120 },
  { id: 'magazine', label: 'Publicité dans un magazine de golf', weekly: 900, boost: 0.16, segment: 'Golfeurs passionnés', minRep: 200 },
  { id: 'intl', label: 'Salons internationaux du tourisme golfique', weekly: 2200, boost: 0.22, segment: 'Clientèle internationale', minRep: 380 },
];

export function avgCondition(s: GameState) {
  if (!s.holes.length) return 0;
  let t = 0; for (const h of s.holes) t += h.cond.green * 0.4 + h.cond.fairway * 0.35 + h.cond.rough * 0.15 + h.cond.bunker * 0.1;
  return t / s.holes.length;
}

export const REP_LEVELS = [
  { min: 0, name: 'Golf local' }, { min: 150, name: 'Golf régional' }, { min: 300, name: 'Domaine reconnu' }, { min: 450, name: 'Resort national' },
  { min: 600, name: 'Resort international' }, { min: 750, name: 'Destination de prestige' }, { min: 900, name: 'Domaine légendaire' },
];
export function repLevel(rep: number) {
  let i = 0; for (let k = 0; k < REP_LEVELS.length; k++) if (rep >= REP_LEVELS[k].min) i = k;
  const next = REP_LEVELS[i + 1];
  return { index: i, name: REP_LEVELS[i].name, next: next?.name, progress: next ? (rep - REP_LEVELS[i].min) / (next.min - REP_LEVELS[i].min) : 1 };
}

const WEATHER_DEMAND: Record<Weather['kind'], number> = { sun: 1.1, cloud: 1, fog: 0.85, rain: 0.42, storm: 0.3, frost: 0.7, heat: 0.78, snow: 0.04 };

/** prix de référence acceptable pour la clientèle selon la réputation et la qualité */
export function refPrice(s: GameState) {
  const env = envById(s.envId);
  return 24 * env.economy.priceIndex * (1 + s.reputation / 520) * (0.75 + avgCondition(s) / 280);
}

/** nombre attendu de visiteurs non-membres pour la journée */
export function expectedVisitors(s: GameState, w: Weather) {
  const env = envById(s.envId);
  const m = dateOf(s.time.day).m;
  const temp = env.climate.temp[m];
  const seasonF = clamp((temp + 2) / 19, 0.18, 1.15) * (1 + (env.economy.tourism - 1) * (m >= 5 && m <= 8 ? 0.6 : -0.2));
  const price = isWeekend(s.time.day) ? s.prices.green9we : s.prices.green9;
  const priceF = clamp(Math.pow(refPrice(s) / Math.max(5, price), 1.25), 0.15, 2.2);
  const repF = 0.55 + s.reputation / 230;
  const weekendF = isWeekend(s.time.day) ? 1.55 : 0.82;
  let mk = 1; for (const c of CAMPAIGNS) if (s.settings.marketing[c.id]) mk += c.boost;
  const sales = s.staff.filter((x) => x.role === 'sales').reduce((a, x) => a + 0.04 + x.skill / 1500, 0);
  const condF = 0.65 + avgCondition(s) / 230;
  const satF = 0.75 + s.satisfaction / 200;
  const holesF = courseHolesCount(s) >= 18 ? 1.35 : 1;
  return holesF * 31 * env.economy.demand * seasonF * WEATHER_DEMAND[w.kind] * priceF * repF * weekendF * (mk + sales) * condF * satF;
}

/** créneaux de départ disponibles (toutes les 8 minutes du premier départ à 3 h avant le coucher du soleil) */
export function teeCapacity(s: GameState) {
  const { set } = sunTimes(s.time.day);
  const first = 8, last = Math.max(first + 2, set - 2.6);
  return Math.floor(((last - first) * 60) / 8);
}
export const firstTee = () => 8;
export const lastTee = (s: GameState) => Math.max(10, sunTimes(s.time.day).set - 2.6);

/** frais quotidiens : salaires, entretien, eau, électricité, intérêts courus */
export function dailyCosts(s: GameState, w: Weather) {
  const env = envById(s.envId);
  let sal = 0; for (const st of s.staff) sal += st.salary * 1.42; // charges patronales
  const acc = s.staff.some((x) => x.role === 'accountant') ? 0.94 : 1;
  spend(s, 'salaries', (sal / 30.4));
  const nh = s.holes.length;
  spend(s, 'maintenance', nh * (14 + 10 * s.settings.maintenance) * acc);
  // arrosage : dépend de la chaleur, de la pluie et du niveau choisi
  const m = dateOf(s.time.day).m;
  const evap = clamp((w.tMax - 10) / 15, 0, 1.6) * (w.rain > 2 ? 0.15 : 1);
  const m3 = nh * 26 * s.settings.irrigation * evap;
  const res = s.buildings.some((b) => b.type === 'reservoir') ? 0.35 : 1;
  spend(s, 'water', m3 * 0.62 * env.economy.waterPrice * res);
  void m;
  let upkeep = 0, power = 0;
  for (const b of s.buildings) { const L = BUILDINGS[b.type].levels[b.level - 1]; upkeep += L.upkeep; power += BUILDINGS[b.type].power * (b.level === 2 ? 1.6 : b.level === 3 ? 2.4 : 1); }
  spend(s, 'upkeep', (upkeep / 30.4) * acc);
  spend(s, 'power', Math.max(0, power) / 30.4);
  let mk = 0; for (const c of CAMPAIGNS) if (s.settings.marketing[c.id]) mk += c.weekly / 7;
  spend(s, 'marketing', mk);
}

export function monthlyClose(s: GameState) {
  // assurances, remboursement d'emprunts, cotisations des membres
  spend(s, 'insurance', 650 + s.buildings.length * 70);
  for (const l of s.loans) {
    const interest = l.principal * (l.rate / 12);
    const capital = Math.min(l.principal, Math.max(0, l.monthly - interest));
    spend(s, 'interest', interest);
    s.cash -= capital; l.principal -= capital; l.remaining--;
  }
  const done = s.loans.filter((l) => l.principal <= 1 || l.remaining <= 0);
  for (const l of done) msg(s, 'good', `Emprunt « ${l.label} » entièrement remboursé.`);
  s.loans = s.loans.filter((l) => !done.includes(l));
  const members = s.golfers.filter((g) => g.member);
  for (const g of members) { const fee = s.prices.membership / 12; earn(s, 'members', fee); g.history.spent += fee; }
  // sponsoring local selon la réputation
  if (s.reputation > 60) earn(s, 'sponsors', Math.round(s.reputation * 6));
  const t = dateOf(s.time.day);
  if (t.m === 0) yearlyTaxes(s, t.y - 1);
}

function yearlyTaxes(s: GameState, year: number) {
  const months = s.ledger.filter((l) => l.y === year);
  if (!months.length) return;
  const profit = months.reduce((a, l) => a + sum(l.rev) - sum(l.exp) + (l.exp.construction ?? 0) * 0.9 + (l.exp.land ?? 0), 0);
  const acc = s.staff.some((x) => x.role === 'accountant') ? 0.9 : 1;
  if (profit > 0) { const tax = profit * 0.25 * acc; spend(s, 'taxes', tax); msg(s, 'money', `Impôt sur les bénéfices ${year} : ${fmtEur(tax)}.`); }
}

export function takeLoan(s: GameState, amount: number, years: number) {
  const rate = clamp(0.042 + (s.loans.length * 0.008) - s.reputation / 40000, 0.025, 0.09);
  const n = years * 12, r = rate / 12;
  const monthly = (amount * r) / (1 - Math.pow(1 + r, -n));
  s.loans.push({ id: nextId(s), principal: amount, rate, monthly, remaining: n, label: `Prêt bancaire ${fmtEur(amount)} sur ${years} ans` });
  s.cash += amount;
  msg(s, 'money', `Emprunt accordé : ${fmtEur(amount)} à ${(rate * 100).toFixed(1)} % (${fmtEur(monthly)}/mois).`);
}

export function maxLoan(s: GameState) {
  const L = s.ledger.slice(-12);
  const rev = L.reduce((a, l) => a + sum(l.rev), 0);
  const debt = s.loans.reduce((a, l) => a + l.principal, 0);
  return Math.max(0, Math.round((150000 + rev * 0.8 + s.reputation * 400 - debt) / 10000) * 10000);
}

export function repayLoan(s: GameState, id: number) {
  const l = s.loans.find((x) => x.id === id);
  if (!l || s.cash < l.principal) return false;
  s.cash -= l.principal * 1.01; spend(s, 'interest', 0);
  s.loans = s.loans.filter((x) => x !== l);
  msg(s, 'money', `Remboursement anticipé de « ${l.label} » (pénalité 1 %).`);
  return true;
}

export const fmtEur = (v: number, compact = false) => {
  if (compact && Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(2).replace('.', ',')} M€`;
  if (compact && Math.abs(v) >= 1e4) return `${Math.round(v / 1000)} k€`;
  return `${Math.round(v).toLocaleString('fr-FR')} €`;
};

/** surveillance de la trésorerie : faillite après 45 jours sous le découvert autorisé */
export function checkBankruptcy(s: GameState) {
  if (s.mode === 'sandbox') return;
  const overdraft = -60000;
  if (s.cash < overdraft) {
    s.bankruptDays++;
    if (s.bankruptDays === 1) msg(s, 'bad', 'Trésorerie sous le découvert autorisé : la banque vous accorde 45 jours pour redresser la situation.');
    if (s.bankruptDays === 30) msg(s, 'bad', 'Dernier avertissement de la banque : 15 jours avant la mise en liquidation.');
    if (s.bankruptDays >= 45) s.gameOver = 'Liquidation judiciaire : la trésorerie est restée sous le découvert autorisé pendant 45 jours.';
  } else s.bankruptDays = 0;
}

const courseHolesCount = (s: GameState) => s.courses[0]?.holes.length ?? 9;
