// Gestion des sauvegardes : charger, supprimer, importer un fichier.
import { useEffect, useRef, useState } from 'react';
import { listSaves, loadGame, deleteSave, importSave, saveGame, newCareerId, SaveMeta } from '../save/save';
import type { GameState } from '../sim/state';
import { fmtDate } from '../sim/calendar';
import { envById } from '../data/environments';
import { fmtEur, repLevel } from '../sim/economy';
import { Icon } from './icons';

export function LoadScreen({ onBack, onLoad }: { onBack: () => void; onLoad: (s: GameState) => void }) {
  const [list, setList] = useState<SaveMeta[] | null>(null);
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const refresh = () => listSaves().then(setList).catch((e) => { setErr(String(e)); setList([]); });
  useEffect(() => { refresh(); }, []);
  const load = async (id: string) => { try { const s = await loadGame(id); s.careerId = s.careerId ?? id; onLoad(s); } catch (e) { setErr((e as Error).message); } };
  const imp = async (f: File) => {
    try { const s = await importSave(f); s.careerId = newCareerId(); await saveGame(s, s.careerId); refresh(); setErr(''); }
    catch (e) { setErr('Import impossible : ' + (e as Error).message); }
  };
  return (
    <div className="sheet">
      <header><button className="back" onClick={onBack}><Icon n="back" s={18} />Retour</button><h2>Charger une partie</h2></header>
      <div className="wrap">
        <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
          <button className="btn ghost" onClick={() => file.current?.click()}><Icon n="upload" s={18} />Importer une sauvegarde (.grm)</button>
          <input ref={file} type="file" accept=".grm,application/octet-stream" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) imp(f); e.target.value = ''; }} />
        </div>
        {err && <div className="card" style={{ color: 'var(--danger)' }}>{err}</div>}
        {list === null ? <div className="muted">Lecture des sauvegardes…</div> : list.length === 0 ? <div className="card muted">Aucune partie sauvegardée sur cet appareil.</div> : (
          <div className="card">
            {list.map((m) => (
              <div key={m.id} className="row">
                <div className="grow">
                  <b>{m.name}</b> <span className="chip">{envById(m.env).name}</span> {m.mode !== 'career' && <span className="chip gold">{m.mode === 'sandbox' ? 'Bac à sable' : 'Scénario'}</span>}
                  <div className="sub">{fmtDate(m.day, true)} · {fmtEur(m.cash)} · {repLevel(m.reputation).name} · {m.holes} trous · enregistrée le {new Date(m.savedAt).toLocaleString('fr-FR')} (v{m.version})</div>
                </div>
                <button className="btn sm" onClick={() => load(m.id)}>Charger</button>
                <button className="btn sm ghost" aria-label="Supprimer" onClick={async () => { if (confirm(`Supprimer définitivement « ${m.name} » ?`)) { await deleteSave(m.id); refresh(); } }}><Icon n="trash" s={16} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
