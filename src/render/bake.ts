import { noise } from './noise';

export interface Baked { W: number; H: number; color: Uint8Array; facing: Uint8Array; x0: number; y0: number; w: number; h: number }
interface Material { spec: number; wear: number; rings?: boolean; glow?: boolean; flat?: boolean }
const MATERIALS: Record<string, Material> = {
  steel: { spec: 0.9, wear: 0.55 }, blade: { spec: 1, wear: 0.8 }, iron: { spec: 0.5, wear: 0.25 }, brass: { spec: 0.8, wear: 0.4 }, mail: { spec: 0.55, wear: 0, rings: true }, cloth: { spec: 0, wear: 0 },
  leather: { spec: 0.2, wear: 0.15 }, skin: { spec: 0.3, wear: 0 }, bone: { spec: 0.3, wear: 0.1 }, stone: { spec: 0.1, wear: 0.12 }, wood: { spec: 0.08, wear: 0.1 }, void: { spec: 0, wear: 0, flat: true }, glow: { spec: 0, wear: 0, glow: true, flat: true },
};
const INK = [0.035, 0.028, 0.05];
const scratch = document.createElement('canvas'), sx = scratch.getContext('2d', { willReadFrequently: true })!;

function blur(a: Float32Array, w: number, h: number, r: number) {
  const t = new Float32Array(a.length), n = 2 * r + 1;
  for (let p = 0; p < 2; p++) {
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x < w; x++) { if (x + r < w) s += a[o + x + r]; if (x - r - 1 >= 0) s -= a[o + x - r - 1]; if (x >= 0) t[o + x] = s / n; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y < h; y++) { if (y + r < h) s += t[(y + r) * w + x]; if (y - r - 1 >= 0) s -= t[(y - r - 1) * w + x]; if (y >= 0) a[y * w + x] = s / n; } }
  }
}

/** Turns one part's SVG shapes into a picture plus the way every pixel faces, so lights can shade it. S = pixels per SVG unit. */
export function bake(shapes: SVGPathElement[], S: number): Baked {
  const list = shapes.map(e => {
    const g = (q: string) => e.getAttribute(q), b = e.getBBox(), stroke = g('stroke'), sw = stroke ? +(g('stroke-width') ?? 1) : 0;
    return { d: g('d')!, m: g('m')!, b: +(g('b') ?? 2), color: stroke ?? g('fill')!, stroke, sw, x: b.x - sw, y: b.y - sw, X: b.x + b.width + sw, Y: b.y + b.height + sw };
  });
  const x0 = Math.min(...list.map(l => l.x)) - 3, y0 = Math.min(...list.map(l => l.y)) - 3, W = Math.ceil((Math.max(...list.map(l => l.X)) + 3 - x0) * S), H = Math.ceil((Math.max(...list.map(l => l.Y)) + 3 - y0) * S);
  const C = new Float32Array(W * H * 4), N = new Float32Array(W * H * 4); // N: facing x, facing y, shine, glow
  for (const l of list) {
    const cut = l.m === 'cut', M = MATERIALS[l.m] ?? MATERIALS.stone, R = Math.max(1, Math.round(l.b * S * 0.5)), pad = R * 2 + 2;
    const ox = Math.floor((l.x - x0) * S) - pad, oy = Math.floor((l.y - y0) * S) - pad, w = Math.ceil((l.X - l.x) * S) + pad * 2, h = Math.ceil((l.Y - l.y) * S) + pad * 2;
    scratch.width = w; scratch.height = h; sx.setTransform(S, 0, 0, S, -(x0 * S + ox), -(y0 * S + oy)); sx.fillStyle = sx.strokeStyle = '#fff'; sx.lineCap = sx.lineJoin = 'round';
    const path = new Path2D(l.d); if (l.stroke) { sx.lineWidth = l.sw; sx.stroke(path); } else sx.fill(path);
    const px = sx.getImageData(0, 0, w, h).data, A = new Float32Array(w * h), B = new Float32Array(w * h), Z = new Float32Array(w * h);
    for (let i = 0; i < A.length; i++) A[i] = B[i] = px[i * 4 + 3] / 255;
    blur(B, w, h, cut ? 1 : R);
    const hex = l.color.slice(1), n = parseInt(hex.length === 3 ? hex.replace(/./g, '$&$&') : hex, 16), cr = (n >> 16) / 255, cg = ((n >> 8) & 255) / 255, cb = (n & 255) / 255;
    if (!cut) for (let i = 0; i < Z.length; i++) if (B[i] > 0.02) { const e = Math.min(1, Math.max(0, B[i] * 2 - 1)); Z[i] = Math.sqrt(1 - (1 - e) * (1 - e)) * l.b * 0.62; if (M.rings) { const u = ((i % w) + ox) / S + x0, v = (((i / w) | 0) + oy) / S + y0; Z[i] += 0.55 * Math.abs(Math.sin(u * 1.15 + (Math.floor(v / 2.6) % 2) * 1.57) * Math.sin(v * 1.2)); } }
    const inkWidth = Math.min(l.m === 'stone' ? 3.4 : 3, l.b * 0.36), jx = (l.x * 3.7) % 97, jy = (l.y * 2.3) % 89;
    for (let y = 1; y < h - 1; y++) {
      const Y = y + oy; if (Y < 0 || Y >= H) continue;
      for (let x = 1; x < w - 1; x++) {
        const X = x + ox; if (X < 0 || X >= W) continue;
        const i = y * w + x, a = A[i], b = B[i], o = (Y * W + X) * 4;
        if (cut) { if (b < 0.01) continue; const k = 1 - 0.62 * a; C[o] *= k; C[o + 1] *= k; C[o + 2] *= k; N[o] += (B[i + 1] - B[i - 1]) * 0.9; N[o + 1] += (B[i + w] - B[i - w]) * 0.9; continue; }
        if (b > 0.02 && a < 1) { const k = 1 - 0.6 * Math.min(1, b * 1.5) * (1 - a); C[o] *= k; C[o + 1] *= k; C[o + 2] *= k; } // what a shape shades below it
        if (a <= 0) continue;
        const e = Math.max(0, b * 2 - 1), wash = M.flat ? 0.5 : noise(X / S * 0.07 + jx, Y / S * 0.045 + jy), t = 0.82 + 0.36 * wash + M.wear * Math.max(0, 1 - e * 2.4) * 0.25, k = 1 - a;
        const ink = M.flat ? 0 : Math.max(0, Math.min(1, (inkWidth - (e * R) / S * 1.15) * 1.1)) * 0.97;
        const dx = -(Z[i + 1] - Z[i - 1]) * 0.5 * S, dy = -(Z[i + w] - Z[i - w]) * 0.5 * S, L = 1 / Math.hypot(dx, dy, 1);
        C[o] = C[o] * k + (cr * t + (INK[0] - cr * t) * ink) * a; C[o + 1] = C[o + 1] * k + (cg * t + (INK[1] - cg * t) * ink) * a; C[o + 2] = C[o + 2] * k + (cb * t + (INK[2] - cb * t) * ink) * a; C[o + 3] = C[o + 3] * k + a;
        N[o] = N[o] * k + dx * L * a; N[o + 1] = N[o + 1] * k + dy * L * a; N[o + 2] = N[o + 2] * k + M.spec * (0.35 + wash) * a; N[o + 3] = N[o + 3] * k + (M.glow ? a : 0);
      }
    }
  }
  const color = new Uint8Array(C.length), facing = new Uint8Array(C.length), q = (v: number) => Math.max(0, Math.min(255, v * 255));
  for (let i = 0; i < C.length; i += 4) { const a = C[i + 3] || 1; for (let j = 0; j < 3; j++) color[i + j] = q(C[i + j] / a); color[i + 3] = q(C[i + 3]); facing[i] = q(N[i] * 0.5 + 0.5); facing[i + 1] = q(N[i + 1] * 0.5 + 0.5); facing[i + 2] = q(N[i + 2]); facing[i + 3] = q(N[i + 3]); }
  return { W, H, color, facing, x0, y0, w: W / S, h: H / S };
}
