// Recherche de chemin A* sur la grille de 4 m (piétons et machines), avec lissage par ligne de vue.
import { World, N, CELL, walkCost, NO_WATER, occVersion, isBridge } from './world';
import type { P2 } from './course';

const SIZE = N * N;
const g = new Float32Array(SIZE);
const came = new Int32Array(SIZE);
const stamp = new Uint32Array(SIZE);
const closed = new Uint32Array(SIZE);
let cur = 1;
const heap: number[] = [];
const fs = new Float32Array(SIZE);

function push(k: number) {
  heap.push(k); let i = heap.length - 1;
  while (i > 0) { const p = (i - 1) >> 1; if (fs[heap[p]] <= fs[k]) break; heap[i] = heap[p]; i = p; }
  heap[i] = k;
}
function pop() {
  const top = heap[0], last = heap.pop()!;
  const n = heap.length;
  if (n) {
    let i = 0;
    const fl = fs[last];
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = -1, fm = fl;
      if (l < n && fs[heap[l]] < fm) { m = l; fm = fs[heap[l]]; }
      if (r < n && fs[heap[r]] < fm) { m = r; }
      if (m < 0) break;
      heap[i] = heap[m]; i = m;
    }
    heap[i] = last;
  }
  return top;
}

/** statistiques optionnelles (outil de mesure) */
export let navStats: { calls: number; fails: number; iters: number; slow?: number } | null = null;
export function setNavStats(v: typeof navStats) { navStats = v; }

export type CostFn = (w: World, i: number, j: number) => number;
export const vehicleCost: CostFn = (w, i, j) => {
  if (i < 0 || j < 0 || i >= N || j >= N) return Infinity;
  const k = j * N + i;
  if (w.occ[k] >= 0 || w.trees[k]) return Infinity;
  if (w.water[k] !== NO_WATER) return isBridge(w, i, j) ? 1 : Infinity;
  return 1;
};

export function findPath(w: World, from: P2, to: P2, cost: CostFn = walkCost, maxIter = 60000): P2[] | null {
  const si = clampI(Math.floor(from[0] / CELL)), sj = clampI(Math.floor(from[1] / CELL)), ti = clampI(Math.floor(to[0] / CELL)), tj = clampI(Math.floor(to[1] / CELL));
  // mémoire des trajets récents (machines qui repartent du même hangar vers les mêmes zones)
  const ck = `${cost === walkCost ? 'w' : cost === vehicleCost ? 'v' : ''}${maxIter}:${si},${sj}>${ti},${tj}:${occVersion.get(w) ?? 0}:${w.rev.water}:${w.rev.height}:${cost === vehicleCost ? w.rev.trees : w.rev.surf}`;
  const hit = cost === walkCost || cost === vehicleCost ? pathCache.get(ck) : undefined;
  if (hit !== undefined) { pathCache.delete(ck); pathCache.set(ck, hit); return hit ? hit.map((p) => [p[0], p[1]] as P2) : null; }
  const T0 = navStats ? performance.now() : 0;
  const r = findPath0(w, from, to, cost, maxIter);
  if (navStats && performance.now() - T0 > 8) { navStats.slow = (navStats.slow ?? 0) + 1; }
  if (cost === walkCost || cost === vehicleCost) { pathCache.set(ck, r ? r.map((p) => [p[0], p[1]] as P2) : null); if (pathCache.size > 400) pathCache.delete(pathCache.keys().next().value!); }
  return r;
}
const pathCache = new Map<string, P2[] | null>();
function findPath0(w: World, from: P2, to: P2, cost: CostFn, maxIter: number): P2[] | null {
  const si = clampI(Math.floor(from[0] / CELL)), sj = clampI(Math.floor(from[1] / CELL));
  let ti = clampI(Math.floor(to[0] / CELL)), tj = clampI(Math.floor(to[1] / CELL));
  if (!isFinite(cost(w, ti, tj))) { const n = nearestFree(w, ti, tj, cost); if (!n) return null; [ti, tj] = n; }
  if (lineFree(w, from, to, cost)) return [to];
  // zones accessibles : une cible hors de la zone du départ est refusée sans recherche
  const comp = components(w, cost);
  if (comp) {
    let cs = comp[sj * N + si];
    if (cs < 0) { const n = nearestFree(w, si, sj, cost); cs = n ? comp[n[1] * N + n[0]] : -1; }
    if (cs < 0 || cs !== comp[tj * N + ti]) { if (navStats) { navStats.calls++; navStats.fails++; } return null; }
  }
  cur++; if (cur > 4e9) { cur = 1; stamp.fill(0); closed.fill(0); }
  heap.length = 0;
  const s = sj * N + si, t = tj * N + ti;
  g[s] = 0; stamp[s] = cur; came[s] = -1; fs[s] = h(si, sj, ti, tj); push(s);
  let it = 0;
  while (heap.length && it++ < maxIter) {
    const k = pop();
    if (closed[k] === cur) continue;
    closed[k] = cur;
    if (k === t) break;
    const ki = k % N, kj = (k / N) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ki + di, nj = kj + dj;
      const c = cost(w, ni, nj); if (!isFinite(c)) continue;
      if (di && dj && (!isFinite(cost(w, ki + di, kj)) || !isFinite(cost(w, ki, kj + dj)))) continue;
      const nk = nj * N + ni;
      if (closed[nk] === cur) continue;
      const ng = g[k] + c * (di && dj ? 1.4142 : 1);
      if (stamp[nk] !== cur || ng < g[nk]) { stamp[nk] = cur; g[nk] = ng; came[nk] = k; fs[nk] = ng + h(ni, nj, ti, tj); push(nk); }
    }
  }
  if (navStats) { navStats.calls++; navStats.iters += it; if (closed[t] !== cur) { navStats.fails++; } }
  if (closed[t] !== cur) return null;
  const cells: P2[] = [];
  for (let k = t; k !== -1 && k !== s; k = came[k]) cells.push([((k % N) + 0.5) * CELL, (((k / N) | 0) + 0.5) * CELL]);
  cells.reverse();
  if (cells.length) cells[cells.length - 1] = isFinite(cost(w, Math.floor(to[0] / CELL), Math.floor(to[1] / CELL))) ? to : cells[cells.length - 1];
  return smooth(w, from, cells, cost);
}

// ---------------------------------------------------------------- composantes connexes (cache par état du monde)
const compCache = new Map<CostFn, { w: World; key: string; comp: Int32Array }>();
const queue = new Int32Array(SIZE);
function components(w: World, cost: CostFn): Int32Array | null {
  if (cost !== walkCost && cost !== vehicleCost) return null;
  const key = `${occVersion.get(w) ?? 0}:${w.rev.water}:${w.rev.height}:${w.rev.surf}:${cost === vehicleCost ? w.rev.trees : 0}`;
  const c = compCache.get(cost);
  if (c && c.w === w && c.key === key) return c.comp;
  const comp = c && c.w === w ? c.comp : new Int32Array(SIZE);
  comp.fill(-2);
  let label = 0;
  for (let k0 = 0; k0 < SIZE; k0++) {
    if (comp[k0] !== -2) continue;
    if (!isFinite(cost(w, k0 % N, (k0 / N) | 0))) { comp[k0] = -1; continue; }
    let qh = 0, qt = 0;
    queue[qt++] = k0; comp[k0] = label;
    while (qh < qt) {
      const k = queue[qh++], i = k % N, j = (k / N) | 0;
      for (let d = 0; d < 4; d++) {
        const ni = i + (d === 0 ? 1 : d === 1 ? -1 : 0), nj = j + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const nk = nj * N + ni;
        if (comp[nk] !== -2) continue;
        if (!isFinite(cost(w, ni, nj))) { comp[nk] = -1; continue; }
        comp[nk] = label; queue[qt++] = nk;
      }
    }
    label++;
  }
  compCache.set(cost, { w, key, comp });
  return comp;
}

const clampI = (v: number) => Math.max(0, Math.min(N - 1, v));
const h = (i: number, j: number, ti: number, tj: number) => { const dx = Math.abs(i - ti), dz = Math.abs(j - tj); return (dx + dz + (1.4142 - 2) * Math.min(dx, dz)) * 1.25; };

function nearestFree(w: World, i: number, j: number, cost: CostFn): [number, number] | null {
  for (let r = 1; r < 12; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
    if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
    if (isFinite(cost(w, i + a, j + b))) return [i + a, j + b];
  }
  return null;
}

export function lineFree(w: World, a: P2, b: P2, cost: CostFn = walkCost) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.ceil(L / 2);
  let base = 0;
  for (let k = 0; k <= n; k++) {
    const t = n ? k / n : 0;
    const c = cost(w, Math.floor((a[0] + (b[0] - a[0]) * t) / CELL), Math.floor((a[1] + (b[1] - a[1]) * t) / CELL));
    if (!isFinite(c)) return false;
    base += c;
  }
  // le raccourci n'est accepté que s'il n'impose pas un terrain bien plus pénible (sous-bois, bunkers...)
  return base / (n + 1) < 1.9;
}

function smooth(w: World, from: P2, pts: P2[], cost: CostFn): P2[] {
  const out: P2[] = [];
  let anchor = from, i = 0;
  while (i < pts.length) {
    let j = Math.min(pts.length - 1, i + 24);
    while (j > i && !lineFree(w, anchor, pts[j], cost)) j--;
    out.push(pts[j]); anchor = pts[j]; i = j + 1;
  }
  return out;
}
