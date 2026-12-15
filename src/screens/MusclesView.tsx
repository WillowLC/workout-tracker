// History → Muscles: muscle map for a period (volume or recency) and the
// weekly sets list with week navigation and a 12-week trend per muscle.
import { useMemo, useState } from 'react';
import { useDayNow } from '../lib/useNow';
import { useNavigate } from 'react-router-dom';
import type { Muscle } from '../domain/types';
import { MUSCLES } from '../domain/types';
import { useAppStore } from '../store/appStore';
import { useExerciseMap } from '../store/selectors';
import {
  calendarDaysBetween, exercisesForMuscle, lastTrained, monthPeriod, muscleSets, muscleTrend, MUSCLE_LABELS,
  muscleStatus, periodWeeks, recencyLevels, targetFor, trainingRun, volumeLevels, weekPeriod, weeklyRows, type Period, type TrainingRun,
} from '../domain/muscles';
import { formatDate } from '../lib/format';
import { MuscleMap, HeatLegend, RECENCY_LEGEND, VOLUME_LEGEND } from '../components/MuscleMap';
import { MuscleTrend, WeeklySetsList } from '../components/WeeklySets';
import { Eyebrow, MenuList, Sheet, Tabs } from '../components/ui';
import { IconChevronDown, IconChevronLeft, IconChevronRight } from '../components/icons';
import { MonthBars, MuscleYearRow } from '../components/Trend';
import { muscleTrendViews, trendMonthLabels } from '../lib/trendDisplay';

type PeriodKey = 'this-week' | 'since-break' | 'last-4' | `month:${number}-${number}`;

function periodFor(key: PeriodKey, now: number, run: TrainingRun | undefined): Period {
  if (key === 'this-week') return weekPeriod(now);
  // No workouts yet: an empty week.
  if (key === 'since-break') return run?.period ?? weekPeriod(now);
  if (key === 'last-4') return { start: weekPeriod(now, -3).start, end: weekPeriod(now).end };
  const [y, m] = key.slice(6).split('-').map(Number);
  return monthPeriod(y, m);
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** "7 – 13 Dec", "30 Nov – 6 Dec" (in the order the locale uses). */
function weekRange(p: Period): string {
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).formatRange(new Date(p.start), new Date(p.end - 1));
}

/** Tile headline size: long muscle names ("Triceps lateral head") step down so they fit. */
const tileName = (label: string) => `font-display font-bold leading-none tracking-[-.03em] ${label.length > 12 ? 'text-2xl' : 'text-[32px]'}`;

const STATUS_PHRASE = { none: 'none', under: 'under target', in: 'in range', over: 'over max' } as const;

function periodButton(on: boolean) {
  return `h-11 px-3 rounded-[12px] border text-sm ${on ? 'border-accent bg-accent-fill text-accent font-semibold' : 'border-border bg-surface font-medium'}`;
}

export function MusclesView() {
  const navigate = useNavigate();
  const { workouts, settings } = useAppStore();
  const exMap = useExerciseMap();
  // Weeks and months only: changes after midnight, not every render.
  const now = useDayNow();
  const cw = settings.countWarmupsInStats;
  const [mode, setMode] = useState<'volume' | 'recency'>('volume');
  const [periodKey, setPeriodKey] = useState<PeriodKey>('this-week');
  const [pickMonth, setPickMonth] = useState(false);
  const [selected, setSelected] = useState<Muscle | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [trendFor, setTrendFor] = useState<Muscle | null>(null);
  const [trendRange, setTrendRange] = useState<'weeks' | 'months'>('weeks');
  const [showAllTrends, setShowAllTrends] = useState(false);

  const run = useMemo(() => trainingRun(workouts, now), [workouts, now]);
  const period = periodFor(periodKey, now, run);
  // Weeks elapsed so far for the current week/month, so averages aren't diluted by the future.
  const effective: Period = { start: period.start, end: Math.min(period.end, Math.max(period.start + 1, now)) };
  const { start: periodStart, end: periodEnd } = period;
  const sets = useMemo(() => muscleSets(workouts, exMap, cw, { start: periodStart, end: periodEnd }), [workouts, exMap, cw, periodStart, periodEnd]);
  const asOf = Math.min(now, period.end - 1);
  const last = useMemo(() => lastTrained(workouts, exMap, asOf + 1), [workouts, exMap, asOf]);
  const levels = mode === 'volume' ? volumeLevels(sets, Math.ceil(periodWeeks(effective)), settings) : recencyLevels(last, asOf);

  const week = weekPeriod(now, weekOffset);
  const { start: weekStart, end: weekEnd } = week;
  const weekRows = useMemo(() => weeklyRows(muscleSets(workouts, exMap, cw, { start: weekStart, end: weekEnd }), settings), [workouts, exMap, cw, weekStart, weekEnd, settings]);

  const months = useMemo(() => {
    const seen = new Map<string, { y: number; m: number }>();
    for (const w of workouts) {
      const d = new Date(w.startedAt);
      seen.set(`${d.getFullYear()}-${d.getMonth()}`, { y: d.getFullYear(), m: d.getMonth() });
    }
    const d = new Date(now);
    seen.set(`${d.getFullYear()}-${d.getMonth()}`, { y: d.getFullYear(), m: d.getMonth() });
    return [...seen.values()].sort((a, b) => b.y * 12 + b.m - (a.y * 12 + a.m));
  }, [workouts, now]);

  const isMonth = periodKey.startsWith('month:');
  const monthStart = isMonth ? period.start : monthPeriod(new Date(now).getFullYear(), new Date(now).getMonth()).start;
  const monthLabel = `Month · ${formatDate(monthStart, { month: 'short' })}${new Date(monthStart).getFullYear() !== new Date(now).getFullYear() ? ` ${new Date(monthStart).getFullYear()}` : ''}`;
  const sel = selected;
  const selExercises = sel ? exercisesForMuscle(workouts, exMap, sel, cw, period) : [];
  const selDays = sel && last[sel] !== undefined ? calendarDaysBetween(last[sel]!, now) : undefined;
  const trend = trendFor ? muscleTrend(workouts, exMap, trendFor, cw, now) : [];
  const yearTrends = useMemo(() => muscleTrendViews(workouts, exMap, settings, now), [workouts, exMap, settings, now]);
  const shownTrends = showAllTrends ? yearTrends : yearTrends.slice(0, 5);
  const monthLabels = trendMonthLabels(now).map((l) => l.split(' ')[0]);

  // Most trained and furthest behind in the map's period, per week when it spans several.
  const weeksN = Math.max(1, Math.ceil(periodWeeks(effective)));
  const perWeek = (m: Muscle) => sets[m].total / weeksN;
  const yearAvg = new Map(yearTrends.map((t) => [t.muscle, t.avgSets]));
  const most = MUSCLES.filter((m) => sets[m].total > 0).sort((a, b) => perWeek(b) - perWeek(a))[0];
  // Ties (often several untrained muscles) go to the one you usually train most.
  const behind = MUSCLES.filter((m) => perWeek(m) < targetFor(m, settings).min)
    .sort((a, b) => targetFor(b, settings).min - perWeek(b) - (targetFor(a, settings).min - perWeek(a)) || (yearAvg.get(b) ?? 0) - (yearAvg.get(a) ?? 0))[0];
  const perWk = weeksN > 1 ? '/wk' : '';
  const ago = (m: Muscle) => {
    const t = last[m];
    if (t === undefined) return 'never trained';
    const d = calendarDaysBetween(t, now);
    return d === 0 ? 'trained today' : d === 1 ? 'yesterday' : `${d} days ago`;
  };
  const defaultTarget = settings.weeklySetTarget;
  const customTargets = Object.keys(settings.muscleTargets ?? {}).length > 0;
  const openTrend = (m: Muscle, range: 'weeks' | 'months') => { setTrendRange(range); setTrendFor(m); };

  return (
    <div className="flex flex-col gap-3">
      <section aria-label="Muscle map" className="bg-surface rounded-tile p-4 flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <Eyebrow>Period</Eyebrow>
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Period">
            <button type="button" aria-pressed={periodKey === 'this-week'} onClick={() => setPeriodKey('this-week')} className={periodButton(periodKey === 'this-week')}>This week</button>
            <button type="button" aria-pressed={periodKey === 'since-break'} onClick={() => setPeriodKey('since-break')} className={periodButton(periodKey === 'since-break')}>Since last break</button>
            <button type="button" aria-pressed={periodKey === 'last-4'} onClick={() => setPeriodKey('last-4')} className={periodButton(periodKey === 'last-4')}>Last 4 weeks</button>
            <button type="button" aria-pressed={isMonth} aria-haspopup="dialog" onClick={() => setPickMonth(true)} className={`${periodButton(isMonth)} flex items-center justify-center gap-1.5`}>
              <span className="truncate">{monthLabel}</span>
              <IconChevronDown size={16} className={isMonth ? '' : 'text-muted'} />
            </button>
          </div>
          {periodKey === 'since-break' && (
            <p className="text-xs text-muted" aria-live="polite">
              {run ? <>
                {run.workouts} workout{run.workouts === 1 ? '' : 's'}{' '}
                {run.days === 1
                  ? `on ${formatDate(run.period.start, { weekday: 'short', day: 'numeric', month: 'short' })}`
                  : `over ${run.days} days in a row, ${formatDate(run.period.start, { weekday: 'short', day: 'numeric', month: 'short' })} – ${formatDate(run.period.end - 1, { weekday: 'short', day: 'numeric', month: 'short' })}`}.
                {run.ongoing ? ' No rest day since.' : ' You have rested since.'}
              </> : 'No workouts yet.'}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3 pt-3 border-t border-border">
          <Eyebrow className="flex-none">Shade by</Eyebrow>
          <div className="flex-1">
            <Tabs variant="contrast" label="Map shading" value={mode} onChange={setMode} options={[{ value: 'volume', label: 'Volume' }, { value: 'recency', label: 'Recency' }]} />
          </div>
        </div>
        <MuscleMap levels={levels} selected={sel ?? undefined} onSelect={setSelected}
          describe={(m) => (mode === 'volume' ? `${fmt(sets[m].total)} sets` : last[m] ? `${calendarDaysBetween(last[m]!, now)} days ago` : 'never')} />
        <HeatLegend labels={mode === 'volume' ? VOLUME_LEGEND : RECENCY_LEGEND} />
        <p className="text-xs text-muted text-center">
          {mode === 'volume' ? (periodWeeks(effective) > 1.5 ? 'Average sets per week vs your weekly target.' : 'Sets this period vs your weekly target.') : 'Days since each muscle was last trained.'} Tap a muscle for details.
        </p>
      </section>

      <div className="grid grid-cols-2 gap-2.5">
        <button type="button" disabled={!most} onClick={() => most && setSelected(most)} className="h-[152px] p-4 rounded-tile bg-surface flex flex-col justify-between text-left">
          <Eyebrow>Most trained</Eyebrow>
          <span className="flex flex-col gap-1 min-w-0">
            <span className={tileName(most ? MUSCLE_LABELS[most] : '')}>{most ? MUSCLE_LABELS[most] : 'Nothing yet'}</span>
            {most ? (() => {
              const st = muscleStatus(perWeek(most), targetFor(most, settings));
              return <span className={`text-xs font-semibold ${st === 'in' || st === 'over' ? 'text-accent' : 'text-muted'}`}>{fmt(perWeek(most))} sets{perWk} · {STATUS_PHRASE[st]}</span>;
            })() : <span className="text-xs text-muted">No sets this period</span>}
          </span>
        </button>
        <button type="button" disabled={!behind} onClick={() => behind && setSelected(behind)} className="h-[152px] p-4 rounded-tile bg-surface flex flex-col justify-between text-left">
          <Eyebrow>Furthest behind</Eyebrow>
          <span className="flex flex-col gap-1 min-w-0">
            <span className={tileName(behind ? MUSCLE_LABELS[behind] : '')}>{behind ? MUSCLE_LABELS[behind] : 'None'}</span>
            <span className="text-xs text-muted">
              {behind ? `${fmt(perWeek(behind))} of ${targetFor(behind, settings).min} sets${perWk} · ${ago(behind)}` : 'Every muscle reached its target'}
            </span>
          </span>
        </button>
      </div>

      <section aria-label="Weekly sets" className="bg-surface rounded-tile p-4 flex flex-col">
        <div className="flex items-center justify-between min-h-[44px]">
          <button type="button" aria-label="Previous week" onClick={() => setWeekOffset((o) => o - 1)} className="w-11 h-11 rounded-full bg-surface-2 flex items-center justify-center"><IconChevronLeft size={18} /></button>
          <span className="flex flex-col items-center gap-0.5 text-center">
            <h3 className="font-display text-[17px] font-semibold leading-5">
              {weekOffset === 0 ? 'This week' : weekOffset === -1 ? 'Last week' : `Week of ${formatDate(week.start, { day: 'numeric', month: 'short' })}`}
            </h3>
            <span className="text-[11px] text-muted">{weekRange(week)}{customTargets ? '' : ` · target ${defaultTarget.min}–${defaultTarget.max}`}</span>
          </span>
          <button type="button" aria-label="Next week" disabled={weekOffset >= 0} onClick={() => setWeekOffset((o) => Math.min(0, o + 1))} className="w-11 h-11 rounded-full bg-surface-2 flex items-center justify-center disabled:opacity-40"><IconChevronRight size={18} /></button>
        </div>
        <div className="mt-3">
          <WeeklySetsList rows={weekRows} onSelect={(m) => openTrend(m, 'weeks')} />
        </div>
      </section>

      {yearTrends.length > 0 && (
        <section aria-label="Weekly sets, last 12 months" className="bg-surface rounded-tile p-4 flex flex-col">
          <div className="flex justify-between">
            <Eyebrow>Last 12 months</Eyebrow>
            <Eyebrow>Avg / week</Eyebrow>
          </div>
          <div className="mt-3 flex flex-col gap-2.5">
            {shownTrends.map((t) => <MuscleYearRow key={t.muscle} t={t} avg={t.avgSets} onClick={() => openTrend(t.muscle as Muscle, 'months')} />)}
          </div>
          <div aria-hidden className="mt-2 grid grid-cols-[88px_minmax(0,1fr)_28px] gap-2.5 text-[11px] text-muted">
            <span />
            <span className="flex justify-between"><span>{monthLabels[0]}</span><span>{monthLabels[monthLabels.length - 1]}</span></span>
            <span />
          </div>
          <p className="mt-2 text-[11px] text-muted">Average sets per week in each month. Shaded band: your weekly target.</p>
          {yearTrends.length > 5 && (
            <button type="button" aria-expanded={showAllTrends} onClick={() => setShowAllTrends((v) => !v)} className="mt-2 h-11 border-t border-border text-[13px] font-semibold text-accent">
              {showAllTrends ? 'Show fewer' : 'Show all muscles'}
            </button>
          )}
        </section>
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
