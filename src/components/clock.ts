import type { TimeControl } from '@/engine/types';

export const TIME_CONTROLS: { value: TimeControl; label: string; detail: string; description: string }[] = [
  { value: 'untimed', label: 'Untimed', detail: 'No clock', description: 'Take as long as you like.' },
  { value: 'blitz', label: 'Blitz', detail: '5 min', description: '5 minutes each. Run out of time and you lose.' },
  {
    value: 'tournament',
    label: 'Tournament',
    detail: '25 min',
    description: '25 minutes each, then 10 points off per minute over.',
  },
];

/** m:ss, counting down. Overtime counts up with a minus sign. */
export function formatClock(ms: number): string {
  const overtime = ms < 0;
  const seconds = overtime ? Math.floor(-ms / 1000) : Math.ceil(ms / 1000);
  const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return overtime && seconds > 0 ? `−${text}` : text;
}
