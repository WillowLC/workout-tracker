// History → Muscles: muscle map for a period (volume or recency) and the
// weekly sets list with week navigation and a 12-week trend per muscle.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Muscle } from '../domain/types';
import { useAppStore } from '../store/appStore';
import { useExerciseMap } from '../store/selectors';
import {
  calendarDaysBetween, exercisesForMuscle, lastTrained, monthPeriod, muscleSets, muscleTrend, MUSCLE_LABELS,
  periodWeeks, recencyLevels, targetFor, trainingRun, volumeLevels, weekPeriod, weeklyRows, type Period, type TrainingRun,
} from '../domain/muscles';
import { formatDate } from '../lib/format';
import { MuscleMap, HeatLegend, RECENCY_LEGEND, VOLUME_LEGEND } from '../components/MuscleMap';
import { MuscleTrend, WeeklySetsList } from '../components/WeeklySets';
import { Button, Card, Chip, MenuList, Sheet, Tabs } from '../components/ui';
import { IconChevronLeft, IconChevronRight } from '../components/icons';
import { MonthBars, MuscleTrendRow } from '../components/Trend';
import { muscleTrendViews, trendMonthLabels } from '../lib/trendDisplay';

type PeriodKey = 'this-week' | 'since-break' | 'last-4' | 'this-month' | `month:${number}-${number}`;

function periodFor(key: PeriodKey, now: number, run: TrainingRun | undefined): Period {
  if (key === 'this-week') return weekPeriod(now);
  // No workouts yet: an empty week.
  if (key === 'since-break') return run?.period ?? weekPeriod(now);
  if (key === 'last-4') return { start: weekPeriod(now, -3).start, end: weekPeriod(now).end };
  const d = new Date(now);
  if (key === 'this-month') return monthPeriod(d.getFullYear(), d.getMonth());
  const [y, m] = key.slice(6).split('-').map(Number);
  return monthPeriod(y, m);
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function MusclesView() {
  const navigate = useNavigate();
  const { workouts, settings } = useAppStore();
  const exMap = useExerciseMap();
  const now = Date.now();
  const cw = settings.countWarmupsInStats;
  const [mode, setMode] = useState<'volume' | 'recency'>('volume');
  const [periodKey, setPeriodKey] = useState<PeriodKey>('this-week');
  const [pickMonth, setPickMonth] = useState(false);
  const [selected, setSelected] = useState<Muscle | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [trendFor, setTrendFor] = useState<Muscle | null>(null);
  const [trendRange, setTrendRange] = useState<'weeks' | 'months'>('weeks');
  const [showAllTrends, setShowAllTrends] = useState(false);

  const run = useMemo(() => trainingRun(workouts, now), [workouts]);
  const period = periodFor(periodKey, now, run);
  // Weeks elapsed so far for the current week/month, so averages aren't diluted by the future.
  const effective: Period = { start: period.start, end: Math.min(period.end, Math.max(period.start + 1, now)) };
  const sets = useMemo(() => muscleSets(workouts, exMap, cw, period), [workouts, exMap, cw, period.start, period.end]);
  const asOf = Math.min(now, period.end - 1);
  const last = useMemo(() => lastTrained(workouts, exMap, asOf + 1), [workouts, exMap, asOf]);
  const levels = mode === 'volume' ? volumeLevels(sets, Math.ceil(periodWeeks(effective)), settings) : recencyLevels(last, asOf);

  const week = weekPeriod(now, weekOffset);
  const weekRows = useMemo(() => weeklyRows(muscleSets(workouts, exMap, cw, week), settings), [workouts, exMap, cw, week.start, settings]);

  const months = useMemo(() => {
    const seen = new Map<string, { y: number; m: number }>();
    for (const w of workouts) {
      const d = new Date(w.startedAt);
      seen.set(`${d.getFullYear()}-${d.getMonth()}`, { y: d.getFullYear(), m: d.getMonth() });
    }
    return [...seen.values()].sort((a, b) => b.y * 12 + b.m - (a.y * 12 + a.m));
  }, [workouts]);

  const periodLabel = periodKey.startsWith('month:') ? formatDate(period.start, { month: 'long', year: 'numeric' }) : undefined;
  const sel = selected;
  const selExercises = sel ? exercisesForMuscle(workouts, exMap, sel, cw, period) : [];
  const selDays = sel && last[sel] !== undefined ? calendarDaysBetween(last[sel]!, now) : undefined;
  const trend = trendFor ? muscleTrend(workouts, exMap, trendFor, cw, now) : [];
  const yearTrends = useMemo(() => muscleTrendViews(workouts, exMap, settings, now), [workouts, exMap, settings]);
  const shownTrends = showAllTrends ? yearTrends : yearTrends.slice(0, 8);
  const monthLabels = trendMonthLabels(now);
  const openTrend = (m: Muscle, range: 'weeks' | 'months') => { setTrendRange(range); setTrendFor(m); };

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-3 flex flex-col gap-3">
        <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-1" role="group" aria-label="Period">
          <Chip selected={periodKey === 'this-week'} onClick={() => setPeriodKey('this-week')}>This week</Chip>
          <Chip selected={periodKey === 'since-break'} onClick={() => setPeriodKey('since-break')}>Since last break</Chip>
          <Chip selected={periodKey === 'last-4'} onClick={() => setPeriodKey('last-4')}>Last 4 weeks</Chip>
          <Chip selected={periodKey === 'this-month'} onClick={() => setPeriodKey('this-month')}>This month</Chip>
          <Chip selected={!!periodLabel} onClick={() => setPickMonth(true)}>{periodLabel ?? 'Pick a month…'}</Chip>
        </div>
        {periodKey === 'since-break' && (
          <p className="text-xs text-muted -mt-1" aria-live="polite">
            {run ? <>
              {run.workouts} workout{run.workouts === 1 ? '' : 's'}{' '}
              {run.days === 1
                ? `on ${formatDate(run.period.start, { weekday: 'short', day: 'numeric', month: 'short' })}`
                : `over ${run.days} days in a row, ${formatDate(run.period.start, { weekday: 'short', day: 'numeric', month: 'short' })} – ${formatDate(run.period.end - 1, { weekday: 'short', day: 'numeric', month: 'short' })}`}.
              {run.ongoing ? ' No rest day since.' : ' You have rested since.'}
            </> : 'No workouts yet.'}
          </p>
        )}
        <Tabs value={mode} onChange={setMode} options={[{ value: 'volume', label: 'Volume' }, { value: 'recency', label: 'Recency' }]} />
        <MuscleMap levels={levels} selected={sel ?? undefined} onSelect={setSelected}
          describe={(m) => (mode === 'volume' ? `${fmt(sets[m].total)} sets` : last[m] ? `${calendarDaysBetween(last[m]!, now)} days ago` : 'never')} />
        <HeatLegend labels={mode === 'volume' ? VOLUME_LEGEND : RECENCY_LEGEND} />
        <p className="text-xs text-muted text-center">
          {mode === 'volume' ? (periodWeeks(effective) > 1.5 ? 'Average sets per week vs your weekly target.' : 'Sets this period vs your weekly target.') : 'Days since each muscle was last trained.'} Tap a muscle for details.
        </p>
      </Card>

      <Card className="p-3 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" aria-label="Previous week" onClick={() => setWeekOffset((o) => o - 1)}><IconChevronLeft size={18} /></Button>
          <h3 className="flex-1 text-center text-sm font-semibold">
            {weekOffset === 0 ? 'This week' : weekOffset === -1 ? 'Last week' : `Week of ${formatDate(week.start, { day: 'numeric', month: 'short' })}`}
          </h3>
          <Button size="sm" variant="ghost" aria-label="Next week" disabled={weekOffset >= 0} onClick={() => setWeekOffset((o) => Math.min(0, o + 1))}><IconChevronRight size={18} /></Button>
        </div>
        <WeeklySetsList rows={weekRows} onSelect={(m) => openTrend(m, 'weeks')} />
      </Card>

      {yearTrends.length > 0 && (
        <Card className="p-3 flex flex-col gap-1">
          <h3 className="text-sm font-semibold">Weekly sets, last 12 months</h3>
          <p className="text-xs text-muted mb-1">Average sets per week in each month. Shaded band: your weekly target.</p>
          {shownTrends.map((t) => <MuscleTrendRow key={t.muscle} t={t} months={monthLabels} onClick={() => openTrend(t.muscle as Muscle, 'months')} />)}
          {yearTrends.length > 8 && (
            <button type="button" onClick={() => setShowAllTrends((v) => !v)} className="text-xs text-accent font-semibold min-h-[36px] text-left">
              {showAllTrends ? 'Show fewer' : `Show all ${yearTrends.length}`}
            </button>
          )}
        </Card>
      )}

      <Sheet open={pickMonth} title="Pick a month" onClose={() => setPickMonth(false)}>
        <MenuList items={months.map(({ y, m }) => ({
          label: formatDate(new Date(y, m, 1).getTime(), { month: 'long', year: 'numeric' }),
          active: periodKey === `month:${y}-${m}`,
          onClick: () => { setPeriodKey(`month:${y}-${m}`); setPickMonth(false); },
        }))} />
      </Sheet>

      <Sheet open={!!sel} title={sel ? MUSCLE_LABELS[sel] : ''} onClose={() => setSelected(null)}>
        {sel && (
          <div className="flex flex-col gap-3">
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-surface-2 rounded p-2"><dt className="text-xs text-muted">Sets</dt><dd className="font-bold tabular">{fmt(sets[sel].total)}</dd></div>
              <div className="bg-surface-2 rounded p-2"><dt className="text-xs text-muted">Primary / secondary</dt><dd className="font-bold tabular">{sets[sel].primary} / {sets[sel].secondary}</dd></div>
              <div className="bg-surface-2 rounded p-2"><dt className="text-xs text-muted">Last trained</dt><dd className="font-bold tabular">{selDays === undefined ? 'Never' : selDays === 0 ? 'Today' : `${selDays}d ago`}</dd></div>
            </dl>
            <p className="text-xs text-muted">Weekly target {targetFor(sel, settings).min}–{targetFor(sel, settings).max} sets. Secondary sets count as ½.</p>
            <h4 className="text-sm font-semibold">Exercises that hit it</h4>
            {selExercises.length === 0 ? <p className="text-sm text-muted">None in this period.</p> : (
              <MenuList items={selExercises.map((e) => ({
                label: exMap.get(e.exerciseId)?.name ?? 'Unknown',
                hint: `${e.sets} sets · ${e.role}`,
                onClick: () => navigate(`/exercises/${e.exerciseId}`),
              }))} />
            )}
          </div>
        )}
      </Sheet>

      <Sheet open={!!trendFor} title={trendFor ? MUSCLE_LABELS[trendFor] : ''} onClose={() => setTrendFor(null)}>
        {trendFor && (
          <div className="flex flex-col gap-3">
            <Tabs value={trendRange} onChange={setTrendRange} options={[{ value: 'weeks', label: 'Last 12 weeks' }, { value: 'months', label: 'Last 12 months' }]} />
            {trendRange === 'weeks' ? (
              <MuscleTrend weeks={trend.map((t) => ({ label: formatDate(t.start, { day: 'numeric', month: 'numeric' }), sets: t.sets }))} target={targetFor(trendFor, settings)} />
            ) : (() => {
              const row = yearTrends.find((t) => t.muscle === trendFor);
              return row
                ? <MonthBars values={row.values} target={row.target} height={112} months={trendMonthLabels(now, 'narrow')} allLabels label={`${MUSCLE_LABELS[trendFor]}, average weekly sets by month`} />
                : <p className="text-sm text-muted">Not trained in the last 12 months.</p>;
            })()}
            <p className="text-xs text-muted">
              {trendRange === 'weeks' ? 'Sets each week.' : 'Average sets per week in each month.'} Dashed band: weekly target {targetFor(trendFor, settings).min}–{targetFor(trendFor, settings).max} sets.
            </p>
          </div>
        )}
      </Sheet>
    </div>
  );
}
