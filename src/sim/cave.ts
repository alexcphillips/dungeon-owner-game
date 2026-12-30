import data from '../../content/caves.json';
import { BEDROCK, GROUND, Grid, H, idx, inside, isOpen, MOUTH_H, MOUTH_X, OPEN, ROCK, RUBBLE, RUBBLE_W, SKY, tileAt, W } from './grid';
import { canStand, explore, trace } from './nav';
import { makeRng, Rng } from './rng';

interface Chamber { x: number; floor: number; rx: number; ry: number; maybe?: number }
export interface Plan { id: string; chambers: Chamber[]; links: number[][]; hoard: number; heart: number }
export const PLANS = data.plans as Plan[];

export type DecorKind = 'mushroom' | 'stalagmite' | 'stalactite' | 'bones';
export interface Decor { kind: DecorKind; x: number; y: number; r: number }
export interface Spot { x: number; y: number }
export interface Cave extends Grid { plan: string; heart: Spot; hoard: Spot; decor: Decor[] }

/** A new cave. `rejects` counts why tries were thrown away, for the report. The seed picks the plan and every variation on it, and the same seed always gives the same cave. */
export function makeCave(seed: number, planId?: string, rejects?: Map<string, number>): Cave {
  const first = planId ? PLANS.findIndex(p => p.id === planId) : Math.floor(makeRng(seed)() * PLANS.length);
  if (first < 0) throw new Error(`no cave plan "${planId}"`);
  for (let i = 0; i < 400; i++) {
    const cave = attempt(PLANS[(first + (planId ? 0 : Math.floor(i / 40))) % PLANS.length], makeRng(Math.imul(seed, 7919) + i * 104729));
    if (typeof cave !== 'string') return cave;
    rejects?.set(cave, (rejects.get(cave) ?? 0) + 1);
  }
  throw new Error(`no playable cave for seed ${seed}`);
}

function attempt(plan: Plan, rnd: Rng): Cave | string {
  const g: Grid = { tiles: new Uint8Array(W * H).fill(ROCK), climb: new Uint8Array(W * H) };
  const carve = (x: number, y: number) => { if (inside(x, y) && g.tiles[idx(x, y)] === ROCK) g.tiles[idx(x, y)] = OPEN; };
  hillside(g, rnd);
  const rooms = plan.chambers.map(c => ({
    on: c.maybe === undefined || rnd() < c.maybe,
    x: Math.round(19 + c.x * (W - 28) + (rnd() - 0.5) * 7), y: Math.round(GROUND + 1 + c.floor * (H - GROUND - 12) + (rnd() - 0.5) * 6),
    rx: Math.max(3, c.rx * (0.8 + rnd() * 0.45)), ry: Math.max(2.5, c.ry * (0.8 + rnd() * 0.5)),
  }));
  rooms[0].y = Math.max(GROUND - 1, Math.min(GROUND + 3, rooms[0].y)); rooms[0].x = Math.max(20, rooms[0].x);
  for (const r of rooms) if (r.on) {
    const bump = rnd() * 9; let rough = 0;
    for (let x = -Math.ceil(r.rx); x <= r.rx; x++) {
      const t = Math.min(1, Math.abs(x) / r.rx); rough = rough * 0.6 + (rnd() - 0.5) * 1.6;
      const top = Math.round(r.y - 2 - r.ry * Math.sqrt(1 - t * t) + rough), low = r.y - (t > 0.8 ? 1 : 0) - (Math.sin((x + bump) * 0.9) > 0.86 ? 1 : 0);
      for (let y = Math.min(top, low - 2); y <= low; y++) carve(r.x + x, y);
    }
  }
  tunnel(g, carve, rnd, { x: MOUTH_X + RUBBLE_W + 2, y: GROUND - 1 }, rooms[0]);
  for (const [a, b] of plan.links) if (rooms[a].on && rooms[b].on) tunnel(g, carve, rnd, rooms[a], rooms[b]);

  // roots left hanging in solid rock or over nothing are cut away
  for (let i = 0; i < g.climb.length; i++) if (g.climb[i] && g.tiles[i] !== OPEN) g.climb[i] = 0;

  // It has to be playable: reachable both ways, with the heart deep enough to be worth the walk.
  const settle = (r: { x: number; y: number }): Spot | null => { for (let d = 0; d < 6; d++) for (const x of [r.x + d, r.x - d]) for (let y = r.y - 4; y <= r.y + 4; y++) if (canStand(g, x, y) && !isOpen(g, x, y + 1) && !isOpen(g, x - 1, y + 1) && !isOpen(g, x + 1, y + 1) && isOpen(g, x - 1, y) && isOpen(g, x + 1, y) && isOpen(g, x, y - 2) && !g.climb[idx(x, y)]) return { x, y }; return null; };
  const heart = settle(rooms[plan.heart]), hoard = settle(rooms[plan.hoard]);
  if (!heart || !hoard) return 'no flat spot for the heart or hoard';
  if (Math.hypot(heart.x - hoard.x, heart.y - hoard.y) < 9) return 'heart and hoard too close';
  for (let x = MOUTH_X; x < MOUTH_X + RUBBLE_W; x++) for (let y = GROUND - MOUTH_H; y < GROUND; y++) g.tiles[idx(x, y)] = OPEN;
  const out = { x: MOUTH_X - 2, y: GROUND - 1 }, go = explore(g, out.x, out.y), h = idx(heart.x, heart.y), o = idx(hoard.x, hoard.y), e = idx(out.x, out.y);
  if (!isFinite(go.dist[h]) || !isFinite(go.dist[o])) return 'heart or hoard unreachable';
  if (go.dist[h] < 55 || go.dist[o] < 35) return 'too short a walk';
  if (go.dist[h] > 230) return 'too long a walk';
  // A drop too high to climb back up grows roots, wherever there's no other way out.
  for (const t of [hoard, heart, ...rooms.filter(r => r.on).map(settle)]) {
    if (!t || isFinite(explore(g, t.x, t.y).dist[e])) continue;
    let from = out;
    for (const s of trace(go, t.x, t.y) ?? []) { if (s.kind === 'drop' && s.y - from.y > 2) for (let y = from.y; y <= s.y; y++) g.climb[idx(s.x, y)] = 1; from = s; }
  }
  if (!isFinite(explore(g, heart.x, heart.y).dist[e]) || !isFinite(explore(g, hoard.x, hoard.y).dist[e])) return 'no way back out';
  for (const r of rooms) if (r.on) { const s = settle(r); if (!s || !isFinite(go.dist[idx(s.x, s.y)])) return 'a chamber is cut off'; }
  const decor = decorate(g, rnd, [heart, hoard]);
  for (let x = MOUTH_X; x < MOUTH_X + RUBBLE_W; x++) for (let y = GROUND - MOUTH_H; y < GROUND; y++) g.tiles[idx(x, y)] = RUBBLE;
  return { ...g, plan: plan.id, heart, hoard, decor };
}

function hillside(g: Grid, rnd: Rng) {
  let rough = 0;
  for (let x = 0; x < W; x++) {
    rough = rough * 0.7 + (rnd() - 0.5) * 1.4;
    const top = x < MOUTH_X ? GROUND : Math.max(1, Math.round(GROUND - 6 - (x - MOUTH_X) * 0.75 + rough));
    for (let y = 0; y < H; y++) {
      if (y < top) g.tiles[idx(x, y)] = SKY;
      else if (x < MOUTH_X + 1 || y < top + 2 || x >= W - 2 || y >= H - 2) g.tiles[idx(x, y)] = BEDROCK;
    }
  }
  for (let x = MOUTH_X; x < MOUTH_X + 7; x++) { for (let y = GROUND - MOUTH_H; y < GROUND; y++) g.tiles[idx(x, y)] = OPEN; g.tiles[idx(x, GROUND)] = BEDROCK; }
}

/** A passage that slopes where it has the length to, and drops down a rooted shaft where it doesn't. */
function tunnel(g: Grid, carve: (x: number, y: number) => void, rnd: Rng, a: Spot, b: Spot) {
  const n = Math.abs(b.x - a.x), dir = Math.sign(b.x - a.x) || 1, dy = b.y - a.y, run = Math.max(0, n - 5) * 0.7;
  const slope = Math.max(-run, Math.min(run, dy)), rest = Math.round(dy - slope), cut = Math.round(n * (0.3 + rnd() * 0.4)); let extra = 0;
  const floor = (i: number) => a.y + Math.round(n ? (slope * i) / n : 0) + (i >= cut ? rest : 0);
  for (let i = 0; i <= n; i++) {
    if (rnd() < 0.4) extra = Math.floor(rnd() * 3);
    const y = floor(i); for (let k = 0; k <= 2 + extra; k++) carve(a.x + dir * i, y - k);
  }
  if (Math.abs(rest) > 0) {
    const x = a.x + dir * cut, y1 = a.y + Math.round(n ? (slope * cut) / n : 0), y2 = y1 + rest, lo = Math.min(y1, y2), hi = Math.max(y1, y2);
    for (let y = lo - 2; y <= hi; y++) { carve(x, y); if (rnd() < 0.75) carve(x + dir, y); }
    for (let y = lo; y <= hi; y++) g.climb[idx(x, y)] = 1;
  }
}

function decorate(g: Grid, rnd: Rng, keep: Spot[]): Decor[] {
  const out: Decor[] = []; let glow = 0;
  for (let y = 2; y < H - 2; y++) for (let x = MOUTH_X + 6; x < W - 2; x++) {
    if (tileAt(g, x, y) !== OPEN || g.climb[idx(x, y)] || keep.some(k => Math.abs(k.x - x) < 4 && Math.abs(k.y - y) < 4)) continue;
    const r = rnd(), v = rnd();
    if (!isOpen(g, x, y + 1)) {
      if (r < 0.06 && glow < 12 && !out.some(d => d.kind === 'mushroom' && Math.hypot(d.x - x, d.y - y) < 9)) { out.push({ kind: 'mushroom', x, y, r: v }); glow++; }
      else if (r > 0.93) out.push({ kind: 'stalagmite', x, y, r: v }); else if (r > 0.915) out.push({ kind: 'bones', x, y, r: v });
    } else if (!isOpen(g, x, y - 1) && isOpen(g, x, y + 2) && r < 0.2) out.push({ kind: 'stalactite', x, y, r: v });
  }
  return out;
}
