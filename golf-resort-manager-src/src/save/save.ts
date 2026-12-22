// Sauvegardes : IndexedDB (plusieurs carrières), compression gzip, empreinte de contrôle, copie de secours,
// migrations de schéma, export / import de fichiers .grm. Les sauvegardes ne sont jamais effacées par les mises à jour.
import { fnv1a } from '../core/rng';
import { PAVED, type GameState } from '../sim/state';
import { SCHEMA } from '../sim/state';
import { createWorld, rebuildOcc, clearTreesAround, levelPad, padBump } from '../sim/world';
import { migrate } from './migrate';
import { linkHub, paveHub, plaza } from '../sim/garden';
import { mendPaths } from '../sim/course';

const DB = 'golf-resort-manager';
const STORE = 'saves';

export interface SaveMeta { id: string; name: string; env: string; mode: string; day: number; cash: number; reputation: number; holes: number; savedAt: number; version: string; schema: number; auto: boolean }
interface SaveRecord { id: string; meta: SaveMeta; data: Uint8Array; sum: string }

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = f(t.objectStore(STORE));
    t.oncomplete = () => { res(req.result); db.close(); };
    t.onerror = () => { rej(t.error); db.close(); };
  }));
}

// ---------------------------------------------------------------- sérialisation
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

export function serialize(s: GameState): string {
  const w = s.world;
  const plain = {
    ...s,
    world: {
      heights: b64(new Uint8Array(w.heights.buffer.slice(0))), surf: b64(w.surf), water: b64(new Uint8Array(w.water.buffer.slice(0))), trees: b64(w.trees), owned: b64(w.owned), rev: w.rev,
    },
  };
  return JSON.stringify(plain);
}

export function deserialize(json: string): GameState {
  const o = JSON.parse(json);
  if (!o || typeof o !== 'object' || !o.world || !o.holes) throw new Error('Fichier de sauvegarde invalide');
  const m = migrate(o);
  const w = createWorld();
  w.heights.set(new Float32Array(unb64(m.world.heights).buffer));
  w.surf.set(unb64(m.world.surf));
  w.water.set(new Float32Array(unb64(m.world.water).buffer));
  w.trees.set(unb64(m.world.trees));
  w.owned.set(unb64(m.world.owned));
  w.rev = { surf: 1, height: 1, trees: 1, water: 1, owned: 1 };
  const s = { ...m, world: w } as GameState;
  rebuildOcc(s.world, s.buildings);
  // parties d'avant la 0.12.3 : des arbres pouvaient pousser dans les bâtiments et le sol bosselé cachait les lignes du parking
  for (const b of s.buildings) { clearTreesAround(s.world, b, 0); if (padBump(s.world, b) > 0.25) levelPad(s.world, b); }
  // parties d'avant la 0.13.1 : parvis, tour du club-house et allées reliées, une seule fois
  if (s.paved !== PAVED) {
    const ch = s.buildings.find((b) => b.type === 'clubhouse');
    if (ch) {
      paveHub(s.world, ch);
      linkHub(s.world, ch, s.buildings.filter((b) => b.type === 'putting' || b.type === 'practice' || b.type === 'barn'));
      mendPaths(s.world, s.holes, plaza(ch));
    }
    s.paved = PAVED;
  }
  return s;
}

async function gzip(str: string): Promise<Uint8Array> {
  const bytes = new TextEncoder().encode(str);
  if (typeof CompressionStream === 'undefined') return bytes;
  const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(cs).arrayBuffer());
}
async function gunzip(u: Uint8Array): Promise<string> {
  if (u[0] === 0x1f && u[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Décompression non prise en charge par ce navigateur');
    const ds = new Blob([u as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(ds).text();
  }
  return new TextDecoder().decode(u);
}
const sumOf = (u: Uint8Array) => { let h = 0x811c9dc5; for (let i = 0; i < u.length; i += 1) { h ^= u[i]; h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };

export function metaOf(s: GameState, id: string, auto: boolean): SaveMeta {
  return { id, name: s.name, env: s.envId, mode: s.mode, day: s.time.day, cash: Math.round(s.cash), reputation: Math.round(s.reputation), holes: s.holes.length, savedAt: Date.now(), version: __APP_VERSION__, schema: SCHEMA, auto };
}

/** écrit la sauvegarde puis sa copie de secours (protection contre une écriture interrompue) */
export async function saveGame(s: GameState, id: string, auto = false) {
  const data = await gzip(serialize(s));
  const rec: SaveRecord = { id, meta: metaOf(s, id, auto), data, sum: sumOf(data) };
  await tx('readwrite', (st) => st.put(rec));
  await tx('readwrite', (st) => st.put({ ...rec, id: id + '#backup' }));
  return rec.meta;
}

export async function listSaves(): Promise<SaveMeta[]> {
  const all = await tx<SaveRecord[]>('readonly', (st) => st.getAll() as IDBRequest<SaveRecord[]>);
  return all.filter((r) => !r.id.endsWith('#backup')).map((r) => r.meta).sort((a, b) => b.savedAt - a.savedAt);
}

export async function loadGame(id: string): Promise<GameState> {
  for (const key of [id, id + '#backup']) {
    const rec = await tx<SaveRecord | undefined>('readonly', (st) => st.get(key) as IDBRequest<SaveRecord | undefined>);
    if (!rec) continue;
    if (sumOf(rec.data) !== rec.sum) { console.warn('Sauvegarde corrompue, essai de la copie de secours', key); continue; }
    try { return deserialize(await gunzip(rec.data)); } catch (e) { console.warn('Lecture impossible', key, e); }
  }
  throw new Error('Sauvegarde illisible (et copie de secours indisponible)');
}

export async function deleteSave(id: string) {
  await tx('readwrite', (st) => st.delete(id));
  await tx('readwrite', (st) => st.delete(id + '#backup'));
}

export async function exportSave(s: GameState): Promise<Blob> {
  const data = await gzip(serialize(s));
  const header = new TextEncoder().encode(`GRM1:${fnv1a(String(data.length))}\n`);
  return new Blob([header as Uint8Array<ArrayBuffer>, data as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' });
}

export async function importSave(file: Blob): Promise<GameState> {
  const u = new Uint8Array(await file.arrayBuffer());
  let start = 0;
  if (u[0] === 0x47 && u[1] === 0x52 && u[2] === 0x4d) { start = u.indexOf(10) + 1; }
  return deserialize(await gunzip(u.subarray(start)));
}

export const newCareerId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
