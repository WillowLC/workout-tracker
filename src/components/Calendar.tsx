import type { CalendarDay } from '../domain/history';

export const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function sameDay(a: number, b: number) {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

/**
 * One calendar day. Trained: filled accent circle (a small badge counts extra
 * workouts). Rest: just the number. Today: outlined. Future: faint.
 */
export function DayCell({ day, now, onSelect, showNumber = true }: { day: CalendarDay | null; now: number; onSelect?: (day: CalendarDay) => void; showNumber?: boolean }) {
  if (!day) return <div className="aspect-square" aria-hidden />;
  const count = day.workouts.length;
  const trained = count > 0;
  const today = sameDay(day.date, now);
  const label = `${new Date(day.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}: ${
    trained ? `${count} workout${count > 1 ? 's' : ''}` : day.future ? 'upcoming' : today ? 'today, no workout yet' : 'rest'
  }`;
  const circle = `relative w-full max-w-[40px] aspect-square rounded-full flex items-center justify-center text-[13px] tabular ${
    trained ? 'bg-accent text-accent-contrast font-bold' : day.future ? 'text-ghost opacity-60' : 'text-muted'
  } ${today ? (trained ? 'ring-2 ring-offset-2 ring-offset-surface ring-accent' : 'ring-2 ring-accent text-text font-bold') : ''}`;
  const content = (
    <span className={circle}>
      {showNumber && new Date(day.date).getDate()}
      {count > 1 && (
        <span aria-hidden className="absolute -top-1 -right-1 min-w-[16px] h-4 px-0.5 rounded-full bg-text text-bg text-[10px] font-bold leading-4 text-center">{count}</span>
      )}
    </span>
  );
  const cls = 'aspect-square flex items-center justify-center';
  if (onSelect && trained) {
    return <button type="button" aria-label={label} title={label} onClick={() => onSelect(day)} className={cls}>{content}</button>;
  }
  return <div role="img" aria-label={label} title={label} className={cls}>{content}</div>;
}

/** Key for the calendar: what a filled circle and a ring mean. */
export function CalendarLegend({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center gap-4 text-xs text-muted ${className}`}>
      <span className="inline-flex items-center gap-1.5"><span aria-hidden className="w-3 h-3 rounded-full bg-accent" />Workout</span>
      <span className="inline-flex items-center gap-1.5"><span aria-hidden className="w-3 h-3 rounded-full ring-2 ring-inset ring-accent" />Today</span>
      <span className="inline-flex items-center gap-1.5"><span aria-hidden className="min-w-[14px] h-3.5 rounded-full bg-text text-bg text-[9px] font-bold leading-[14px] text-center">2</span>Workouts that day</span>
    </div>
  );
}

export function WeekdayHeader({ className = '' }: { className?: string }) {
  return (
    <div className={`grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-muted ${className}`} aria-hidden>
      {WEEKDAY_LETTERS.map((d, i) => <span key={i}>{d}</span>)}
    </div>
  );
}

/** Weeks as Mon..Sun rows of squares. */
export function WeekRows({ weeks, now, onSelect }: { weeks: (CalendarDay | null)[][]; now: number; onSelect?: (day: CalendarDay) => void }) {
  return (
    <div className="flex flex-col gap-0.5">
      {weeks.map((row, i) => (
        <div key={i} className="grid grid-cols-7 gap-1">
          {row.map((d, j) => <DayCell key={d?.date ?? `pad${j}`} day={d} now={now} onSelect={onSelect} />)}
        </div>
      ))}
    </div>
  );
}
