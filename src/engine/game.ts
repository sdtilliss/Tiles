import { BLANK, CLOCK_MINUTES, DEFAULT_DIFFICULTY, MAX_SCORELESS_TURNS, OVERTIME_PENALTY, RACK_SIZE, tileValue } from './constants';
import type { AiDecision } from './ai';
import { createBag, shuffle, type Random } from './bag';
import { createBoard, placeTiles } from './board';
import { analyzePlacement } from './rules';
import type { GameState, MoveRecord, PlayAnalysis, Placement, PlayerId, Tile, TimeControl } from './types';

export interface GameSettings {
  difficulty: number;
  timeControl: TimeControl;
}

export function newGame(
  random: Random = Math.random,
  { difficulty = DEFAULT_DIFFICULTY, timeControl = 'untimed' }: Partial<GameSettings> = {},
): GameState {
  const clock = timeControl === 'untimed' ? null : CLOCK_MINUTES[timeControl] * 60_000;
  const bag = createBag(random);
  const human = bag.splice(0, RACK_SIZE);
  const ai = bag.splice(0, RACK_SIZE);
  return {
    version: 1,
    board: createBoard(),
    bag,
    racks: { human, ai },
    scores: { human: 0, ai: 0 },
    turn: random() < 0.5 ? 'human' : 'ai',
    history: [],
    scorelessTurns: 0,
    over: false,
    endReason: null,
    lastPlay: [],
    difficulty,
    timeControl,
    clock: clock === null ? null : { human: clock, ai: clock },
  };
}

/**
 * The computer's strength can be changed until the game is underway: before anyone has moved,
 * and not while the computer is working out an opening move.
 */
export function canChangeDifficulty(state: GameState): boolean {
  return !state.over && state.history.length === 0 && state.turn === 'human';
}

export function withDifficulty(state: GameState, difficulty: number): GameState {
  if (!canChangeDifficulty(state)) throw new Error('The computer strength is fixed once the game is underway.');
  return { ...state, difficulty };
}

export function opponent(player: PlayerId): PlayerId {
  return player === 'human' ? 'ai' : 'human';
}

export function rackValue(tiles: readonly Tile[]): number {
  return tiles.reduce((sum, t) => sum + tileValue(t.letter), 0);
}

export function canExchange(state: GameState): boolean {
  return state.bag.length >= RACK_SIZE;
}

/** Tiles the given player can't see: the bag plus the opponent's rack. */
export function unseenTiles(state: GameState, player: PlayerId): string[] {
  return [...state.bag, ...state.racks[opponent(player)]].map((t) => t.letter).sort();
}

/** Commits an already-validated play (see analyzePlacement) and refills the rack. */
export function applyPlay(state: GameState, player: PlayerId, placements: Placement[], analysis: PlayAnalysis): GameState {
  assertTurn(state, player);
  const board = placeTiles(state.board, placements);

  const kept = removeLetters(state.racks[player], placements.map((p) => (p.blank ? BLANK : p.letter)));
  const drawn = state.bag.slice(0, RACK_SIZE - kept.length);
  const bag = state.bag.slice(drawn.length);

  const record: MoveRecord = {
    kind: 'play',
    player,
    word: analysis.words[0].display,
    position: analysis.position,
    score: analysis.score,
    words: analysis.words.map((w) => w.display),
    bingo: analysis.bingo,
  };

  const next: GameState = {
    ...state,
    board,
    bag,
    racks: { ...state.racks, [player]: [...kept, ...drawn] },
    scores: { ...state.scores, [player]: state.scores[player] + analysis.score },
    history: [...state.history, record],
    scorelessTurns: 0,
    lastPlay: analysis.cells,
    turn: opponent(player),
  };

  return next.racks[player].length === 0 ? endByGoingOut(next, player) : next;
}

/** Swaps tiles with the bag. New tiles are drawn before the old ones go back in. */
export function applyExchange(state: GameState, player: PlayerId, tileIds: string[], random: Random = Math.random): GameState {
  assertTurn(state, player);
  if (!canExchange(state)) throw new Error('Not enough tiles in the bag to exchange.');
  const ids = new Set(tileIds);
  const rack = state.racks[player];
  const returned = rack.filter((t) => ids.has(t.id));
  if (returned.length === 0 || returned.length !== ids.size) throw new Error('Invalid exchange.');

  const drawn = state.bag.slice(0, returned.length);
  const bag = shuffle([...state.bag.slice(returned.length), ...returned], random);
  const racks = { ...state.racks, [player]: [...rack.filter((t) => !ids.has(t.id)), ...drawn] };

  return scoreless({ ...state, bag, racks }, { kind: 'exchange', player, count: returned.length, score: 0 });
}

export function applyPass(state: GameState, player: PlayerId): GameState {
  assertTurn(state, player);
  return scoreless(state, { kind: 'pass', player, score: 0 });
}

/** Applies the AI's chosen move, re-validating it with the rules engine. */
export function applyAiDecision(state: GameState, decision: AiDecision): GameState {
  if (decision.kind === 'play') {
    const result = analyzePlacement(state.board, decision.placements);
    if (result.ok) return applyPlay(state, 'ai', decision.placements, result.analysis);
    console.error('AI proposed an illegal play:', result.error);
  } else if (decision.kind === 'exchange' && canExchange(state)) {
    const rack = state.racks.ai.slice();
    const ids = decision.letters.flatMap((letter) => {
      const i = rack.findIndex((t) => t.letter === letter);
      return i < 0 ? [] : rack.splice(i, 1).map((t) => t.id);
    });
    if (ids.length > 0) return applyExchange(state, 'ai', ids);
  }
  return applyPass(state, 'ai');
}

/**
 * Charges time to the player on turn. In blitz, a clock that reaches zero ends the game and that
 * player loses; in tournament play it runs on into overtime, which costs points when the game ends.
 */
export function spendTime(state: GameState, player: PlayerId, ms: number): GameState {
  if (!state.clock || state.over || ms <= 0) return state;
  assertTurn(state, player);
  const left = state.clock[player] - ms;
  if (state.timeControl === 'blitz' && left <= 0) {
    return {
      ...state,
      clock: { ...state.clock, [player]: 0 },
      history: [...state.history, { kind: 'timeout', player, score: 0 }],
      over: true,
      endReason: 'time',
    };
  }
  return { ...state, clock: { ...state.clock, [player]: left } };
}

export function winner(state: GameState): PlayerId | 'tie' {
  // A flagged player is still on turn: they never got their move in.
  if (state.endReason === 'time') return opponent(state.turn);
  const { human, ai } = state.scores;
  return human === ai ? 'tie' : human > ai ? 'human' : 'ai';
}

function scoreless(state: GameState, record: MoveRecord): GameState {
  const next: GameState = {
    ...state,
    history: [...state.history, record],
    scorelessTurns: state.scorelessTurns + 1,
    turn: opponent(record.player),
  };
  return next.scorelessTurns >= MAX_SCORELESS_TURNS ? endByScoreless(next) : next;
}

/** The player who goes out gains the opponent's rack value; the opponent loses it. */
function endByGoingOut(state: GameState, player: PlayerId): GameState {
  const other = opponent(player);
  const tiles = state.racks[other];
  const value = rackValue(tiles);
  const letters = tiles.map((t) => t.letter).join('');
  return chargeOvertime({
    ...state,
    scores: { ...state.scores, [player]: state.scores[player] + value, [other]: state.scores[other] - value },
    history: [
      ...state.history,
      { kind: 'adjustment', player, tiles: letters, score: value },
      { kind: 'adjustment', player: other, tiles: letters, score: -value },
    ],
    over: true,
    endReason: 'out',
  });
}

/** After six scoreless turns, each player loses the value of their own rack. */
function endByScoreless(state: GameState): GameState {
  const adjustments: MoveRecord[] = [];
  const scores = { ...state.scores };
  for (const player of ['human', 'ai'] as const) {
    const tiles = state.racks[player];
    if (tiles.length === 0) continue;
    const value = rackValue(tiles);
    scores[player] -= value;
    adjustments.push({ kind: 'adjustment', player, tiles: tiles.map((t) => t.letter).join(''), score: -value });
  }
  return chargeOvertime({ ...state, scores, history: [...state.history, ...adjustments], over: true, endReason: 'scoreless' });
}

/** Tournament play: at the end, each player loses 10 points per minute (or part of one) they went over. */
function chargeOvertime(state: GameState): GameState {
  if (state.timeControl !== 'tournament' || !state.clock) return state;
  const scores = { ...state.scores };
  const penalties: MoveRecord[] = [];
  for (const player of ['human', 'ai'] as const) {
    const over = -state.clock[player];
    if (over <= 0) continue;
    const minutes = Math.ceil(over / 60_000);
    const score = -minutes * OVERTIME_PENALTY;
    scores[player] += score;
    penalties.push({ kind: 'overtime', player, minutes, score });
  }
  return penalties.length ? { ...state, scores, history: [...state.history, ...penalties] } : state;
}

function removeLetters(rack: readonly Tile[], letters: string[]): Tile[] {
  const remaining = rack.slice();
  for (const letter of letters) {
    const i = remaining.findIndex((t) => t.letter === letter);
    if (i < 0) throw new Error(`Tile ${letter} is not on the rack.`);
    remaining.splice(i, 1);
  }
  return remaining;
}

function assertTurn(state: GameState, player: PlayerId): void {
  if (state.over) throw new Error('The game is over.');
  if (state.turn !== player) throw new Error(`It is not ${player}'s turn.`);
}
