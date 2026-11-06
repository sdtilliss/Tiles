import { useEffect, useRef, type CSSProperties } from 'react';
import { BLANK, LETTERS, TILE_SET } from '@/engine/constants';
import type { GameState, MoveRecord, PlayerId } from '@/engine/types';
import { cx } from '@/lib/cx';
import { difficultyDescription, difficultyLabel } from './difficulty';

export function Scoreboard({ game, thinking, difficulty }: { game: GameState; thinking: boolean; difficulty: number }) {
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
          <div className="player-score">{game.scores[id]}</div>
        </div>
      ))}
    </section>
  );
}

export function DifficultyControl({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <section className="panel">
      <div className="panel-row">
        <h2 className="panel-title" id="difficulty-label">
          Computer strength
        </h2>
        <span className="difficulty-value">
          {difficultyLabel(value)} · {value}
        </span>
      </div>
      <input
        type="range"
        className="slider"
        min={0}
        max={100}
        step={1}
        value={value}
        aria-labelledby="difficulty-label"
        style={{ '--fill': `${value}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="slider-scale" aria-hidden>
        <span>Beginner</span>
        <span>Max</span>
      </div>
      <p className="hint">{difficultyDescription(value)} Takes effect on the computer&apos;s next move.</p>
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
        <span className="muted">{unseen.length}</span>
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
                <span className="move-score">{move.kind === 'play' || move.kind === 'adjustment' ? signed(move.score) : '—'}</span>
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
  }
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
}
