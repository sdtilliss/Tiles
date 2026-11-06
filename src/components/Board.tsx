import type { PointerEvent } from 'react';
import { BOARD_SIZE, CENTER_INDEX, COLUMN_LABELS, PREMIUMS } from '@/engine/constants';
import type { Board as BoardCells, Direction } from '@/engine/types';
import { cx } from '@/lib/cx';
import { TileFace } from './TileFace';

export interface PendingTile {
  index: number;
  tileId: string;
  letter: string;
  blank: boolean;
}

export interface Cursor {
  index: number;
  dir: Direction;
}

export interface ScoreBadge {
  index: number;
  score: number;
  state: 'checking' | 'valid' | 'invalid';
}

interface BoardProps {
  board: BoardCells;
  pending: PendingTile[];
  recent: number[];
  cursor: Cursor | null;
  badge: ScoreBadge | null;
  invalidCells: Set<number>;
  onSquareClick: (index: number) => void;
  onPendingPointerDown: (event: PointerEvent<HTMLElement>, tile: PendingTile) => void;
}

const PREMIUM_LABEL = { TW: 'TW', DW: 'DW', TL: 'TL', DL: 'DL' } as const;
const ROW_LABELS = Array.from({ length: BOARD_SIZE }, (_, i) => String(i + 1));

export function Board({ board, pending, recent, cursor, badge, invalidCells, onSquareClick, onPendingPointerDown }: BoardProps) {
  const pendingAt = new Map(pending.map((p) => [p.index, p]));
  const recentSet = new Set(recent);

  return (
    <div className="board-frame">
      <div className="coords coords-cols" aria-hidden>
        {COLUMN_LABELS.split('').map((c) => (
          <span key={c}>{c}</span>
        ))}
      </div>
      <div className="coords coords-rows" aria-hidden>
        {ROW_LABELS.map((r) => (
          <span key={r}>{r}</span>
        ))}
      </div>
      <div className="board" aria-label="Game board">
        {board.map((tile, index) => {
          const premium = PREMIUMS[index];
          const placed = pendingAt.get(index);
          const isCursor = cursor?.index === index;
          return (
            <div
              key={index}
              data-square={index}
              className={cx('square', premium && `square-${premium.toLowerCase()}`, isCursor && 'square-cursor')}
              onClick={() => onSquareClick(index)}
            >
              {tile ? (
                <TileFace letter={tile.letter} blank={tile.blank} className={cx(recentSet.has(index) && 'tile-recent')} />
              ) : placed ? (
                <TileFace
                  letter={placed.letter}
                  blank={placed.blank}
                  className={cx('tile-pending', invalidCells.has(index) && 'tile-invalid')}
                  onPointerDown={(e) => onPendingPointerDown(e, placed)}
                />
              ) : premium ? (
                <span className="premium-label">{index === CENTER_INDEX ? '★' : PREMIUM_LABEL[premium]}</span>
              ) : null}
              {isCursor && <span className="cursor-arrow">{cursor.dir === 'H' ? '▶' : '▼'}</span>}
              {badge?.index === index && <span className={cx('score-badge', `score-badge-${badge.state}`)}>{badge.score}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
