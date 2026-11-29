// Écran titre animé : survol en 3D d'un domaine vivant derrière le logo.
import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../sim/state';
import { listSaves, loadGame, SaveMeta } from '../save/save';
import { fmtDate } from '../sim/calendar';
import { Engine } from '../render/engine';
import { newGame } from '../sim/state';
import { step } from '../sim/tick';
import { loadPrefs, resolveQuality } from './settings';

export function Title({ onNew, onLoad, onContinue }: { onNew: () => void; onLoad: () => void; onContinue: (s: GameState) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);
  const [last, setLast] = useState<SaveMeta | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { listSaves().then((l) => setLast(l[0] ?? null)).catch(() => setLast(null)); }, []);
  useEffect(() => {
    let raf = 0, e: Engine | null = null, alive = true;
    const t = setTimeout(() => {
      if (!alive || !cv.current) return;
      try {
        const s = newGame({ envId: 'campagne', seed: 2027, name: 'Démo', mode: 'sandbox' });
        while (s.time.sec < 10.2 * 3600) step(s, 2);
        const q = resolveQuality(loadPrefs());
        e = new Engine(cv.current, s, q === 'ultra' ? 'balanced' : q);
        e.resize();
        const ch = s.buildings[0];
        const r = e.rig;
        r.goal.target.set(ch.x, 0, ch.z - 60); r.goal.dist = 360; r.goal.pitch = 0.5;
        Object.assign(r, { dist: 360, pitch: 0.5 }); r.target.copy(r.goal.target);
        let a = 0.6;
        const loop = () => {
          a += 0.0009; r.goal.yaw = a;
          step(s, 1 / 60 * 3);
          e!.frame();
          raf = requestAnimationFrame(loop);
        };
        loop();
        setOn(true);
        const rs = () => e?.resize(); window.addEventListener('resize', rs);
      } catch (x) { console.warn(x); }
    }, 350);
    return () => { alive = false; clearTimeout(t); cancelAnimationFrame(raf); e?.dispose(); };
  }, []);
  const cont = async () => {
    if (!last) return;
    try { onContinue(await loadGame(last.id)); } catch (x) { setErr(String((x as Error).message)); }
  };
  return (
    <div className="title">
      <canvas ref={cv} className={on ? 'on' : ''} />
      <div className="veil" />
      <div className="center">
        <img className="logo" src="./icons/logo-dark.svg" alt="Golf Resort Manager — A JLG Creative Game" />
        <div className="menu">
          {last && <button className="btn gold" onClick={cont}>Continuer · {last.name} <span className="small" style={{ opacity: 0.7 }}>({fmtDate(last.day)})</span></button>}
          <button className="btn" onClick={onNew}>Nouvelle partie</button>
          <button className="btn ghost" onClick={onLoad}>Charger une partie</button>
          {err && <div className="small" style={{ color: '#FFB4AE', textAlign: 'center' }}>{err}</div>}
        </div>
      </div>
      <div className="foot">© JLG CREATIVE · VERSION {__APP_VERSION__}</div>
    </div>
  );
}
