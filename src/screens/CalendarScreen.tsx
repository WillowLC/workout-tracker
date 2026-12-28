import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDayNow } from '../lib/useNow';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { monthGrid, monthsBack, workoutsByDay, type CalendarDay } from '../domain/history';
import { formatDayRange, isoDay, noteLabel, notedDays, notesInMonth, notesOn } from '../domain/dayNotes';
import type { DayNote } from '../domain/types';
import { formatDate } from '../lib/format';
import { hasSavedScroll } from '../lib/pageScroll';
import { WeekdayHeader, WeekRows } from '../components/Calendar';
import { DayNoteSheet, type DayNoteDraft } from '../components/DayNoteSheet';
import { useDayRangeDrag } from '../components/useDayRangeDrag';
import { IconChevronLeft, IconNote, IconWorkout } from '../components/icons';
import { Button, IconButton, MenuList, PageHeader, Sheet } from '../components/ui';

/**
 * Full workout calendar: every month from the first workout to now, in reading
 * order (oldest on top, current month at the bottom). Opens scrolled to the
 * bottom so the current month is in view; scroll up for older months.
 *
 * Drag across days (hold first on a touch screen) to add a note to them, e.g.
 * why they were missed. Noted days are tinted blue, and the notes are listed
 * under each month; tap either to read or edit.
 */
export function CalendarScreen() {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const notes = useAppStore((s) => s.dayNotes);
  const saveDayNote = useAppStore((s) => s.saveDayNote);
  const deleteDayNote = useAppStore((s) => s.deleteDayNote);
  const showToast = useUiStore((s) => s.showToast);
  const [picked, setPicked] = useState<CalendarDay | null>(null);
  const [draft, setDraft] = useState<DayNoteDraft | null>(null);
  const [draftRange, setDraftRange] = useState<[string, string] | null>(null);
  // Whole days only: changes after midnight, not every render.
  const now = useDayNow();
  const thisYear = new Date(now).getFullYear();

  const editNote = (d: DayNoteDraft) => {
    setPicked(null);
    setDraft(d);
    setDraftRange([d.from, d.to]);
  };
  const drag = useDayRangeDrag((from, to) => editNote({ from, to, text: '' }));

  const byDay = useMemo(() => workoutsByDay(workouts), [workouts]);
  const noted = useMemo(() => notedDays(notes), [notes]);
  const months = useMemo(
    () =>
      monthsBack(workouts, now).reverse().map(({ year, month }) => {
        const weeks = monthGrid(year, month, byDay, now);
        const days = weeks.flat().filter((d) => d && d.workouts.length).length;
        return { key: `${year}-${month}`, year, month, title: new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), weeks, days };
      }),
    [workouts, byDay, now],
  );
  const total = workouts.length;

  // Land on the current month (the bottom) the first time the screen opens,
  // and again once workouts finish loading on a direct visit. Coming back, it
  // stays where it was left (lib/pageScroll).
  const { pathname } = useLocation();
  const opensAtBottom = useRef(!hasSavedScroll(pathname));
  useLayoutEffect(() => {
    if (opensAtBottom.current) window.scrollTo(0, document.documentElement.scrollHeight);
  }, [months.length]);

  const open = (day: CalendarDay) => {
    if (drag.justDragged()) return;
    const dayNotes = notesOn(notes, isoDay(day.date));
    if (day.workouts.length === 1 && !dayNotes.length) navigate(`/history/${day.workouts[0].id}`);
    else if (!day.workouts.length && dayNotes.length === 1) editNote(dayNotes[0]);
    else setPicked(day);
  };

  const closeNote = () => {
    setDraft(null);
    setDraftRange(null);
  };
  const save = (n: DayNote) => {
    void saveDayNote(n);
    closeNote();
  };
  const remove = async (id: string) => {
    closeNote();
    const gone = await deleteDayNote(id);
    if (gone) showToast('Note deleted', () => void saveDayNote(gone));
  };

  const pickedNotes = picked ? notesOn(notes, isoDay(picked.date)) : [];

  return (
    <div>
      <PageHeader
        title="Calendar"
        left={<Button variant="ghost" aria-label="Back" onClick={() => navigate('/history')}><IconChevronLeft size={20} /></Button>}
        right={<IconButton label="Add a note" onClick={() => { const d = isoDay(now); editNote({ from: d, to: d, text: '' }); }}><IconNote size={22} /></IconButton>}
      />
      <div className="sticky top-[calc(52px+env(safe-area-inset-top))] z-10 bg-bg px-4 pb-2">
        <p className="text-xs text-muted mb-2">
          {total} workout{total === 1 ? '' : 's'} logged<span aria-hidden> · </span>
          <span>Hold and drag across days to add a note</span>
        </p>
        <WeekdayHeader />
      </div>
      <main className="px-4 pb-6 flex flex-col gap-6 select-none [-webkit-touch-callout:none]" {...drag.bind}>
        {months.map((m) => {
          const monthNotes = notesInMonth(notes, m.year, m.month);
          return (
            <section key={m.key} aria-label={m.title} className="flex flex-col gap-2">
              <h2 className="flex items-baseline justify-between">
                <span className="text-sm font-bold">{m.title}</span>
                <span className="text-xs text-muted">{m.days ? `${m.days} training day${m.days === 1 ? '' : 's'}` : 'No workouts'}</span>
              </h2>
              <WeekRows weeks={m.weeks} now={now} onSelect={open} noted={noted} selected={drag.range ?? draftRange} />
              {monthNotes.length > 0 && (
                <ul className="flex flex-col gap-1" aria-label={`Notes in ${m.title}`}>
                  {monthNotes.map((n) => (
                    <li key={n.id}>
                      <button type="button" onClick={() => editNote(n)} className="w-full text-left flex items-start gap-2 rounded px-2 py-1.5 bg-note-soft text-sm min-h-[36px]">
                        <IconNote size={16} className="text-note mt-0.5" />
                        <span className="text-note font-semibold shrink-0 tabular">{formatDayRange(n.from, n.to, thisYear)}</span>
                        <span className="text-secondary line-clamp-2 break-words min-w-0">{noteLabel(n)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </main>
      <Sheet open={!!picked} title={picked ? formatDate(picked.date, { weekday: 'long', day: 'numeric', month: 'long' }) : undefined} onClose={() => setPicked(null)}>
        <MenuList
          items={[
            ...(picked?.workouts ?? []).map((w) => ({
              label: w.name,
              hint: new Date(w.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
              icon: <IconWorkout size={18} />,
              onClick: () => navigate(`/history/${w.id}`),
            })),
            ...pickedNotes.map((n) => ({
              label: noteLabel(n),
              hint: formatDayRange(n.from, n.to, thisYear),
              icon: <IconNote size={18} />,
              onClick: () => editNote(n),
            })),
            ...(picked
              ? [{ label: 'Add a note', icon: <IconNote size={18} />, onClick: () => { const d = isoDay(picked.date); editNote({ from: d, to: d, text: '' }); } }]
              : []),
          ]}
        />
      </Sheet>
      <DayNoteSheet
        draft={draft}
        notes={notes}
        onSave={save}
        onDelete={(id) => void remove(id)}
        onClose={closeNote}
        onRangeChange={(from, to) => setDraftRange([from, to])}
      />
    </div>
  );
}
