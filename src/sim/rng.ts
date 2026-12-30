/** One seeded step: takes the state, returns the next state and a number from 0 to 1. */
export function next(state: number): [number, number] {
  const s = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}
export type Rng = () => number;
export function makeRng(seed: number): Rng {
  let s = seed | 0;
  return () => { const [n, v] = next(s); s = n; return v; };
}
