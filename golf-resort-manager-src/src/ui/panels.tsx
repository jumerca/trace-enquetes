// Panneaux de gestion du menu principal. Chaque bouton déclenche une action réelle de la simulation.
import { useRef, useState } from 'react';
import type { Ctx } from './GameScreen';
import { Icon } from './icons';
import { fmtEur, repLevel, REP_LEVELS, avgCondition, CAMPAIGNS, ledger, sum, REV_LABEL, EXP_LABEL, maxLoan, takeLoan, repayLoan, expectedVisitors, refPrice } from '../sim/economy';
import { BUILDINGS, BUILD_ORDER, BuildingType } from '../data/buildings';
import { ROLES, ROLE_ORDER, Role } from '../data/staff';
import { hire, fire, effectiveness } from '../sim/staffsim';
import { courseHoles, golferById } from '../sim/state';
import { holeLength } from '../sim/course';
import { analyzeCourse, CourseReport } from '../sim/analysis';
import { addHole, removeLastHole, autoTrace, removeDogleg } from '../sim/editor';
import { planExpansion, applyExpansion, ExpansionPlan } from '../sim/expand';
import { SEGMENTS, fmtHcp, fullName, Segment } from '../sim/golfer';
import { TOUR_DEFS, requirements, scheduleTournament, sortedEntries, simulateRest, tourDef } from '../sim/tournament';
import { fmtDate, dateOf, monthName, weekdayName } from '../sim/calendar';
import { WEATHER_ICON, WEATHER_LABEL, ensureForecast } from '../sim/weather';
import { LineChart, RevExpBars } from './charts';
import { flag, AttrBars } from './Inspector';
import { QUALITY_LABEL } from './settings';
import { audio, SOUND_LABEL, SoundCat } from '../audio/audio';
import { exportSave } from '../save/save';
import { applyUpdate } from '../update';
import { stimpOf } from '../sim/flights';
import { Surf } from '../sim/surfaces';

export type PanelId = 'domain' | 'build' | 'course' | 'golfers' | 'tour' | 'staff' | 'finance' | 'stats' | 'calendar' | 'marketing' | 'settings';
export const PANELS: { id: PanelId; label: string; icon: string }[] = [
  { id: 'domain', label: 'Domaine', icon: 'domain' }, { id: 'build', label: 'Construction', icon: 'build' }, { id: 'course', label: 'Parcours', icon: 'course' },
  { id: 'golfers', label: 'Golfeurs', icon: 'golfers' }, { id: 'tour', label: 'Compétitions', icon: 'trophy' }, { id: 'staff', label: 'Personnel', icon: 'staff' },
  { id: 'finance', label: 'Finances', icon: 'finance' }, { id: 'stats', label: 'Statistiques', icon: 'stats' }, { id: 'calendar', label: 'Calendrier', icon: 'calendar' },
  { id: 'marketing', label: 'Marketing', icon: 'marketing' }, { id: 'settings', label: 'Paramètres', icon: 'settings' },
];

export function Panels({ id, ctx, onClose }: { id: PanelId; ctx: Ctx; onClose: () => void }) {
  const p = PANELS.find((x) => x.id === id)!;
  const Body = { domain: Domain, build: Build, course: Course, golfers: Golfers, tour: Tour, staff: Staff, finance: Finance, stats: Stats, calendar: Calendar, marketing: Marketing, settings: Settings }[id];
  return (
    <aside className="panel" aria-label={p.label}>
      <div className="ph"><button className="back" onClick={onClose}><Icon n="back" s={18} />Retour</button><h2>{p.label}</h2></div>
      <div className="pb"><Body ctx={ctx} /></div>
    </aside>
  );
}

const Stat = ({ l, v, d, k }: { l: string; v: string; d?: string; k?: string }) => <div className={'stat ' + (k ?? '')}><div className="l">{l}</div><div className="v num">{v}</div>{d && <div className="d">{d}</div>}</div>;
const Bar = ({ v }: { v: number }) => <div className={'bar' + (v < 45 ? ' bad' : v < 65 ? ' warn' : '')} style={{ flex: 1 }}><i style={{ width: `${Math.max(0, Math.min(100, v))}%` }} /></div>;
function Tabs<T extends string>({ tabs, v, set }: { tabs: [T, string][]; v: T; set: (t: T) => void }) {
  return <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={v === k ? 'on' : ''} onClick={() => set(k)}>{l}</button>)}</div>;
}

// ------------------------------------------------------------------ Domaine
function Domain({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const [tab, setTab] = useState<'overview' | 'prices' | 'reviews' | 'log'>('overview');
  const rep = repLevel(s.reputation);
  const members = s.golfers.filter((g) => g.member).length;
  const w = s.weather.find((x) => x.day === s.time.day);
  const upd = (k: keyof typeof s.prices, v: number) => { s.prices[k] = v; ctx.refresh(); };
  return (
    <>
      <Tabs tabs={[['overview', 'Vue d\'ensemble'], ['prices', 'Tarifs & services'], ['reviews', 'Avis clients'], ['log', 'Journal']]} v={tab} set={setTab} />
      {tab === 'overview' && <>
        <div className="card">
          <h3><Icon n="star" s={18} />{rep.name}<span className="sp" /><span className="small muted">{Math.round(s.reputation)} / 1000</span></h3>
          <div className="bar"><i style={{ width: `${rep.progress * 100}%`, background: 'var(--gold)' }} /></div>
          <div className="small muted" style={{ marginTop: 6 }}>{rep.next ? `Prochain palier : ${rep.next}. ` : ''}La réputation dépend de la satisfaction réelle des clients, de l'état et de la qualité du parcours, des infrastructures et des compétitions organisées.</div>
          <div className="chips" style={{ marginTop: 8 }}>{REP_LEVELS.map((l, i) => <span key={l.name} className={'chip' + (i <= rep.index ? ' gold' : '')}>{l.name}</span>)}</div>
        </div>
        <div className="stats">
          <Stat l="Trésorerie" v={fmtEur(s.cash, true)} k={s.cash < 0 ? 'bad' : ''} />
          <Stat l="Satisfaction" v={`${Math.round(s.satisfaction)} %`} />
          <Stat l="Membres" v={String(members)} d={`${fmtEur(s.prices.membership)} / an`} />
          <Stat l="Visiteurs du jour" v={String(s.today.visitors)} d={`${s.today.rounds} parties`} />
          <Stat l="État du parcours" v={`${Math.round(avgCondition(s))} %`} />
          <Stat l="Demande prévue" v={w ? `${Math.round(expectedVisitors(s, w))}` : '—'} d="visiteurs non-membres" />
          <Stat l="Refusés (complet)" v={String(s.today.turnedAway)} />
          <Stat l="Trous" v={String(courseHoles(s).length)} d={`par ${courseHoles(s).reduce((a, h) => a + h.par, 0)}`} />
        </div>
      </>}
      {tab === 'prices' && <div className="card">
        <h3>Green fees et abonnements</h3>
        <div className="small muted">Prix jugé acceptable par la clientèle actuelle : environ {fmtEur(refPrice(s))} pour 9 trous.</div>
        <Slider label="Green fee 9 trous (semaine)" v={s.prices.green9} min={8} max={250} step={1} fmt={fmtEur} on={(v) => upd('green9', v)} />
        <Slider label="Green fee 9 trous (week-end)" v={s.prices.green9we} min={8} max={300} step={1} fmt={fmtEur} on={(v) => upd('green9we', v)} />
        {courseHoles(s).length >= 18 && <Slider label="Green fee 18 trous (semaine, +20 % le week-end)" v={s.prices.green18 ?? Math.round(s.prices.green9 * 1.7)} min={15} max={450} step={1} fmt={fmtEur} on={(v) => upd('green18', v)} />}
        <Slider label="Abonnement annuel" v={s.prices.membership} min={200} max={6000} step={20} fmt={fmtEur} on={(v) => upd('membership', v)} />
        <Slider label="Seau de balles au practice" v={s.prices.bucket} min={1} max={15} step={0.5} fmt={fmtEur} on={(v) => upd('bucket', v)} />
        <Slider label="Location de clubs" v={s.prices.rental} min={5} max={60} step={1} fmt={fmtEur} on={(v) => upd('rental', v)} />
        <Slider label="Cours particulier (moniteur)" v={s.prices.lesson} min={20} max={150} step={5} fmt={fmtEur} on={(v) => upd('lesson', v)} />
        <h3 style={{ marginTop: 14 }}>Restauration et boutique</h3>
        <Slider label="Niveau de prix du bar" v={s.prices.bar} min={0.6} max={2} step={0.05} fmt={(v) => `×${v.toFixed(2)}`} on={(v) => upd('bar', v)} />
        <Slider label="Niveau de prix de la brasserie" v={s.prices.restaurant} min={0.6} max={2} step={0.05} fmt={(v) => `×${v.toFixed(2)}`} on={(v) => upd('restaurant', v)} />
        <Slider label="Marge de la boutique" v={s.prices.shop} min={0.6} max={2} step={0.05} fmt={(v) => `×${v.toFixed(2)}`} on={(v) => upd('shop', v)} />
        <div className="small muted">Des prix élevés augmentent la recette par client mais réduisent la fréquentation et la satisfaction des clients sensibles au prix.</div>
      </div>}
      {tab === 'reviews' && <div className="card">
        <h3>Derniers avis</h3>
        {s.reviews.length === 0 && <div className="muted small">Les premiers clients laisseront leur avis en repartant.</div>}
        {[...s.reviews].reverse().slice(0, 40).map((r, i) => <div key={i} className="row"><div className="grow"><b>{r.name}</b> <span className="chip">{SEGMENTS[r.segment].label}</span><div className="sub">{r.text}</div></div><b className={r.score >= 3.5 ? 'pos' : r.score < 2.5 ? 'neg' : ''}>{r.score.toFixed(1)}/5</b></div>)}
      </div>}
      {tab === 'log' && <div className="card">
        {[...s.messages].reverse().slice(0, 80).map((m) => <div key={m.id} className="row"><span className="small muted" style={{ width: 92, flexShrink: 0 }}>{fmtDate(m.day)}</span><span className="grow small">{m.text}</span></div>)}
      </div>}
    </>
  );
}

function Slider({ label, v, min, max, step, fmt, on }: { label: string; v: number; min: number; max: number; step: number; fmt: (v: number) => string; on: (v: number) => void }) {
  return <label className="range"><span>{label}</span><b className="num">{fmt(v)}</b><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value))} /></label>;
}

// ------------------------------------------------------------------ Construction
function Build({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const [cat, setCat] = useState<'sport' | 'tourisme' | 'technique'>('sport');
  const start = (t: BuildingType) => { ctx.setTool({ kind: 'place', type: t, rot: 0 }); ctx.open(null); };
  return (
    <>
      <div className="card">
        <h3><Icon n="land" s={18} />Agrandir le domaine</h3>
        <div className="small muted">Le domaine compte {Array.from(s.world.owned).filter(Boolean).length} parcelles ({(Array.from(s.world.owned).filter(Boolean).length * 0.4096).toFixed(1)} ha). Achetez les parcelles voisines pour de nouveaux trous ou bâtiments.</div>
        <button className="btn sm" style={{ marginTop: 8 }} onClick={() => { ctx.setTool({ kind: 'land' }); ctx.open(null); }}>Acheter du terrain</button>
      </div>
      <Tabs tabs={[['sport', 'Sportif'], ['tourisme', 'Accueil & tourisme'], ['technique', 'Technique']]} v={cat} set={setCat} />
      <div className="buildgrid">
        {BUILD_ORDER.filter((t) => BUILDINGS[t].category === cat).map((t) => {
          const d = BUILDINGS[t], L = d.levels[0];
          const has = s.buildings.filter((b) => b.type === t);
          const blocked = d.unique && has.length > 0;
          return (
            <button key={t} className="bcard" disabled={blocked} onClick={() => start(t)}>
              <b>{d.name}</b>
              <span className="p">{d.desc}</span>
              <span className="small"><span className="price">{fmtEur(L.cost)}</span> · entretien {fmtEur(L.upkeep)}/mois · {L.w}×{L.d} m</span>
              {blocked && <span className="chip">Déjà construit — améliorable depuis sa fiche</span>}
              {d.levels.length > 1 && <span className="small muted">{d.levels.length} niveaux d'évolution</span>}
            </button>
          );
        })}
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h3>Bâtiments existants</h3>
        {s.buildings.map((b) => <div key={b.id} className="row click" onClick={() => { ctx.select({ kind: 'building', id: b.id }); ctx.eng?.rig.focus(b.x, b.z, 90); ctx.open(null); }}><span className="grow">{BUILDINGS[b.type].name} <span className="sub">niveau {b.level}</span></span><Bar v={b.condition} /></div>)}
      </div>
      <div className="card small muted">Hôtels, villas, spa et académie arrivent dans les versions 0.4 et 0.5 (voir la feuille de route dans Paramètres).</div>
    </>
  );
}

// ------------------------------------------------------------------ Parcours
function Course({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const [tab, setTab] = useState<'holes' | 'edit' | 'care' | 'analysis'>('holes');
  const [rep, setRep] = useState<CourseReport | null>(null);
  const holes = courseHoles(s);
  const focusHole = (id: number) => { const h = s.holes.find((x) => x.id === id)!; ctx.eng?.rig.focus((h.tee[0] + h.green[0]) / 2, (h.tee[1] + h.green[1]) / 2, Math.max(180, holeLength(h) * 1.3)); };
  return (
    <>
      <Tabs tabs={[['holes', 'Trous'], ['edit', 'Créateur'], ['care', 'Entretien'], ['analysis', 'Analyse']]} v={tab} set={setTab} />
      {tab === 'holes' && <div className="card">
        <table className="t">
          <thead><tr><th>N°</th><th>Par</th><th className="r">Long.</th><th>Green</th><th>Fairway</th><th className="r">Moy.</th></tr></thead>
          <tbody>{holes.map((h) => { const st = s.holeStats[h.id]; return (
            <tr key={h.id} className="click" onClick={() => { focusHole(h.id); ctx.open(null); }}>
              <td><b>{h.number}</b></td><td>{h.par}</td><td className="r num">{Math.round(holeLength(h))} m</td>
              <td><Bar v={h.cond.green} /></td><td><Bar v={h.cond.fairway} /></td>
              <td className="r num">{st && st.played ? (st.strokes / st.played).toFixed(2) : '—'}</td>
            </tr>); })}</tbody>
        </table>
        <div className="small muted" style={{ marginTop: 6 }}>Longueur totale {Math.round(holes.reduce((a, h) => a + holeLength(h), 0))} m · par {holes.reduce((a, h) => a + h.par, 0)}{s.rating ? ` · évaluation ${s.rating.cr} / slope ${s.rating.slope}` : ''}</div>
      </div>}
      {tab === 'edit' && <>
        <Expansion ctx={ctx} />
        <div className="card">
          <h3><Icon n="brush" s={18} />Outils d'architecte</h3>
          <div className="grid2">
            <button className="btn sm" onClick={() => { ctx.setTool({ kind: 'paint', surf: Surf.Fairway, r: 6 }); ctx.open(null); }}>Peindre les surfaces</button>
            <button className="btn sm" onClick={() => { ctx.setTool({ kind: 'sculpt', mode: 'raise', r: 10 }); ctx.open(null); }}>Terraformer</button>
            <button className="btn sm" onClick={() => { ctx.setTool({ kind: 'trees', mode: 'plant', sp: 'oak', r: 8 }); ctx.open(null); }}>Arbres</button>
            <button className="btn sm ghost" onClick={() => { const t = ctx.eng?.rig.target; if (t) { const e = addHole(s, t.x, t.z); ctx.toast(e ?? 'Nouveau trou ajouté au centre de la vue.', e ? 'bad' : 'good'); ctx.refresh(); } }}>Ajouter un trou</button>
          </div>
          <div className="small muted" style={{ marginTop: 8 }}>Fairways, greens, départs, bunkers, roughs, obstacles d'eau (creusés automatiquement), chemins et massifs. Chaque surface modifie réellement le jeu des golfeurs.</div>
        </div>
        <div className="card">
          <h3>Trous du parcours</h3>
          {holes.map((h) => (
            <div key={h.id} className="row">
              <span className="grow"><b>Trou {h.number}</b> <span className="sub">par {h.par} · {Math.round(holeLength(h))} m{h.way.length ? ' · dogleg' : ''}</span></span>
              <button className="btn sm ghost" onClick={() => { ctx.setTool({ kind: 'hole', holeId: h.id }); focusHole(h.id); ctx.open(null); }}>Modifier</button>
              <button className="btn sm ghost" onClick={() => { const e = autoTrace(s, h.id); ctx.toast(e ?? `Trou ${h.number} tracé.`, e ? 'bad' : 'good'); ctx.refresh(); }}>Tracer</button>
              {h.way.length > 0 && <button className="btn sm ghost" title="Supprimer le dogleg" onClick={() => { removeDogleg(s, h.id); ctx.refresh(); }}>Droit</button>}
            </div>
          ))}
          <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => { const e = removeLastHole(s); if (e) ctx.toast(e, 'bad'); ctx.refresh(); }}>Supprimer le dernier trou</button>
        </div>
      </>}
      {tab === 'care' && <div className="card">
        <h3>Programme d'entretien</h3>
        <Slider label="Arrosage" v={s.settings.irrigation} min={0} max={2} step={0.1} fmt={(v) => (v < 0.4 ? 'Restreint' : v < 1.2 ? 'Normal' : 'Intensif') + ` (×${v.toFixed(1)})`} on={(v) => { s.settings.irrigation = v; ctx.refresh(); }} />
        <Slider label="Intensité de l'entretien (produits, sablage)" v={s.settings.maintenance} min={0.4} max={2} step={0.1} fmt={(v) => `×${v.toFixed(1)}`} on={(v) => { s.settings.maintenance = v; ctx.refresh(); }} />
        <Slider label="Vitesse visée des greens (stimp)" v={s.settings.greenSpeed} min={7} max={12.5} step={0.5} fmt={(v) => `${v.toFixed(1)} pieds`} on={(v) => { s.settings.greenSpeed = v; ctx.refresh(); }} />
        <label className="toggle"><input type="checkbox" checked={s.settings.pinChange} onChange={(e) => { s.settings.pinChange = e.target.checked; ctx.refresh(); }} />Changer chaque matin la position des drapeaux</label>
        <div className="small muted">Les greenkeepers tondent les trous les moins bien entretenus avec les machines du hangar. Le gazon pousse plus vite au printemps et sous la pluie ; la sécheresse l'abîme sans arrosage. Vitesse réelle aujourd'hui : {holes.map((h) => stimpOf(s, h.cond.green).toFixed(1)).join(' · ')}.</div>
      </div>}
      {tab === 'analysis' && <div className="card">
        <h3><Icon n="analyze" s={18} />Analyse par l'architecte<span className="sp" /><button className="btn sm" onClick={() => { setRep(analyzeCourse(s)); ctx.refresh(); }}>Lancer l'analyse</button></h3>
        <div className="small muted">Un golfeur scratch et un golfeur de 20 d'index jouent chaque trou {14} fois avec le moteur de simulation : l'évaluation et le slope sont mesurés, pas estimés.</div>
        {rep && <>
          <div className="stats" style={{ marginTop: 10 }}><Stat l="Évaluation (18 tr.)" v={rep.cr.toFixed(1)} /><Stat l="Slope" v={String(rep.slope)} /><Stat l="Par" v={String(rep.par)} /><Stat l="Qualité" v={`${rep.quality}/100`} /></div>
          <h3 style={{ marginTop: 12 }}>Conseils</h3>
          {rep.advice.map((a, i) => <div key={i} className="row small">💡 {a}</div>)}
          <table className="t" style={{ marginTop: 10 }}>
            <thead><tr><th>N°</th><th>Par</th><th className="r">m</th><th className="r">Dén.</th><th className="r">Scratch</th><th className="r">Index 20</th><th className="r">Diff.</th></tr></thead>
            <tbody>{rep.holes.map((h) => <tr key={h.id}><td>{h.number}</td><td>{h.par}</td><td className="r">{h.length}</td><td className="r">{h.drop > 0 ? '+' : ''}{h.drop}</td><td className="r">{h.scratch.toFixed(2)}</td><td className="r">{h.bogey.toFixed(2)}</td><td className="r">{h.index}</td></tr>)}</tbody>
          </table>
          {rep.holes.some((h) => h.issues.length) && <><h3 style={{ marginTop: 12 }}>Jouabilité et sécurité</h3>{rep.holes.flatMap((h) => h.issues.map((x, i) => <div key={h.id + ':' + i} className="row small">⚠️ Trou {h.number} : {x}</div>))}</>}
        </>}
      </div>}
    </>
  );
}

// ------------------------------------------------------------------ Golfeurs
function Golfers({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const [tab, setTab] = useState<'here' | 'members' | 'clients'>('here');
  const [sel, setSel] = useState<number | null>(null);
  const g = sel !== null ? golferById(s, sel) : undefined;
  if (g) return (
    <>
      <button className="back" onClick={() => setSel(null)}><Icon n="back" s={16} />Liste</button>
      <div className="card" style={{ marginTop: 10 }}>
        <h3>{flag(g.nation)} {fullName(g)}</h3>
        <div className="small muted">{SEGMENTS[g.segment].label}{g.member ? ' · membre' : ''} · {g.age} ans · index {fmtHcp(g.hcp)} · budget {g.budget} € par visite</div>
        <div className="stats" style={{ marginTop: 8 }}><Stat l="Satisfaction" v={String(Math.round(g.satisfaction))} /><Stat l="Visites" v={String(g.history.visits)} /><Stat l="Parties" v={String(g.history.rounds)} /><Stat l="Dépenses" v={fmtEur(g.history.spent)} /></div>
        {g.history.last.length > 0 && <div className="small" style={{ marginTop: 8 }}>Derniers scores : {g.history.last.slice(0, 8).map((r) => `${r.score} (${r.score - r.par >= 0 ? '+' : ''}${r.score - r.par})`).join(' · ')}</div>}
      </div>
      <div className="card"><h3>Attributs</h3><AttrBars g={g} /></div>
    </>
  );
  const here = s.agents.filter((a) => a.kind === 'golfer');
  const list = tab === 'members' ? s.golfers.filter((x) => x.member) : s.golfers.filter((x) => !x.member && x.history.visits > 0);
  const segCount = (seg: Segment) => s.golfers.filter((x) => x.segment === seg && x.history.visits > 0).length;
  return (
    <>
      <Tabs tabs={[['here', `Sur le domaine (${here.length})`], ['members', `Membres (${s.golfers.filter((x) => x.member).length})`], ['clients', 'Clientèle']]} v={tab} set={setTab} />
      {tab === 'here' && <div className="card">
        {here.length === 0 && <div className="muted small">Aucun golfeur sur le domaine pour le moment.</div>}
        {here.map((a) => { const x = golferById(s, a.ref); if (!x) return null; const f = a.flight ? s.flights.find((q) => q.id === a.flight) : undefined; return (
          <div key={a.id} className="row click" onClick={() => { ctx.select({ kind: 'agent', id: a.id }); ctx.follow(a.id); ctx.open(null); }}>
            <span className="grow">{flag(x.nation)} <b>{fullName(x)}</b> <span className="sub">{SEGMENTS[x.segment].label} · index {fmtHcp(x.hcp)}</span><div className="sub">{f && a.state === 'play' ? `Trou ${f.holeIdx + 1}` : a.state}</div></span>
            <Icon n="eye" s={16} />
          </div>); })}
      </div>}
      {tab !== 'here' && <>
        {tab === 'clients' && <div className="card"><h3>Segments de clientèle</h3><div className="chips">{(Object.keys(SEGMENTS) as Segment[]).map((k) => <span key={k} className="chip">{SEGMENTS[k].label} : {segCount(k)}</span>)}</div></div>}
        <div className="card">
          <table className="t"><thead><tr><th>Golfeur</th><th className="r">Index</th><th className="r">Visites</th><th className="r">Satisf.</th></tr></thead>
            <tbody>{list.sort((a, b) => b.history.visits - a.history.visits).slice(0, 150).map((x) => <tr key={x.id} className="click" onClick={() => setSel(x.id)}><td>{flag(x.nation)} {fullName(x)}<div className="small muted">{SEGMENTS[x.segment].label}</div></td><td className="r">{fmtHcp(x.hcp)}</td><td className="r">{x.history.visits}</td><td className="r">{Math.round(x.satisfaction)}</td></tr>)}</tbody>
          </table>
        </div>
      </>}
    </>
  );
}

// ------------------------------------------------------------------ Compétitions
function Tour({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const [day, setDay] = useState(s.time.day + 7);
  const live = s.tournaments.find((t) => t.state === 'live');
  const upcoming = s.tournaments.filter((t) => t.state === 'scheduled');
  const done = s.tournaments.filter((t) => t.state === 'done').reverse();
  return (
    <>
      {live && <div className="card">
        <h3><Icon n="trophy" s={18} />{live.name} — en direct<span className="sp" /><span className="chip gold">Tour {live.round}/{live.rounds}</span></h3>
        <div className="small muted">{live.entries.length} joueurs · {live.spectators} spectateurs</div>
        <div style={{ display: 'flex', gap: 6, margin: '8px 0', flexWrap: 'wrap' }}>
          <button className="btn sm" onClick={() => { const f = s.flights.find((x) => x.tournament === live.id && x.state === 'play'); if (f) { ctx.follow(f.members[0], 'tv'); ctx.open(null); } else ctx.toast('Aucune partie n\'est encore sur le parcours.', 'info'); }}><Icon n="tv" s={16} />Retransmission</button>
          <button className="btn sm ghost" onClick={() => { simulateRest(s, live); ctx.refresh(); }}>Simulation instantanée</button>
        </div>
        <Leaderboard t={live} />
      </div>}
      <div className="card">
        <h3>Organiser une compétition</h3>
        <label className="range"><span>Date</span><b>{fmtDate(day, true)}</b><input type="range" min={s.time.day + 1} max={s.time.day + 60} value={day} onChange={(e) => setDay(Number(e.target.value))} /></label>
        {TOUR_DEFS.map((d) => { const req = requirements(s, d); const ok = req.every((r) => r.ok); return (
          <div key={d.tier} className="row" style={{ alignItems: 'flex-start' }}>
            <div className="grow">
              <b>{d.name}</b> <span className="sub">{d.field} joueurs · {d.rounds} tour{d.rounds > 1 ? 's' : ''} de {d.holes} trous · inscription {fmtEur(d.entry)} · dotation {fmtEur(d.purse)}{d.sponsor ? ` · sponsors ~${fmtEur(d.sponsor)}` : ''}</span>
              <div className="chips" style={{ marginTop: 4 }}>{req.map((r) => <span key={r.label} className={'chip ' + (r.ok ? '' : 'red')}>{r.ok ? '✓' : '✗'} {r.label}</span>)}</div>
            </div>
            <button className="btn sm" disabled={!ok} onClick={() => { const e = scheduleTournament(s, d.tier, day); ctx.toast(e ?? 'Compétition programmée.', e ? 'bad' : 'good'); ctx.refresh(); }}>Programmer</button>
          </div>); })}
        <div className="small muted">Le jour de la compétition, le parcours est réservé aux joueurs : ils arrivent, s'échauffent et jouent chaque coup sur le parcours devant les spectateurs.</div>
      </div>
      {upcoming.length > 0 && <div className="card"><h3>À venir</h3>{upcoming.map((t) => <div key={t.id} className="row"><span className="grow">{t.name}</span><span className="small">{fmtDate(t.day, true)}</span><button className="btn sm ghost" onClick={() => { t.state = 'cancelled'; ctx.refresh(); }}>Annuler</button></div>)}</div>}
      {done.length > 0 && <div className="card"><h3>Palmarès</h3>{done.map((t) => <details key={t.id}><summary className="row" style={{ cursor: 'pointer' }}><span className="grow"><b>{t.name}</b> <span className="sub">{fmtDate(t.day)} · {tourDef(t).field} joueurs</span></span><span className="gold">🏆 {t.winner}</span></summary><Leaderboard t={t} /></details>)}</div>}
    </>
  );
}

function Leaderboard({ t }: { t: import('../sim/state').Tournament }) {
  return (
    <table className="t"><thead><tr><th>Pos.</th><th>Joueur</th><th className="r">Score</th><th className="r">Total</th><th className="r">Trou</th></tr></thead>
      <tbody>{sortedEntries(t).slice(0, 30).map((e, i) => <tr key={e.golfer}><td>{i + 1}</td><td>{flag(e.nation)} {e.name} <span className="small muted">({fmtHcp(e.hcp)})</span></td><td className="r"><b>{e.thru || e.rounds.length ? (e.toPar === 0 ? 'Par' : e.toPar > 0 ? '+' + e.toPar : e.toPar) : '—'}</b></td><td className="r">{e.total || '—'}</td><td className="r">{e.status === 'done' ? 'F' : e.thru || '—'}</td></tr>)}</tbody>
    </table>
  );
}

// ------------------------------------------------------------------ Personnel
function Staff({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const [tab, setTab] = useState<'team' | 'hire'>('team');
  const [role, setRole] = useState<Role | 'all'>('all');
  const mass = s.staff.reduce((a, x) => a + x.salary, 0);
  return (
    <>
      <Tabs tabs={[['team', `Équipe (${s.staff.length})`], ['hire', 'Recruter']]} v={tab} set={setTab} />
      {tab === 'team' && <>
        <div className="stats" style={{ marginBottom: 12 }}><Stat l="Masse salariale" v={fmtEur(mass)} d="brut mensuel (+42 % de charges)" /><Stat l="Motivation moyenne" v={s.staff.length ? String(Math.round(s.staff.reduce((a, x) => a + x.motivation, 0) / s.staff.length)) : '—'} /></div>
        {s.staff.map((st) => (
          <div key={st.id} className="card">
            <h3>{st.first} {st.last}<span className="sp" /><span className="chip">{ROLES[st.role].label}</span></h3>
            <div className="row"><span className="grow small">Compétence {st.skill} · motivation {Math.round(st.motivation)} · fatigue {Math.round(st.fatigue)} · efficacité {Math.round(effectiveness(s, st) * 100)} %</span></div>
            <div className="row">
              <span className="grow small">Salaire <b>{fmtEur(st.salary)}</b>/mois · horaires {st.shift[0]}h–{st.shift[1]}h</span>
              <button className="btn sm ghost" onClick={() => { st.salary = Math.max(1400, st.salary - 100); ctx.refresh(); }}>−100 €</button>
              <button className="btn sm ghost" onClick={() => { st.salary += 100; ctx.refresh(); }}>+100 €</button>
            </div>
            <div className="row">
              <span className="grow small">Décaler le service</span>
              <button className="btn sm ghost" onClick={() => { st.shift = [Math.max(5, st.shift[0] - 1), Math.max(10, st.shift[1] - 1)]; ctx.refresh(); }}>Plus tôt</button>
              <button className="btn sm ghost" onClick={() => { st.shift = [Math.min(13, st.shift[0] + 1), Math.min(23, st.shift[1] + 1)]; ctx.refresh(); }}>Plus tard</button>
              <button className="btn sm danger" onClick={() => { if (confirm(`Licencier ${st.first} ${st.last} ? Indemnité : un mois de salaire.`)) { fire(s, st.id); ctx.refresh(); } }}>Licencier</button>
            </div>
          </div>
        ))}
      </>}
      {tab === 'hire' && <>
        <div className="small muted" style={{ marginBottom: 8 }}>Nouveaux candidats chaque lundi. Le salaire demandé dépend de la compétence ; une meilleure réputation attire de meilleurs profils.</div>
        <div className="tabs">{(['all', ...ROLE_ORDER] as const).map((r) => <button key={r} className={role === r ? 'on' : ''} onClick={() => setRole(r)}>{r === 'all' ? 'Tous' : ROLES[r].label}</button>)}</div>
        {s.candidates.filter((c) => role === 'all' || c.role === role).map((c) => (
          <div key={c.id} className="row">
            <span className="grow"><b>{c.first} {c.last}</b> <span className="chip">{ROLES[c.role].label}</span><div className="sub">{c.age} ans · compétence {c.skill} · expérience {Math.round(c.experience)} ans · {ROLES[c.role].desc}</div></span>
            <span className="small right"><b>{fmtEur(c.salary)}</b><br />/mois</span>
            <button className="btn sm" onClick={() => { const e = hire(s, c.id); ctx.toast(e ?? `${c.first} ${c.last} embauché(e).`, e ? 'bad' : 'good'); ctx.refresh(); }}>Embaucher</button>
          </div>
        ))}
      </>}
    </>
  );
}

// ------------------------------------------------------------------ Finances
function Finance({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const [amount, setAmount] = useState(100000);
  const [years, setYears] = useState(10);
  const L = ledger(s);
  const months = s.ledger.slice(-12);
  const yearM = s.ledger.filter((l) => l.y === L.y);
  const yRev = yearM.reduce((a, l) => a + sum(l.rev), 0), yExp = yearM.reduce((a, l) => a + sum(l.exp), 0);
  const ml = maxLoan(s);
  const lines = (r: Record<string, number>, lab: Record<string, string>) => Object.entries(r).sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k} className="row"><span className="grow">{lab[k] ?? k}</span><b className="num">{fmtEur(v)}</b></div>);
  return (
    <>
      <div className="stats" style={{ marginBottom: 12 }}>
        <Stat l="Trésorerie" v={fmtEur(s.cash)} k={s.cash < 0 ? 'bad' : ''} />
        <Stat l={`Résultat ${monthName(L.m)}`} v={fmtEur(sum(L.rev) - sum(L.exp))} k={sum(L.rev) >= sum(L.exp) ? 'good' : 'bad'} />
        <Stat l={`Résultat ${L.y}`} v={fmtEur(yRev - yExp)} k={yRev >= yExp ? 'good' : 'bad'} />
        <Stat l="Dette" v={fmtEur(s.loans.reduce((a, l) => a + l.principal, 0))} />
      </div>
      <div className="card"><h3>Recettes et charges (12 derniers mois)</h3><RevExpBars data={months.map((m) => ({ x: monthName(m.m).slice(0, 3), rev: sum(m.rev), exp: sum(m.exp) }))} fmt={(v) => fmtEur(v, true)} /></div>
      <div className="grid2">
        <div className="card"><h3>Recettes de {monthName(L.m)}</h3>{lines(L.rev, REV_LABEL)}</div>
        <div className="card"><h3>Charges de {monthName(L.m)}</h3>{lines(L.exp, EXP_LABEL)}</div>
      </div>
      <div className="card">
        <h3>Emprunts</h3>
        {s.loans.map((l) => <div key={l.id} className="row"><span className="grow">{l.label}<div className="sub">Reste {fmtEur(l.principal)} · {fmtEur(l.monthly)}/mois · {l.remaining} mois · {(l.rate * 100).toFixed(1)} %</div></span><button className="btn sm ghost" disabled={s.cash < l.principal} onClick={() => { repayLoan(s, l.id); ctx.refresh(); }}>Rembourser</button></div>)}
        <div className="small muted" style={{ margin: '6px 0' }}>Capacité d'emprunt estimée par la banque : {fmtEur(ml)}</div>
        <Slider label="Montant" v={Math.min(amount, Math.max(10000, ml))} min={10000} max={Math.max(10000, ml)} step={10000} fmt={fmtEur} on={setAmount} />
        <Slider label="Durée" v={years} min={2} max={20} step={1} fmt={(v) => `${v} ans`} on={setYears} />
        <button className="btn sm" disabled={ml < 10000} onClick={() => { takeLoan(s, Math.min(amount, ml), years); ctx.refresh(); }}>Demander le prêt</button>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Statistiques
function Stats({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const d = s.stats.slice(-60);
  const lab = (x: { day: number }) => fmtDate(x.day);
  const holes = courseHoles(s);
  return (
    <>
      <div className="card"><h3>Visiteurs par jour</h3><LineChart label="Visiteurs" data={d.map((x) => ({ x: lab(x), y: x.visitors }))} /></div>
      <div className="card"><h3>Satisfaction moyenne du jour</h3><LineChart label="Satisfaction" color="#173D4A" data={d.map((x) => ({ x: lab(x), y: x.satisfaction }))} fmt={(v) => `${Math.round(v)} %`} /></div>
      <div className="card"><h3>Réputation</h3><LineChart label="Réputation" color="#A9843E" data={d.map((x) => ({ x: lab(x), y: x.reputation }))} /></div>
      <div className="card"><h3>Trésorerie</h3><LineChart label="Trésorerie" color="#16A36D" data={d.map((x) => ({ x: lab(x), y: x.cash }))} fmt={(v) => fmtEur(v, true)} /></div>
      <div className="card"><h3>Attente moyenne (minutes)</h3><LineChart label="Attente" color="#C77D2E" data={d.map((x) => ({ x: lab(x), y: x.avgWait }))} /></div>
      <div className="card">
        <h3>Statistiques des trous</h3>
        <table className="t"><thead><tr><th>N°</th><th>Par</th><th className="r">Joués</th><th className="r">Moy.</th><th className="r">Birdies+</th><th className="r">Pars</th><th className="r">Bogeys</th><th className="r">Pire</th></tr></thead>
          <tbody>{holes.map((h) => { const st = s.holeStats[h.id]; return <tr key={h.id}><td>{h.number}</td><td>{h.par}</td><td className="r">{st?.played ?? 0}</td><td className="r">{st?.played ? (st.strokes / st.played).toFixed(2) : '—'}</td><td className="r">{st?.birdies ?? 0}</td><td className="r">{st?.pars ?? 0}</td><td className="r">{st?.bogeys ?? 0}</td><td className="r">{st?.worse ?? 0}</td></tr>; })}</tbody>
        </table>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Calendrier
function Calendar({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  ensureForecast(s);
  const t = dateOf(s.time.day);
  const first = s.time.day - (t.d - 1);
  const firstWd = (dateOf(first).wd + 6) % 7;
  const days: (number | null)[] = [...Array(firstWd).fill(null)];
  for (let d = first; dateOf(d).m === t.m; d++) days.push(d);
  return (
    <>
      <div className="card">
        <h3>{monthName(t.m)} {t.y}</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, fontSize: 12 }}>
          {['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map((x) => <div key={x} className="muted" style={{ textAlign: 'center', fontWeight: 700 }}>{x}</div>)}
          {days.map((d, i) => {
            if (d === null) return <div key={i} />;
            const w = s.weather.find((x) => x.day === d);
            const tour = s.tournaments.find((x) => x.day === d && x.state !== 'cancelled');
            return (
              <div key={i} style={{ borderRadius: 9, padding: '5px 3px', textAlign: 'center', minHeight: 52, background: d === s.time.day ? '#16A36D' : d < s.time.day ? '#EEF1EC' : '#fff', color: d === s.time.day ? '#fff' : undefined, boxShadow: '0 1px 2px rgba(0,0,0,.06)' }}>
                <div style={{ fontWeight: 700 }}>{dateOf(d).d}</div>
                {w && <div title={WEATHER_LABEL[w.kind]}>{WEATHER_ICON[w.kind]}<div style={{ fontSize: 10 }}>{w.tMax}°</div></div>}
                {tour && <div title={tour.name}>🏆</div>}
              </div>
            );
          })}
        </div>
      </div>
      <div className="card"><h3>Prévisions à 7 jours</h3>{s.weather.slice(0, 7).map((w) => <div key={w.day} className="row"><span className="grow">{weekdayName(dateOf(w.day).wd)} {dateOf(w.day).d}</span><span>{WEATHER_ICON[w.kind]} {WEATHER_LABEL[w.kind]}</span><span className="small muted">{w.tMin}° / {w.tMax}° · vent {Math.round(w.windBase * 3.6)} km/h{w.rain ? ` · ${w.rain} mm` : ''}</span></div>)}</div>
      <div className="card"><h3>Événements</h3>{s.tournaments.filter((x) => x.state === 'scheduled' || x.state === 'live').length === 0 ? <div className="small muted">Aucune compétition programmée (menu Compétitions).</div> : s.tournaments.filter((x) => x.state === 'scheduled' || x.state === 'live').map((x) => <div key={x.id} className="row"><span className="grow">{x.name}</span><span className="small">{fmtDate(x.day, true)}</span></div>)}</div>
    </>
  );
}

// ------------------------------------------------------------------ Marketing
function Marketing({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const total = CAMPAIGNS.filter((c) => s.settings.marketing[c.id]).reduce((a, c) => a + c.weekly, 0);
  return (
    <>
      <div className="stats" style={{ marginBottom: 12 }}><Stat l="Budget hebdomadaire" v={fmtEur(total)} /><Stat l="Campagnes actives" v={String(CAMPAIGNS.filter((c) => s.settings.marketing[c.id]).length)} /></div>
      {CAMPAIGNS.map((c) => { const locked = s.reputation < c.minRep; return (
        <div key={c.id} className="card">
          <h3>{c.label}<span className="sp" />{locked ? <span className="chip">Réputation {c.minRep} requise</span> : <label className="toggle" style={{ padding: 0 }}><input type="checkbox" checked={!!s.settings.marketing[c.id]} onChange={(e) => { s.settings.marketing[c.id] = e.target.checked; ctx.refresh(); }} />Active</label>}</h3>
          <div className="small muted">{fmtEur(c.weekly)} par semaine · cible : {c.segment} · demande +{Math.round(c.boost * 100)} %</div>
        </div>); })}
      <div className="small muted">Les commerciaux embauchés renforcent aussi la demande (entreprises, touristes) et les adhésions.</div>
    </>
  );
}

// ------------------------------------------------------------------ Paramètres
function Settings({ ctx }: { ctx: Ctx }) {
  const { s, prefs, setPrefs } = ctx;
  const file = useRef<HTMLAnchorElement>(null);
  const [vol, setVol] = useState({ ...audio.vol, master: audio.masterVol });
  return (
    <>
      <div className="card">
        <h3>Graphismes</h3>
        <div className="seg">{(['auto', 'eco', 'balanced', 'ultra'] as const).map((q) => <button key={q} className={prefs.quality === q ? 'on' : ''} onClick={() => setPrefs({ ...prefs, quality: q })}>{QUALITY_LABEL[q]}</button>)}</div>
        <div className="small muted" style={{ marginTop: 6 }}>Économique : sans ombres, relief allégé, idéal pour les smartphones de 4 Go. Ultra : ombres douces haute définition et texture de terrain détaillée.</div>
        <label className="toggle"><input type="checkbox" checked={prefs.fps} onChange={(e) => setPrefs({ ...prefs, fps: e.target.checked })} />Afficher les images par seconde</label>
      </div>
      <div className="card">
        <h3><Icon n="sound" s={18} />Audio</h3>
        <Slider label="Volume général" v={vol.master} min={0} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)} %`} on={(v) => { audio.setVolume('master', v); setVol({ ...vol, master: v }); }} />
        {(Object.keys(SOUND_LABEL) as SoundCat[]).map((k) => <Slider key={k} label={SOUND_LABEL[k]} v={vol[k]} min={0} max={1} step={0.05} fmt={(v) => (v === 0 ? 'Coupé' : `${Math.round(v * 100)} %`)} on={(v) => { audio.setVolume(k, v); setVol({ ...vol, [k]: v }); }} />)}
      </div>
      <div className="card">
        <h3><Icon n="save" s={18} />Sauvegardes</h3>
        <label className="toggle"><input type="checkbox" checked={prefs.autosave} onChange={(e) => setPrefs({ ...prefs, autosave: e.target.checked })} />Sauvegarde automatique chaque jour de jeu</label>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn sm" onClick={() => ctx.save()}><Icon n="save" s={16} />Sauvegarder</button>
          <button className="btn sm ghost" onClick={async () => { const b = await exportSave(s); const a = file.current!; a.href = URL.createObjectURL(b); a.download = `${s.name.replace(/[^\w-]+/g, '_')}_${fmtDate(s.time.day).replace(/\s/g, '-')}.grm`; a.click(); }}><Icon n="download" s={16} />Exporter</button>
          <a ref={file} hidden />
        </div>
        <div className="small muted" style={{ marginTop: 6 }}>Les sauvegardes sont stockées sur cet appareil (IndexedDB) avec une copie de secours vérifiée ; l'import se fait depuis l'écran « Charger une partie ».</div>
      </div>
      <div className="card">
        <h3>Application</h3>
        <div className="row"><span className="grow">Version</span><b>{__APP_VERSION__} ({__APP_BUILD__})</b></div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn sm ghost" onClick={() => { ctx.save().then(() => applyUpdate()); }}>Recharger / mettre à jour</button>
          <button className="btn sm ghost" onClick={() => { setPrefs({ ...prefs, tutorial: true }); ctx.open(null); }}>Revoir le tutoriel</button>
          <button className="btn sm dark" onClick={() => ctx.quit()}><Icon n="logout" s={16} />Sauvegarder et quitter</button>
        </div>
        <div className="small muted" style={{ marginTop: 8 }}>Commandes : glisser pour se déplacer, pincer ou molette pour zoomer, deux doigts ou clic droit pour pivoter et incliner. Clavier : ZQSD/WASD ou flèches, A/E pivoter, R/F incliner, +/− zoom, Espace pause, 1-5 vitesses, Échap fermer.</div>
      </div>
      <div className="card small">
        <h3>Feuille de route</h3>
        <div className="muted">V0.1 (cette version) : domaine 3D, parcours et créateur, golfeurs autonomes, moteur de golf, personnel, économie, météo, compétitions de club à nationales, sauvegardes. À venir : V0.3 voiturettes de location et circulation avancée · V0.4 académie, carrières et classements · V0.5 hôtels, villas, spa et séminaires · V0.6 enrichissement graphique · V1.0 douze environnements et carrières longues.</div>
      </div>
    </>
  );
}

function Expansion({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  const [plan, setPlan] = useState<ExpansionPlan | string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = courseHoles(s).length;
  if (n + 9 > 36) return null;
  const study = () => { setBusy(true); setTimeout(() => { const p = planExpansion(s); setPlan(p); setBusy(false); if (typeof p !== 'string') ctx.eng?.rig.focus(p.holes[4].green[0], p.holes[4].green[1], 900); }, 30); };
  return (
    <div className="card">
      <h3><Icon n="course" s={18} />Agrandir à {n + 9} trous</h3>
      <div className="small muted">L'architecte cherche le tracé de neuf nouveaux trous autour du domaine, en achetant les parcelles nécessaires. Un 18 trous attire davantage de clients, permet des green fees plus élevés et ouvre les grands tournois.</div>
      {plan && typeof plan === 'string' && <div className="small" style={{ color: 'var(--danger)', marginTop: 6 }}>{plan}</div>}
      {plan && typeof plan !== 'string' && <>
        <div className="stats" style={{ marginTop: 8 }}>
          <Stat l="Longueur ajoutée" v={`${plan.length} m`} d={`par ${plan.par}`} />
          <Stat l="Terrain" v={fmtEur(plan.landCost, true)} d={`${plan.parcels.length} parcelles`} />
          <Stat l="Travaux" v={fmtEur(plan.buildCost, true)} />
          <Stat l="Total" v={fmtEur(plan.total, true)} k={s.cash < plan.total && s.mode !== 'sandbox' ? 'bad' : ''} />
        </div>
        <div className="small muted" style={{ marginTop: 6 }}>Trous : {plan.holes.map((h) => `par ${h.par} (${Math.round(Math.hypot(h.green[0] - h.tee[0], h.green[1] - h.tee[1]))} m)`).join(' · ')}</div>
      </>}
      <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
        <button className="btn sm ghost" disabled={busy} onClick={study}>{busy ? 'Étude en cours…' : plan ? 'Étudier un autre tracé' : 'Étudier le projet'}</button>
        {plan && typeof plan !== 'string' && <button className="btn sm" onClick={() => { const e = applyExpansion(s, plan); ctx.toast(e ?? `Le parcours compte désormais ${courseHoles(s).length} trous.`, e ? 'bad' : 'good'); if (!e) setPlan(null); ctx.refresh(); }}>Lancer les travaux · {fmtEur(plan.total, true)}</button>}
      </div>
    </div>
  );
}
