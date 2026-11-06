import { CELL_COUNT } from '@/engine/constants';
import type { GameState } from '@/engine/types';

// Storage can be unavailable (private mode, blocked site data), so every access is guarded
// and the game works without it.

const GAME_KEY = 'tiles:game:v1';
const DIFFICULTY_KEY = 'tiles:difficulty';
export const DEFAULT_DIFFICULTY = 50;

export function loadGame(): GameState | null {
  try {
    const raw = localStorage.getItem(GAME_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as GameState;
    return isGameState(data) ? data : null;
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

export function loadDifficulty(): number {
  try {
    const raw = localStorage.getItem(DIFFICULTY_KEY);
    const value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) && value >= 0 && value <= 100 ? value : DEFAULT_DIFFICULTY;
  } catch {
    return DEFAULT_DIFFICULTY;
  }
}

export function saveDifficulty(value: number): void {
  try {
    localStorage.setItem(DIFFICULTY_KEY, String(value));
  } catch {
    // Not persisted.
  }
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
