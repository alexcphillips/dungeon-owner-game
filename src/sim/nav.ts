import { canClimb, Grid, H, idx, isOpen, W } from './grid';

export type MoveKind = 'walk' | 'up' | 'drop' | 'climb' | 'jump';
export interface Step { x: number; y: number; kind: MoveKind }
export const MAX_DROP = 7, SAFE_DROP = 3;

/** Whether a body two tiles tall can be here: feet at (x, y), standing on rock or holding on to something. */
export const canStand = (g: Grid, x: number, y: number) =>
  isOpen(g, x, y) && isOpen(g, x, y - 1) && (!isOpen(g, x, y + 1) || canClimb(g, x, y) || canClimb(g, x, y + 1));

function moves(g: Grid, x: number, y: number, each: (x: number, y: number, kind: MoveKind, cost: number) => void) {
  for (const d of [-1, 1]) {
    const nx = x + d;
    if (canStand(g, nx, y)) each(nx, y, 'walk', 1);
    else if (isOpen(g, nx, y) && isOpen(g, nx, y - 1)) {
      for (let n = 1; n <= MAX_DROP; n++) {
        if (!isOpen(g, nx, y + n)) break;
        if (canStand(g, nx, y + n)) { each(nx, y + n, 'drop', 1 + n * 0.7 + (n > SAFE_DROP ? 6 * (n - SAFE_DROP) : 0)); break; }
      }
      for (let n = 2; n <= 3; n++) {
        if (!isOpen(g, x + d * n, y) || !isOpen(g, x + d * n, y - 1) || !isOpen(g, x + d * (n - 1), y - 2)) break;
        if (canStand(g, x + d * n, y)) { each(x + d * n, y, 'jump', n + 1.5); break; }
      }
    }
    for (let n = 1; n <= 2; n++) if (isOpen(g, x, y - 1 - n) && canStand(g, nx, y - n)) { each(nx, y - n, 'up', 1 + n); break; } else if (!isOpen(g, x, y - 1 - n)) break;
  }
  if (canClimb(g, x, y) && canStand(g, x, y - 1)) each(x, y - 1, 'climb', 1.6);
  if (canClimb(g, x, y + 1) && canStand(g, x, y + 1)) each(x, y + 1, 'climb', 1.4);
}

export interface Reach { dist: Float64Array; prev: Int32Array; kind: MoveKind[] }

/** Shortest ways from one spot to everywhere. `extra` adds a cost per tile, which is how a party prefers one way over another. */
export function explore(g: Grid, x: number, y: number, extra?: (i: number) => number): Reach {
  const n = W * H, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), kind: MoveKind[] = [];
  const heap: number[] = [], key: number[] = [];
  const push = (i: number, k: number) => { let c = heap.length; heap.push(i); key.push(k); while (c > 0) { const p = (c - 1) >> 1; if (key[p] <= key[c]) break; swap(p, c); c = p; } };
  const swap = (a: number, b: number) => { [heap[a], heap[b]] = [heap[b], heap[a]]; [key[a], key[b]] = [key[b], key[a]]; };
  if (!canStand(g, x, y)) return { dist, prev, kind };
  dist[idx(x, y)] = 0; push(idx(x, y), 0);
  while (heap.length) {
    const i = heap[0], k = key[0], li = heap.pop()!, lk = key.pop()!;
    if (heap.length) { heap[0] = li; key[0] = lk; for (let c = 0; ;) { let s = c; for (const q of [2 * c + 1, 2 * c + 2]) if (q < heap.length && key[q] < key[s]) s = q; if (s === c) break; swap(s, c); c = s; } }
    if (k > dist[i]) continue;
    moves(g, i % W, (i / W) | 0, (nx, ny, m, cost) => {
      const j = idx(nx, ny), d = k + cost + (extra ? extra(j) : 0);
      if (d < dist[j] - 1e-4) { dist[j] = d; prev[j] = i; kind[j] = m; push(j, d); }
    });
  }
  return { dist, prev, kind };
}
export function trace(r: Reach, x: number, y: number): Step[] | null {
  let i = idx(x, y); if (!isFinite(r.dist[i])) return null;
  const out: Step[] = [];
  while (r.prev[i] >= 0) { out.unshift({ x: i % W, y: (i / W) | 0, kind: r.kind[i] }); i = r.prev[i]; }
  return out;
}
export const findPath = (g: Grid, ax: number, ay: number, bx: number, by: number, extra?: (i: number) => number) => trace(explore(g, ax, ay, extra), bx, by);
