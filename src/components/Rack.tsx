import type { PointerEvent } from 'react';
import { BLANK, RACK_SIZE } from '@/engine/constants';
import type { Tile } from '@/engine/types';
import { cx } from '@/lib/cx';
import { TileFace } from './TileFace';

interface RackProps {
  tiles: Tile[];
  selectedId: string | null;
  exchangeSelection: Set<string> | null;
  onTileClick: (tile: Tile) => void;
  onTilePointerDown: (event: PointerEvent<HTMLElement>, tile: Tile) => void;
}

export function Rack({ tiles, selectedId, exchangeSelection, onTileClick, onTilePointerDown }: RackProps) {
  return (
    <div className={cx('rack', exchangeSelection && 'rack-exchanging')} data-rack aria-label="Your tiles">
      {Array.from({ length: RACK_SIZE }, (_, slot) => {
        const tile = tiles[slot];
        return (
          <div key={tile?.id ?? `empty-${slot}`} className="rack-slot" data-slot={slot}>
            {tile && (
              <button
                type="button"
                className={cx(
                  'rack-tile',
                  selectedId === tile.id && 'rack-tile-selected',
                  exchangeSelection?.has(tile.id) && 'rack-tile-marked',
                )}
                aria-label={tile.letter === BLANK ? 'Blank tile' : `Tile ${tile.letter}`}
                aria-pressed={exchangeSelection ? exchangeSelection.has(tile.id) : selectedId === tile.id}
                onClick={() => onTileClick(tile)}
                onPointerDown={(e) => onTilePointerDown(e, tile)}
              >
                <TileFace letter={tile.letter} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
