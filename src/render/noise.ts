const perm = new Uint8Array(512), val = new Float32Array(256);
{ let s = 1234; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 256; i++) { perm[i] = i; val[i] = r(); } for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [perm[i], perm[j]] = [perm[j], perm[i]]; } perm.copyWithin(256, 0, 256); }
/** Smooth noise from 0 to 1, always the same for the same spot. */
export function noise(x: number, y: number) {
  const X = Math.floor(x), Y = Math.floor(y); let u = x - X, v = y - Y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = perm[X & 255], b = perm[(X + 1) & 255], j = Y & 255, k = (Y + 1) & 255, p = val[perm[a + j]], q = val[perm[b + j]], r = val[perm[a + k]], s = val[perm[b + k]];
  return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v;
}
