// Fiche de l'élément sélectionné : golfeur (identité, attributs, partie en cours), salarié, bâtiment, véhicule.
import type { Ctx } from './GameScreen';
import { golferById, agentById } from '../sim/state';
import { ATTRS, ATTR_LABEL, SEGMENTS, fmtHcp, Golfer } from '../sim/golfer';
import { NATIONS } from '../data/names';
import { ROLES } from '../data/staff';
import { BUILDINGS } from '../data/buildings';
import { upgradeBuilding, upgradeCost, demolish } from '../sim/editor';
import { fmtEur } from '../sim/economy';
import { holeAt } from '../sim/flights';
import { effectiveness } from '../sim/staffsim';
import { Icon } from './icons';

const ACTIVITY: Record<string, string> = {
  car: 'En voiture', arrived: 'Arrive au domaine', walk: 'Se déplace', reception: 'À l\'accueil', practice: 'S\'entraîne au practice', putting: 'Travaille son putting', tee_wait: 'Attend son départ', play: 'Joue sur le parcours',
  bar: 'Au bar du club-house', restaurant: 'Déjeune à la brasserie', shop: 'Fait des achats au pro shop', wait_car: 'Repart', to_car_done: 'Retourne à sa voiture', tour_wait: 'Attend son heure de départ (compétition)',
  work: 'Au travail', mowing: 'Tond le parcours', to_hole: 'Se rend sur le trou à entretenir', returning: 'Ramène sa machine', picking: 'Ramasse les balles du practice', garden: 'Ratisse et entretient', hidden: 'Dans les bureaux', leaving: 'Termine sa journée', watch: 'Regarde la compétition', commute: 'Arrive au travail',
};

export const flag = (code: string) => NATIONS.find((n) => n.code === code)?.flag ?? '🏳️';

export function AttrBars({ g }: { g: Golfer }) {
  return (
    <div>
      {ATTRS.map((k) => (
        <div key={k} className="attr"><span>{ATTR_LABEL[k]}</span><b>{Math.round(g.attrs[k])}</b><div className={'bar' + (g.attrs[k] < 35 ? ' bad' : g.attrs[k] < 55 ? ' warn' : '')}><i style={{ width: `${g.attrs[k]}%` }} /></div></div>
      ))}
    </div>
  );
}

export function Inspector({ ctx, sel, onClose }: { ctx: Ctx; sel: { kind: 'agent' | 'building' | 'vehicle'; id: number }; onClose: () => void }) {
  const { s } = ctx;
  const head = (title: string, sub: string, color: string, letter: string) => (
    <div className="ih">
      <div className="avatar" style={{ background: color }}>{letter}</div>
      <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontFamily: 'var(--display)', fontSize: 16 }}>{title}</b><div className="small muted">{sub}</div></div>
      <button className="back" onClick={onClose} aria-label="Fermer"><Icon n="close" s={16} /></button>
    </div>
  );
  if (sel.kind === 'agent') {
    const a = agentById(s, sel.id);
    if (!a) return null;
    if (a.kind === 'staff') {
      const st = s.staff.find((x) => x.id === a.ref);
      if (!st) return null;
      return (
        <div className="inspector">
          {head(`${st.first} ${st.last}`, ROLES[st.role].label, '#123D2D', st.first[0])}
          <div className="ib">
            <div className="stats">
              <div className="stat"><div className="l">Compétence</div><div className="v">{st.skill}</div></div>
              <div className="stat"><div className="l">Motivation</div><div className="v">{Math.round(st.motivation)}</div></div>
              <div className="stat"><div className="l">Fatigue</div><div className="v">{Math.round(st.fatigue)}</div></div>
              <div className="stat"><div className="l">Efficacité</div><div className="v">{Math.round(effectiveness(s, st) * 100)} %</div></div>
            </div>
            <div className="row"><span className="grow">Activité</span><b>{ACTIVITY[a.state] ?? a.state}</b></div>
            <div className="row"><span className="grow">Horaires</span><b>{fmtH(st.shift[0])} – {fmtH(st.shift[1])}</b></div>
            <div className="row"><span className="grow">Salaire</span><b>{fmtEur(st.salary)} / mois</b></div>
            <button className="btn sm ghost" onClick={() => ctx.follow(a.id)}><Icon n="eye" s={16} />Suivre</button>
          </div>
        </div>
      );
    }
    const g = golferById(s, a.ref);
    if (!g) return null;
    const f = a.flight ? s.flights.find((x) => x.id === a.flight) : undefined;
    const mi = f ? f.members.indexOf(a.id) : -1;
    const card = f && mi >= 0 ? f.cards[mi] : [];
    const strokes = card.reduce((x, c) => x + c.strokes, 0);
    let par = 0; for (let k = 0; k < card.length; k++) par += holeAt(s, k).par;
    const ball = f && mi >= 0 ? f.balls[mi] : undefined;
    return (
      <div className="inspector">
        {head(`${flag(g.nation)} ${g.first} ${g.last}`, `${SEGMENTS[g.segment].label}${g.member ? ' · membre' : ''} · ${g.age} ans · index ${fmtHcp(g.hcp)}`, g.look.shirt === '#F5F7F2' ? '#16A36D' : g.look.shirt, g.first[0])}
        <div className="ib">
          <div className="row"><span className="grow">Activité</span><b>{ACTIVITY[a.state] ?? a.state}</b></div>
          {f && f.state !== 'done' && <div className="row"><span className="grow">Partie</span><b>Trou {Math.min(f.holes, f.holeIdx + 1)} · {card.length ? `${strokes} coups (${strokes - par > 0 ? '+' : ''}${strokes - par === 0 ? 'par' : strokes - par})` : 'au départ'}{ball && !ball.holed ? ` · ${ball.strokes} coup${ball.strokes > 1 ? 's' : ''} sur ce trou` : ''}</b></div>}
          <div className="stats" style={{ margin: '8px 0' }}>
            <div className="stat"><div className="l">Satisfaction</div><div className="v">{Math.round(g.satisfaction)}</div></div>
            <div className="stat"><div className="l">Confiance</div><div className="v">{Math.round(g.confidence)}</div></div>
            <div className="stat"><div className="l">Fatigue</div><div className="v">{Math.round(g.fatigue)}</div></div>
            <div className="stat"><div className="l">Budget / visite</div><div className="v">{g.budget} €</div></div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            <button className="btn sm" onClick={() => ctx.follow(a.id, 'follow')}><Icon n="eye" s={16} />Suivre</button>
            {f && <><button className="btn sm ghost" onClick={() => ctx.follow(a.id, 'behind')}>Derrière</button><button className="btn sm ghost" onClick={() => ctx.follow(a.id, 'side')}>Latérale</button><button className="btn sm ghost" onClick={() => ctx.follow(a.id, 'aerial')}>Vue du trou</button><button className="btn sm ghost" onClick={() => ctx.follow(a.id, 'green')}>Green</button><button className="btn sm ghost" onClick={() => ctx.follow(a.id, 'tv')}><Icon n="tv" s={16} />TV</button></>}
          </div>
          <details><summary className="small" style={{ cursor: 'pointer', fontWeight: 700 }}>Attributs sportifs</summary><AttrBars g={g} /></details>
          <div className="small muted" style={{ marginTop: 8 }}>
            Personnalité : {g.personality.risk > 0.62 ? 'joueur audacieux' : g.personality.risk < 0.38 ? 'joueur prudent' : 'joueur équilibré'}, {g.personality.patience > 0.6 ? 'patient' : g.personality.patience < 0.4 ? 'impatient' : 'calme'}, {g.personality.demanding > 0.7 ? 'très exigeant' : 'exigence modérée'}.
            {' '}{g.history.rounds} partie{g.history.rounds > 1 ? 's' : ''} ici{g.history.best9 !== null ? ` · meilleur 9 trous : ${g.history.best9}` : ''}.
          </div>
        </div>
      </div>
    );
  }
  if (sel.kind === 'building') {
    const b = s.buildings.find((x) => x.id === sel.id);
    if (!b) return null;
    const def = BUILDINGS[b.type], L = def.levels[b.level - 1];
    const up = upgradeCost(b);
    const users = s.agents.filter((a) => (b.type === 'practice' && a.state === 'practice') || (b.type === 'clubhouse' && (a.state === 'bar' || a.state === 'reception')) || (b.type === 'proshop' && a.state === 'shop') || (b.type === 'brasserie' && a.state === 'restaurant')).length;
    return (
      <div className="inspector">
        {head(def.name, `${L.label} · niveau ${b.level}/${def.levels.length}`, '#173D4A', def.name[0])}
        <div className="ib">
          <p className="small muted" style={{ marginTop: 0 }}>{def.desc}</p>
          <div className="stats">
            <div className="stat"><div className="l">État</div><div className="v">{Math.round(b.condition)} %</div></div>
            <div className="stat"><div className="l">Capacité</div><div className="v">{L.capacity}</div></div>
            <div className="stat"><div className="l">Occupation</div><div className="v">{users}</div></div>
            <div className="stat"><div className="l">Entretien</div><div className="v">{fmtEur(L.upkeep)}</div><div className="d">par mois</div></div>
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            {up !== null && <button className="btn sm" onClick={() => { const e = upgradeBuilding(s, b.id); ctx.toast(e ?? `${def.name} amélioré.`, e ? 'bad' : 'good'); ctx.refresh(); }}>Améliorer · {fmtEur(up)}</button>}
            {b.type !== 'clubhouse' && <button className="btn sm ghost" onClick={() => { if (confirm(`Démolir ${def.name.toLowerCase()} ?`)) { const e = demolish(s, b.id); if (e) ctx.toast(e, 'bad'); ctx.select(null); ctx.refresh(); } }}><Icon n="trash" s={16} />Démolir</button>}
          </div>
        </div>
      </div>
    );
  }
  const v = s.vehicles.find((x) => x.id === sel.id);
  if (!v) return null;
  const names = { car: 'Voiture de clients', mower: 'Tondeuse de fairway', greensmower: 'Tondeuse de greens', picker: 'Voiturette ramasse-balles', cart: 'Voiturette de golf' };
  return (
    <div className="inspector">
      {head(names[v.kind], v.state === 'parked' ? 'Stationnée' : v.state === 'driving' ? 'En circulation' : 'Au travail', v.color, '⛟')}
      {v.wear !== undefined && <div className="ib"><div className="row"><span className="grow">État mécanique</span><div className="bar" style={{ width: 120 }}><i style={{ width: `${v.wear}%` }} /></div><b>{Math.round(v.wear)} %</b></div></div>}
    </div>
  );
}

const fmtH = (h: number) => `${Math.floor(h)}h${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
