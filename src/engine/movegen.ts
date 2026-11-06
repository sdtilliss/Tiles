import { BINGO_BONUS, BLANK, BOARD_SIZE as N, CENTER, LETTERS, LETTER_MULTIPLIERS, RACK_SIZE, WORD_MULTIPLIERS, tileValue } from './constants';
import type { Lexicon } from './lexicon';
import type { Board, Direction, Placement } from './types';

const BLANK_SLOT = 26;
const ANY_LETTER = (1 << 26) - 1;
const LETTER_VALUES = LETTERS.split('').map(tileValue);

export interface GeneratedMove {
  /** Start of the main word (may begin on an existing tile). */
  row: number;
  col: number;
  dir: Direction;
  word: string;
  /** Bit i set: word[i] is a tile placed this turn. */
  newMask: number;
  /** Bit i set: word[i] is a blank placed this turn. */
  blankMask: number;
  tilesUsed: number;
  score: number;
  /** Rack left after the move, sorted ('?' sorts first). */
  leave: string;
}

/**
 * Finds every legal play for a rack (Appel & Jacobson, 1988).
 *
 * For each row we precompute cross-checks (letters that make valid perpendicular
 * words) and anchors (empty squares next to tiles). From each anchor we build a
 * left part out of rack tiles, then extend rightwards through the trie. Columns
 * are handled by running the same search over the transposed board.
 */
export function generateMoves(board: Board, rack: readonly string[], lexicon: Lexicon): GeneratedMove[] {
  const counts = new Int32Array(27);
  for (const t of rack) counts[t === BLANK ? BLANK_SLOT : t.charCodeAt(0) - 65]++;

  const moves: GeneratedMove[] = [];
  const singleTilePlays = new Set<number>();
  const boardEmpty = board.every((c) => c === null);

  for (const dir of ['H', 'V'] as const) {
    // Oriented view: in 'V' the grid is transposed so columns read as rows.
    const letters = new Int8Array(N * N).fill(-1);
    const values = new Int8Array(N * N);
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const tile = dir === 'H' ? board[r * N + c] : board[c * N + r];
        if (!tile) continue;
        letters[r * N + c] = tile.letter.charCodeAt(0) - 65;
        values[r * N + c] = tile.blank ? 0 : LETTER_VALUES[letters[r * N + c]];
      }
    }

    const crossMask = new Int32Array(N);
    const crossScore = new Int32Array(N);
    const anchor = new Uint8Array(N);
    const rowNew = new Int8Array(N).fill(-1);
    const rowBlank = new Uint8Array(N);
    const leftLetters = new Int8Array(RACK_SIZE);
    const leftBlank = new Uint8Array(RACK_SIZE);
    let leftLen = 0;
    let row = 0;
    let anchorCol = 0;

    const boardIndex = (c: number) => (dir === 'H' ? row * N + c : c * N + row);

    const record = (start: number, end: number, used: number) => {
      let wordSum = 0;
      let wordMult = 1;
      let crossSum = 0;
      let newMask = 0;
      let blankMask = 0;
      let word = '';
      for (let c = start; c <= end; c++) {
        const placedLetter = rowNew[c];
        if (placedLetter >= 0) {
          const sq = boardIndex(c);
          const value = rowBlank[c] ? 0 : LETTER_VALUES[placedLetter];
          const lm = LETTER_MULTIPLIERS[sq];
          const wm = WORD_MULTIPLIERS[sq];
          wordSum += value * lm;
          wordMult *= wm;
          if (crossScore[c] >= 0) crossSum += (crossScore[c] + value * lm) * wm;
          newMask |= 1 << (c - start);
          if (rowBlank[c]) blankMask |= 1 << (c - start);
          word += LETTERS[placedLetter];
        } else {
          wordSum += values[row * N + c];
          word += LETTERS[letters[row * N + c]];
        }
      }

      // A one-tile play that forms words both ways is found in both passes.
      if (used === 1) {
        const c = start + (31 - Math.clz32(newMask));
        const key = boardIndex(c) * 64 + rowNew[c] * 2 + rowBlank[c];
        if (singleTilePlays.has(key)) return;
        singleTilePlays.add(key);
      }

      let leave = BLANK.repeat(counts[BLANK_SLOT]);
      for (let l = 0; l < 26; l++) if (counts[l]) leave += LETTERS[l].repeat(counts[l]);

      moves.push({
        row: dir === 'H' ? row : start,
        col: dir === 'H' ? start : row,
        dir,
        word,
        newMask,
        blankMask,
        tilesUsed: used,
        score: wordSum * wordMult + crossSum + (used === RACK_SIZE ? BINGO_BONUS : 0),
        leave,
      });
    };

    // Places `letter` at `col` from the rack, using a blank only when the real tile is missing.
    const tryPlace = (letter: number, col: number, then: () => void) => {
      const slot = counts[letter] > 0 ? letter : counts[BLANK_SLOT] > 0 ? BLANK_SLOT : -1;
      if (slot < 0) return;
      counts[slot]--;
      rowNew[col] = letter;
      rowBlank[col] = slot === BLANK_SLOT ? 1 : 0;
      then();
      rowNew[col] = -1;
      counts[slot]++;
    };

    const extendRight = (node: number, col: number, start: number, used: number): void => {
      if (col < N && letters[row * N + col] >= 0) {
        const next = lexicon.child(node, letters[row * N + col]);
        if (next >= 0) extendRight(next, col + 1, start, used);
        return;
      }
      if (col > anchorCol && lexicon.isTerminal(node)) record(start, col - 1, used);
      if (col >= N) return;

      const allowed = crossMask[col];
      let mask = lexicon.childMask(node);
      let child = lexicon.firstChild(node);
      while (mask !== 0) {
        const bit = mask & -mask;
        if (allowed & bit) {
          const letter = 31 - Math.clz32(bit);
          const next = child;
          tryPlace(letter, col, () => extendRight(next, col + 1, start, used + 1));
        }
        mask ^= bit;
        child++;
      }
    };

    const leftPart = (node: number, limit: number): void => {
      const k = leftLen;
      for (let i = 0; i < k; i++) {
        rowNew[anchorCol - k + i] = leftLetters[i];
        rowBlank[anchorCol - k + i] = leftBlank[i];
      }
      extendRight(node, anchorCol, anchorCol - k, k);
      for (let i = 0; i < k; i++) rowNew[anchorCol - k + i] = -1;
      if (limit === 0) return;

      let mask = lexicon.childMask(node);
      let child = lexicon.firstChild(node);
      while (mask !== 0) {
        const bit = mask & -mask;
        const letter = 31 - Math.clz32(bit);
        const slot = counts[letter] > 0 ? letter : counts[BLANK_SLOT] > 0 ? BLANK_SLOT : -1;
        if (slot >= 0) {
          counts[slot]--;
          leftLetters[leftLen] = letter;
          leftBlank[leftLen] = slot === BLANK_SLOT ? 1 : 0;
          leftLen++;
          leftPart(child, limit - 1);
          leftLen--;
          counts[slot]++;
        }
        mask ^= bit;
        child++;
      }
    };

    const rackSize = rack.length;
    for (row = 0; row < N; row++) {
      computeCrossChecks(row, letters, values, lexicon, crossMask, crossScore);
      for (let c = 0; c < N; c++) {
        const i = row * N + c;
        anchor[c] =
          letters[i] < 0 &&
          ((row > 0 && letters[i - N] >= 0) ||
            (row < N - 1 && letters[i + N] >= 0) ||
            (c > 0 && letters[i - 1] >= 0) ||
            (c < N - 1 && letters[i + 1] >= 0) ||
            (boardEmpty && row === CENTER && c === CENTER))
            ? 1
            : 0;
      }

      for (anchorCol = 0; anchorCol < N; anchorCol++) {
        if (!anchor[anchorCol]) continue;
        if (anchorCol > 0 && letters[row * N + anchorCol - 1] >= 0) {
          // Existing tiles to the left form a fixed prefix.
          let start = anchorCol - 1;
          while (start > 0 && letters[row * N + start - 1] >= 0) start--;
          let node = lexicon.root;
          for (let c = start; c < anchorCol && node >= 0; c++) node = lexicon.child(node, letters[row * N + c]);
          if (node >= 0) extendRight(node, anchorCol, start, 0);
        } else {
          // Left part may use empty, non-anchor squares (their cross-checks are trivially open).
          let limit = 0;
          while (anchorCol - limit - 1 >= 0 && letters[row * N + anchorCol - limit - 1] < 0 && !anchor[anchorCol - limit - 1]) {
            limit++;
          }
          leftLen = 0;
          leftPart(lexicon.root, Math.min(limit, rackSize - 1));
        }
      }
    }
  }

  return moves;
}

/** For each empty square in a row: which letters form a valid perpendicular word, and that word's base score (-1 if none). */
function computeCrossChecks(
  row: number,
  letters: Int8Array,
  values: Int8Array,
  lexicon: Lexicon,
  crossMask: Int32Array,
  crossScore: Int32Array,
): void {
  for (let c = 0; c < N; c++) {
    const i = row * N + c;
    crossMask[c] = 0;
    crossScore[c] = -1;
    if (letters[i] >= 0) continue;

    let top = row;
    while (top > 0 && letters[(top - 1) * N + c] >= 0) top--;
    let bottom = row;
    while (bottom < N - 1 && letters[(bottom + 1) * N + c] >= 0) bottom++;
    if (top === row && bottom === row) {
      crossMask[c] = ANY_LETTER;
      continue;
    }

    let sum = 0;
    let node = lexicon.root;
    for (let r = top; r < row; r++) {
      sum += values[r * N + c];
      if (node >= 0) node = lexicon.child(node, letters[r * N + c]);
    }
    for (let r = row + 1; r <= bottom; r++) sum += values[r * N + c];
    crossScore[c] = sum;
    if (node < 0) continue;

    let mask = lexicon.childMask(node);
    let child = lexicon.firstChild(node);
    let valid = 0;
    while (mask !== 0) {
      const bit = mask & -mask;
      let n = child;
      for (let r = row + 1; r <= bottom && n >= 0; r++) n = lexicon.child(n, letters[r * N + c]);
      if (n >= 0 && lexicon.isTerminal(n)) valid |= bit;
      mask ^= bit;
      child++;
    }
    crossMask[c] = valid;
  }
}

/** Converts a generated move into the tiles it places. */
export function movePlacements(move: GeneratedMove): Placement[] {
  const placements: Placement[] = [];
  for (let i = 0; i < move.word.length; i++) {
    if (!(move.newMask & (1 << i))) continue;
    placements.push({
      row: move.dir === 'H' ? move.row : move.row + i,
      col: move.dir === 'H' ? move.col + i : move.col,
      letter: move.word[i],
      blank: (move.blankMask & (1 << i)) !== 0,
    });
  }
  return placements;
}
