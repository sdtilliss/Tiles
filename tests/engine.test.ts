import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { chooseMove } from '@/engine/ai';
import { seededRandom } from '@/engine/bag';
import { cellIndex, createBoard } from '@/engine/board';
import { CELL_COUNT, PREMIUMS, TILE_SET } from '@/engine/constants';
import { applyExchange, applyPass, applyPlay, canChangeDifficulty, newGame, spendTime, unseenTiles, winner, withDifficulty } from '@/engine/game';
import { evaluateLeave } from '@/engine/leave';
import { Lexicon } from '@/engine/lexicon';
import { generateMoves, movePlacements } from '@/engine/movegen';
import { analyzePlacement } from '@/engine/rules';
import type { Board, GameState, Placement, PlayerId } from '@/engine/types';

let lexicon: Lexicon;

beforeAll(() => {
  lexicon = Lexicon.fromText(readFileSync(join(__dirname, '..', 'public', 'dictionary.txt'), 'utf8'));
});

function boardWith(words: { word: string; row: number; col: number; dir: 'H' | 'V' }[]): Board {
  const board = createBoard();
  for (const { word, row, col, dir } of words) {
    [...word].forEach((letter, i) => {
      board[cellIndex(dir === 'H' ? row : row + i, dir === 'H' ? col + i : col)] = { letter, blank: false };
    });
  }
  return board;
}

function place(word: string, row: number, col: number, dir: 'H' | 'V'): Placement[] {
  return [...word].map((letter, i) => ({
    row: dir === 'H' ? row : row + i,
    col: dir === 'H' ? col + i : col,
    letter,
    blank: false,
  }));
}

describe('tile set and board', () => {
  it('has the standard 100 tiles worth 187 points', () => {
    const tiles = Object.values(TILE_SET);
    expect(tiles.reduce((n, t) => n + t.count, 0)).toBe(100);
    expect(tiles.reduce((n, t) => n + t.count * t.value, 0)).toBe(187);
  });

  it('has the standard premium layout', () => {
    const count = (p: string) => PREMIUMS.filter((x) => x === p).length;
    expect(PREMIUMS).toHaveLength(CELL_COUNT);
    expect([count('TW'), count('DW'), count('TL'), count('DL')]).toEqual([8, 17, 12, 24]);
  });
});

describe('lexicon', () => {
  it('knows Scrabble words', () => {
    for (const w of ['QI', 'ZA', 'XU', 'AA', 'QUIXOTIC', 'OXYPHENBUTAZONE']) expect(lexicon.has(w)).toBe(true);
    for (const w of ['QZ', 'A', 'XYZZY', 'AAAA', '']) expect(lexicon.has(w)).toBe(false);
  });
});

describe('rules', () => {
  it('scores the opening move with the center double word', () => {
    const result = analyzePlacement(createBoard(), place('QUIZ', 7, 7, 'H'));
    expect(result.ok && result.analysis.score).toBe(44);
    expect(result.ok && result.analysis.position).toBe('8H');
  });

  it('gives a 50-point bingo bonus', () => {
    // RETAINS at 8D: D8 is a double letter (R), center H8 doubles the word.
    const result = analyzePlacement(createBoard(), place('RETAINS', 7, 3, 'H'));
    expect(result.ok && result.analysis.score).toBe((2 + 1 + 1 + 1 + 1 + 1 + 1) * 2 + 50);
  });

  it('scores blanks as zero and cross words with premiums', () => {
    const board = boardWith([{ word: 'CAT', row: 7, col: 6, dir: 'H' }]);
    // "S" below T? No — hook S onto CAT to make CATS, then down from S: S,O at (7,9),(8,9)
    const result = analyzePlacement(board, [
      { row: 7, col: 9, letter: 'S', blank: true },
      { row: 8, col: 9, letter: 'O', blank: false },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Main word SO (down): s(0) + O(1) = 1. Cross word CATs: 3+1+1+0 = 5.
    expect(result.analysis.words.map((w) => w.display)).toEqual(['sO', 'CATs']);
    expect(result.analysis.score).toBe(6);
  });

  it('rejects illegal placements', () => {
    const board = boardWith([{ word: 'CAT', row: 7, col: 6, dir: 'H' }]);
    const error = (b: Board, p: Placement[]) => {
      const r = analyzePlacement(b, p);
      return r.ok ? null : r.error;
    };
    expect(error(createBoard(), place('CAT', 0, 0, 'H'))).toMatch(/center/);
    expect(error(board, place('DOG', 0, 0, 'H'))).toMatch(/connect/);
    expect(error(board, [...place('A', 8, 6, 'H'), ...place('B', 9, 7, 'H')])).toMatch(/single row/);
    expect(error(board, [...place('A', 9, 6, 'H'), ...place('B', 9, 8, 'H')])).toMatch(/continuous/);
    expect(error(board, place('X', 7, 7, 'H'))).toMatch(/taken/);
  });
});

describe('move generation', () => {
  const boards: Board[] = [];
  beforeAll(() => {
    boards.push(createBoard());
    boards.push(boardWith([{ word: 'QUIZ', row: 7, col: 7, dir: 'H' }]));
    boards.push(
      boardWith([
        { word: 'JOKERS', row: 7, col: 3, dir: 'H' },
        { word: 'KNAVE', row: 7, col: 5, dir: 'V' },
        { word: 'EXIT', row: 11, col: 5, dir: 'H' },
      ]),
    );
  });

  it('only generates legal moves, scored exactly like the rules engine', () => {
    for (const board of boards) {
      for (const rack of ['AEINRST', 'QUIZ?ES', 'CDEO??X']) {
        const moves = generateMoves(board, [...rack], lexicon);
        expect(moves.length).toBeGreaterThan(0);
        for (const move of moves) {
          const result = analyzePlacement(board, movePlacements(move));
          expect(result.ok).toBe(true);
          if (!result.ok) continue;
          expect(result.analysis.score).toBe(move.score);
          for (const w of result.analysis.words) expect(lexicon.has(w.word)).toBe(true);
        }
      }
    }
  });

  it('finds every legal one- and two-tile play (brute force)', () => {
    const rack = 'AEOSTRL';
    for (const board of boards.slice(1)) {
      const found = new Set(generateMoves(board, [...rack], lexicon).map((m) => key(movePlacements(m))));
      const empty = board.flatMap((t, i) => (t ? [] : [i]));
      let legal = 0;
      for (const a of empty) {
        for (const la of new Set(rack)) {
          const single = [{ row: Math.floor(a / 15), col: a % 15, letter: la, blank: false }];
          if (isLegal(board, single)) {
            legal++;
            expect(found.has(key(single))).toBe(true);
          }
          for (const b of empty) {
            if (b <= a || (Math.floor(a / 15) !== Math.floor(b / 15) && a % 15 !== b % 15)) continue;
            for (const lb of new Set(rack.replace(la, ''))) {
              const pair = [...single, { row: Math.floor(b / 15), col: b % 15, letter: lb, blank: false }];
              if (isLegal(board, pair)) {
                legal++;
                expect(found.has(key(pair))).toBe(true);
              }
            }
          }
        }
      }
      expect(legal).toBeGreaterThan(10);
    }

    function isLegal(board: Board, placements: Placement[]): boolean {
      const r = analyzePlacement(board, placements);
      return r.ok && r.analysis.words.every((w) => lexicon.has(w.word));
    }
    function key(placements: Placement[]): string {
      return placements
        .map((p) => `${p.row},${p.col},${p.letter}`)
        .sort()
        .join('|');
    }
  });
});

describe('leave evaluation', () => {
  it('prefers good leaves', () => {
    expect(evaluateLeave('?S')).toBeGreaterThan(evaluateLeave('ERS'));
    expect(evaluateLeave('ERS')).toBeGreaterThan(evaluateLeave('UUV'));
    expect(evaluateLeave('IIO')).toBeLessThan(0);
  });
});

describe('difficulty', () => {
  it('can only change before the game is underway', () => {
    const fresh: GameState = { ...newGame(seededRandom(1), { difficulty: 80 }), turn: 'human' };
    expect(fresh.difficulty).toBe(80);
    expect(withDifficulty(fresh, 100).difficulty).toBe(100);
    // The computer moving first locks it too: it's already choosing its opening at this level.
    expect(canChangeDifficulty({ ...fresh, turn: 'ai' })).toBe(false);

    const underway = applyPass(fresh, 'human');
    expect(underway.difficulty).toBe(80);
    expect(canChangeDifficulty(underway)).toBe(false);
    expect(() => withDifficulty(underway, 0)).toThrow();
  });
});

describe('clocks', () => {
  const MINUTE = 60_000;
  const start = (timeControl: GameState['timeControl']): GameState => ({ ...newGame(seededRandom(2), { timeControl }), turn: 'human' });
  const passes = (state: GameState, n: number) => {
    for (let i = 0; i < n; i++) state = applyPass(state, state.turn);
    return state;
  };

  it('has no clock in an untimed game', () => {
    const game = start('untimed');
    expect(game.clock).toBeNull();
    expect(spendTime(game, 'human', 10 * MINUTE)).toBe(game);
  });

  it('ends a blitz game when a clock runs out, and that player loses', () => {
    const game = start('blitz');
    expect(game.clock).toEqual({ human: 5 * MINUTE, ai: 5 * MINUTE });
    expect(spendTime(game, 'human', MINUTE).clock?.human).toBe(4 * MINUTE);
    expect(() => spendTime(game, 'ai', MINUTE)).toThrow();

    // Ahead on the board, but out of time.
    const flagged = spendTime({ ...game, scores: { human: 300, ai: 100 } }, 'human', 6 * MINUTE);
    expect(flagged.over).toBe(true);
    expect(flagged.endReason).toBe('time');
    expect(flagged.clock?.human).toBe(0);
    expect(flagged.history.at(-1)).toEqual({ kind: 'timeout', player: 'human', score: 0 });
    expect(winner(flagged)).toBe('ai');
    expect(spendTime(flagged, 'human', MINUTE)).toBe(flagged);
  });

  it('runs tournament clocks into overtime and charges 10 points per minute or part at the end', () => {
    const game = start('tournament');
    expect(game.clock?.human).toBe(25 * MINUTE);
    const late = spendTime(game, 'human', 26 * MINUTE + 1000);
    expect(late.over).toBe(false);
    expect(late.clock?.human).toBe(-61_000);

    const onTime = passes({ ...late, clock: { human: 1000, ai: 1000 } }, 6);
    const over = passes(late, 6);
    expect(over.endReason).toBe('scoreless');
    expect(over.history.at(-1)).toEqual({ kind: 'overtime', player: 'human', minutes: 2, score: -20 });
    expect(over.scores.human).toBe(onTime.scores.human - 20);
    expect(over.scores.ai).toBe(onTime.scores.ai);
    expect(onTime.history.some((m) => m.kind === 'overtime')).toBe(false);
  });
});

describe('self-play', () => {
  function play(seed: number, difficulty: Record<PlayerId, number>) {
    const random = seededRandom(seed);
    let state: GameState = newGame(random);
    const scores: Record<PlayerId, number[]> = { human: [], ai: [] };
    for (let turn = 0; !state.over; turn++) {
      expect(turn).toBeLessThan(200);
      const player = state.turn;
      const decision = chooseMove(
        lexicon,
        {
          board: state.board,
          rack: state.racks[player].map((t) => t.letter),
          difficulty: difficulty[player],
          bagCount: state.bag.length,
          unseen: unseenTiles(state, player),
          thinkMs: 0, // Max still runs one simulation round / one search iteration
        },
        random,
      );
      if (decision.kind === 'play') {
        const result = analyzePlacement(state.board, decision.placements);
        expect(result.ok).toBe(true);
        if (!result.ok) return { state, scores };
        for (const w of result.analysis.words) expect(lexicon.has(w.word)).toBe(true);
        scores[player].push(result.analysis.score);
        state = applyPlay(state, player, decision.placements, result.analysis);
      } else if (decision.kind === 'exchange') {
        const ids: string[] = [];
        const rack = state.racks[player].slice();
        for (const letter of decision.letters) ids.push(rack.splice(rack.findIndex((t) => t.letter === letter), 1)[0].id);
        state = applyExchange(state, player, ids, random);
      } else {
        state = applyPass(state, player);
      }
      const tiles = state.board.filter(Boolean).length + state.bag.length + state.racks.human.length + state.racks.ai.length;
      expect(tiles).toBe(100);
    }
    return { state, scores };
  }

  it('plays complete, legal games at every level', () => {
    for (const [seed, h, a] of [
      [1, 0, 100],
      [2, 50, 50],
      [3, 100, 25],
      [4, 75, 100],
    ]) {
      const { state } = play(seed, { human: h, ai: a });
      expect(state.over).toBe(true);
    }
  });

  it('scores more at higher difficulty', () => {
    const average = (difficulty: number) => {
      const all: number[] = [];
      for (let seed = 10; seed < 14; seed++) all.push(...play(seed, { human: difficulty, ai: difficulty }).scores.human);
      return all.reduce((a, b) => a + b, 0) / all.length;
    };
    const [low, mid, high] = [average(0), average(50), average(100)];
    console.log(`average points per play — level 0: ${low.toFixed(1)}, 50: ${mid.toFixed(1)}, 100: ${high.toFixed(1)}`);
    expect(low).toBeLessThan(mid);
    expect(mid).toBeLessThan(high);
  });
});
