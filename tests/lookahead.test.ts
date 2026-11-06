import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { chooseMove } from '@/engine/ai';
import { seededRandom } from '@/engine/bag';
import { placeTiles } from '@/engine/board';
import { solveEndgame } from '@/engine/endgame';
import { equity, sumPoints } from '@/engine/equity';
import { applyAiDecision, newGame, unseenTiles } from '@/engine/game';
import { Lexicon } from '@/engine/lexicon';
import { generateMoves, movePlacements } from '@/engine/movegen';
import { analyzePlacement } from '@/engine/rules';
import { simulate } from '@/engine/simulate';
import type { Board, GameState } from '@/engine/types';

let lexicon: Lexicon;
/** Real end-of-game positions: board when the bag ran out, plus both racks. */
const endgames: { board: Board; ai: string; human: string }[] = [];
/** A mid-game position with plenty of tiles in the bag. */
let midgame: GameState;

beforeAll(() => {
  lexicon = Lexicon.fromText(readFileSync(join(__dirname, '..', 'public', 'dictionary.txt'), 'utf8'));
  for (const seed of [21, 22, 23]) {
    const random = seededRandom(seed);
    let state = newGame(random);
    while (state.bag.length > 0 && !state.over) {
      if (!midgame && state.history.length === 8) midgame = state;
      const player = state.turn;
      const decision = chooseMove(
        lexicon,
        {
          board: state.board,
          rack: state.racks[player].map((t) => t.letter),
          difficulty: 99,
          bagCount: state.bag.length,
          unseen: unseenTiles(state, player),
        },
        random,
      );
      state = player === 'ai' ? applyAiDecision(state, decision) : swapSides(applyAiDecision(swapSides(state), decision));
    }
    if (!state.over) {
      const letters = (p: 'ai' | 'human') => state.racks[p].map((t) => t.letter).join('');
      endgames.push({ board: state.board, ai: letters('ai'), human: letters('human') });
    }
  }
});

/** Lets applyAiDecision drive either seat. */
function swapSides(state: GameState): GameState {
  return {
    ...state,
    racks: { human: state.racks.ai, ai: state.racks.human },
    scores: { human: state.scores.ai, ai: state.scores.human },
    turn: state.turn === 'ai' ? 'human' : 'ai',
  };
}

/** Plain minimax over every move, no pruning or limits — the reference answer. */
function bruteForce(board: Board, toMove: string, other: string, afterPass: boolean): number {
  let best = -Infinity;
  for (const m of generateMoves(board, [...toMove], lexicon)) {
    const value =
      m.leave.length === 0
        ? m.score + 2 * sumPoints(other)
        : m.score - bruteForce(placeTiles(board, movePlacements(m)), other, m.leave, false);
    best = Math.max(best, value);
  }
  const pass = afterPass ? sumPoints(other) - sumPoints(toMove) : -bruteForce(board, other, toMove, true);
  return Math.max(best, pass);
}

describe('endgame search', () => {
  it('collected real endgame positions', () => {
    expect(endgames.length).toBeGreaterThanOrEqual(2);
  });

  it('matches brute-force minimax exactly on small endgames', () => {
    let checked = 0;
    for (const { board, ai, human } of endgames) {
      for (const [mine, theirs] of [
        [ai.slice(0, 1), human.slice(0, 1)],
        [ai.slice(0, 2), human.slice(0, 1)],
        [ai.slice(0, 1), human.slice(0, 2)],
      ]) {
        const expected = bruteForce(board, mine, theirs, false);
        const result = solveEndgame(lexicon, board, mine, theirs, performance.now() + 60_000, [Infinity]);
        expect(result.solved).toBe(true);
        expect(result.value).toBe(expected);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(6);
  });

  it('returns a legal move within its time budget on full racks', () => {
    for (const { board, ai, human } of endgames) {
      const started = performance.now();
      const result = solveEndgame(lexicon, board, ai, human, started + 1000);
      expect(performance.now() - started).toBeLessThan(2500);
      expect(result.depth).toBeGreaterThanOrEqual(1);
      if (result.move) expect(analyzePlacement(board, movePlacements(result.move)).ok).toBe(true);
    }
  });

  it('goes out when the opponent is stuck with big tiles', () => {
    // QZJV is 32 points, so going out is worth +64 on top of the play itself.
    let checked = 0;
    for (const { board, ai } of endgames) {
      const rack = ai.slice(0, 2);
      if (!generateMoves(board, [...rack], lexicon).some((m) => m.leave.length === 0)) continue;
      const result = solveEndgame(lexicon, board, rack, 'QZJV', performance.now() + 2000);
      expect(result.move?.leave).toBe('');
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('simulation', () => {
  it('picks among the candidates and is reproducible', () => {
    const rack = midgame.racks[midgame.turn].map((t) => t.letter);
    const unseen = unseenTiles(midgame, midgame.turn);
    const context = { leaveWeight: 1, bagCount: midgame.bag.length, unseenPoints: sumPoints(unseen) };
    const candidates = generateMoves(midgame.board, rack, lexicon)
      .map((move) => ({ move, equity: equity(move, context) }))
      .sort((a, b) => b.equity - a.equity)
      .slice(0, 6);
    const run = () => simulate(lexicon, midgame.board, candidates, unseen, midgame.bag.length, performance.now() + 300, seededRandom(5));
    const first = run();
    expect(first.rounds).toBeGreaterThanOrEqual(1);
    expect(first.best).toBeGreaterThanOrEqual(0);
    expect(first.best).toBeLessThan(candidates.length);
    // Simulated values subtract the opponent's best reply, so they sit below static equity.
    expect(first.values[first.best]).toBeLessThan(candidates[first.best].equity);
    expect(simulate(lexicon, midgame.board, candidates, unseen, midgame.bag.length, 0, seededRandom(5)).best).toBe(
      simulate(lexicon, midgame.board, candidates, unseen, midgame.bag.length, 0, seededRandom(5)).best,
    );
  });
});
