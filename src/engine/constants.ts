export const BOARD_SIZE = 15;
export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE;
export const CENTER = 7;
export const CENTER_INDEX = CENTER * BOARD_SIZE + CENTER;
export const RACK_SIZE = 7;
export const BINGO_BONUS = 50;
/** Six scoreless turns in a row (passes/exchanges) end the game. */
export const MAX_SCORELESS_TURNS = 6;
export const BLANK = '?';
/** Computer strength for a first game (0–100). */
export const DEFAULT_DIFFICULTY = 50;
/** How long the Max level thinks per move (simulation or endgame search). */
export const DEFAULT_THINK_MS = 2500;
/** Minutes on each player's clock, per time control. */
export const CLOCK_MINUTES = { blitz: 5, tournament: 25 } as const;
/** Tournament play: points lost per minute (or part of one) a player goes over. */
export const OVERTIME_PENALTY = 10;
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const COLUMN_LABELS = 'ABCDEFGHIJKLMNO';

/** The standard English tile set: 100 tiles. */
export const TILE_SET: Record<string, { count: number; value: number }> = {
  A: { count: 9, value: 1 },
  B: { count: 2, value: 3 },
  C: { count: 2, value: 3 },
  D: { count: 4, value: 2 },
  E: { count: 12, value: 1 },
  F: { count: 2, value: 4 },
  G: { count: 3, value: 2 },
  H: { count: 2, value: 4 },
  I: { count: 9, value: 1 },
  J: { count: 1, value: 8 },
  K: { count: 1, value: 5 },
  L: { count: 4, value: 1 },
  M: { count: 2, value: 3 },
  N: { count: 6, value: 1 },
  O: { count: 8, value: 1 },
  P: { count: 2, value: 3 },
  Q: { count: 1, value: 10 },
  R: { count: 6, value: 1 },
  S: { count: 4, value: 1 },
  T: { count: 6, value: 1 },
  U: { count: 4, value: 1 },
  V: { count: 2, value: 4 },
  W: { count: 2, value: 4 },
  X: { count: 1, value: 8 },
  Y: { count: 2, value: 4 },
  Z: { count: 1, value: 10 },
  [BLANK]: { count: 2, value: 0 },
};

/** Point value of a rack letter ('?' for a blank). */
export function tileValue(letter: string): number {
  return TILE_SET[letter]?.value ?? 0;
}

export type Premium = 'TW' | 'DW' | 'TL' | 'DL' | null;

// T = triple word, D = double word, t = triple letter, d = double letter, * = center (double word)
const LAYOUT = [
  'T..d...T...d..T',
  '.D...t...t...D.',
  '..D...d.d...D..',
  'd..D...d...D..d',
  '....D.....D....',
  '.t...t...t...t.',
  '..d...d.d...d..',
  'T..d...*...d..T',
  '..d...d.d...d..',
  '.t...t...t...t.',
  '....D.....D....',
  'd..D...d...D..d',
  '..D...d.d...D..',
  '.D...t...t...D.',
  'T..d...T...d..T',
];

const PREMIUM_CODES: Record<string, Premium> = { T: 'TW', D: 'DW', '*': 'DW', t: 'TL', d: 'DL', '.': null };

/** Premium square type for each of the 225 cells (row-major). */
export const PREMIUMS: readonly Premium[] = LAYOUT.join('')
  .split('')
  .map((code) => PREMIUM_CODES[code]);

export const LETTER_MULTIPLIERS: readonly number[] = PREMIUMS.map((p) => (p === 'TL' ? 3 : p === 'DL' ? 2 : 1));
export const WORD_MULTIPLIERS: readonly number[] = PREMIUMS.map((p) => (p === 'TW' ? 3 : p === 'DW' ? 2 : 1));
