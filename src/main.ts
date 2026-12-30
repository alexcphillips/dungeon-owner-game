import { Renderer, View } from './render/renderer';
import { GATE_X, GROUND, H, idx, MOUTH_X, RUBBLE, W } from './sim/grid';
import { Game, PIECES, TICK, TrapKind } from './sim/world';
import './ui/style.css';

const $ = (id: string) => document.getElementById(id)!, SAVE = 'dungeon-1', query = new URLSearchParams(location.search);
type Tool = 'dig' | 'ladder' | TrapKind;
const isTrap = (t: Tool | null): t is TrapKind => t === 'rockfall' || t === 'spikes';

function start() {
  const canvas = $('view') as HTMLCanvasElement, draw = new Renderer(canvas), cam = draw.cam;
  const seed = () => (query.has('seed') ? +query.get('seed')! : Math.floor(Math.random() * 1e9));
  let game: Game, tool: Tool | null = null, brush = 2, picked: number | null = null, follow = true, spots: View['spots'] = [], spotKey = '?', asking = false, noteTimer = 0;
  const goal = { x: 0, y: 0, z: 0 };
  const load = () => { const s = query.has('seed') ? null : localStorage.getItem(SAVE); if (!s) return null; try { return Game.load(s); } catch (e) { console.warn('Could not read the save; kept as', SAVE + '-old', e); localStorage.setItem(SAVE + '-old', s); return null; } };
  const save = () => { if (!query.has('seed')) try { localStorage.setItem(SAVE, game.save()); } catch { /* private browsing: play without saving */ } };
  const begin = (g: Game) => { game = g; draw.reset(); tool = null; picked = null; asking = false; follow = true; spotKey = '?'; frameLesson(); cam.x = goal.x; cam.y = goal.y; cam.z = goal.z; };

  // ---------- the camera ----------
  const zoomFor = (tiles: number) => { const { w, h } = draw.size; return Math.max(18, Math.min(w / (w < h ? tiles * 0.8 : tiles), h / (tiles * 0.62), 72)); };
  function frameLesson() {
    const l = game.w.lesson; goal.z = zoomFor(l === 'done' ? 17 : 14);
    if (l === 'trap') { const s = game.firstSpots(), m = s[s.length >> 1]; goal.x = m.x; goal.y = m.y - 1; tool = 'rockfall'; }
    else { goal.x = MOUTH_X + 4; goal.y = GROUND - 1; tool = null; }
    follow = true;
  }
  /** Rock and sky are drawn from 24 tiles left of the map to 24 right of it, so never show past that. */
  const clampCam = () => { const { w } = draw.size; cam.z = Math.max(9, w / (W + 34), Math.min(110, cam.z)); const half = w / 2 / cam.z; cam.x = Math.max(half - 23, 0, Math.min(W - 2, W + 23 - half, cam.x)); cam.y = Math.max(2, Math.min(H - 2, cam.y)); };
  const zoomAt = (px: number, py: number, f: number) => { const [a, b] = draw.toTile(px, py); cam.z *= f; clampCam(); const [c, d] = draw.toTile(px, py); cam.x += a - c; cam.y += b - d; clampCam(); follow = false; };

  // ---------- touch and mouse ----------
  const fingers = new Map<number, [number, number]>(); let moved = 0, pinch = 0, last: [number, number] | null = null, stroke = false, hover: View['hover'] = null;
  const note = (t: string) => { if (!t) return; $('note').textContent = t; $('note').style.opacity = '1'; clearTimeout(noteTimer); noteTimer = window.setTimeout(() => ($('note').style.opacity = '0'), 1700); };
  const work = (px: number, py: number) => { // digging or clearing, along the whole way the finger moved
    const [x, y] = draw.toTile(px, py), from = last ?? [x, y], n = Math.max(1, Math.ceil(Math.hypot(x - from[0], y - from[1]) * 2)); let why = '';
    for (let i = 1; i <= n; i++) {
      const tx = Math.floor(from[0] + ((x - from[0]) * i) / n), ty = Math.floor(from[1] + ((y - from[1]) * i) / n);
      if (game.w.lesson === 'rocks') { game.clearRubble(tx, ty); continue; }
      const e = tool === 'dig' ? game.dig(tx, ty, brush, !stroke) : game.ladder(tx, ty, !stroke); if (!e) stroke = true; else if (!stroke && e !== 'Nothing to dig there') why = e;
    }
    last = [x, y]; return why;
  };
  const drags = () => tool === 'dig' || tool === 'ladder' || (game.w.lesson === 'rocks' && tool === null);
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 1) { moved = 0; stroke = false; last = null; } else { pinch = 0; if (stroke) { game.undo(); stroke = false; } moved = 99; }
  });
  canvas.addEventListener('pointermove', e => {
    const was = fingers.get(e.pointerId); if (!was) { aim(e.clientX, e.clientY); return; }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 1) {
      moved += Math.hypot(e.clientX - was[0], e.clientY - was[1]); if (moved < 7) return;
      const rocks = game.w.lesson === 'rocks', [tx, ty] = draw.toTile(e.clientX, e.clientY), nearRocks = rocks && Math.abs(tx - MOUTH_X - 1.5) < 4 && Math.abs(ty - GROUND + 1.5) < 4;
      if (drags() && (!rocks || nearRocks)) { if (!last) last = draw.toTile(was[0], was[1]); note(work(e.clientX, e.clientY)); aim(e.clientX, e.clientY); return; }
      cam.x -= (e.clientX - was[0]) / cam.z; cam.y -= (e.clientY - was[1]) / cam.z; follow = false; clampCam();
    } else if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); cam.x -= (e.clientX - was[0]) / 2 / cam.z; cam.y -= (e.clientY - was[1]) / 2 / cam.z; if (pinch) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch); pinch = d; follow = false; clampCam();
    }
  });
  const lift = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return; if (e.type === 'pointerup' && moved < 7 && !fingers.size) tap(e.clientX, e.clientY);
    if (stroke) save(); stroke = false; last = null; pinch = 0; if (e.pointerType !== 'mouse') hover = null; ui();
  };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift); canvas.addEventListener('pointerleave', () => (hover = null));
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.01)); else { cam.x += e.deltaX / cam.z; cam.y += e.deltaY / cam.z; follow = false; clampCam(); } }, { passive: false });
  function aim(px: number, py: number) {
    const [x, y] = draw.toTile(px, py), tx = Math.floor(x), ty = Math.floor(y);
    if (tool === 'dig') { const o = Math.floor((brush - 1) / 2); hover = { x: tx - o + brush / 2, y: ty - o + brush / 2, n: brush, ok: !game.locked }; } else if (tool === 'ladder') hover = { x: tx + 0.5, y: ty + 0.5, n: 1, ok: !game.ladder.length || !game.locked }; else hover = null;
  }
  function tap(px: number, py: number) {
    const [x, y] = draw.toTile(px, py), tx = Math.floor(x), ty = Math.floor(y);
    if (isTrap(tool)) {
      // snap to the nearest good spot, since a fingertip covers several tiles
      const near = spots.map(s => ({ s, d: Math.hypot(s.x + 0.5 - x, s.y + 0.5 - y) })).sort((a, b) => a.d - b.d)[0], t = near && near.d < Math.max(1.6, 30 / cam.z) ? near.s : { x: tx, y: ty }, no = game.place(tool, t.x, t.y);
      note(no); if (!no) { spotKey = '?'; if (game.w.lesson === 'done') save(); }
    } else if (game.w.lesson === 'rocks') {
      let best: [number, number] | null = null, bd = Math.max(1.5, 34 / cam.z); for (let j = GROUND - 3; j < GROUND; j++) for (let i = MOUTH_X; i < MOUTH_X + 3; i++) if (game.w.tiles[idx(i, j)] === RUBBLE) { const d = Math.hypot(i + 0.5 - x, j + 0.5 - y); if (d < bd) { bd = d; best = [i, j]; } }
      if (best) game.clearRubble(...best);
    } else if (tool) { stroke = false; note(work(px, py)); }
    else { const p = game.w.pieces.find(q => (Math.abs(q.x + 0.5 - x) < 1.6 && Math.abs(q.y - y) < 1.6) || (q.kind === 'rockfall' && Math.abs(q.x + 0.5 - x) < 2 && Math.abs(q.top + 0.4 - y) < 1)); picked = p ? p.id : null; }
    ui();
  }

  // ---------- the screen ----------
  const shown: Record<string, string> = {}, put = (id: string, html: string) => { if (shown[id] !== html) { shown[id] = html; $(id).innerHTML = html; } };
  const LESSONS: Record<string, [string, string]> = {
    trap: ['Something is scratching at the rocks', 'Hang loose rocks from the ceiling. Tap a glowing spot where they’ll walk.'],
    rocks: ['Now let them in', 'Drag across the rocks to clear the entrance.'],
    raid: ['Two of them', 'They heard there was gold. All you can do now is watch.'],
    gate: ['More will come', 'Build a gate, so you choose when.'],
  };
  const results = () => { const r = game.w.report; if (!r) return ''; const who = r.dead + r.escaped, all = r.escaped === 0 ? (who === 1 ? 'The intruder is dead' : `All ${who} are dead`) : r.dead === 0 ? `All ${who} got away` : `${r.dead} dead, ${r.escaped} got away`, net = r.gained - r.lost; return `<b>${all}</b>You took ${r.gained} gold${r.lost ? ` and lost ${r.lost}. ${net >= 0 ? 'You came out ahead.' : 'They came out ahead.'}` : '.'}`; };
  let resultsUntil = 0;
  function ui() {
    const w = game.w, l = w.lesson, locked = game.locked, b = (act: string, name: string, sub = '', o: { on?: boolean; off?: boolean; main?: boolean } = {}) => `<button data-act="${act}" ${o.on !== undefined ? `aria-pressed="${o.on}"` : ''} ${o.off ? 'disabled' : ''} class="${o.main ? 'main' : ''}">${name}${sub ? `<small>${sub}</small>` : ''}</button>`;
    put('stats', `<span class="g"><b>${w.gold}</b> gold</span>${w.bodies ? `<span><b>${w.bodies}</b> ${w.bodies === 1 ? 'body' : 'bodies'}</span>` : ''}${l === 'done' ? `<span><b>${Math.floor(w.fame)}</b> fame</span>` : ''}${l === 'done' ? b('menu', 'Menu') : ''}`);
    const t = LESSONS[l], wait = w.party && !w.party.entered && w.party.members.every(m => m.mood === 'waiting');
    put('lesson', asking ? '<b>Start a new dungeon?</b>This one will be gone for good.' : t ? `<b>${t[0]}</b>${l === 'gate' ? results().replace(/<b>.*<\/b>/, '') + ' ' : ''}${t[1]}` : performance.now() < resultsUntil ? results() : wait ? '<b>Someone is at the gate</b>Open it when you’re ready. They won’t wait long.' : '');
    let h = '';
    if (asking) h = b('new', 'New dungeon', '', { main: true }) + b('cancel', 'Keep this one');
    else if (l === 'gate') h = b('build-gate', 'Build the gate', '', { main: true });
    else if (l === 'done') {
      const p = w.pieces.find(q => q.id === picked), trap = (k: TrapKind) => b(k, PIECES[k].name, `${PIECES[k].cost} gold`, { on: tool === k, off: locked || w.gold < PIECES[k].cost });
      if (p) { const d = PIECES[p.kind]; h = `<button disabled style="opacity:1;text-align:left;max-width:min(260px,60vw)">${d.name}<small>${d.about}</small></button>` + (p.kind === 'rockfall' || p.kind === 'spikes' ? b('remove', 'Remove', `+${Math.floor(d.cost / 2)} gold`, { off: locked }) : '') + b('unpick', 'Done'); }
      else if (locked) h = b('follow', follow ? 'Following them' : 'Follow them', '', { on: follow });
      else h = b('gate', w.gate.open ? 'Shut gate' : 'Open gate', w.gate.open ? 'it’s open now' : 'it’s shut now', { main: true }) + b('dig', 'Dig', tool === 'dig' ? `brush ${brush} wide` : '1 gold each', { on: tool === 'dig' }) + (tool === 'dig' ? b('brush', 'Brush', 'change size') : '') + b('ladder', 'Ladder', '2 gold each', { on: tool === 'ladder' }) + trap('rockfall') + trap('spikes') + b('undo', 'Undo', '', { off: !game.canUndo });
    }
    put('bar', h);
  }
  const ACTS: Record<string, () => string | void> = {
    gate: () => game.setGate(!game.w.gate.open), 'build-gate': () => { const e = game.buildGate(); save(); return e; }, undo: () => { const e = game.undo(); save(); return e; }, brush: () => { brush = (brush % 3) + 1; }, follow: () => { follow = true; }, menu: () => { asking = true; }, cancel: () => { asking = false; },
    new: () => { begin(Game.fresh(seed())); save(); }, unpick: () => { picked = null; }, remove: () => { const e = game.remove(picked!); if (!e) picked = null; save(); return e; },
  };
  document.addEventListener('click', e => { const el = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]'); if (!el) return; const a = el.dataset.act!; if (ACTS[a]) note(ACTS[a]() || ''); else { tool = tool === a ? null : (a as Tool); spotKey = '?'; } hover = null; ui(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { tool = null; picked = null; asking = false; ui(); } if (e.key === 'z' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); note(game.undo()); ui(); } });

  function refreshSpots() {
    const key = isTrap(tool) && !game.locked ? `${tool} ${game.rockVersion} ${game.w.pieces.length} ${game.w.lesson} ${game.w.gold >= PIECES[tool].cost}` : ''; if (key === spotKey) return; spotKey = key; spots = [];
    if (key && isTrap(tool)) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!game.canPlace(tool, x, y)) spots.push({ x, y });
  }
  function speech() {
    const p = game.w.party; let h = ''; if (p) for (const m of p.members) if (m.sayFor > 0 && m.say) { const [x, y] = draw.toScreen(m.x + 0.5, m.y - 1.15), { w } = draw.size, half = m.say.length * 3.6 + 12; h += `<div style="left:${Math.round(Math.max(half, Math.min(w - half, x)))}px;top:${Math.round(y)}px">${m.say}</div>`; } put('says', h);
  }

  let before = 0, owed = 0, uiIn = 0, saveIn = 5;
  /** Quiet walking runs a little faster; anything worth seeing plays at normal speed. */
  const speed = () => { const p = game.w.party; if (!p?.entered || p.first) return 1; const busy = p.members.some(m => m.sayFor > 0 || m.mood === 'grabbing' || (m.mood !== 'gone' && game.w.pieces.some(q => Math.abs(q.x - m.x) < 5 && Math.abs(q.y - m.y) < 4))); return busy ? 1 : 1.7; };
  function tick(dt: number) {
    owed += dt * speed(); while (owed >= TICK) { game.step(); owed -= TICK; }
    if (game.events.length) {
      const list = game.events.splice(0); draw.events(list);
      for (const e of list) { if (e.type === 'lesson') { frameLesson(); ui(); save(); } if (e.type === 'raid-over') { if (game.w.report && !game.w.report.first) resultsUntil = performance.now() + 9000; follow = false; save(); ui(); } }
    }
    const p = game.w.party, lead = p?.entered && p.members.filter(m => m.mood !== 'dead' && m.mood !== 'gone')[0];
    if (follow && lead) { goal.x = lead.x + lead.dir * 1.5; goal.y = lead.y - 1; }
    if (follow) { const k = 1 - Math.exp(-dt * 3.2); cam.x += (goal.x - cam.x) * k; cam.y += (goal.y - cam.y) * k; cam.z += (goal.z - cam.z) * k; clampCam(); }
    refreshSpots(); draw.draw(game, { spots, hover, planning: !game.locked }, dt); speech();
    if ((uiIn -= dt) <= 0) { uiIn = 0.2; ui(); } if ((saveIn -= dt) <= 0) { saveIn = 5; save(); }
  }
  let entered = false;
  function frame(ms: number) { const dt = Math.min(0.1, (ms - before) / 1000 || 0); before = ms; if (!held) { if (game.locked !== entered) { entered = game.locked; if (entered) { follow = true; tool = null; picked = null; goal.z = zoomFor(15); } } tick(dt); } requestAnimationFrame(frame); }
  let held = false;
  addEventListener('resize', () => { draw.resize(); goal.z = zoomFor(game.w.lesson === 'done' ? 17 : 14); }); addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => document.hidden && save());
  begin(load() ?? Game.fresh(seed(), query.get('plan') ?? undefined)); ui(); $('cover').remove(); requestAnimationFrame(frame);
  // for scripts/shots.mjs
  if (import.meta.env.DEV || query.has('seed')) Object.assign(window, { dev: { get game() { return game; }, draw, cam, GATE_X, look(x: number, y: number, z: number) { follow = false; cam.x = x; cam.y = y; cam.z = z; clampCam(); }, skip(s: number) { for (let i = 0; i < s * 30; i++) game.step(); }, settle() { follow = true; for (let i = 0; i < 200; i++) { cam.x += (goal.x - cam.x) * 0.1; cam.y += (goal.y - cam.y) * 0.1; cam.z += (goal.z - cam.z) * 0.1; } } } });
}
try { start(); } catch (e) { const c = document.getElementById('cover'); if (c) c.textContent = 'The game couldn’t start. ' + (e instanceof Error ? e.message : e); throw e; }
