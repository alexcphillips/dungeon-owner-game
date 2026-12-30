import piecesData from '../../content/pieces.json';
import visitorsData from '../../content/visitors.json';
import { Decor, makeCave, Spot } from './cave';
import { BEDROCK, GATE_X, GROUND, Grid, H, idx, inside, isOpen, MOUTH_H, MOUTH_X, OPEN, pack, ROCK, RUBBLE, tileAt, unpack, W } from './grid';
import { canStand, explore, findPath, MoveKind, SAFE_DROP, Step, trace } from './nav';
import { next } from './rng';

export const TICK = 1 / 30;
export const SAVE_VERSION = 1;
export type PieceKind = keyof typeof piecesData;
export type TrapKind = 'rockfall' | 'spikes';
export type VisitorKind = keyof typeof visitorsData;
export const PIECES = piecesData, VISITORS = visitorsData;
export const DIG_COST = 1, LADDER_COST = 2;

/** How fast loose rocks drop: they fall this many tiles times seconds squared. */
export const FALL = 26;
/** Seconds from a trap going off to it hitting. */
export const strikesAfter = (p: Piece) => (p.kind === 'rockfall' ? Math.sqrt(Math.max(0, p.y - p.top) / FALL) : 0);
export interface Piece { id: number; kind: PieceKind; x: number; y: number; ready: boolean; /** Where the ceiling is, for what hangs from it. */ top: number; /** Seconds since it went off. */ since: number }
export interface Visitor {
  id: number; kind: VisitorKind; name: string; hp: number; max: number;
  x: number; y: number; from: Spot; to: Step | null; k: number; path: Step[]; wait: number; dir: 1 | -1;
  mood: 'coming' | 'waiting' | 'seeking' | 'grabbing' | 'leaving' | 'dead' | 'gone';
  fear: number; nerve: number; loot: number; say: string; sayFor: number; timer: number; gait: number;
}
export interface Party { id: number; members: Visitor[]; entered: boolean; patience: number; first: boolean }
/** The opening, in order: hang a trap, clear the rocks, watch the first raid, build the gate. */
export type Lesson = 'trap' | 'rocks' | 'raid' | 'gate' | 'done';
export interface Report { dead: number; escaped: number; gained: number; lost: number; first: boolean }

export interface World extends Grid {
  seed: number; rng: number; ids: number; time: number; plan: string; lesson: Lesson;
  heart: Spot; hoard: Spot; decor: Decor[]; pieces: Piece[];
  gate: { built: boolean; open: boolean };
  gold: number; bodies: number; fame: number; raids: number;
  party: Party | null; nextParty: number; report: Report | null;
}
/** What just happened, for the drawing and sound. Read and cleared by whoever is showing the game. */
export type GameEvent = { type: 'dig' | 'hit' | 'trap' | 'died' | 'grab' | 'gate' | 'raid-over' | 'lesson'; x: number; y: number; n?: number };

const FIRST = ['Mara', 'Bram', 'Odile', 'Tarn', 'Wick', 'Sela', 'Corin', 'Hesper', 'Dunstan', 'Ivo', 'Petra', 'Lorcan', 'Yara', 'Fenn', 'Greta', 'Osric', 'Nell', 'Rook', 'Tamsin', 'Aldo'];

export class Game {
  events: GameEvent[] = [];
  /** Goes up whenever the rock changes, so drawing knows to redo it. */
  rockVersion = 0;
  private strokes: { cells: number[]; cost: number; ladder: boolean }[] = [];
  constructor(public w: World) {}

  static fresh(seed: number, plan?: string): Game {
    const c = makeCave(seed, plan), w: World = {
      tiles: c.tiles, climb: c.climb, seed, rng: seed ^ 0x5bd1e995, ids: 1, time: 0, plan: c.plan, lesson: 'trap', heart: c.heart, hoard: c.hoard, decor: c.decor, pieces: [],
      gate: { built: false, open: false }, gold: 80, bodies: 0, fame: 0, raids: 0, party: null, nextParty: 0, report: null,
    };
    w.pieces.push({ id: w.ids++, kind: 'heart', ...c.heart, ready: true, top: 0, since: 0 }, { id: w.ids++, kind: 'hoard', ...c.hoard, ready: true, top: 0, since: 0 });
    return new Game(w);
  }
  save(): string { return JSON.stringify({ ...this.w, version: SAVE_VERSION, tiles: pack(this.w.tiles), climb: pack(this.w.climb) }); }
  static load(text: string): Game {
    const { version, ...s } = JSON.parse(text);
    if (version !== SAVE_VERSION) throw new Error(`save version ${version} isn’t supported`);
    return new Game({ ...s, tiles: unpack(s.tiles), climb: unpack(s.climb) });
  }

  private rnd() { const [s, v] = next(this.w.rng); this.w.rng = s; return v; }
  private emit(type: GameEvent['type'], x: number, y: number, n?: number) { if (this.events.length < 200) this.events.push({ type, x, y, n }); }
  private setLesson(l: Lesson) { this.w.lesson = l; this.emit('lesson', 0, 0); }

  // ---------- planning ----------
  /** The plan is locked from the moment a party walks in until it's gone. */
  get locked() { return !!this.w.party?.entered; }
  private busy() { return this.locked ? 'Locked while they’re inside' : ''; }
  private holds(x: number, y: number) { return this.w.pieces.some(p => Math.abs(p.x - x) <= Math.max(1, PIECES[p.kind].half) && (y === p.y + 1 || (p.kind === 'rockfall' && y === p.top - 1))); }

  canDig(x: number, y: number): string {
    const t = tileAt(this.w, x, y);
    if (this.busy()) return this.busy();
    if (this.w.lesson !== 'done') return 'Not yet';
    if (t !== ROCK) return t === BEDROCK ? 'Too hard to dig' : 'Nothing to dig there';
    if (this.holds(x, y)) return 'Something is resting on that rock';
    return this.w.gold < DIG_COST ? 'Not enough gold' : '';
  }
  /** Digs a square brush. The tiles of one drag share a stroke, so undo takes back the whole drag. */
  dig(x: number, y: number, size = 1, newStroke = true): string {
    let why = 'Nothing to dig there', dug = 0; const o = Math.floor((size - 1) / 2);
    if (newStroke || !this.strokes.length || this.strokes[this.strokes.length - 1].ladder) this.strokes.push({ cells: [], cost: 0, ladder: false });
    const s = this.strokes[this.strokes.length - 1];
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const cx = x - o + i, cy = y - o + j, no = this.canDig(cx, cy); if (no) { if (no !== 'Nothing to dig there') why = no; continue; }
      this.w.tiles[idx(cx, cy)] = OPEN; this.w.gold -= DIG_COST; s.cells.push(idx(cx, cy)); s.cost += DIG_COST; dug++; this.emit('dig', cx, cy);
    }
    if (!s.cells.length) this.strokes.pop();
    if (dug) this.rockVersion++;
    return dug ? '' : why;
  }
  ladder(x: number, y: number, newStroke = true): string {
    if (this.busy()) return this.busy();
    if (this.w.lesson !== 'done') return 'Not yet';
    if (tileAt(this.w, x, y) !== OPEN || x <= GATE_X) return 'Ladders go in open space';
    if (this.w.climb[idx(x, y)]) return 'Already climbable';
    if (this.w.gold < LADDER_COST) return 'Not enough gold';
    if (newStroke || !this.strokes.length || !this.strokes[this.strokes.length - 1].ladder) this.strokes.push({ cells: [], cost: 0, ladder: true });
    const s = this.strokes[this.strokes.length - 1]; s.cells.push(idx(x, y)); s.cost += LADDER_COST; this.w.climb[idx(x, y)] = 2; this.w.gold -= LADDER_COST; return '';
  }
  get canUndo() { return this.strokes.length > 0 && !this.locked; }
  undo(): string {
    if (this.busy()) return this.busy();
    const s = this.strokes[this.strokes.length - 1]; if (!s) return 'Nothing to undo';
    if (!s.ladder && this.w.pieces.some(p => s.cells.some(c => { const x = c % W, y = (c / W) | 0; return Math.abs(p.x - x) <= 2 && y <= p.y && y >= Math.min(p.y - 2, p.top); }))) return 'Something was built there since';
    this.strokes.pop(); for (const c of s.cells) { if (s.ladder) this.w.climb[c] = 0; else { this.w.tiles[c] = ROCK; this.w.climb[c] = 0; } }
    this.w.gold += s.cost; this.rockVersion++; return '';
  }

  private ceiling(x: number, y: number) { let t = y - 1; while (isOpen(this.w, x, t - 1) && y - t < 12) t--; return t; }
  canPlace(kind: TrapKind, x: number, y: number): string {
    if (this.busy()) return this.busy();
    const w = this.w, first = w.lesson === 'trap';
    if (!first && w.lesson !== 'done') return 'Not yet';
    if (x <= GATE_X + 1 || !canStand(w, x, y) || isOpen(w, x, y + 1) || w.climb[idx(x, y)]) return 'It needs solid ground';
    if (w.pieces.some(p => Math.abs(p.x - x) <= PIECES[p.kind].half + PIECES[kind].half + 1 && Math.abs(p.y - y) < 3)) return 'Too close to something else';
    if (kind === 'rockfall') { const h = y - this.ceiling(x, y); if (h < 2) return 'No room to hang rocks'; if (h > 9) return 'The ceiling is too high'; }
    if (first && !this.firstSpots().some(s => s.x === x && s.y === y)) return 'They won’t walk there';
    return !first && w.gold < PIECES[kind].cost ? 'Not enough gold' : '';
  }
  place(kind: TrapKind, x: number, y: number): string {
    const no = this.canPlace(kind, x, y); if (no) return no;
    const w = this.w, first = w.lesson === 'trap'; if (!first) w.gold -= PIECES[kind].cost;
    w.pieces.push({ id: w.ids++, kind, x, y, ready: true, top: this.ceiling(x, y), since: 0 }); this.strokes = [];
    if (first) this.setLesson('rocks');
    return '';
  }
  remove(id: number): string {
    if (this.busy()) return this.busy();
    const p = this.w.pieces.find(q => q.id === id);
    if (!p || p.kind === 'heart' || p.kind === 'hoard') return 'That has to stay';
    if (this.w.lesson !== 'done') return 'Not yet';
    this.w.pieces = this.w.pieces.filter(q => q !== p); this.w.gold += Math.floor(PIECES[p.kind].cost / 2); return '';
  }
  /** Where the first trap may hang: on the way in, near enough to the mouth to watch it work. */
  private spots: Spot[] | null = null;
  firstSpots(): Spot[] {
    if (this.spots) return this.spots;
    const w = this.w, g: Grid = { climb: w.climb, tiles: w.tiles.map(t => (t === RUBBLE ? OPEN : t)) }, path = findPath(g, MOUTH_X - 2, GROUND - 1, w.hoard.x, w.hoard.y) ?? [];
    return (this.spots = path.slice(10, 34).filter(s => canStand(g, s.x, s.y) && !isOpen(g, s.x, s.y + 1) && !g.climb[idx(s.x, s.y)] && s.y - this.ceiling(s.x, s.y) >= 2 && s.y - this.ceiling(s.x, s.y) <= 9).map(s => ({ x: s.x, y: s.y })));
  }

  // ---------- the entrance ----------
  clearRubble(x: number, y: number): string {
    if (tileAt(this.w, x, y) !== RUBBLE) return 'Nothing to clear';
    if (this.w.lesson === 'trap') return 'Hang the trap first';
    this.w.tiles[idx(x, y)] = OPEN; this.rockVersion++; this.emit('dig', x, y);
    if (!this.w.tiles.includes(RUBBLE)) { this.setLesson('raid'); this.arrive(['scavenger', 'scavenger'], true); }
    return '';
  }
  buildGate(): string {
    if (this.w.gate.built) return 'Already built';
    if (this.w.lesson !== 'gate') return 'Not yet';
    this.w.gate = { built: true, open: false }; this.w.nextParty = 40; this.emit('gate', GATE_X, GROUND - 1); this.setLesson('done'); return '';
  }
  setGate(open: boolean): string {
    if (!this.w.gate.built) return 'There’s no gate yet';
    if (this.busy()) return this.busy();
    this.w.gate.open = open; this.emit('gate', GATE_X, GROUND - 1); return '';
  }

  // ---------- the raid ----------
  arrive(kinds: VisitorKind[], first = false) {
    const w = this.w;
    w.party = {
      id: w.ids++, entered: false, patience: 25, first,
      members: kinds.map((kind, i) => {
        const v = VISITORS[kind], hp = Math.round(v.hp * (first ? 0.55 : 1)), y = GROUND - 1, x = -1 - i * 1.3;
        return { id: w.ids++, kind, name: FIRST[Math.floor(this.rnd() * FIRST.length)], hp, max: hp, x, y, from: { x: Math.round(x), y }, to: null, k: 0, path: [], wait: i * 0.4, dir: 1, mood: 'coming', fear: 0, nerve: v.nerve + (this.rnd() - 0.5) * 0.3, loot: 0, say: '', sayFor: 0, timer: 0, gait: this.rnd() };
      }),
    };
  }
  private enter(p: Party) {
    const w = this.w, salt = Math.floor(this.rnd() * 1e6);
    p.entered = true; this.strokes = []; w.report = null;
    // Each party leans toward its own way in, so one corridor of traps doesn't catch everyone.
    const lean = (i: number) => ((Math.imul((i % W >> 3) * 31 + (((i / W) | 0) >> 3) * 17 + salt, 2654435761) >>> 24) / 255) * (p.first ? 0 : 1.1);
    const path = findPath(w, MOUTH_X - 1, GROUND - 1, w.hoard.x, w.hoard.y, lean) ?? [];
    p.members.forEach((m, i) => { m.mood = 'seeking'; m.path = [...path]; m.from = { x: MOUTH_X - 1, y: GROUND - 1 }; m.wait = i * 0.5; m.to = null; });
    this.speak(p.members[0], p.first ? 'Told you there was a cave.' : 'Stay close. Watch the floor.');
  }
  private speak(m: Visitor, s: string, t = 2.6) { m.say = s; m.sayFor = t; }
  private pick(a: string[]) { return a[Math.floor(this.rnd() * a.length)]; }

  private leave(m: Visitor, line: string) {
    if (m.mood === 'leaving') return;
    m.mood = 'leaving'; const at = m.to ?? m.from; m.path = trace(explore(this.w, at.x, at.y), MOUTH_X - 1, GROUND - 1) ?? []; this.speak(m, line);
  }
  private hurt(m: Visitor, n: number) {
    if (m.mood === 'dead') return;
    n = Math.min(m.hp, Math.round(n)); m.hp -= n; m.fear += (n / m.max) * 0.7; this.emit('hit', m.x, m.y, n);
    if (m.hp <= 0) {
      m.mood = 'dead'; m.timer = 0; m.say = ''; this.emit('died', m.x, m.y);
      for (const o of this.w.party!.members) if (o !== m && o.mood !== 'dead' && o.mood !== 'gone') { o.fear += 0.35; if (Math.hypot(o.x - m.x, o.y - m.y) < 8) this.speak(o, this.pick([`${m.name}! No!`, `${m.name}’s dead!`])); }
    } else this.speak(m, this.pick(['Aagh!', 'My leg!', 'What was that?!']), 1.4);
  }
  private under(p: Piece) { return this.w.party ? this.w.party.members.filter(o => o.mood !== 'gone' && Math.abs(o.x - p.x) <= PIECES[p.kind].half + 0.6 && Math.abs(o.y - p.y) < (p.kind === 'rockfall' ? 3.2 : 1.2)) : []; }
  private strike(p: Piece) { this.emit('trap', p.x, p.y); for (const o of this.under(p)) this.hurt(o, PIECES[p.kind].damage * (0.9 + this.rnd() * 0.2)); }
  /** A visitor's feet have landed on a tile. */
  private landed(m: Visitor, kind: MoveKind, fell: number) {
    if (kind === 'drop' && fell > SAFE_DROP) this.hurt(m, (fell - SAFE_DROP) * 9);
    const { x, y } = m.from;
    for (const p of this.w.pieces) {
      if (!p.ready || (p.kind !== 'rockfall' && p.kind !== 'spikes') || p.x !== x || p.y !== y) continue;
      p.ready = false; p.since = 0; if (p.kind === 'spikes') { this.strike(p); continue; }
      // rocks take a moment to land, and whoever is under them freezes and looks up
      this.emit('dig', p.x, p.top); for (const o of this.under(p)) o.wait = Math.max(o.wait, strikesAfter(p) + 0.05);
    }
    if (m.mood === 'seeking' && m.fear > m.nerve) this.leave(m, this.pick(['I’m getting out of here!', 'Not worth it. Run!']));
    if (m.mood === 'seeking' && Math.abs(x - this.w.hoard.x) <= 1 && y === this.w.hoard.y) { m.mood = 'grabbing'; m.timer = 1.6; this.speak(m, this.pick(['Look at it all!', 'We’re rich!'])); }
  }
  private walk(m: Visitor, dt: number) {
    const v = VISITORS[m.kind]; if ((m.wait -= dt) > 0) return;
    let left = dt;
    while (left > 0 && m.mood !== 'dead') {
      if (!m.to) { m.to = m.path.shift() ?? null; m.k = 0; if (!m.to) return; if (m.to.x !== m.from.x) m.dir = m.to.x > m.from.x ? 1 : -1; }
      const t = m.to, dy = Math.abs(t.y - m.from.y), dx = Math.abs(t.x - m.from.x), hurry = m.mood === 'leaving' ? 1.25 : 1;
      const time = (t.kind === 'walk' ? 1 / v.speed : t.kind === 'climb' ? 1.15 / v.speed : t.kind === 'up' ? (0.7 + dy * 0.5) / v.speed : t.kind === 'jump' ? (dx * 0.8) / v.speed : 0.2 + Math.sqrt(dy) * 0.16) / hurry;
      const use = Math.min(left, (1 - m.k) * time); m.k += use / time; left -= use; m.gait += (use / time) * Math.max(0.4, dx) * 0.42;
      const k = m.k, f = m.from, side = t.kind === 'up' ? Math.max(0, k * 2 - 1) : t.kind === 'drop' ? Math.min(1, k * 2) : k, down = t.kind === 'up' ? Math.min(1, k * 1.6) : t.kind === 'drop' ? Math.max(0, k * 1.5 - 0.5) ** 2 : k;
      m.x = f.x + (t.x - f.x) * side; m.y = f.y + (t.y - f.y) * down - (t.kind === 'jump' ? Math.sin(k * Math.PI) * 0.7 : 0);
      if (m.k >= 0.9999) { const fell = t.y - f.y; m.from = { x: t.x, y: t.y }; m.x = t.x; m.y = t.y; m.to = null; this.landed(m, t.kind, fell); if (m.mood === 'grabbing') return; }
    }
  }
  private raid(p: Party, dt: number) {
    const w = this.w;
    if (!p.entered) {
      const shut = w.gate.built && !w.gate.open; let near = true;
      p.members.forEach((m, i) => { const goal = MOUTH_X - 1.6 - i * 1.2; m.gait += dt * (m.x < goal ? 1.1 : 0); m.x = Math.min(goal, m.x + VISITORS[m.kind].speed * dt); m.mood = m.x < goal ? 'coming' : 'waiting'; if (m.x < goal) near = false; });
      if (!near) return;
      if (!shut) return this.enter(p);
      if (p.patience === 25) this.speak(p.members[0], 'It’s shut. Give it a minute.');
      if ((p.patience -= dt) <= 0) { w.party = null; w.fame = Math.max(0, w.fame - 1); w.nextParty = 35; this.emit('raid-over', 0, 0); }
      return;
    }
    for (const m of p.members) {
      m.sayFor = Math.max(0, m.sayFor - dt);
      if (m.mood === 'dead') { m.timer += dt; const floor = this.floorUnder(m); if (m.y < floor) m.y = Math.min(floor, m.y + 9 * dt); continue; }
      if (m.mood === 'gone') continue;
      if (m.mood === 'grabbing') {
        if ((m.timer -= dt) <= 0) { const n = Math.min(w.gold, VISITORS[m.kind].carry); w.gold -= n; m.loot += n; this.emit('grab', m.x, m.y, n); this.leave(m, n ? this.pick(['Grab it and go!', 'That’ll do. Back, quick!']) : 'It’s empty. All that for nothing.'); }
        continue;
      }
      this.walk(m, dt);
      if (m.mood === 'leaving' && !m.to && !m.path.length) { m.mood = 'gone'; m.sayFor = 0; }
    }
    if (p.members.every(m => m.mood === 'gone' || (m.mood === 'dead' && m.timer > 2.2))) this.raidOver(p);
  }
  private floorUnder(m: Visitor) { const x = Math.round(m.x); let y = Math.round(m.y); while (y < H - 1 && isOpen(this.w, x, y + 1)) y++; return y; }
  private raidOver(p: Party) {
    const w = this.w, dead = p.members.filter(m => m.mood === 'dead'), out = p.members.filter(m => m.mood === 'gone');
    const back = dead.reduce((s, m) => s + m.loot, 0), purse = dead.reduce((s, m) => s + VISITORS[m.kind].purse, 0), lost = out.reduce((s, m) => s + m.loot, 0);
    w.gold += back + purse; w.bodies += dead.length; w.raids++; w.fame = Math.min(100, w.fame + 1 + out.length * 0.5 + lost / 20);
    w.report = { dead: dead.length, escaped: out.length, gained: purse, lost, first: p.first };
    for (const q of w.pieces) { q.ready = true; q.since = 0; }
    w.party = null; w.nextParty = 45; this.emit('raid-over', 0, 0);
    if (w.lesson === 'raid') this.setLesson('gate');
  }

  step(dt = TICK) {
    const w = this.w; w.time += dt;
    for (const p of w.pieces) if (!p.ready) { const was = p.since, at = strikesAfter(p); p.since += dt; if (p.kind === 'rockfall' && was < at && p.since >= at) this.strike(p); }
    if (w.party) return this.raid(w.party, dt);
    if (w.lesson !== 'done') return;
    if ((w.nextParty -= dt) <= 0) {
      const n = 2 + (this.rnd() < 0.2 + w.fame / 60 ? 1 : 0) + (this.rnd() < w.fame / 60 ? 1 : 0);
      this.arrive(Array.from({ length: n }, () => (this.rnd() < Math.min(0.5, (w.fame - 3) / 25) ? 'knight' : 'scavenger')));
    }
  }
  blocked(x: number, y: number) { return !inside(x, y) || !isOpen(this.w, x, y); }
  static mouth = { x: MOUTH_X, y: GROUND - 1, h: MOUTH_H };
}
