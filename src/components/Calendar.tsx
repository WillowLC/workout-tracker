import type { CalendarDay } from '../domain/history';
import type { DayNote } from '../domain/types';
import { isoDay, noteLabel, noteSegments } from '../domain/dayNotes';

export const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function sameDay(a: number, b: number) {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

/**
 * One calendar square: orange = trained, grey = rest, dashed = future, blank =
 * outside the month. A blue tint and underline mark a day with a note; a blue
 * ring marks a day in the range being selected.
 */
export function DayCell({
  day,
  now,
  onSelect,
  showNumber = true,
  noted = false,
  selected = false,
}: {
  day: CalendarDay | null;
  now: number;
  onSelect?: (day: CalendarDay) => void;
  showNumber?: boolean;
  noted?: boolean;
  selected?: boolean;
}) {
  if (!day) return <div className="aspect-square" aria-hidden />;
  const trained = day.workouts.length > 0;
  const today = sameDay(day.date, now);
  const label = `${new Date(day.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}: ${
    trained ? `${day.workouts.length} workout${day.workouts.length > 1 ? 's' : ''}` : day.future ? 'upcoming' : 'rest'
  }${noted ? ', has a note' : ''}${selected ? ', selected' : ''}`;
  const tint = trained
    ? 'bg-accent text-accent-contrast'
    : selected || noted
      ? 'bg-note-soft text-note border border-transparent'
      : day.future
        ? 'border border-dashed border-border text-ghost'
        : 'bg-surface-2 border border-border text-muted';
  const ring = selected ? 'ring-2 ring-note' : today ? 'ring-2 ring-offset-1 ring-offset-surface ring-accent-line' : '';
  const cls = `relative aspect-square rounded-sm flex items-center justify-center text-[11px] font-semibold tabular ${tint} ${ring}`;
  const content = (
    <>
      {showNumber && new Date(day.date).getDate()}
      {day.workouts.length > 1 && <span aria-hidden className="absolute top-[3px] right-[3px] w-1 h-1 rounded-full bg-accent-contrast" />}
      {noted && <span aria-hidden className={`absolute bottom-[3px] left-1/2 -translate-x-1/2 w-3 h-[2px] rounded-full ${trained ? 'bg-accent-contrast' : 'bg-note'}`} />}
    </>
  );
  const dataDay = isoDay(day.date);
  if (onSelect && (trained || noted)) {
    return <button type="button" data-day={dataDay} aria-label={label} title={label} onClick={() => onSelect(day)} className={cls}>{content}</button>;
  }
  return <div data-day={dataDay} role="img" aria-label={label} title={label} className={cls}>{content}</div>;
}

export function WeekdayHeader({ className = '' }: { className?: string }) {
  return (
    <div className={`grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold text-muted ${className}`} aria-hidden>
      {WEEKDAY_LETTERS.map((d, i) => <span key={i}>{d}</span>)}
    </div>
  );
}

/**
 * Weeks as Mon..Sun rows of squares. `selected` is an inclusive [from, to] of
 * YYYY-MM-DD days. With `notes`, each note is also written out (as much as
 * fits) in a bar under the days it covers; tapping the bar calls `onNote`.
 */
export function WeekRows({
  weeks,
  now,
  onSelect,
  noted,
  selected,
  notes,
  onNote,
}: {
  weeks: (CalendarDay | null)[][];
  now: number;
  onSelect?: (day: CalendarDay) => void;
  noted?: Set<string>;
  selected?: [string, string] | null;
  notes?: DayNote[];
  onNote?: (n: DayNote) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {weeks.map((row, i) => {
        const days = row.map((d) => (d ? isoDay(d.date) : null));
        const segments = notes ? noteSegments(notes, days) : [];
        return (
          <div key={i} className="grid grid-cols-7 gap-x-1.5 gap-y-1">
            {row.map((d, j) => {
              const iso = days[j] ?? '';
              return (
                <DayCell
                  key={d?.date ?? `pad${j}`}
                  day={d}
                  now={now}
                  onSelect={onSelect}
                  noted={!!d && !!noted?.has(iso)}
                  selected={!!d && !!selected && selected[0] <= iso && iso <= selected[1]}
                />
              );
            })}
            {segments.map(({ note, start, end }) => {
              const text = noteLabel(note);
              const cls = 'min-w-0 h-4 rounded-sm bg-note-soft text-note text-[10px] font-semibold leading-4 px-1 text-left truncate';
              const style = { gridColumn: `${start + 1} / ${end + 2}` };
              return onNote ? (
                <button key={note.id} type="button" title={text} aria-label={`Note: ${text}`} onClick={() => onNote(note)} className={cls} style={style}>{text}</button>
              ) : (
                <span key={note.id} title={text} className={cls} style={style}>{text}</span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
