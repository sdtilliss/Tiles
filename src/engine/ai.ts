import type { Random } from './bag';
import { RACK_SIZE, tileValue } from './constants';
import { evaluateLeave } from './leave';
import type { Lexicon } from './lexicon';
import { generateMoves, movePlacements } from './movegen';
import type { Board, Placement } from './types';

export interface AiRequest {
  board: Board;
  rack: string[];
  /** 0 (weakest) to 100 (always the best move it can find). */
  difficulty: number;
  bagCount: number;
  /** Letters the AI can't see: the bag plus the opponent's rack. */
  unseen: string[];
}

export type AiDecision =
  | { kind: 'play'; placements: Placement[] }
  | { kind: 'exchange'; letters: string[] }
  | { kind: 'pass' };

/**
 * Difficulty controls two things:
 *
 * - Strategy: how much the bot weighs the tiles it keeps (leave) and, once the
 *   bag is empty, the end-of-game rack swing. Below ~20 it only sees raw points;
 *   from ~85 it weighs them fully.
 * - Accuracy: at 100 it always plays the highest-equity move. Below that it aims
 *   at a point between its worst and best options (by equity), with noise that
 *   narrows as difficulty rises — so 50 plays decent-but-not-best words and 0
 *   plays the kind of short, low-scoring words a beginner finds.
 */
export function chooseMove(lexicon: Lexicon, req: AiRequest, random: Random = Math.random): AiDecision {
  const skill = clamp(req.difficulty, 0, 100) / 100;
  const leaveWeight = smoothstep(0.2, 0.85, skill);
  const moves = generateMoves(req.board, req.rack, lexicon);

  const leaveCache = new Map<string, number>();
  const leaveValue = (leave: string): number => {
    let value = leaveCache.get(leave);
    if (value === undefined) {
      value = evaluateLeave(leave);
      leaveCache.set(leave, value);
    }
    return value;
  };

  const exchange = req.bagCount >= RACK_SIZE ? bestExchange(req.rack, leaveValue) : null;
  if (moves.length === 0) return exchange ? { kind: 'exchange', letters: exchange.letters } : { kind: 'pass' };

  const unseenPoints = sumPoints(req.unseen);
  const equities = moves.map((m) => {
    if (leaveWeight === 0) return m.score;
    if (req.bagCount === 0) {
      // Going out earns the opponent's rack (and denies them a turn); getting stuck costs ours.
      const swing = m.leave.length === 0 ? 2 * unseenPoints : -2 * sumPoints(m.leave);
      return m.score + leaveWeight * swing;
    }
    // With only a few tiles left to draw, what we keep matters less.
    const bagFactor = req.bagCount >= RACK_SIZE ? 1 : 0.5;
    return m.score + leaveWeight * bagFactor * leaveValue(m.leave);
  });

  let best = 0;
  let min = Infinity;
  let max = -Infinity;
  equities.forEach((eq, i) => {
    if (eq > max) {
      max = eq;
      best = i;
    }
    min = Math.min(min, eq);
  });

  // Stronger bots swap a hopeless rack instead of making a weak play.
  if (exchange && skill >= 0.6 && leaveWeight * exchange.value > max) {
    return { kind: 'exchange', letters: exchange.letters };
  }

  const pick = skill >= 1 ? best : pickByTarget(equities, min, max, skill, random);
  return { kind: 'play', placements: movePlacements(moves[pick]) };
}

function pickByTarget(equities: number[], min: number, max: number, skill: number, random: Random): number {
  const span = max - min;
  if (span <= 0) return Math.floor(random() * equities.length);

  const aim = 0.08 + 0.92 * skill;
  const target = clamp(aim + gaussian(random) * 0.12 * (1 - skill), 0, 1);
  const distance = (eq: number) => Math.abs((eq - min) / span - target);

  let nearest = Infinity;
  for (const eq of equities) nearest = Math.min(nearest, distance(eq));
  const pool: number[] = [];
  equities.forEach((eq, i) => {
    if (distance(eq) <= nearest + 0.02) pool.push(i);
  });
  return pool[Math.floor(random() * pool.length)];
}

/** Best set of tiles to keep when exchanging (at least one tile goes back). */
function bestExchange(rack: string[], leaveValue: (leave: string) => number): { letters: string[]; value: number } {
  let best = { letters: rack.slice(), value: 0 };
  let bestValue = -Infinity;
  const full = (1 << rack.length) - 1;
  for (let keepMask = 0; keepMask < full; keepMask++) {
    const keep: string[] = [];
    const swap: string[] = [];
    rack.forEach((letter, i) => (keepMask & (1 << i) ? keep : swap).push(letter));
    const value = leaveValue(keep.sort().join(''));
    if (value > bestValue) {
      bestValue = value;
      best = { letters: swap, value };
    }
  }
  return best;
}

function sumPoints(letters: Iterable<string>): number {
  let sum = 0;
  for (const l of letters) sum += tileValue(l);
  return sum;
}

function gaussian(random: Random): number {
  const u = Math.max(random(), Number.EPSILON);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
