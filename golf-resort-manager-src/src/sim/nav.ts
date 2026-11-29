// Recherche de chemin A* sur la grille de 4 m (piétons et machines), avec lissage par ligne de vue.
import { World, N, CELL, walkCost, NO_WATER } from './world';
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

export type CostFn = (w: World, i: number, j: number) => number;
export const vehicleCost: CostFn = (w, i, j) => {
  if (i < 0 || j < 0 || i >= N || j >= N) return Infinity;
  const k = j * N + i;
  if (w.occ[k] >= 0 || w.water[k] !== NO_WATER || w.trees[k]) return Infinity;
  return 1;
};

export function findPath(w: World, from: P2, to: P2, cost: CostFn = walkCost, maxIter = 60000): P2[] | null {
  const si = clampI(Math.floor(from[0] / CELL)), sj = clampI(Math.floor(from[1] / CELL));
  let ti = clampI(Math.floor(to[0] / CELL)), tj = clampI(Math.floor(to[1] / CELL));
  if (!isFinite(cost(w, ti, tj))) { const n = nearestFree(w, ti, tj, cost); if (!n) return null; [ti, tj] = n; }
  if (lineFree(w, from, to, cost)) return [to];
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
  if (closed[t] !== cur) return null;
  const cells: P2[] = [];
  for (let k = t; k !== -1 && k !== s; k = came[k]) cells.push([((k % N) + 0.5) * CELL, (((k / N) | 0) + 0.5) * CELL]);
  cells.reverse();
  if (cells.length) cells[cells.length - 1] = isFinite(cost(w, Math.floor(to[0] / CELL), Math.floor(to[1] / CELL))) ? to : cells[cells.length - 1];
  return smooth(w, from, cells, cost);
}

const clampI = (v: number) => Math.max(0, Math.min(N - 1, v));
const h = (i: number, j: number, ti: number, tj: number) => { const dx = Math.abs(i - ti), dz = Math.abs(j - tj); return (dx + dz + (1.4142 - 2) * Math.min(dx, dz)) * 0.8; };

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
