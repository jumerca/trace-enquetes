// Habillage « retransmission » : golfeur au coup, score, trou, club, distance, vent, historique et classement.
import type { Ctx } from './GameScreen';
import { golferById } from '../sim/state';
import { holeAt } from '../sim/flights';
import { clubById, SHOT_LABEL } from '../sim/golf';
import { currentConditions } from '../sim/weather';
import { sortedEntries } from '../sim/tournament';
import { flag } from './Inspector';
import { fmtHcp } from '../sim/golfer';

const toPar = (v: number) => (v === 0 ? 'PAR' : v > 0 ? `+${v}` : `${v}`);
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

export function TvOverlay({ ctx, flightId }: { ctx: Ctx; flightId: number }) {
  const { s } = ctx;
  const f = s.flights.find((x) => x.id === flightId);
  if (!f) return null;
  const h = holeAt(s, f.holeIdx);
  const idx = f.shot?.member ?? 0;
  const g = golferById(s, f.golfers[idx]);
  if (!g) return null;
  const card = f.cards[idx] ?? [];
  let par = 0, strokes = 0; card.forEach((c, k) => { par += holeAt(s, k).par; strokes += c.strokes; });
  const ball = f.balls[idx];
  const dist = ball ? Math.round(Math.hypot(h.pin[0] - ball.x, h.pin[1] - ball.z)) : 0;
  const sh = f.shot?.shot;
  const w = currentConditions(s).wind;
  const t = f.tournament ? s.tournaments.find((x) => x.id === f.tournament) : undefined;
  const dirIdx = Math.round((((Math.atan2(Math.cos(w.dir), -Math.sin(w.dir)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * 8) % 8;
  const last = f.shots.slice(-4).reverse();
  return (
    <div className="tvbar">
      <div className="tv" style={{ flex: 1 }}>
        <div className="name">{flag(g.nation)} {g.first} {g.last} <span style={{ fontSize: 13, fontWeight: 500, opacity: 0.75 }}>index {fmtHcp(g.hcp)}</span></div>
        <div className="meta">
          <span>Trou <b>{h.number}</b> · par {h.par}</span>
          <span>Score <b>{card.length ? toPar(strokes - par) : '—'}</b>{ball && !ball.holed && ball.strokes ? ` · ${ball.strokes}e coup joué` : ''}</span>
          <span>Distance <b>{dist} m</b></span>
          {sh && <span>{SHOT_LABEL[sh.kind]} · <b>{clubById(sh.club).name}</b>{sh.kind !== 'putt' ? ` · ${Math.round(sh.carry)} m` : ''}</span>}
          <span>Vent <b>{Math.round(w.speed * 3.6)} km/h</b> {DIRS[dirIdx]}</span>
        </div>
        {last.length > 0 && <div className="meta" style={{ opacity: 0.75 }}>{last.map((x, i) => <span key={i}>{clubById(x.club).name} {x.kind === 'putt' ? `${x.total.toFixed(1)} m` : `${Math.round(x.total)} m`}{x.event !== 'none' && x.event !== 'mishit' ? ` (${x.event === 'holed' ? 'dans le trou' : x.event === 'water' ? 'eau' : x.event === 'ob' ? 'hors limites' : x.event === 'lost' ? 'balle perdue' : x.event === 'tree' ? 'arbre' : 'lèvre'})` : ''}</span>)}</div>}
      </div>
      {t && (
        <div className="tv leader">
          <div style={{ fontWeight: 700, marginBottom: 4 }}>{t.name}</div>
          {sortedEntries(t).slice(0, 10).map((e, i) => <div key={e.golfer} className="lr"><span className="p">{i + 1}</span><span className="n">{flag(e.nation)} {e.name}</span><span>{e.thru ? toPar(e.toPar) : '—'}</span><span style={{ opacity: 0.6, width: 26, textAlign: 'right' }}>{e.status === 'done' ? 'F' : e.thru}</span></div>)}
        </div>
      )}
    </div>
  );
}
