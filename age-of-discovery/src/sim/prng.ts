/** Deterministic mulberry32 PRNG for reproducible simulation & tests. */
export interface PrngState {
  seed: number;
}

export function nextFloat(rng: PrngState): number {
  let t = (rng.seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function nextRange(rng: PrngState, min: number, max: number): number {
  return min + nextFloat(rng) * (max - min);
}
