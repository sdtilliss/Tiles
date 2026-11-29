import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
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
  /** Whether a double tap (touch) zooms the board. Off while a rack tile is waiting to be placed. */
  zoomTaps: boolean;
  onZoomToggle: () => void;
}

const PREMIUM_LABEL = { TW: 'TW', DW: 'DW', TL: 'TL', DL: 'DL' } as const;
const ROW_LABELS = Array.from({ length: BOARD_SIZE }, (_, i) => String(i + 1));
const ZOOM = 2; // Matches .board-frame-zoomed .board-canvas { width: 200% }.
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_SLOP = 30;

/** Zoomed in at a point (relative to the frame), with the frame's height locked to its unzoomed size. */
type Zoom = { x: number; y: number; height: number; width: number };

export function Board({
  board,
  pending,
  recent,
  cursor,
  badge,
  invalidCells,
  onSquareClick,
  onPendingPointerDown,
  zoomTaps,
  onZoomToggle,
}: BoardProps) {
  const pendingAt = new Map(pending.map((p) => [p.index, p]));
  const recentSet = new Set(recent);
  const frameRef = useRef<HTMLDivElement>(null);
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null);
  const skipClick = useRef(false);
  const [zoom, setZoom] = useState<Zoom | null>(null);

  // Keep the tapped point under the finger.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame || !zoom) return;
    frame.scrollLeft = zoom.x * (ZOOM - 1);
    frame.scrollTop = zoom.y * (ZOOM - 1);
  }, [zoom]);

  // The locked height only fits the width it was measured at (e.g. until the phone rotates).
  // Height-only resizes are ignored: mobile browsers fire them as the address bar slides away.
  useEffect(() => {
    if (!zoom) return;
    const onResize = () => window.innerWidth !== zoom.width && setZoom(null);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [zoom]);

  /** Double tap with a finger toggles zoom; mouse and pen are left alone. */
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const frame = frameRef.current;
    if (e.pointerType !== 'touch' || !zoomTaps || !frame) return;
    if ((e.target as Element).closest('.tile-pending')) return; // tapping those recalls them
    const prev = lastTap.current;
    const isDouble =
      prev && e.timeStamp - prev.time < DOUBLE_TAP_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < DOUBLE_TAP_SLOP;
    if (!isDouble) {
      lastTap.current = { time: e.timeStamp, x: e.clientX, y: e.clientY };
      return;
    }
    lastTap.current = null;
    // The second tap shouldn't also act on the square (the click follows this event).
    skipClick.current = true;
    setTimeout(() => (skipClick.current = false), 500);
    const rect = frame.getBoundingClientRect();
    setZoom((z) =>
      z ? null : { x: e.clientX - rect.left, y: e.clientY - rect.top, height: frame.offsetHeight, width: window.innerWidth },
    );
    onZoomToggle();
  };

  const onClickSquare = (index: number) => {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    onSquareClick(index);
  };

  return (
    <div
      ref={frameRef}
      className={cx('board-frame', zoom && 'board-frame-zoomed')}
      style={zoom ? { height: zoom.height } : undefined}
      onPointerUp={onPointerUp}
    >
      <div className="board-canvas">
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
                onClick={() => onClickSquare(index)}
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
    </div>
  );
}
