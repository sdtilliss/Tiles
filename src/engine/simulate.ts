import { shuffle, type Random } from './bag';
import { placeTiles } from './board';
import { equity, sumPoints } from './equity';
import type { Lexicon } from './lexicon';
import { generateMoves, movePlacements, type GeneratedMove } from './movegen';
import type { Board } from './types';

const MAX_ROUNDS = 500;
const MIN_ROUNDS_BEFORE_PRUNING = 6;
/** Candidates trailing the leader by more than this many points stop being simulated. */
const PRUNE_MARGIN = 12;

export interface Candidate {
  move: GeneratedMove;
  /** Static equity of the move (score + leave). */
  equity: number;
}

export interface SimulationResult {
  /** Index into the candidates array. */
  best: number;
  /** Mean simulated value per candidate (NaN if never simulated). */
  values: number[];
  rounds: number;
}

/**
 * Monte Carlo look-ahead. Each round deals the opponent a random rack from the
 * unseen tiles and, for every candidate, finds the opponent's best reply on the
 * resulting board. A candidate's value is its own equity minus the average
 * equity of that reply, so moves that open big scoring spots (triple-word lanes,
 * easy hooks) are marked down. Every candidate faces the same racks in a round
 * (common random numbers), which keeps comparisons fair with few samples.
 */
export function simulate(
  lexicon: Lexicon,
  board: Board,
  candidates: Candidate[],
  unseen: readonly string[],
  bagCount: number,
  deadline: number,
  random: Random,
): SimulationResult {
  const n = candidates.length;
  const sums = new Float64Array(n);
  const counts = new Int32Array(n);
  const mean = (i: number) => (counts[i] ? sums[i] / counts[i] : Number.NaN);
  const boards = candidates.map((c) => placeTiles(board, movePlacements(c.move)));
  const opponentTiles = unseen.length - bagCount;
  let alive = candidates.map((_, i) => i);
  let rounds = 0;

  while (rounds < MAX_ROUNDS && (rounds === 0 || performance.now() < deadline)) {
    const tiles = shuffle(unseen, random);
    const opponentRack = tiles.slice(0, opponentTiles);
    const bag = tiles.slice(opponentTiles);

    for (const i of alive) {
      const { move, equity: own } = candidates[i];
      const drawn = bag.slice(0, move.tilesUsed);
      const bagAfter = bag.length - drawn.length;
      // From the opponent's side, "unseen" is our new rack plus whatever is still in the bag.
      const hidden = sumPoints(move.leave) + sumPoints(bag);
      sums[i] += own - bestReplyEquity(lexicon, boards[i], opponentRack, bagAfter, hidden);
      counts[i]++;
    }
    rounds++;

    if (rounds >= MIN_ROUNDS_BEFORE_PRUNING && alive.length > 2) {
      const leader = Math.max(...alive.map(mean));
      const kept = alive.filter((i) => mean(i) >= leader - PRUNE_MARGIN);
      if (kept.length >= 2) alive = kept;
    }
  }

  let best = 0;
  for (let i = 1; i < n; i++) {
    if (counts[i] === 0) continue;
    const tie = mean(i) === mean(best) && candidates[i].equity > candidates[best].equity;
    if (mean(i) > mean(best) || tie) best = i;
  }
  return { best, values: Array.from({ length: n }, (_, i) => mean(i)), rounds };
}

function bestReplyEquity(lexicon: Lexicon, board: Board, rack: string[], bagCount: number, unseenPoints: number): number {
  let best = -Infinity;
  for (const move of generateMoves(board, rack, lexicon)) {
    best = Math.max(best, equity(move, { leaveWeight: 1, bagCount, unseenPoints }));
  }
  return best === -Infinity ? 0 : best; // No legal play: they pass or swap.
}
