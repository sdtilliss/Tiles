import { useId } from 'react';
import type { TimeControl } from '@/engine/types';
import { cx } from '@/lib/cx';
import { TIME_CONTROLS } from './clock';

/** Untimed / Blitz / Tournament, as a row of radio buttons (arrow keys move between them). */
export function TimeControlPicker({ value, onChange }: { value: TimeControl; onChange: (value: TimeControl) => void }) {
  const id = useId();
  const selected = TIME_CONTROLS.find((t) => t.value === value) ?? TIME_CONTROLS[0];
  return (
    <div className="time-control">
      <span className="panel-title" id={id}>
        Clock
      </span>
      <div className="segmented" role="radiogroup" aria-labelledby={id}>
        {TIME_CONTROLS.map((t) => (
          <label key={t.value} className={cx('segment', t.value === value && 'segment-on')}>
            <input
              type="radio"
              className="sr-only"
              name={id}
              value={t.value}
              checked={t.value === value}
              onChange={() => onChange(t.value)}
            />
            <span className="segment-label">{t.label}</span>
            <span className="segment-detail">{t.detail}</span>
          </label>
        ))}
      </div>
      <p className="hint">{selected.description}</p>
    </div>
  );
}
