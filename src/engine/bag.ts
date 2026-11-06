import { TILE_SET } from './constants';
import type { Tile } from './types';

export type Random = () => number;

/** All 100 tiles, shuffled. */
export function createBag(random: Random = Math.random): Tile[] {
  const tiles: Tile[] = [];
  for (const [letter, { count }] of Object.entries(TILE_SET)) {
    for (let i = 0; i < count; i++) tiles.push({ id: `${letter}${i}`, letter });
  }
  return shuffle(tiles, random);
}

/** Fisher–Yates; returns a new array. */
export function shuffle<T>(items: readonly T[], random: Random = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Small seeded PRNG (mulberry32) for reproducible games in tests. */
export function seededRandom(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
