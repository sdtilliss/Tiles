import { useId, type CSSProperties, type ReactNode } from 'react';
import { difficultyLabel } from './difficulty';

/** The 0–100 computer-strength slider, used in the sidebar and when starting a new game. */
export function StrengthSlider({
  value,
  onChange,
  disabled = false,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  label: ReactNode;
}) {
  const id = useId();
  return (
    <div className="strength">
      <div className="panel-row">
        <span className="panel-title" id={id}>
          {label}
        </span>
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
        disabled={disabled}
        aria-labelledby={id}
        style={{ '--fill': `${value}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="slider-scale" aria-hidden>
        <span>Weaker</span>
        <span>Stronger</span>
      </div>
    </div>
  );
}
