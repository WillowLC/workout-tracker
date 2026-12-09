import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/appStore';
import { monthGrid, monthsBack, workoutsByDay, type CalendarDay } from '../domain/history';
import { formatDate } from '../lib/format';
import { CalendarLegend, WeekdayHeader, WeekRows } from '../components/Calendar';
import { recapKey } from '../domain/recap';
import { IconChevronLeft, IconChevronRight, IconWorkout } from '../components/icons';
import { Button, MenuList, PageHeader, Sheet } from '../components/ui';

/** Full workout calendar: every month back to the first workout, newest on top. */
export function CalendarScreen() {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const [picked, setPicked] = useState<CalendarDay | null>(null);
  const now = Date.now();

  const byDay = useMemo(() => workoutsByDay(workouts), [workouts]);
  const months = useMemo(
    () =>
      monthsBack(workouts, now).map(({ year, month }) => {
        const weeks = monthGrid(year, month, byDay, now);
        const trained = weeks.flat().filter((d) => d && d.workouts.length);
        const count = trained.reduce((n, d) => n + d!.workouts.length, 0);
        const summary = !count
          ? 'No workouts'
          : count === trained.length
            ? `${count} workout${count === 1 ? '' : 's'}`
            : `${count} workouts on ${trained.length} days`;
        return { key: `${year}-${month}`, recap: recapKey({ kind: 'month', year, month }), title: new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), weeks, count, summary };
      }),
    // `now` only matters at day granularity; recompute when data changes.
    [workouts, byDay],
  );
  const total = workouts.length;

  const open = (day: CalendarDay) => {
    if (day.workouts.length === 1) navigate(`/history/${day.workouts[0].id}`);
    else setPicked(day);
  };

  return (
    <div>
      <PageHeader title="Calendar" left={<Button variant="ghost" aria-label="Back" onClick={() => navigate('/history')}><IconChevronLeft size={20} /></Button>} />
      <div className="sticky top-[calc(52px+env(safe-area-inset-top))] z-10 bg-bg px-4 pb-2">
        <div className="flex items-baseline justify-between gap-2 mb-2">
          <CalendarLegend />
          <p className="text-xs text-muted shrink-0">{total} total</p>
        </div>
        <WeekdayHeader />
      </div>
      <main className="px-4 pb-6 flex flex-col gap-6">
        {months.map((m) => (
          <section key={m.key} aria-label={m.title} className="flex flex-col gap-2">
            <h2 className="flex items-center justify-between gap-2 min-h-[32px]">
              <span className="text-sm font-bold">{m.title}</span>
              {m.count ? (
                <button type="button" onClick={() => navigate(`/history/recaps/${m.recap}`)} className="inline-flex items-center gap-1 text-xs text-muted min-h-[32px]" aria-label={`${m.summary}. Open the ${m.title} recap`}>
                  {m.summary}<span className="text-accent font-semibold ml-1">Recap</span><IconChevronRight size={14} className="text-accent" />
                </button>
              ) : (
                <span className="text-xs text-muted">{m.summary}</span>
              )}
            </h2>
            <WeekRows weeks={m.weeks} now={now} onSelect={open} />
          </section>
        ))}
      </main>
      <Sheet open={!!picked} title={picked ? formatDate(picked.date, { weekday: 'long', day: 'numeric', month: 'long' }) : undefined} onClose={() => setPicked(null)}>
        <MenuList
          items={(picked?.workouts ?? []).map((w) => ({
            label: w.name,
            hint: new Date(w.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
            icon: <IconWorkout size={18} />,
            onClick: () => navigate(`/history/${w.id}`),
          }))}
        />
      </Sheet>
    </div>
  );
}
