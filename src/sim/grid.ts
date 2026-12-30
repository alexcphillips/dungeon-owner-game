/** The rock everything is carved from. x runs into the hill, y runs down. */
export const W = 72, H = 96;
export const OPEN = 0, ROCK = 1, RUBBLE = 2, BEDROCK = 3, SKY = 4;
/** The cave mouth: a passage three tiles high in the side of the hill, with GROUND as its floor. */
export const MOUTH_X = 9, GROUND = 12, MOUTH_H = 3, RUBBLE_W = 3, GATE_X = 13;

export interface Grid {
  tiles: Uint8Array;
  /** 1 where something can be climbed: roots or a ladder (2). */
  climb: Uint8Array;
}
export const idx = (x: number, y: number) => y * W + x;
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
export const tileAt = (g: Grid, x: number, y: number) => (inside(x, y) ? g.tiles[idx(x, y)] : BEDROCK);
export const isOpen = (g: Grid, x: number, y: number) => { const t = tileAt(g, x, y); return t === OPEN || t === SKY; };
export const canClimb = (g: Grid, x: number, y: number) => inside(x, y) && g.climb[idx(x, y)] > 0;

/** Tiles as text for saves: run lengths, since caves are mostly long runs of rock. */
export function pack(a: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < a.length;) { let n = 1; while (i + n < a.length && a[i + n] === a[i]) n++; out.push(n.toString(36) + ':' + a[i]); i += n; }
  return out.join(',');
}
export function unpack(s: string): Uint8Array {
  const a = new Uint8Array(W * H); let i = 0;
  for (const r of s.split(',')) { const [n, v] = r.split(':'); const c = parseInt(n, 36); a.fill(+v, i, i + c); i += c; }
  if (i !== a.length) throw new Error(`saved map has ${i} tiles, expected ${a.length}`);
  return a;
}
