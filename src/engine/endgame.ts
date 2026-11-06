import { placeTiles } from './board';
import { sumPoints } from './equity';
import type { Lexicon } from './lexicon';
import { generateMoves, movePlacements, type GeneratedMove } from './movegen';
import type { Board } from './types';

const MAX_DEPTH = 16;
/** Moves examined per position by ply (root, reply, deeper); "go out" moves are always included. */
const DEFAULT_WIDTHS = [40, 12, 8];

export interface EndgameResult {
  /** Best move found, or null to pass. */
  move: GeneratedMove | null;
  /** Point spread for the side to move from here to the end of the game. */
  value: number;
  /** Plies searched in the deepest completed iteration. */
  depth: number;
  /** True when every line examined ran to the end of the game. */
  solved: boolean;
}

class Timeout extends Error {}

/**
 * Endgame search for when the bag is empty and both racks are known.
 *
 * Negamax with alpha-beta pruning and iterative deepening, bounded by a deadline.
 * Going out ends the game (+2× the opponent's rack); two passes in a row end it
 * with each side losing its own rack. Positions past the search horizon are scored
 * by the racks left (tiles you're holding count against you). To fit a time budget
 * in a browser, each position looks at its best-scoring moves plus every move that
 * goes out (`widths`); pass `[Infinity]` for a full-width search.
 */
export function solveEndgame(
  lexicon: Lexicon,
  board: Board,
  rack: string,
  opponentRack: string,
  deadline: number,
  widths: readonly number[] = DEFAULT_WIDTHS,
): EndgameResult {
  const moveCache = new Map<string, GeneratedMove[]>();
  let iteration = 0;
  let nodes = 0;
  let reachedHorizon = false;

  const movesFor = (key: string, position: Board, toMove: string, ply: number): GeneratedMove[] => {
    let moves = moveCache.get(key);
    if (!moves) {
      const all = generateMoves(position, [...toMove], lexicon).sort((a, b) => b.score - a.score);
      const width = widths[Math.min(ply, widths.length - 1)];
      moves = [...all.filter((m) => m.leave.length === 0), ...all.filter((m) => m.leave.length > 0).slice(0, width)];
      moveCache.set(key, moves);
    }
    return moves;
  };

  const search = (
    position: Board,
    toMove: string,
    other: string,
    depth: number,
    alpha: number,
    beta: number,
    afterPass: boolean,
    key: string,
    ply: number,
  ): number => {
    if (iteration > 1 && (++nodes & 31) === 0 && performance.now() > deadline) throw new Timeout();
    if (depth === 0) {
      reachedHorizon = true;
      return sumPoints(other) - sumPoints(toMove);
    }

    let best = -Infinity;
    for (const m of movesFor(key, position, toMove, ply)) {
      const value =
        m.leave.length === 0
          ? m.score + 2 * sumPoints(other)
          : m.score -
            search(placeTiles(position, movePlacements(m)), other, m.leave, depth - 1, m.score - beta, m.score - alpha, false, `${key}/${moveKey(m)}`, ply + 1);
      if (value > best) best = value;
      if (best > alpha) alpha = best;
      if (alpha >= beta) return best;
    }

    const pass = afterPass
      ? sumPoints(other) - sumPoints(toMove)
      : -search(position, other, toMove, depth - 1, -beta, -alpha, true, `${key}/-`, ply + 1);
    return Math.max(best, pass);
  };

  // Root: every candidate (plus passing), re-ordered by the previous iteration's values.
  let order: (GeneratedMove | null)[] = [...movesFor('', board, rack, 0), null];
  let result: EndgameResult = { move: order[0], value: -Infinity, depth: 0, solved: false };

  for (iteration = 1; iteration <= MAX_DEPTH; iteration++) {
    reachedHorizon = false;
    const values = new Map<GeneratedMove | null, number>();
    let alpha = -Infinity;
    let bestMove: GeneratedMove | null = null;
    try {
      for (const m of order) {
        let value: number;
        if (m === null) {
          value = -search(board, opponentRack, rack, iteration - 1, -Infinity, -alpha, true, '-', 1);
        } else if (m.leave.length === 0) {
          value = m.score + 2 * sumPoints(opponentRack);
        } else {
          const child = placeTiles(board, movePlacements(m));
          value = m.score - search(child, opponentRack, m.leave, iteration - 1, -Infinity, m.score - alpha, false, moveKey(m), 1);
        }
        values.set(m, value);
        if (value > alpha) {
          alpha = value;
          bestMove = m;
        }
      }
    } catch (error) {
      if (error instanceof Timeout) break;
      throw error;
    }
    result = { move: bestMove, value: alpha, depth: iteration, solved: !reachedHorizon };
    if (!reachedHorizon) break;
    order = [...order].sort((a, b) => (values.get(b) ?? -Infinity) - (values.get(a) ?? -Infinity));
  }

  return result;
}

function moveKey(m: GeneratedMove): string {
  return `${m.row},${m.col}${m.dir}${m.word}${m.blankMask}`;
}
