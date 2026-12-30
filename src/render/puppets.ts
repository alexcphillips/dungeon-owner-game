import type { Visitor } from '../sim/world';

export type Mat = [number, number, number, number, number, number];
/** Tiles per art unit: a person is about 1.9 tiles tall. */
export const UNIT = 1 / 190;
export const mul = (a: Mat, b: Mat): Mat => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
export const at = (m: Mat, x: number, y: number, r = 0, s = 1): Mat => { const c = Math.cos(r) * s, n = Math.sin(r) * s; return mul(m, [c, n, -n, c, x, y]); };
export const point = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export interface Look { z?: number; shade?: number; glow?: number; alpha?: number; tint?: [number, number, number] }
export type DrawPart = (id: string, m: Mat, look?: Look) => void;

/** Bends a two-bone leg so its foot lands on the target, knee forward. */
function leg(hx: number, hy: number, fx: number, fy: number, a: number, b: number): [number, number] {
  const dx = fx - hx, dy = fy - hy, d = Math.min(a + b - 0.5, Math.max(20, Math.hypot(dx, dy))), base = Math.atan2(-dx, dy);
  const k = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)))), n = Math.acos(Math.max(-1, Math.min(1, (a * a + b * b - d * d) / (2 * a * b))));
  return [base - k, Math.PI - n];
}
/** Where a foot is in its stride: planted for the first part, then swinging forward. */
function foot(ph: number, stride: number, lift: number, w: number, rest: number): [number, number, number] {
  ph -= Math.floor(ph); let x: number, y = 0, t = 0;
  if (ph < 0.6) { x = stride * (0.5 - ph / 0.6); t = ph < 0.1 ? -(1 - ph / 0.1) * 0.25 : ph > 0.45 ? ((ph - 0.45) / 0.15) * 0.35 : 0; }
  else { const q = (ph - 0.6) / 0.4, e = q * q * (3 - 2 * q); x = stride * (e - 0.5); y = -Math.sin(q * Math.PI) * lift; t = 0.35 * (1 - q) - 0.25 * q; }
  return [x * w + rest * (1 - w), y * w, t * w];
}

/** Draws a visitor and returns where the light they carry is. */
export function visitor(part: DrawPart, m: Visitor, time: number, lit: boolean): [number, number] {
  const knight = m.kind === 'knight', p = knight ? 'k' : 's', s = UNIT * (knight ? 1.04 : 0.95), move = m.to?.kind, moving = !!m.to || m.mood === 'coming', climb = move === 'climb', air = move === 'drop' || move === 'jump';
  const w = moving && !climb && !air ? 1 : 0, ph = m.gait * 2.7, hurt = m.hp / m.max, flee = m.mood === 'leaving' ? 1 : 0, breath = Math.sin(time * (2 + flee * 4) + m.id) * (1.3 + flee);
  const fall = m.mood === 'dead' ? Math.min(1, m.timer / 0.55) ** 2 : 0, reach = m.mood === 'grabbing' ? 1 : 0;
  let root: Mat = [m.dir * s, 0, 0, s, m.x + 0.5, m.y + 1 - 17 * s];
  if (fall) root = at(root, 0, -fall * 8, -fall * 1.52);
  const alpha = m.mood === 'dead' ? 1 : 1, look: Look = { z: 0.5, alpha }, far: Look = { z: 0.5, shade: 0.66, alpha }, arm: Look = { z: 0.2, shade: 0.85, alpha };
  const bob = Math.cos(ph * 12.566) * 5 * w, hy = -160 + bob + (1 - hurt) * 7 + reach * 22 + (air ? 12 : 0), lean = (climb ? 0.02 : 0.05 * w + flee * 0.14 + (1 - hurt) * 0.13 + reach * 0.5);
  const cyc = m.gait * 9, feet: [number, number, number][] = climb ? [[8, -22 - Math.sin(cyc) * 26, 0.2], [14, -22 + Math.sin(cyc) * 26, 0.2]] : air ? [[-26, -10, 0.5], [30, -26, 0.1]] : [foot(ph + 0.5, 98 + flee * 24, 20, w, -20), foot(ph, 98 + flee * 24, 20, w, 16)];
  const limb = (i: number, k: Look) => { const [x, y, t] = feet[i], hx = i ? 5 : -5, [a, q] = leg(hx, hy, x, y - 3, 84, 79), th = at(root, hx, hy, a), sh = at(th, 1, 84, q); part(p + 'Shin', sh, k); part(p + 'Thigh', th, k); part(p + 'Foot', at(sh, 0, 79, -a - q + t), k); };
  const torso = at(root, 0, hy, lean);
  // the far arm carries the light
  const a1 = fall ? -0.4 : climb ? -2.5 + Math.sin(cyc) * 0.35 : -1.05 + Math.sin(ph * 12.57) * 0.05 * w, a2 = fall ? -0.2 : climb ? -0.5 : -0.5, up = at(torso, 6, -92 - breath, a1), fo = at(up, 1, 62, a2);
  part(p + 'Upper', up, arm); part(p + 'Fore', fo, arm);
  let light = point(fo, 1, 66);
  if (lit && !fall) { if (knight) { const l = at([Math.abs(root[0]), 0, 0, s, light[0], light[1]], 0, 0, Math.sin(ph * 6.28) * 0.12 * w, 1.1); part('lantern', l, { z: 0.1 }); light = point(l, 0, 40); } else { const b = at([m.dir * s, 0, 0, s, light[0], light[1]], 0, 0, 0.12); part('brand', b, { z: 0.15 }); light = point(b, 0, -70); } }
  limb(0, far); limb(1, look); part(p + 'Torso', torso, look);
  part(p + 'Head', at(torso, 2, -108 - breath * 0.4, -lean * 0.7 + Math.sin(time * 0.7 + m.id) * 0.04 + fall * 0.3, 1.2), look);
  if (m.loot > 0) part('sack', at(torso, -30, -44, 0.12 + bob * 0.01), look);
  const b1 = fall ? 0.5 : climb ? -2.5 - Math.sin(cyc) * 0.35 : reach ? -0.9 + Math.sin(time * 14) * 0.25 : 0.32 + Math.sin(ph * 6.283) * (0.26 + flee * 0.3) * w, b2 = climb ? -0.5 : reach ? -0.5 : -0.62 - flee * 0.5, u2 = at(torso, -9, -90 - breath, b1), f2 = at(u2, 1, 62, b2);
  if (!climb && !reach && !fall) part(knight ? 'sword' : 'club', at(f2, 1, 61, knight ? 2.1 : 1.9), look);
  part(p + 'Fore', f2, look); part(p + 'Upper', u2, look);
  return light;
}
