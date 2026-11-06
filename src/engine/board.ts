import { BOARD_SIZE, CELL_COUNT, COLUMN_LABELS } from './constants';
import type { Board, Direction, Placement } from './types';

export function cellIndex(row: number, col: number): number {
  return row * BOARD_SIZE + col;
}

export function rowOf(index: number): number {
  return Math.floor(index / BOARD_SIZE);
}

export function colOf(index: number): number {
  return index % BOARD_SIZE;
}

export function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

export function createBoard(): Board {
  return Array.from({ length: CELL_COUNT }, () => null);
}

export function isBoardEmpty(board: Board): boolean {
  return board.every((cell) => cell === null);
}

/** A copy of the board with the placements added. */
export function placeTiles(board: Board, placements: readonly Placement[]): Board {
  const next = board.slice();
  for (const p of placements) next[cellIndex(p.row, p.col)] = { letter: p.letter, blank: p.blank };
  return next;
}

/** Standard notation for where a word starts: "8H" (across) or "H8" (down). */
export function positionLabel(row: number, col: number, direction: Direction): string {
  const r = String(row + 1);
  const c = COLUMN_LABELS[col];
  return direction === 'H' ? r + c : c + r;
}
