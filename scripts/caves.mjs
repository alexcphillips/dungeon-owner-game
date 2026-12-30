// Prints caves as text and counts why the generator throws tries away.
//   node scripts/caves.mjs            one of each plan's reject counts
//   node scripts/caves.mjs show 7     the cave for seed 7 (add a plan id to force it)
import { createServer } from 'vite';
const v = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const { makeCave, PLANS } = await v.ssrLoadModule('/src/sim/cave.ts'), { W, H } = await v.ssrLoadModule('/src/sim/grid.ts');
  const show = c => { let last = 0; const rows = []; for (let y = 0; y < H; y++) { let s = ''; for (let x = 0; x < W; x++) { const i = y * W + x, t = c.tiles[i]; if (t === 0) last = y; s += x === c.heart.x && y === c.heart.y ? 'H' : x === c.hoard.x && y === c.hoard.y ? '$' : c.climb[i] ? '|' :  ' :%#.'[t]; } rows.push(s); } console.log(rows.slice(0, last + 2).join('\n')); };
  const [, , cmd, seed, plan] = process.argv;
  if (cmd === 'show') { const c = makeCave(+seed, plan); console.log(c.plan); show(c); }
  else for (const p of PLANS) { const m = new Map(), n = 20; let ok = 0; for (let s = 0; s < n; s++) try { makeCave(s * 17 + 3, p.id, m); ok++; } catch { /* counted below */ } console.log(p.id.padEnd(16), `${ok}/${n}`, [...m].map(([k, c]) => `${k} ${c}`).join(', ')); }
} finally { await v.close(); }
