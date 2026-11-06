import type { Random } from './bag';
import { RACK_SIZE } from './constants';
import { solveEndgame } from './endgame';
import { equity, leaveValue, sumPoints } from './equity';
import type { Lexicon } from './lexicon';
import { generateMoves, movePlacements, type GeneratedMove } from './movegen';
import { simulate } from './simulate';
import type { Board, Placement } from './types';

/** How long the Max level thinks per move (simulation or endgame search). */
export const DEFAULT_THINK_MS = 2500;
/** How many of the top static moves the Max level simulates. */
const SIM_CANDIDATES = 10;

export interface AiRequest {
  board: Board;
  rack: string[];
  /** 0 (weakest) to 100 (always the best move it can find). */
  difficulty: number;
  bagCount: number;
  /** Letters the AI can't see: the bag plus the opponent's rack. */
  unseen: string[];
  /** Time budget for the Max level's look-ahead. */
  thinkMs?: number;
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
 * - Accuracy: below 100 it aims at a point between its worst and best options
 *   (by equity), with noise that narrows as difficulty rises — so 50 plays
 *   decent-but-not-best words and 0 plays the short, low-scoring words a
 *   beginner finds.
 *
 * At 100 (Max) it looks ahead instead of trusting static equity: it simulates the
 * opponent's replies to its top candidates, and once the bag is empty it searches
 * the endgame with both racks known.
 */
export function chooseMove(lexicon: Lexicon, req: AiRequest, random: Random = Math.random): AiDecision {
  const deadline = performance.now() + (req.thinkMs ?? DEFAULT_THINK_MS);
  const skill = clamp(req.difficulty, 0, 100) / 100;
  const leaveWeight = smoothstep(0.2, 0.85, skill);
  const moves = generateMoves(req.board, req.rack, lexicon);

  const exchange = req.bagCount >= RACK_SIZE ? bestExchange(req.rack) : null;
  if (moves.length === 0) return exchange ? { kind: 'exchange', letters: exchange.letters } : { kind: 'pass' };

  const context = { leaveWeight, bagCount: req.bagCount, unseenPoints: sumPoints(req.unseen) };
  const equities = moves.map((m) => equity(m, context));

  let min = Infinity;
  let max = -Infinity;
  for (const eq of equities) {
    min = Math.min(min, eq);
    max = Math.max(max, eq);
  }

  // Stronger bots swap a hopeless rack instead of making a weak play.
  if (exchange && skill >= 0.6 && leaveWeight * exchange.value > max) {
    return { kind: 'exchange', letters: exchange.letters };
  }

  if (skill < 1) return play(moves[pickByTarget(equities, min, max, skill, random)]);

  if (req.bagCount === 0) {
    // The unseen tiles are exactly the opponent's rack.
    const result = solveEndgame(lexicon, req.board, req.rack.join(''), req.unseen.join(''), deadline);
    return result.move ? play(result.move) : { kind: 'pass' };
  }

  const top = equities
    .map((eq, i) => ({ move: moves[i], equity: eq }))
    .sort((a, b) => b.equity - a.equity)
    .slice(0, SIM_CANDIDATES);
  if (top.length === 1) return play(top[0].move);
  const { best: pick } = simulate(lexicon, req.board, top, req.unseen, req.bagCount, deadline, random);
  return play(top[pick].move);
}

function play(move: GeneratedMove): AiDecision {
  return { kind: 'play', placements: movePlacements(move) };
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
function bestExchange(rack: string[]): { letters: string[]; value: number } {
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
