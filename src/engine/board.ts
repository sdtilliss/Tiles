import { BOARD_SIZE, CELL_COUNT, COLUMN_LABELS } from './constants';
import type { Board, Direction } from './types';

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

/** Standard notation for where a word starts: "8H" (across) or "H8" (down). */
export function positionLabel(row: number, col: number, direction: Direction): string {
  const r = String(row + 1);
  const c = COLUMN_LABELS[col];
  return direction === 'H' ? r + c : c + r;
}
