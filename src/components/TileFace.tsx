import type { HTMLAttributes } from 'react';
import { BLANK, tileValue } from '@/engine/constants';
import { cx } from '@/lib/cx';

interface TileFaceProps extends HTMLAttributes<HTMLSpanElement> {
  /** 'A'–'Z', or '?' for an unassigned blank. */
  letter: string;
  /** A blank that has been assigned a letter (scores zero). */
  blank?: boolean;
}

export function TileFace({ letter, blank = false, className, ...rest }: TileFaceProps) {
  const unassigned = letter === BLANK;
  return (
    <span className={cx('tile', (blank || unassigned) && 'tile-blank', className)} {...rest}>
      <span className="tile-letter">{unassigned ? '' : letter}</span>
      {!blank && !unassigned && <span className="tile-value">{tileValue(letter)}</span>}
    </span>
  );
}
