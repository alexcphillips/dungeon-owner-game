import { Grid, H, OPEN, RUBBLE, SKY, W } from '../sim/grid';
import { LIGHTS } from './shaders';

export interface Light { key: string; x: number; y: number; /** 0 is the back wall, 1 the viewer. */ z: number; reach: number; rgb: [number, number, number]; cast?: boolean }
const Q = 2, VW = W * Q, VH = H * Q;
interface Mask { x0: number; y0: number; w: number; h: number; a: Uint8Array; tag: string }

/** Where each light can be seen from, at half a tile, so rock keeps one cave's light out of the next. */
export class Shade {
  readonly w = VW; readonly h = VH;
  readonly data = [new Uint8Array(VW * VH * 4), new Uint8Array(VW * VH * 4)];
  private cache = new Map<string, Mask>();
  private slots: (Mask | null)[] = Array(LIGHTS).fill(null);

  /** Returns whether anything changed since the last call. */
  update(g: Grid, lights: Light[], rock: number): boolean {
    let changed = false; const used = new Set<string>();
    for (let s = 0; s < LIGHTS; s++) {
      const l = lights[s]; let m: Mask | null = null;
      if (l) { const tag = `${Math.round(l.x * 5)},${Math.round(l.y * 5)},${Math.ceil(l.reach)},${rock}`; m = this.cache.get(l.key) ?? null; if (!m || m.tag !== tag) { m = cast(g, l, tag); this.cache.set(l.key, m); } used.add(l.key); }
      if (m !== this.slots[s]) { this.wipe(s, this.slots[s]); if (m) this.fill(s, m); this.slots[s] = m; changed = true; }
    }
    if (this.cache.size > 60) for (const k of this.cache.keys()) if (!used.has(k)) this.cache.delete(k);
    return changed;
  }
  private wipe(s: number, m: Mask | null) { if (!m) return; const d = this.data[s >> 2], c = s & 3; for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) d[((y + m.y0) * VW + x + m.x0) * 4 + c] = 0; }
  private fill(s: number, m: Mask) { const d = this.data[s >> 2], c = s & 3; for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) d[((y + m.y0) * VW + x + m.x0) * 4 + c] = m.a[y * m.w + x]; }
}

function cast(g: Grid, l: Light, tag: string): Mask {
  const R = l.reach * 2.2, x0 = Math.max(0, Math.floor((l.x - R) * Q)), y0 = Math.max(0, Math.floor((l.y - R) * Q)), x1 = Math.min(VW, Math.ceil((l.x + R) * Q)), y1 = Math.min(VH, Math.ceil((l.y + R) * Q));
  const w = Math.max(0, x1 - x0), h = Math.max(0, y1 - y0), a = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const px = (x0 + i + 0.5) / Q, py = (y0 + j + 0.5) / Q, dx = px - l.x, dy = py - l.y, d = Math.hypot(dx, dy); if (d > R) continue;
    let block = 0; const n = Math.ceil(d / 0.4);
    // The last bit before the spot doesn't count, so the lip of the rock itself still catches light.
    for (let k = 1; k < n && block < 3; k++) { const t = (k / n); if (d * (1 - t) < 0.75) break; const X = Math.floor(l.x + dx * t), Y = Math.floor(l.y + dy * t), q = X < 0 || Y < 0 || X >= W || Y >= H ? SKY : g.tiles[Y * W + X]; if (q !== OPEN && q !== SKY && q !== RUBBLE) block++; }
    a[j * w + i] = 255 * Math.max(0, 1 - block * 0.4);
  }
  return { x0, y0, w, h, a, tag };
}
