import { CELL_COUNT, DEFAULT_DIFFICULTY } from '@/engine/constants';
import type { GameState } from '@/engine/types';

// Storage can be unavailable (private mode, blocked site data), so every access is guarded
// and the game works without it.

const GAME_KEY = 'tiles:game:v1';
/** Older versions kept the strength apart from the game; read only to migrate those saves. */
const LEGACY_DIFFICULTY_KEY = 'tiles:difficulty';

export function loadGame(): GameState | null {
  try {
    const raw = localStorage.getItem(GAME_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as GameState;
    if (!isGameState(data)) return null;
    // Saves from before these settings existed: the strength was kept apart, and every game was untimed.
    const game = isDifficulty(data.difficulty) ? data : { ...data, difficulty: loadLegacyDifficulty() };
    return hasValidClock(game) ? game : { ...game, timeControl: 'untimed', clock: null };
  } catch {
    return null;
  }
}

export function saveGame(game: GameState): void {
  try {
    localStorage.setItem(GAME_KEY, JSON.stringify(game));
  } catch {
    // Not persisted; the current session still works.
  }
}

function loadLegacyDifficulty(): number {
  try {
    const value = Number(localStorage.getItem(LEGACY_DIFFICULTY_KEY) ?? NaN);
    return isDifficulty(value) ? value : DEFAULT_DIFFICULTY;
  } catch {
    return DEFAULT_DIFFICULTY;
  }
}

function isDifficulty(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

function hasValidClock({ timeControl, clock }: GameState): boolean {
  if (timeControl === 'untimed') return clock === null;
  if (timeControl !== 'blitz' && timeControl !== 'tournament') return false;
  return Number.isFinite(clock?.human) && Number.isFinite(clock?.ai);
}

function isGameState(data: GameState): boolean {
  return (
    data?.version === 1 &&
    Array.isArray(data.board) &&
    data.board.length === CELL_COUNT &&
    Array.isArray(data.bag) &&
    Array.isArray(data.racks?.human) &&
    Array.isArray(data.racks?.ai) &&
    typeof data.scores?.human === 'number' &&
    typeof data.scores?.ai === 'number' &&
    Array.isArray(data.history) &&
    (data.turn === 'human' || data.turn === 'ai')
  );
}
