import { useEffect, useRef } from 'react';
import { BLANK, LETTERS, TILE_SET } from '@/engine/constants';
import type { GameState, MoveRecord, PlayerId } from '@/engine/types';
import { cx } from '@/lib/cx';
import { formatClock } from './clock';
import { difficultyDescription, difficultyLabel } from './difficulty';
import { StrengthSlider } from './StrengthSlider';

/** Under a minute left: the clock turns red. */
const LOW_TIME_MS = 60_000;

export function Scoreboard({
  game,
  thinking,
  difficulty,
  clock,
}: {
  game: GameState;
  thinking: boolean;
  difficulty: number;
  /** Each player's time left, including the running clock's current turn; null when untimed. */
  clock: Record<PlayerId, number> | null;
}) {
  const players: { id: PlayerId; name: string; detail: string }[] = [
    { id: 'human', name: 'You', detail: game.turn === 'human' && !game.over ? 'Your turn' : '' },
    {
      id: 'ai',
      name: 'Computer',
      detail: thinking ? 'Thinking…' : `${difficultyLabel(difficulty)} · ${difficulty}`,
    },
  ];
  return (
    <section className="panel scoreboard" aria-label="Scores">
      {players.map(({ id, name, detail }) => (
        <div key={id} className={cx('player', !game.over && game.turn === id && 'player-active')}>
          <div>
            <div className="player-name">{name}</div>
            <div className={cx('player-detail', id === 'ai' && thinking && 'thinking')}>{detail || ' '}</div>
          </div>
          <div className="player-numbers">
            <div className="player-score">{game.scores[id]}</div>
            {clock && (
              <div
                className={cx(
                  'player-clock',
                  !game.over && game.turn === id && 'clock-running',
                  clock[id] < LOW_TIME_MS && 'clock-low',
                )}
                aria-label={`${name}: ${formatClock(clock[id])} left`}
              >
                {formatClock(clock[id])}
              </div>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

export function DifficultyControl({
  value,
  locked,
  onChange,
  onNewGame,
}: {
  value: number;
  /** True once the game is underway: the strength stays fixed until a new game. */
  locked: boolean;
  onChange: (value: number) => void;
  onNewGame: () => void;
}) {
  return (
    <section className="panel" aria-label="Computer strength">
      <StrengthSlider value={value} onChange={onChange} disabled={locked} label="Computer strength" />
      <p className="hint">
        {difficultyDescription(value)}{' '}
        {locked ? (
          <>
            Locked until a{' '}
            <button type="button" className="link-button" onClick={onNewGame}>
              new game
            </button>
            .
          </>
        ) : (
          'Locks after the first move.'
        )}
      </p>
    </section>
  );
}

export function TileTracker({ unseen, bagCount }: { unseen: string[]; bagCount: number }) {
  const counts = new Map<string, number>();
  for (const letter of unseen) counts.set(letter, (counts.get(letter) ?? 0) + 1);
  const opponentCount = unseen.length - bagCount;

  return (
    <section className="panel">
      <div className="panel-row">
        <h2 className="panel-title">Unseen tiles</h2>
        <span className="panel-value">{unseen.length}</span>
      </div>
      <p className="hint">
        {bagCount} in the bag · {opponentCount} on the computer&apos;s rack
      </p>
      <div className="tracker">
        {[...LETTERS, BLANK].map((letter) => {
          const n = counts.get(letter) ?? 0;
          return (
            <span
              key={letter}
              className={cx('tracker-cell', n === 0 && 'tracker-empty')}
              title={`${n} of ${TILE_SET[letter].count} unseen`}
            >
              <span className="tracker-letter">{letter}</span>
              <span className="tracker-count">{n}</span>
            </span>
          );
        })}
      </div>
    </section>
  );
}

export function MoveLog({ history }: { history: MoveRecord[] }) {
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [history.length]);

  const totals: Record<PlayerId, number> = { human: 0, ai: 0 };
  return (
    <section className="panel move-log">
      <h2 className="panel-title">Moves</h2>
      {history.length === 0 ? (
        <p className="hint">No moves yet.</p>
      ) : (
        <ol ref={listRef}>
          {history.map((move, i) => {
            totals[move.player] += move.score;
            return (
              <li key={i} className={cx('move', `move-${move.player}`)} title={move.kind === 'play' ? move.words.join(', ') : undefined}>
                <span className="move-player">{move.player === 'human' ? 'You' : 'CPU'}</span>
                <span className="move-desc">{describeMove(move)}</span>
                <span className="move-score">{move.kind === 'exchange' || move.kind === 'pass' || move.kind === 'timeout' ? '—' : signed(move.score)}</span>
                <span className="move-total">{totals[move.player]}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function describeMove(move: MoveRecord) {
  switch (move.kind) {
    case 'play':
      return (
        <>
          <span className="move-word">{move.word}</span> <span className="muted">{move.position}</span>
          {move.bingo && <span className="bingo">Bingo</span>}
        </>
      );
    case 'exchange':
      return `Swapped ${move.count} tile${move.count === 1 ? '' : 's'}`;
    case 'pass':
      return 'Passed';
    case 'adjustment':
      return move.score > 0 ? `Out bonus (${move.tiles})` : `Tiles left (${move.tiles})`;
    case 'timeout':
      return 'Ran out of time';
    case 'overtime':
      return `Overtime (${move.minutes} min)`;
  }
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
}
