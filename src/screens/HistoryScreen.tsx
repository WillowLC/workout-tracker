import { useMemo } from 'react';
import { workoutDurationMs } from '../domain/duration';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { asHeavyAs, formatCompactWeight, pickComparison, seededRng } from '../domain/volumeComparison';
import { MusclesView } from './MusclesView';
import { useAppStore } from '../store/appStore';
import { useExerciseMap, useTrackingOf } from '../store/selectors';
import { groupByMonth, recentWeeks, workoutsByDay } from '../domain/history';
import { notedDays } from '../domain/dayNotes';
import { detectPRs } from '../domain/prs';
import { bestSetOf, statSets, workoutVolume } from '../domain/records';
import { shouldRemindBackup } from '../domain/backup';
import { sortedExercises } from '../domain/superset';
import { formatDuration, formatVolume } from '../domain/units';
import { formatDate, formatSet } from '../lib/format';
import { calendarDaysBetween } from '../domain/muscles';
import { exportJsonBackup } from '../lib/backupActions';
import { HistoryCard } from '../components/HistoryCard';
import { intensityOf } from '../domain/intensity';
import { WeekdayHeader, WeekRows } from '../components/Calendar';
import { IconCalendar, IconChevronRight, IconTrophy, IconBulb, IconInsights } from '../components/icons';
import { BackupBanner } from '../components/shell';
import { Card, EmptyState, PageHeader, Button, Tabs } from '../components/ui';

const DAY = 86_400_000;
/** Closing the backup reminder hides it this long (it returns sooner after a backup is due again). */
export const BACKUP_SNOOZE_DAYS = 30;

/** "58 min", "1h 5m". */
const minutes = (ms: number) => (ms < 3_600_000 ? `${Math.round(ms / 60000)} min` : formatDuration(ms));

export function HistoryScreen() {
  const navigate = useNavigate();
  const { workouts, settings, meta, setMeta, gyms, dayNotes } = useAppStore();
  const noted = useMemo(() => notedDays(dayNotes), [dayNotes]);
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'muscles' ? 'muscles' : 'workouts';
  const exMap = useExerciseMap();
  const trackingOf = useTrackingOf();
  const now = Date.now();

  const cards = useMemo(
    () =>
      groupByMonth(workouts).map(([month, list]) => {
        const items = list.map((w) => {
          const vol = workoutVolume(w, trackingOf, settings.countWarmupsInStats);
          const prs = detectPRs(w, workouts, trackingOf, settings.countWarmupsInStats);
          const prExercises = new Set([...prs.values()].map((h) => h.exerciseId));
          const gym = gyms.find((g) => g.id === w.gymId)?.name;
          const time = new Date(w.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
          return {
            w,
            vol,
            props: {
              name: w.name,
              weekday: formatDate(w.startedAt, { weekday: 'short' }),
              day: String(new Date(w.startedAt).getDate()),
              dateLabel: formatDate(w.startedAt, { weekday: 'long', day: 'numeric', month: 'long' }),
              meta: gym ? `${time} · ${gym}` : time,
              duration: minutes(workoutDurationMs(w)),
              volume: formatVolume(vol, settings.unit),
              prCount: prs.size,
              intensity: intensityOf(w) !== undefined ? `${intensityOf(w)}/10` : undefined,
              demo: w.demo,
              exercises: sortedExercises(w).map((we) => {
                const t = trackingOf(we.exerciseId) ?? 'weight_reps';
                const sets = statSets(we, settings.countWarmupsInStats);
                return {
                  sets: sets.length || we.sets.length,
                  name: exMap.get(we.exerciseId)?.name ?? 'Unknown',
                  best: formatSet(bestSetOf(sets, t), t, settings.unit),
                  pr: prExercises.has(we.exerciseId),
                };
              }),
            },
          };
        });
        const total = items.reduce((a, it) => a + it.vol, 0);
        const d = new Date(list[0].startedAt);
        return {
          key: month,
          title: d.toLocaleDateString('en-US', { month: 'long' }),
          year: String(d.getFullYear()),
          summary: `${list.length} workout${list.length === 1 ? '' : 's'}${total > 0 ? ` · ${formatCompactWeight(total, settings.unit)}` : ''}`,
          items,
        };
      }),
    [workouts, exMap, trackingOf, settings, gyms],
  );

  const lifetime = useMemo(() => {
    const kg = workouts.reduce((a, w) => a + workoutVolume(w, trackingOf, settings.countWarmupsInStats), 0);
    const pick = pickComparison(kg, [], seededRng('lifetime'));
    return pick ? { volume: formatCompactWeight(kg, settings.unit), text: asHeavyAs(pick) } : undefined;
  }, [workouts, trackingOf, settings]);

  const recent = recentWeeks(workoutsByDay(workouts), now);
  const recentCount = recent.flat().reduce((n, d) => n + d.workouts.length, 0);

  const remind = shouldRemindBackup({ workoutCount: workouts.length, lastBackupAt: meta.lastBackupAt, snoozedUntil: meta.backupSnoozedUntil, now });

  return (
    <div>
      <PageHeader title="History" large />
      {remind && (
        <BackupBanner
          onBackup={() => void exportJsonBackup()}
          onDismiss={() => void setMeta({ backupSnoozedUntil: now + BACKUP_SNOOZE_DAYS * DAY })}
          daysSinceBackup={meta.lastBackupAt ? calendarDaysBetween(meta.lastBackupAt, now) : undefined}
          snoozeDays={BACKUP_SNOOZE_DAYS}
        />
      )}
      <main className="px-4 flex flex-col gap-3 pb-4">
        <Tabs variant="split" label="History views" value={view} onChange={(v) => setParams(v === 'muscles' ? { view: 'muscles' } : {}, { replace: true })}
          options={[{ value: 'workouts', label: 'Workouts' }, { value: 'muscles', label: 'Muscles' }]} />
        {view === 'muscles' ? <MusclesView /> : <>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => navigate('/history/recaps')} className="h-14 px-3 rounded-[16px] bg-accent text-accent-contrast flex items-center gap-3 text-left">
            <span className="flex-none w-8 h-8 rounded-full bg-accent-contrast text-accent flex items-center justify-center"><IconBulb size={18} /></span>
            <span className="font-display text-[17px] font-bold leading-[22px]">Recaps</span>
          </button>
          <button type="button" onClick={() => navigate('/history/records')} className="h-14 px-3 rounded-[16px] bg-accent-fill border-[1.5px] border-accent flex items-center gap-3 text-left">
            <span className="flex-none w-8 h-8 rounded-full bg-accent text-accent-contrast flex items-center justify-center"><IconTrophy size={18} /></span>
            <span className="font-display text-[17px] font-bold leading-[22px]">Records</span>
          </button>
          <button type="button" onClick={() => navigate('/history/insights')} className="col-span-2 h-14 px-3 rounded-[16px] bg-surface border-[1.5px] border-border-strong flex items-center gap-3 text-left">
            <span className="flex-none w-8 h-8 rounded-full bg-accent-soft text-accent flex items-center justify-center"><IconInsights size={18} /></span>
            <span className="font-display text-[17px] font-bold leading-[22px] flex-1 min-w-0">What works for you</span>
            <IconChevronRight size={18} className="text-muted flex-none" />
          </button>
        </div>
        {lifetime && (
          <p className="text-[13px] leading-[18px] text-muted text-pretty">
            <b className="font-semibold text-text tabular">{lifetime.volume}</b> lifted all time · {lifetime.text}
          </p>
        )}
        <button
          type="button"
          onClick={() => navigate('/history/calendar')}
          aria-label="Open full calendar"
          className="w-full text-left bg-surface rounded-tile p-4 flex flex-col gap-2"
        >
          <span className="flex items-center gap-2 h-5">
            <IconCalendar size={18} className="text-muted" />
            <span className="flex-1 font-semibold text-sm">Last 3 weeks</span>
            <span className="text-xs text-muted">{recentCount} workout{recentCount === 1 ? '' : 's'}</span>
            <IconChevronRight size={18} className="text-muted" />
          </span>
          <WeekdayHeader />
          <WeekRows weeks={recent} now={now} noted={noted} />
        </button>
        {workouts.length === 0 && (
          <Card>
            <EmptyState title="No workouts yet" message="Finished workouts show up here." action={<Button variant="primary" onClick={() => navigate('/')}>Start a workout</Button>} />
          </Card>
        )}
        {cards.map((m) => (
          <section key={m.key} aria-label={m.key} className="mt-3 flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-3 min-h-[44px] border-b border-border">
              <h2 className="font-display text-[28px] font-semibold tracking-[-.02em] leading-[40px]">{m.title} <span className="text-muted">{m.year}</span></h2>
              <span className="text-xs text-muted tabular">{m.summary}</span>
            </div>
            {m.items.map(({ w, props }) => <HistoryCard key={w.id} {...props} onClick={() => navigate(`/history/${w.id}`)} />)}
          </section>
        ))}
        </>}
      </main>
    </div>
  );
}
