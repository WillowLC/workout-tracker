// Long-range trends: best estimated 1RM per month for a lift, and average
// weekly sets per muscle per month. Both run over the 12 calendar months
// ending with the month that contains `end` (exclusive end of the window, e.g.
// "now" or the end of a recap period).
import type { Exercise, Muscle, Settings, TrackingType, Workout } from './types';
import { MUSCLES } from './types';
import { bestSetOf, hasLoadVolume, setE1RM, statSets } from './records';
import { DAY_MS, monthPeriod, muscleSets, targetFor, weekPeriod, type Period } from './muscles';

export const TREND_MONTHS = 12;

/** The `months` calendar months ending with the month that contains `end - 1`, oldest first. */
export function trendMonths(end: number, months = TREND_MONTHS): Period[] {
  const last = new Date(end - 1);
  return Array.from({ length: months }, (_, i) => monthPeriod(last.getFullYear(), last.getMonth() - (months - 1 - i)));
}

export interface MonthPoint {
  /** Month start (ms). */
  start: number;
  /** undefined = not trained that month. */
  value?: number;
}

/**
 * The number a lift's trend line follows: best estimated 1RM for weighted
 * lifts, else the best set's reps / seconds / metres, and for assisted lifts
 * the least assistance (as a negative number, so "up" is still better).
 */
export function sessionTrendValue(sets: Parameters<typeof bestSetOf>[0], t: TrackingType): number | undefined {
  if (hasLoadVolume(t)) {
    let best: number | undefined;
    for (const s of sets) {
      const e = setE1RM(s, t);
      if (e !== undefined && e > (best ?? 0)) best = e;
    }
    return best;
  }
  const b = bestSetOf(sets, t);
  if (!b) return undefined;
  switch (t) {
    case 'assisted_bodyweight':
      return b.weight === undefined ? undefined : -b.weight;
    case 'reps_only':
      return b.reps;
    case 'duration':
      return b.durationSec;
    case 'distance_duration':
      return b.distanceM;
    default:
      return undefined;
  }
}

/** Best value per month for one exercise (see sessionTrendValue). */
export function monthlyLiftTrend(workouts: Workout[], exerciseId: string, t: TrackingType, countWarmups: boolean, end: number, months = TREND_MONTHS): MonthPoint[] {
  const ps = trendMonths(end, months);
  const out: MonthPoint[] = ps.map((p) => ({ start: p.start }));
  const from = ps[0].start;
  const to = Math.min(end, ps[ps.length - 1].end);
  for (const w of workouts) {
    if (w.finishedAt === undefined || w.startedAt < from || w.startedAt >= to) continue;
    const i = ps.findIndex((p) => w.startedAt >= p.start && w.startedAt < p.end);
    if (i < 0) continue;
    for (const we of w.exercises) {
      if (we.exerciseId !== exerciseId) continue;
      const v = sessionTrendValue(statSets(we, countWarmups), t);
      if (v !== undefined && (out[i].value === undefined || v > out[i].value!)) out[i].value = v;
    }
  }
  return out;
}

export interface TrendSummary {
  first?: number;
  last?: number;
  best?: number;
  /** % change from the first to the last month with data; undefined with fewer than two. */
  pct?: number;
  /** Months with data. */
  months: number;
}

export function summarize(points: MonthPoint[]): TrendSummary {
  const vals = points.map((p) => p.value).filter((v): v is number => v !== undefined);
  if (!vals.length) return { months: 0 };
  const first = vals[0];
  const last = vals[vals.length - 1];
  const pct = vals.length >= 2 && first !== 0 ? ((last - first) / Math.abs(first)) * 100 : undefined;
  return { first, last, best: Math.max(...vals), pct, months: vals.length };
}

export interface MuscleMonthTrend {
  muscle: Muscle;
  /** Average sets per week in each month. */
  points: MonthPoint[];
  /** Average weekly sets over the months with any training at all. */
  avg: number;
  target: { min: number; max: number };
}

/**
 * Average weekly sets per muscle in each of the 12 months: sets in the month
 * divided by its weeks (only the days up to `end` for the month in
 * progress). Months before the first workout are left empty, so a new
 * lifter's chart doesn't start with a row of zeros.
 */
export function monthlyMuscleTrends(
  workouts: Workout[],
  exMap: Map<string, Exercise>,
  countWarmups: boolean,
  settings: Pick<Settings, 'weeklySetTarget' | 'muscleTargets'>,
  end: number,
  months = TREND_MONTHS,
): MuscleMonthTrend[] {
  const finished = workouts.filter((w) => w.finishedAt !== undefined);
  const firstEver = finished.reduce((a, w) => Math.min(a, w.startedAt), Infinity);
  const ps = trendMonths(end, months);
  const perMonth = ps.map((p) => {
    if (p.end <= firstEver || p.start >= end) return undefined;
    // The first month counts from the week of the first workout.
    const clipped: Period = { start: Math.max(p.start, weekPeriod(firstEver).start), end: Math.min(p.end, end) };
    const weeks = Math.max(1, (clipped.end - clipped.start) / DAY_MS / 7);
    const sets = muscleSets(finished, exMap, countWarmups, clipped);
    return { weeks, sets };
  });
  const active = perMonth.filter((m) => m !== undefined).length;
  return MUSCLES.map((muscle) => {
    const points = ps.map((p, i) => {
      const m = perMonth[i];
      return { start: p.start, value: m ? m.sets[muscle].total / m.weeks : undefined };
    });
    const vals = points.map((p) => p.value).filter((v): v is number => v !== undefined);
    const avg = active ? vals.reduce((a, b) => a + b, 0) / active : 0;
    const tg = targetFor(muscle, { weeklySetTarget: settings.weeklySetTarget ?? { min: 10, max: 20 }, muscleTargets: settings.muscleTargets });
    return { muscle, points, avg, target: { min: tg.min, max: tg.max } };
  });
}

/** The lifts worth a trend line: most sets in the window first. */
export function topTrendLifts(workouts: Workout[], exMap: Map<string, Exercise>, countWarmups: boolean, end: number, limit = 6, months = TREND_MONTHS): string[] {
  const ps = trendMonths(end, months);
  const from = ps[0].start;
  const sets = new Map<string, number>();
  for (const w of workouts) {
    if (w.finishedAt === undefined || w.startedAt < from || w.startedAt >= end) continue;
    for (const we of w.exercises) {
      const ex = exMap.get(we.exerciseId);
      if (!ex || ex.bodyPart === 'Cardio') continue;
      const n = statSets(we, countWarmups).length;
      if (n) sets.set(we.exerciseId, (sets.get(we.exerciseId) ?? 0) + n);
    }
  }
  return [...sets.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
}
