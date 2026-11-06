import { BINGO_BONUS, CENTER_INDEX, LETTER_MULTIPLIERS, RACK_SIZE, WORD_MULTIPLIERS, tileValue } from './constants';
import { cellIndex, colOf, inBounds, isBoardEmpty, positionLabel, rowOf } from './board';
import type { Board, BoardTile, Direction, FormedWord, PlayAnalysis, Placement } from './types';

export type PlacementResult = { ok: true; analysis: PlayAnalysis } | { ok: false; error: string };

/**
 * Checks the geometry of a placement (single line, no gaps, connected, covers the
 * center on the first move) and works out every word it forms and the score.
 * Dictionary checks are left to the caller.
 */
export function analyzePlacement(board: Board, placements: Placement[]): PlacementResult {
  if (placements.length === 0) return fail('Place some tiles first.');
  if (placements.length > RACK_SIZE) return fail('Too many tiles.');

  const placed = new Map<number, BoardTile>();
  for (const p of placements) {
    if (!inBounds(p.row, p.col)) return fail('Tile is off the board.');
    const index = cellIndex(p.row, p.col);
    if (board[index] || placed.has(index)) return fail('That square is already taken.');
    placed.set(index, { letter: p.letter, blank: p.blank });
  }

  const rows = new Set(placements.map((p) => p.row));
  const cols = new Set(placements.map((p) => p.col));
  if (rows.size > 1 && cols.size > 1) return fail('Tiles must be in a single row or column.');

  const tileAt = (row: number, col: number): BoardTile | null => {
    if (!inBounds(row, col)) return null;
    const index = cellIndex(row, col);
    return placed.get(index) ?? board[index];
  };

  let direction: Direction;
  if (placements.length > 1) {
    direction = rows.size === 1 ? 'H' : 'V';
  } else {
    const { row, col } = placements[0];
    direction = tileAt(row, col - 1) || tileAt(row, col + 1) ? 'H' : 'V';
  }
  const [dr, dc] = direction === 'H' ? [0, 1] : [1, 0];

  // Every square between the first and last new tile must be filled.
  const along = placements.map((p) => (direction === 'H' ? p.col : p.row));
  const fixed = direction === 'H' ? placements[0].row : placements[0].col;
  for (let i = Math.min(...along); i <= Math.max(...along); i++) {
    const [row, col] = direction === 'H' ? [fixed, i] : [i, fixed];
    if (!tileAt(row, col)) return fail('Tiles must form one continuous word.');
  }

  const readWord = (row: number, col: number, stepRow: number, stepCol: number): number[] => {
    while (tileAt(row - stepRow, col - stepCol)) {
      row -= stepRow;
      col -= stepCol;
    }
    const cells: number[] = [];
    while (tileAt(row, col)) {
      cells.push(cellIndex(row, col));
      row += stepRow;
      col += stepCol;
    }
    return cells;
  };

  const first = placements[0];
  const firstMove = isBoardEmpty(board);
  const mainCells = readWord(first.row, first.col, dr, dc);

  if (mainCells.length < 2) {
    return fail(firstMove ? 'Words must be at least two letters.' : 'Tiles must connect to a word on the board.');
  }
  if (firstMove && !placed.has(CENTER_INDEX)) return fail('The first word must cover the center star.');

  const wordCells = [mainCells];
  for (const p of placements) {
    const cross = readWord(p.row, p.col, dc, dr);
    if (cross.length > 1) wordCells.push(cross);
  }

  const connected = wordCells.length > 1 || mainCells.some((index) => !placed.has(index));
  if (!firstMove && !connected) return fail('Tiles must connect to a word on the board.');

  const words = wordCells.map((cells) => buildWord(cells, board, placed));
  const bingo = placements.length === RACK_SIZE;
  const score = words.reduce((sum, w) => sum + w.score, 0) + (bingo ? BINGO_BONUS : 0);
  const start = mainCells[0];

  return {
    ok: true,
    analysis: {
      direction,
      words,
      score,
      bingo,
      position: positionLabel(rowOf(start), colOf(start), direction),
      cells: [...placed.keys()],
    },
  };
}

function buildWord(cells: number[], board: Board, placed: Map<number, BoardTile>): FormedWord {
  let word = '';
  let display = '';
  let sum = 0;
  let multiplier = 1;
  for (const index of cells) {
    const fresh = placed.get(index);
    const tile = (fresh ?? board[index]) as BoardTile;
    const value = tile.blank ? 0 : tileValue(tile.letter);
    word += tile.letter;
    display += tile.blank ? tile.letter.toLowerCase() : tile.letter;
    // Premium squares only count for tiles placed this turn.
    if (fresh) {
      sum += value * LETTER_MULTIPLIERS[index];
      multiplier *= WORD_MULTIPLIERS[index];
    } else {
      sum += value;
    }
  }
  return { word, display, score: sum * multiplier, cells };
}

function fail(error: string): PlacementResult {
  return { ok: false, error };
}
