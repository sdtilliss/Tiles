import { useEffect } from 'react';
import { LETTERS } from '@/engine/constants';
import { winner, type GameSettings } from '@/engine/game';
import type { GameState, MoveRecord, PlayerId } from '@/engine/types';
import { Dialog } from './Dialog';
import { difficultyDescription } from './difficulty';
import { StrengthSlider } from './StrengthSlider';
import { TimeControlPicker } from './TimeControlPicker';

export function BlankPicker({ open, onPick, onCancel }: { open: boolean; onPick: (letter: string) => void; onCancel: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !/^[a-z]$/i.test(e.key)) return;
      e.preventDefault();
      onPick(e.key.toUpperCase());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onPick]);

  return (
    <Dialog open={open} title="Choose a letter for your blank" onClose={onCancel}>
      <div className="letter-grid">
        {LETTERS.split('').map((letter) => (
          <button key={letter} type="button" className="letter-choice" onClick={() => onPick(letter)}>
            {letter}
          </button>
        ))}
      </div>
    </Dialog>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={open}
      title={title}
      onClose={onCancel}
      actions={
        <>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={onConfirm} autoFocus>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p>{body}</p>
    </Dialog>
  );
}

/** The computer's strength and the clock for the next game. */
function NextGameSettings({ value, onChange }: { value: GameSettings; onChange: (value: GameSettings) => void }) {
  return (
    <div className="dialog-settings">
      <div>
        <StrengthSlider
          value={value.difficulty}
          onChange={(difficulty) => onChange({ ...value, difficulty })}
          label="Computer strength"
        />
        <p className="hint">{difficultyDescription(value.difficulty)}</p>
      </div>
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
    </div>
  );
}

export function NewGameDialog({
  open,
  inProgress,
  settings,
  onSettingsChange,
  onStart,
  onCancel,
}: {
  open: boolean;
  /** Warn that the current game will be lost. */
  inProgress: boolean;
  settings: GameSettings;
  onSettingsChange: (value: GameSettings) => void;
  onStart: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={open}
      title={inProgress ? 'Start a new game?' : 'New game'}
      onClose={onCancel}
      actions={
        <>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={onStart} autoFocus>
            Start game
          </button>
        </>
      }
    >
      {inProgress && <p>Your current game will be lost.</p>}
      <NextGameSettings value={settings} onChange={onSettingsChange} />
    </Dialog>
  );
}

export function GameOverDialog({
  open,
  game,
  nextSettings,
  onNextSettingsChange,
  onClose,
  onNewGame,
}: {
  open: boolean;
  game: GameState;
  nextSettings: GameSettings;
  onNextSettingsChange: (value: GameSettings) => void;
  onClose: () => void;
  onNewGame: () => void;
}) {
  const result = winner(game);
  const margin = Math.abs(game.scores.human - game.scores.ai);
  const title = result === 'human' ? 'You win!' : result === 'ai' ? 'The computer wins' : "It's a tie";
  const wentOut = game.history.find((m) => m.kind === 'adjustment')?.player;
  const reason =
    game.endReason === 'time'
      ? `${game.turn === 'human' ? 'You' : 'The computer'} ran out of time.`
      : game.endReason === 'scoreless'
        ? 'Six scoreless turns in a row ended the game.'
        : wentOut === 'human'
          ? 'You played out your last tiles.'
          : 'The computer played out its last tiles.';
  // On time, the score doesn't decide it, so a margin would mislead.
  const outcome = result === 'tie' || game.endReason === 'time' ? '' : ` ${result === 'human' ? 'You' : 'It'} won by ${margin}.`;
  const overtime = game.history.flatMap((m) =>
    m.kind === 'overtime'
      ? [`${m.player === 'human' ? 'Your' : "The computer's"} overtime cost ${-m.score} points (${m.minutes} min).`]
      : [],
  );

  return (
    <Dialog
      open={open}
      title={title}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Review board
          </button>
          <button type="button" className="btn btn-primary" onClick={onNewGame} autoFocus>
            New game
          </button>
        </>
      }
    >
      <div className="final-score">
        <div>
          <span className="final-label">You</span>
          <span className="final-value">{game.scores.human}</span>
        </div>
        <div>
          <span className="final-label">Computer</span>
          <span className="final-value">{game.scores.ai}</span>
        </div>
      </div>
      <p>
        {reason}
        {outcome}
        {overtime.map((line) => ` ${line}`)}
      </p>
      <ul className="final-stats">
        {(['human', 'ai'] as const).map((player) => {
          const best = bestPlay(game.history, player);
          return (
            <li key={player}>
              {player === 'human' ? 'Your' : "Computer's"} best play:{' '}
              {best ? (
                <>
                  <strong>{best.word}</strong> for {best.score}
                </>
              ) : (
                '—'
              )}
            </li>
          );
        })}
      </ul>
      <NextGameSettings value={nextSettings} onChange={onNextSettingsChange} />
    </Dialog>
  );
}

export function HelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      title="How to play"
      onClose={onClose}
      className="dialog-wide"
      actions={
        <button type="button" className="btn btn-primary" onClick={onClose} autoFocus>
          Got it
        </button>
      }
    >
      <ul className="help-list">
        <li>
          <strong>Place tiles</strong> by dragging them from your rack to the board, or tap a tile and then a square.
        </li>
        <li>
          <strong>Type words:</strong> tap an empty square (tap again to switch across/down), then type, or tap rack tiles in
          order.
        </li>
        <li>
          <strong>Keys:</strong> <kbd>Enter</kbd> plays, <kbd>Backspace</kbd> takes back a tile, <kbd>Esc</kbd> recalls
          everything, arrow keys move the cursor.
        </li>
        <li>Tap a tile you&apos;ve placed to send it back. Drag a rack tile onto another to swap them.</li>
        <li>On a touch screen, double-tap the board to zoom in for a closer look, and again to zoom back out.</li>
        <li>Blanks score zero; you choose their letter. They appear in lowercase in the move list.</li>
        <li>
          The first word must cover the ★. Using all seven tiles earns a 50-point bingo. You can swap tiles while the bag
          has at least seven.
        </li>
        <li>
          The game ends when someone uses their last tile with the bag empty (they gain the other rack&apos;s points), or
          after six scoreless turns in a row.
        </li>
        <li>
          <strong>Timed games:</strong> pick a clock when you start a new game. In Blitz, running out of time loses. In
          Tournament, each minute over costs 10 points. Clocks pause while the game is in the background.
        </li>
        <li>Words are checked against the NASPA Word List 2023 (196,601 words).</li>
      </ul>
    </Dialog>
  );
}

function bestPlay(history: MoveRecord[], player: PlayerId) {
  let best: { word: string; score: number } | null = null;
  for (const m of history) {
    if (m.kind === 'play' && m.player === player && (!best || m.score > best.score)) best = { word: m.word, score: m.score };
  }
  return best;
}
