// Écran de jeu : boucle simulation + rendu, barre d'état permanente, menu principal, panneaux, outils,
// inspecteur, mini-carte, caméras de compétition, notifications, sauvegarde automatique.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../sim/state';
import { Engine, Pick } from '../render/engine';
import { step } from '../sim/tick';
import { advanceDays } from '../sim/remote';
import { fmtDate, fmtTime, sunTimes, season } from '../sim/calendar';
import { currentConditions, WEATHER_ICON, WEATHER_LABEL, courseOpen } from '../sim/weather';
import { fmtEur, repLevel } from '../sim/economy';
import { saveGame } from '../save/save';
import { Icon } from './icons';
import { loadPrefs, resolveQuality, Prefs } from './settings';
import { audio } from '../audio/audio';
import { Panels, PanelId, PANELS } from './panels';
import { Inspector } from './Inspector';
import { Minimap } from './Minimap';
import { ToolBar, Tool, applyTool, toolGhost } from './tools';
import { TvOverlay } from './TvOverlay';
import { Tutorial } from './Tutorial';
import { NO_WATER, N, CELL } from '../sim/world';
import { Logo } from './Logo';

export interface Ctx {
  s: GameState; eng: Engine | null; refresh: () => void; toast: (t: string, k?: string) => void;
  setTool: (t: Tool | null) => void; tool: Tool | null; select: (p: { kind: 'agent' | 'building' | 'vehicle'; id: number } | null) => void;
  open: (p: PanelId | null) => void; prefs: Prefs; setPrefs: (p: Prefs) => void; quit: () => void; save: () => Promise<void>; follow: (agentId: number, mode?: string) => void;
}

// secondes de jeu par seconde réelle : ×8 = un mois en 10 minutes (≈ 20 s par journée), temps réel pour regarder un coup
const DAY_ACTIVE = 15.75 * 3600;
const SPEEDS = [0, 1, DAY_ACTIVE / 160, DAY_ACTIVE / 80, DAY_ACTIVE / 40, DAY_ACTIVE / 20];
const SPEED_LABEL = ['Pause', 'Temps réel (pour regarder un coup)', '×1 : un mois en 80 min', '×2 : un mois en 40 min', '×4 : un mois en 20 min', '×8 : un mois en 10 min'];
const SPEED_TEXT = ['', '', '×1', '×2', '×4', '×8'];

export function GameScreen({ state, onQuit }: { state: GameState; onQuit: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const eng = useRef<Engine | null>(null);
  const sRef = useRef(state);
  const [, setTick] = useState(0);
  const [speed, setSpeed] = useState(2);
  const speedRef = useRef(2);
  const [panel, setPanel] = useState<PanelId | null>(null);
  const [tool, setToolS] = useState<Tool | null>(null);
  const toolRef = useRef<Tool | null>(null);
  const [sel, setSel] = useState<{ kind: 'agent' | 'building' | 'vehicle'; id: number } | null>(null);
  const [toasts, setToasts] = useState<{ id: number; t: string; k: string }[]>([]);
  const [prefs, setPrefsS] = useState<Prefs>(loadPrefs());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const simBusy = useRef(false);
  const lastMsg = useRef(state.messages.length ? state.messages[state.messages.length - 1].id : 0);
  const lastDay = useRef(state.time.day);
  const s = sRef.current;

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const toast = useCallback((t: string, k = 'info') => {
    const id = Math.random();
    setToasts((l) => [...l.slice(-3), { id, t, k }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), 4800);
  }, []);
  const setTool = useCallback((t: Tool | null) => { toolRef.current = t; setToolS(t); eng.current?.setGhost(null); eng.current?.setBrush(null); eng.current?.showParcels(t?.kind === 'land'); }, []);
  const select = useCallback((p: typeof sel) => { setSel(p); if (eng.current) eng.current.selected = p; }, []);
  const setSpeedI = (i: number) => { speedRef.current = i; setSpeed(i); };
  const save = useCallback(async () => {
    try { await saveGame(sRef.current, sRef.current.careerId ?? 'default'); toast('Partie sauvegardée.', 'good'); } catch (e) { toast('Échec de la sauvegarde : ' + (e as Error).message, 'bad'); }
  }, [toast]);
  const follow = useCallback((agentId: number, mode = 'follow') => {
    const e = eng.current; if (!e) return;
    e.follow = { kind: 'agent', id: agentId };
    e.setCameraMode(mode as never);
    e.rig.mode = mode as never;
  }, []);
  const setPrefs = (p: Prefs) => { setPrefsS(p); import('./settings').then((m) => m.savePrefs(p)); eng.current?.setQuality(resolveQuality(p)); };

  // moteur + boucle
  useEffect(() => {
    if (!cv.current) return;
    const e = new Engine(cv.current, sRef.current, resolveQuality(prefs));
    eng.current = e;
    e.resize();
    const ch = sRef.current.buildings.find((b) => b.type === 'clubhouse');
    if (ch) { e.rig.goal.target.set(ch.x, 0, ch.z - 30); e.rig.goal.dist = 300; e.rig.goal.pitch = 0.75; e.rig.target.copy(e.rig.goal.target); e.rig.dist = 700; }
    e.rig.onTap = (x, y) => onTap(x, y);
    e.rig.onHover = (x, y) => onHover(x, y);
    e.rig.onDrag = (x, y, ph) => onDrag(x, y, ph);
    const rs = () => e.resize();
    window.addEventListener('resize', rs);
    let raf = 0, last = performance.now(), uiAcc = 0, lastShot = new Map<number, string>();
    setLoading(false);
    if (Engine.prof) (window as unknown as { __eng: Engine }).__eng = e;
    const loop = () => {
      const t0 = performance.now();
      const dt = Math.min(0.25, (t0 - last) / 1000); last = t0;
      const st = sRef.current;
      const mul = SPEEDS[speedRef.current];
      let sim = dt * mul;
      const maxStep = mul >= 300 ? 3 : mul >= 30 ? 2 : 1;
      // budget de calcul par image limité : la fluidité de l'image passe avant la vitesse exacte du temps
      while (!simBusy.current && sim > 1e-6 && performance.now() - t0 < 14 && !st.gameOver) { const d = Math.min(sim, maxStep); step(st, d); sim -= d; }
      const simMs = performance.now() - t0;
      if (Engine.prof) (Engine.prof.sim ??= []).push(simMs);
      // pendant une simulation accélérée en arrière-plan, la lenteur ne vient pas de l'affichage : on ne la mesure pas
      if (simBusy.current) e.rewarm(2);
      e.frame(simMs);
      // sons des coups proches de la caméra
      const cam = e.rig.target;
      for (const f of st.flights) {
        const sh = f.shot;
        const key = sh ? `${sh.member}:${sh.start}:${sh.phase}` : '';
        if (sh && sh.phase === 'flight' && lastShot.get(f.id) !== key && sh.shot) {
          const a = st.agents.find((x) => x.id === f.members[sh.member]);
          if (a) { const d = Math.hypot(a.x - cam.x, a.z - cam.z) + e.rig.dist * 0.5; const v = Math.max(0, 1 - d / 260); audio.hit(sh.shot.kind === 'putt' ? 'putt' : sh.shot.kind === 'drive' || sh.shot.kind === 'fairway' ? 'drive' : sh.shot.kind === 'bunker' ? 'bunker' : sh.shot.kind === 'chip' || sh.shot.kind === 'approach' ? 'chip' : 'iron', v); if (sh.shot.holed) setTimeout(() => { audio.hit('cup', v); if (f.tournament && v > 0.05) audio.applause(v); }, sh.shot.duration * 1000 / Math.max(1, mul)); }
        }
        lastShot.set(f.id, key);
      }
      uiAcc += dt;
      if (uiAcc > 0.25) {
        uiAcc = 0;
        // ambiance sonore
        const c = currentConditions(st);
        const { rise, set } = sunTimes(st.time.day); const h = st.time.sec / 3600;
        let water = 0; { const i = Math.floor(cam.x / CELL), j = Math.floor(cam.z / CELL); for (let b = -6; b <= 6 && !water; b += 2) for (let a = -6; a <= 6; a += 2) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < N && jj < N && st.world.water[jj * N + ii] !== NO_WATER) { water = 1; break; } } }
        const near = (x: number, z: number) => Math.hypot(x - cam.x, z - cam.z) < 120;
        audio.ambient({ zoom: e.rig.dist, water, people: st.agents.filter((a) => near(a.x, a.z)).length, mowers: st.vehicles.filter((v) => v.kind === 'mower' && v.state === 'driving' && near(v.x, v.z)).length, cars: st.vehicles.filter((v) => v.kind === 'car' && v.state === 'driving' && near(v.x, v.z)).length, wind: c.wind.speed, day: h > rise && h < set ? 1 : 0, summer: season(st.time.day) === 'été' || season(st.time.day) === 'printemps' ? 1 : 0, rain: c.raining ? 1 : 0 });
        // notifications
        for (const m of st.messages) if (m.id > lastMsg.current) { lastMsg.current = m.id; if (m.kind !== 'info' || st.messages.length < 5) toast(m.text, m.kind); }
        // sauvegarde automatique à chaque nouvelle journée
        if (st.time.day !== lastDay.current) { lastDay.current = st.time.day; if (loadPrefs().autosave) saveGame(st, st.careerId ?? 'default', true).catch(() => undefined); }
        setTick((x) => x + 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const vis = () => { if (document.hidden && loadPrefs().autosave) saveGame(sRef.current, sRef.current.careerId ?? 'default', true).catch(() => undefined); };
    document.addEventListener('visibilitychange', vis);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', rs); document.removeEventListener('visibilitychange', vis); e.dispose(); eng.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -------------------------------------------------------------- interactions avec la carte
  const onTap = (x: number, y: number) => {
    const e = eng.current; if (!e) return;
    audio.unlock();
    const t = toolRef.current;
    if (t) { const g = e.screenToGround(x, y); if (!g) return; const err = applyTool(sRef.current, t, g[0], g[1], 'tap'); if (err) toast(err, 'bad'); else { audio.click(); if (t.kind === 'place') setTool(null); if (t.kind === 'hole' && t.handle) setTool({ ...t, handle: undefined }); } refresh(); return; }
    const p: Pick | null = e.pick(x, y);
    if (!p || p.kind === 'ground') { select(null); return; }
    select({ kind: p.kind, id: p.id! });
    audio.click();
  };
  const onHover = (x: number, y: number) => {
    const e = eng.current, t = toolRef.current; if (!e || !t) return;
    const g = e.screenToGround(x, y); if (!g) return;
    toolGhost(sRef.current, e, t, g[0], g[1]);
  };
  const onDrag = (x: number, y: number, ph: 'start' | 'move' | 'end') => {
    const e = eng.current, t = toolRef.current;
    if (!e || !t || !(t.kind === 'paint' || t.kind === 'sculpt' || t.kind === 'trees')) return false;
    const g = e.screenToGround(x, y); if (!g) return true;
    toolGhost(sRef.current, e, t, g[0], g[1]);
    if (ph !== 'end') { const err = applyTool(sRef.current, t, g[0], g[1], 'drag'); if (err && ph === 'start') toast(err, 'bad'); }
    return true;
  };

  // raccourcis clavier
  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement)?.tagName === 'INPUT') return;
      if (ev.code === 'Space') { ev.preventDefault(); setSpeedI(speedRef.current === 0 ? 2 : 0); }
      else if (ev.code === 'Digit0') setSpeedI(1);
      else if (ev.code === 'Digit1') setSpeedI(2); else if (ev.code === 'Digit2') setSpeedI(3); else if (ev.code === 'Digit3') setSpeedI(4); else if (ev.code === 'Digit4') setSpeedI(5);
      else if (ev.code === 'Escape') { if (toolRef.current) setTool(null); else if (panel) setPanel(null); else select(null); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [panel, setTool, select]);

  const skipDays = async (days: number) => {
    if (simBusy.current) return;
    simBusy.current = true;
    const label = days === 1 ? 'Simulation de la journée' : `Simulation de ${days} jours`;
    setBusy(label); setProgress(0);
    try { await advanceDays(sRef.current, days, setProgress); }
    catch (e) { toast('Simulation accélérée impossible : ' + (e as Error).message, 'bad'); }
    simBusy.current = false; setBusy(''); refresh();
  };

  const ctx: Ctx = { s, eng: eng.current, refresh, toast, setTool, tool, select, open: setPanel, prefs, setPrefs, quit: async () => { await save(); onQuit(); }, save, follow };
  const c = currentConditions(s);
  const rep = repLevel(s.reputation);
  const open = courseOpen(s);
  const visitors = s.agents.filter((a) => a.kind === 'golfer').length;
  const onCourse = s.agents.filter((a) => a.kind === 'golfer' && (a.state === 'play' || a.state === 'tee_wait')).length;
  const followFlight = eng.current?.follow ? (eng.current.follow.kind === 'flight' ? eng.current.follow.id : s.agents.find((a) => a.id === eng.current!.follow!.id)?.flight) : undefined;

  return (
    <div className="game">
      <canvas ref={cv} className="view" />
      <div className="topbar">
        <div className="brand">
          <img src="./icons/emblem.svg" alt="" />
          <div className="t"><b>{s.name}</b><small>{rep.name}</small></div>
        </div>
        <div className="kpis">
          <div className="kpi k-time"><Icon n="calendar" s={18} /><div><span className="l">{fmtDate(s.time.day)}</span><span className="v num">{fmtTime(s.time.sec)}</span></div></div>
          <div className="kpi k-weather" title={WEATHER_LABEL[c.kind] + (open.open ? '' : ' — ' + open.reason)}><span className="ico">{WEATHER_ICON[c.kind]}</span><div><span className="l">{WEATHER_LABEL[c.kind]}</span><span className="v num">{c.temp}° · {Math.round(c.wind.speed * 3.6)} km/h</span></div></div>
          <div className={'kpi k-cash' + (s.cash < 0 ? ' neg' : '')}><Icon n="cash" s={18} /><div><span className="l">Trésorerie</span><span className="v num">{fmtEur(s.cash, true)}</span></div></div>
          <div className="kpi k-visit"><Icon n="users" s={18} /><div><span className="l">Visiteurs</span><span className="v num">{visitors} <span style={{ opacity: 0.6, fontWeight: 500 }}>({onCourse} jouent)</span></span></div></div>
          <div className="kpi k-sat"><Icon n="smile" s={18} /><div><span className="l">Satisfaction</span><span className="v num">{Math.round(s.satisfaction)} %</span></div></div>
          <div className="kpi k-rep"><Icon n="star" s={18} c="none" /><div><span className="l">Réputation</span><span className="v num">{Math.round(s.reputation)} / 1000</span></div></div>
          <div className="kpi k-staff"><Icon n="staff" s={18} /><div><span className="l">Salariés</span><span className="v num">{s.staff.length}</span></div></div>
          {prefs.fps && <div className="kpi"><div><span className="l">Images/s · netteté</span><span className="v num">{eng.current?.fps ?? 0} · {eng.current?.resPct ?? 100} %{eng.current?.degrade ? ` · allégé ${eng.current.degrade}` : ''}</span></div></div>}
        </div>
        <div className="speed" role="group" aria-label="Vitesse de simulation">
          {SPEEDS.map((_, i) => (
            <button key={i} className={speed === i ? 'on' : ''} title={SPEED_LABEL[i]} onClick={() => { audio.unlock(); setSpeedI(i); }}>
              {i === 0 ? <Icon n="pause" s={16} /> : i === 1 ? <Icon n="play" s={14} /> : SPEED_TEXT[i]}
            </button>
          ))}
          <button title="Passer au lendemain (simulation instantanée)" onClick={() => skipDays(1)}><Icon n="skip" s={15} /></button>
          <button title="Passer une semaine (simulation instantanée)" onClick={() => skipDays(7)} style={{ minWidth: 30 }}>7j</button>
        </div>
      </div>

      <nav className="nav" aria-label="Menu principal">
        {PANELS.map((p) => (
          <button key={p.id} className={panel === p.id ? 'on' : ''} onClick={() => { audio.unlock(); audio.click(); setPanel(panel === p.id ? null : p.id); }}>
            <Icon n={p.icon} s={19} /><span className="lbl">{p.label}</span>
          </button>
        ))}
      </nav>

      {panel && <Panels id={panel} ctx={ctx} onClose={() => setPanel(null)} />}
      {sel && !panel && <Inspector ctx={ctx} sel={sel} onClose={() => select(null)} />}
      {tool && <ToolBar ctx={ctx} tool={tool} />}
      {followFlight !== undefined && followFlight !== null && !panel && <TvOverlay ctx={ctx} flightId={followFlight} />}

      <div className="camtools">
        <button title="Tourner à gauche" onClick={() => { if (eng.current) eng.current.rig.goal.yaw += Math.PI / 4; }}><Icon n="rotl" s={18} /></button>
        <button title="Tourner à droite" onClick={() => { if (eng.current) eng.current.rig.goal.yaw -= Math.PI / 4; }}><Icon n="rotr" s={18} /></button>
        <button title="Incliner" onClick={() => { const r = eng.current?.rig; if (r) r.goal.pitch = r.goal.pitch > 1 ? 0.45 : r.goal.pitch > 0.6 ? 1.35 : 0.85; }}><Icon n="tilt" s={18} /></button>
        <button title="Zoom avant" onClick={() => { const r = eng.current?.rig; if (r) r.goal.dist = Math.max(6, r.goal.dist / 1.6); }}><Icon n="plus" s={18} /></button>
        <button title="Zoom arrière" onClick={() => { const r = eng.current?.rig; if (r) r.goal.dist = Math.min(2300, r.goal.dist * 1.6); }}><Icon n="minus" s={18} /></button>
        <button title="Vue d'ensemble du domaine" onClick={() => { const r = eng.current?.rig; const ch = s.buildings[0]; if (r && ch) { eng.current!.follow = null; r.mode = 'free'; r.goal.target.set(ch.x, 0, ch.z - 80); r.goal.dist = 1200; r.goal.pitch = 1.0; } }}><Icon n="target" s={18} /></button>
      </div>
      <Minimap ctx={ctx} />
      <div className="toasts">{toasts.map((t) => <div key={t.id} className={'toast ' + t.k}>{t.t}</div>)}</div>
      <div className="version">GOLF RESORT MANAGER · JLG CREATIVE · V{__APP_VERSION__}</div>
      {loading && <div className="loading"><Logo small /><div className="bar2"><i style={{ width: '70%' }} /></div>PRÉPARATION DU DOMAINE</div>}
      {busy && <div className="toasts" style={{ top: 70 }}><div className="toast" style={{ display: 'block' }}><b>{busy}… {Math.round(progress * 100)} %</b><div className="bar" style={{ marginTop: 6 }}><i style={{ width: `${progress * 100}%` }} /></div><div className="small" style={{ opacity: 0.75, marginTop: 4 }}>Chaque coup est réellement joué, en arrière-plan.</div></div></div>}
      {prefs.tutorial && !loading && <Tutorial onDone={() => setPrefs({ ...prefs, tutorial: false })} />}
      {s.gameOver && (
        <div className="modal"><div className="box">
          <h3>Faillite</h3>
          <p>{s.gameOver}</p>
          <p className="muted small">Votre carrière s'arrête ici. Vous pouvez recharger une sauvegarde antérieure ou poursuivre ce domaine en mode bac à sable.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => { s.gameOver = undefined; s.mode = 'sandbox'; s.bankruptDays = 0; refresh(); }}>Continuer en bac à sable</button>
            <button className="btn ghost" onClick={onQuit}>Menu principal</button>
          </div>
        </div></div>
      )}
    </div>
  );
}
