import { describe, expect, it } from 'vitest';
import { makeCave, PLANS } from './cave';
import { GROUND, H, idx, MOUTH_X, OPEN, ROCK, RUBBLE, W } from './grid';
import { canStand, findPath } from './nav';
import { Game, strikesAfter } from './world';

const run = (g: Game, seconds: number, until = () => false) => { for (let i = 0; i < seconds * 30 && !until(); i++) g.step(); };
const clearAll = (g: Game) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g.w.tiles[idx(x, y)] === RUBBLE) g.clearRubble(x, y); };
const opening = (seed: number) => { const g = Game.fresh(seed), s = g.firstSpots(); expect(g.place('rockfall', s[s.length >> 1].x, s[s.length >> 1].y)).toBe(''); clearAll(g); return g; };

describe('caves', () => {
  it('every plan gives playable caves, and they differ', () => {
    for (const p of PLANS) { const seen = new Set<string>(); for (let s = 0; s < 8; s++) { const c = makeCave(s * 31 + 5, p.id); seen.add(c.tiles.join('')); expect(c.plan).toBe(p.id); } expect(seen.size).toBe(8); }
  });
  it('a seed always gives the same cave', () => { for (const s of [1, 2, 99, 123456]) expect(makeCave(s)).toEqual(makeCave(s)); });
  it('seeds reach most of the plans, and each has room for the first trap', () => {
    const plans = new Set<string>();
    for (let s = 1; s <= 120; s++) { const g = Game.fresh(s); plans.add(g.w.plan); expect(g.firstSpots().length, `seed ${s} ${g.w.plan}`).toBeGreaterThan(4); }
    expect(plans.size).toBeGreaterThan(PLANS.length * 0.8);
  });
});

describe('the opening', () => {
  it('runs in order: trap, rocks, raid, gate', () => {
    const g = Game.fresh(3); expect(g.w.lesson).toBe('trap');
    expect(g.clearRubble(MOUTH_X, GROUND - 1)).not.toBe(''); expect(g.dig(40, 40)).not.toBe(''); expect(g.buildGate()).not.toBe('');
    const s = g.firstSpots()[6]; expect(g.place('rockfall', s.x, s.y)).toBe(''); expect(g.w.gold).toBe(80); expect(g.w.lesson).toBe('rocks');
    clearAll(g); expect(g.w.lesson).toBe('raid'); run(g, 90, () => g.w.lesson === 'gate'); expect(g.w.lesson).toBe('gate');
    expect(g.buildGate()).toBe(''); expect(g.w.lesson).toBe('done');
  });
  it('the starter trap kills the first two wherever it hangs', () => {
    for (let seed = 1; seed <= 25; seed++) for (const at of [0, 0.5, 0.99]) {
      const g = Game.fresh(seed), s = g.firstSpots(), p = s[Math.floor(at * s.length)];
      if (g.place('rockfall', p.x, p.y)) continue;
      clearAll(g); run(g, 90, () => g.w.lesson === 'gate'); expect(g.w.report, `seed ${seed} at ${at}`).toMatchObject({ dead: 2, escaped: 0 });
    }
  });
});

describe('traps', () => {
  it('rocks hurt people when they land, not when they let go', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const g = opening(seed), trap = g.w.pieces.find(p => p.kind === 'rockfall')!, hurt = () => g.w.party!.members.some(m => m.hp < m.max);
      run(g, 90, () => !trap.ready); expect(hurt(), `seed ${seed}`).toBe(false); run(g, 2, hurt); expect(trap.since, `seed ${seed}`).toBeGreaterThanOrEqual(strikesAfter(trap));
    }
  });
});

describe('raids', () => {
  const ready = (seed: number) => { const g = opening(seed); run(g, 90, () => g.w.lesson === 'gate'); g.buildGate(); return g; };
  it('a shut gate keeps them out, an open one lets them in, and the plan locks', () => {
    const g = ready(4); run(g, 50); expect(g.w.party?.entered).toBe(false); run(g, 60, () => !g.w.party); expect(g.w.raids).toBe(1);
    g.setGate(true); run(g, 90, () => g.locked); expect(g.locked).toBe(true);
    expect(g.dig(50, 50)).toMatch(/Locked/); expect(g.setGate(false)).toMatch(/Locked/); run(g, 200, () => !g.w.party); expect(g.w.party).toBeNull(); expect(g.w.raids).toBe(2);
  });
  it('raids always end, gold is never negative, and they last a watchable time', () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 20; seed++) { const g = ready(seed); g.setGate(true); for (let r = 0; r < 4; r++) { run(g, 120, () => g.locked); const t = g.w.time; run(g, 240, () => !g.w.party); expect(g.w.party, `seed ${seed}`).toBeNull(); times.push(g.w.time - t); expect(g.w.gold).toBeGreaterThanOrEqual(0); } }
    times.sort((a, b) => a - b); expect(times[times.length >> 1]).toBeGreaterThan(15); expect(times[times.length - 1]).toBeLessThan(180);
  });
  it('is the same every time, through a save too', () => {
    const a = ready(8), b = ready(8); a.setGate(true); b.setGate(true); run(a, 55); run(b, 55);
    const c = Game.load(a.save()); expect(c.save()).toBe(a.save()); run(b, 60); run(c, 60); expect(c.save()).toBe(b.save());
  });
});

describe('digging', () => {
  const ready = () => { const g = opening(5); run(g, 90, () => g.w.lesson === 'gate'); g.buildGate(); return g; };
  it('costs gold, and undo gives a whole drag back', () => {
    const g = ready(), before = g.save(), i = g.w.tiles.findIndex((t, n) => t === ROCK && n > W * 30 && [1, 2, 3].every(k => g.w.tiles[n + k] === ROCK)), x = i % W, y = (i / W) | 0;
    const gold = g.w.gold; g.dig(x, y, 1, true); g.dig(x + 1, y, 1, false); g.dig(x + 2, y, 1, false); expect(g.w.gold).toBe(gold - 3); expect(g.w.tiles[i]).toBe(OPEN);
    expect(g.undo()).toBe(''); expect(g.save()).toBe(before);
  });
  it('never drops the hoard or the heart, or opens the hill', () => {
    const g = ready(); g.w.gold = 1e6; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g.dig(x, y);
    for (const s of [g.w.heart, g.w.hoard]) { expect(canStand(g.w, s.x, s.y)).toBe(true); expect(g.w.tiles[idx(s.x, s.y + 1)]).not.toBe(OPEN); }
    g.setGate(false); expect(findPath(g.w, MOUTH_X - 2, GROUND - 1, 30, 30)).toBeDefined();
  });
});
