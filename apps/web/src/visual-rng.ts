/**
 * Presentation-only RNG. Never share an instance with game-core combat RNG.
 */
export interface VisualRng {
  next(): number;
  nextInt(maxExclusive: number): number;
}

/** Mix the battle seed into a separate visual stream (terrain, tracers, audio salt). */
export const VISUAL_SEED_XOR = 0x5e0d51ed;

export function presentationSeed(battleSeed: number): number {
  return (battleSeed ^ VISUAL_SEED_XOR) >>> 0;
}

export function createVisualRng(seed: number): VisualRng {
  let state = seed >>> 0;
  const next = (): number => {
    state += 0x6d2b79f5;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    nextInt(maxExclusive: number): number {
      if (maxExclusive <= 0) {
        return 0;
      }
      return Math.floor(next() * maxExclusive);
    },
  };
}

export function hashVisual(seed: number, q: number, r: number, salt = 0): number {
  let h = (seed ^ Math.imul(q + 4096, 374761393) ^ Math.imul(r + 4096, 668265263) ^ salt) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
