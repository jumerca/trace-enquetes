// Création d'une partie : environnement (identité et contraintes), mode de jeu, nom du domaine.
import { useState } from 'react';
import { ENVIRONMENTS } from '../data/environments';
import type { GameState, Mode } from '../sim/state';
import { createGame } from '../sim/remote';
import { newCareerId, saveGame } from '../save/save';
import { Icon } from './icons';

const MODES: { id: Mode | 'rescue'; label: string; desc: string }[] = [
  { id: 'career', label: 'Carrière', desc: 'Un petit golf de 9 trous, 180 000 € de trésorerie : bâtissez un resort de légende. La faillite est possible.' },
  { id: 'rescue', label: 'Scénario : golf en difficulté', desc: 'Reprenez un domaine endetté au parcours négligé, avec peu de membres et 35 000 € en caisse.' },
  { id: 'sandbox', label: 'Bac à sable', desc: '5 millions d\'euros, aucune faillite : construisez et dessinez librement votre domaine.' },
];

export function envPicture(id: string) {
  const env = ENVIRONMENTS.find((e) => e.id === id)!;
  const p = env.palette;
  return `linear-gradient(180deg, ${p.sky} 0 34%, ${p.rough} 34% 52%, ${p.meadow} 52% 76%, ${env.terrain.sea !== 'none' ? p.water : p.meadowDry} 76%)`;
}

export function NewGame({ onBack, onStart }: { onBack: () => void; onStart: (s: GameState) => void }) {
  const [env, setEnv] = useState('campagne');
  const [mode, setMode] = useState<Mode | 'rescue'>('career');
  const [name, setName] = useState('Golf du Domaine');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const start = () => {
    setBusy(true); setErr('');
    setTimeout(async () => {
      let s: GameState;
      try { s = await createGame({ envId: env, seed: Math.floor(Math.random() * 1e9), name: name.trim() || 'Golf du Domaine', mode: mode === 'rescue' ? 'scenario' : mode, scenario: mode === 'rescue' ? 'rescue' : undefined }); } catch { setBusy(false); setErr('Ce terrain n\'a pas pu être créé. Touchez à nouveau « Créer le domaine » pour en essayer un autre.'); return; }
      s.careerId = newCareerId();
      try { await saveGame(s, s.careerId); } catch { /* la sauvegarde reste possible plus tard */ }
      onStart(s);
    }, 60);
  };
  return (
    <div className="sheet">
      <header><button className="back" onClick={onBack}><Icon n="back" s={18} />Retour</button><h2>Nouveau domaine</h2></header>
      <div className="wrap">
        <h3 style={{ color: 'var(--forest)', marginBottom: 10 }}>1. Choisissez votre terre de golf</h3>
        <div className="envgrid">
          {ENVIRONMENTS.map((e) => (
            <button key={e.id} className={'envcard' + (e.id === env ? ' sel' : '')} onClick={() => setEnv(e.id)}>
              <div className="pic" style={{ background: envPicture(e.id) }} />
              <div className="body">
                <h3>{e.name}</h3>
                <div className="small muted">{e.region}</div>
                <p>{e.blurb}</p>
                <div className="chips">{e.constraints.map((c) => <span key={c} className="chip">{c}</span>)}</div>
                <div className="chips" style={{ marginTop: 6 }}>
                  <span className="chip gold">Demande ×{e.economy.demand.toFixed(2)}</span>
                  <span className="chip blue">Eau ×{e.economy.waterPrice.toFixed(1)}</span>
                  <span className="chip">Terrain ×{e.economy.landPrice.toFixed(1)}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
        <h3 style={{ color: 'var(--forest)', margin: '22px 0 10px' }}>2. Mode de jeu</h3>
        <div className="envgrid">
          {MODES.map((m) => (
            <button key={m.id} className={'envcard' + (m.id === mode ? ' sel' : '')} onClick={() => setMode(m.id)}>
              <div className="body"><h3>{m.label}</h3><p>{m.desc}</p></div>
            </button>
          ))}
        </div>
        <div className="field" style={{ maxWidth: 420 }}>
          <label htmlFor="dn">3. Nom du domaine</label>
          <input id="dn" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </div>
        <button className="btn" style={{ minWidth: 240, minHeight: 50 }} disabled={busy} onClick={start}>{busy ? <><span className="spin" />Génération du domaine…</> : 'Créer le domaine'}</button>
        {err && <p role="alert" style={{ color: '#B3261E', marginTop: 10 }}>{err}</p>}
      </div>
    </div>
  );
}
