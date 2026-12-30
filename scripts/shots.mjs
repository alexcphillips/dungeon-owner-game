// Plays the opening with real taps at three screen sizes, checks each step, and saves screenshots.
//   node scripts/shots.mjs [out folder] [seed]      default: shots/ and seed 3
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
// The shooter's repo keeps a machine-wide limit on heavy jobs. Use it when it's there.
try { const { heavySlot } = await import('../../mobile-extraction-shooter/scripts/heavy-slot.mjs'); await heavySlot('dungeon-shots'); } catch { /* not on this machine */ }
const out = resolve(process.argv[2] ?? 'shots'), seed = process.argv[3] ?? '3'; mkdirSync(out, { recursive: true });
const v = await createServer({ server: { port: 5199, hmr: { port: 5198 } }, logLevel: 'error' }); await v.listen();
const b = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : [] }), bad = [];
await Promise.all([['mac', 1280, 760, false], ['portrait', 390, 844, true], ['landscape', 844, 390, true]].map(async ([n, width, height, touch]) => {
  const p = await (await b.newContext({ viewport: { width, height }, hasTouch: touch })).newPage(); p.setDefaultTimeout(15000);
  p.on('pageerror', e => bad.push(`${n}: ${e.message}`)); p.on('console', m => m.type() === 'error' && bad.push(`${n}: ${m.text()}`));
  const shot = k => p.screenshot({ path: `${out}/${n}-${k}.png` }), want = (what, ok) => { if (!ok) bad.push(`${n}: ${what}`); }, get = f => p.evaluate(f);
  const spot = (x, y) => p.evaluate(([x, y]) => dev.draw.toScreen(x + 0.5, y + 0.5), [x, y]), hit = async (x, y) => { const [a, c] = await spot(x, y); touch ? await p.touchscreen.tap(a, c) : await p.mouse.click(a, c); };
  try {
    await p.goto(`http://localhost:5199/?seed=${seed}`); await p.waitForFunction(() => window.dev); await p.waitForTimeout(700); await shot('1-trap');
    const s = await get(() => { const f = dev.game.firstSpots(); return f[f.length >> 1]; }); await hit(s.x, s.y); want('the first trap was placed', await get(() => dev.game.w.lesson) === 'rocks');
    await p.waitForTimeout(200); await get(() => dev.settle()); await p.waitForTimeout(200); await shot('2-rocks');
    const [ax, ay] = await spot(9, 9), row = async y => { const [, py] = await spot(9, y), [ex] = await spot(12, y); await p.mouse.move(ax - 6, py); await p.mouse.down(); await p.mouse.move(ex, py, { steps: 8 }); await p.mouse.up(); }; void ay;
    for (const y of [9, 10, 11]) await row(y); want('dragging cleared the rocks', await get(() => dev.game.w.lesson) === 'raid');
    await p.waitForFunction(() => dev.game.w.pieces.some(q => q.kind === 'rockfall' && !q.ready) || dev.game.locked && dev.game.w.party.members[0].x > 14); await shot('3-raid');
    await p.waitForFunction(() => dev.game.w.pieces.some(q => !q.ready && q.since > 0.25)); await shot('4-rockfall'); await get(() => dev.skip(4));
    await p.waitForFunction(() => dev.game.w.lesson === 'gate'); await get(() => dev.settle()); await p.waitForTimeout(500); await shot('5-gate'); await p.click('[data-act=build-gate]'); want('the gate was built', await get(() => dev.game.w.gate.built));
    await p.click('[data-act=dig]'); await get(() => { dev.game.w.gold = 300; dev.look(20, 18, 34); }); await p.waitForTimeout(200);
    const open = await get(() => dev.game.w.tiles.filter(t => t === 0).length), [dx, dy] = await spot(16, 17), [ex, ey] = await spot(22, 20); await p.mouse.move(dx, dy); await p.mouse.down(); await p.mouse.move(ex, ey, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(500); await shot('6-dig');
    const dug = await get(() => dev.game.w.tiles.filter(t => t === 0).length); want('dragging dug rock', dug > open); await p.click('[data-act=undo]'); want('undo filled it back in', await get(() => dev.game.w.tiles.filter(t => t === 0).length) === open); await p.click('[data-act=dig]');
    await p.click('[data-act=gate]'); await get(() => { dev.skip(39.5); }); await p.waitForFunction(() => dev.game.locked); await p.waitForTimeout(3500); await shot('7-second-raid');
    await get(() => dev.look(dev.game.w.hoard.x, dev.game.w.hoard.y - 1, 40)); await p.waitForTimeout(300); await shot('8-hoard'); await get(() => dev.look(dev.game.w.heart.x, dev.game.w.heart.y - 1, 40)); await p.waitForTimeout(300); await shot('9-heart');
    await get(() => dev.look(36, 45, Math.max(9, innerHeight / 95))); await p.waitForTimeout(300); await shot('10-whole');
    console.log(n.padEnd(10), await get(() => `art ready in ${dev.draw.loadMs} ms, plan ${dev.game.w.plan}`));
  } catch (e) { bad.push(`${n}: ${e.message.split('\n')[0]}`); await shot('failed').catch(() => {}); }
}));
await b.close(); await v.close(); console.log(bad.length ? 'PROBLEMS\n' + [...new Set(bad)].join('\n') : 'all steps passed'); process.exit(bad.length ? 1 : 0);
