import { RACK_SIZE, tileValue } from './constants';
import { evaluateLeave } from './leave';
import type { GeneratedMove } from './movegen';

const leaveCache = new Map<string, number>();
const LEAVE_CACHE_LIMIT = 200_000;

/** Memoized evaluateLeave; leaves are canonical sorted strings, so they repeat a lot. */
export function leaveValue(leave: string): number {
  let value = leaveCache.get(leave);
  if (value === undefined) {
    if (leaveCache.size >= LEAVE_CACHE_LIMIT) leaveCache.clear();
    value = evaluateLeave(leave);
    leaveCache.set(leave, value);
  }
  return value;
}

export function sumPoints(letters: Iterable<string>): number {
  let sum = 0;
  for (const l of letters) sum += tileValue(l);
  return sum;
}

export interface EquityContext {
  /** 0–1: how much the tiles kept after a move count. */
  leaveWeight: number;
  bagCount: number;
  /** Point value of every tile the mover can't see (bag + opponent's rack). */
  unseenPoints: number;
}

/**
 * Static equity: points scored now plus the estimated value of what's left on the rack.
 * Once the bag is empty, going out earns the opponent's rack and getting stuck costs ours.
 */
export function equity(move: GeneratedMove, ctx: EquityContext): number {
  if (ctx.leaveWeight === 0) return move.score;
  if (ctx.bagCount === 0) {
    const swing = move.leave.length === 0 ? 2 * ctx.unseenPoints : -2 * sumPoints(move.leave);
    return move.score + ctx.leaveWeight * swing;
  }
  // With only a few tiles left to draw, what we keep matters less.
  const bagFactor = ctx.bagCount >= RACK_SIZE ? 1 : 0.5;
  return move.score + ctx.leaveWeight * bagFactor * leaveValue(move.leave);
}
