/** A tile in a rack or the bag. `letter` is 'A'–'Z', or '?' for a blank. */
export interface Tile {
  id: string;
  letter: string;
}

/** A tile committed to the board. Blanks carry the letter they were assigned. */
export interface BoardTile {
  letter: string;
  blank: boolean;
}

/** 225 cells, row-major. */
export type Board = (BoardTile | null)[];

export interface Placement {
  row: number;
  col: number;
  letter: string;
  blank: boolean;
}

export type Direction = 'H' | 'V';

export type PlayerId = 'human' | 'ai';

/**
 * untimed: no clocks. blitz: 5 minutes each, and running out loses the game.
 * tournament: 25 minutes each, then 10 points off per minute over, counted at the end.
 */
export type TimeControl = 'untimed' | 'blitz' | 'tournament';

export interface FormedWord {
  /** Uppercase word, used for dictionary checks. */
  word: string;
  /** Display form: blanks in lowercase, as in standard Scrabble notation. */
  display: string;
  score: number;
  cells: number[];
}

export interface PlayAnalysis {
  direction: Direction;
  /** Main word first, then any cross words. */
  words: FormedWord[];
  score: number;
  bingo: boolean;
  /** Standard notation: "8H" for across, "H8" for down. */
  position: string;
  cells: number[];
}

export type MoveRecord =
  | {
      kind: 'play';
      player: PlayerId;
      word: string;
      position: string;
      score: number;
      words: string[];
      bingo: boolean;
    }
  | { kind: 'exchange'; player: PlayerId; count: number; score: 0 }
  | { kind: 'pass'; player: PlayerId; score: 0 }
  /** End-of-game rack adjustments: positive for the player who went out, negative for unplayed tiles. */
  | { kind: 'adjustment'; player: PlayerId; tiles: string; score: number }
  /** Blitz: the player's clock ran out, which ends the game and loses it. */
  | { kind: 'timeout'; player: PlayerId; score: 0 }
  /** Tournament: the end-of-game penalty for time used past zero. */
  | { kind: 'overtime'; player: PlayerId; minutes: number; score: number };

export interface GameState {
  version: 1;
  board: Board;
  bag: Tile[];
  racks: Record<PlayerId, Tile[]>;
  scores: Record<PlayerId, number>;
  turn: PlayerId;
  history: MoveRecord[];
  scorelessTurns: number;
  over: boolean;
  endReason: 'out' | 'scoreless' | 'time' | null;
  /** Cells of the most recent play, for highlighting. */
  lastPlay: number[];
  /** Computer strength, 0–100. Fixed once the game is underway (see canChangeDifficulty). */
  difficulty: number;
  timeControl: TimeControl;
  /** Milliseconds left on each player's clock (negative in tournament overtime); null when untimed. */
  clock: Record<PlayerId, number> | null;
}
