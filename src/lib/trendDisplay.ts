// Turn trend numbers (domain/trends.ts) into what the trend rows render.
import type { Exercise, Settings, Workout } from '../domain/types';
import { MUSCLE_LABELS } from '../domain/muscles';
import { formatClock, formatDistance, toDisplayWeight } from '../domain/units';
import { hasLoadVolume } from '../domain/records';
import { monthlyLiftTrend, monthlyMuscleTrends, summarize, trendMonths } from '../domain/trends';
import type { LiftTrendView, MuscleTrendView } from '../components/Trend';
import { formatKg } from './format';

/** "J F M …" under every bar, or "Jan 26" … "Dec 26" at the ends. */
export function trendMonthLabels(end: number, style: 'narrow' | 'short' = 'short'): string[] {
  return trendMonths(end).map((p) => {
    const d = new Date(p.start);
    return style === 'narrow' ? d.toLocaleDateString('en-US', { month: 'narrow' }) : `${d.toLocaleDateString('en-US', { month: 'short' })} ${String(d.getFullYear()).slice(2)}`;
  });
}

export function liftTrendView(workouts: Workout[], ex: Exercise, settings: Pick<Settings, 'unit' | 'countWarmupsInStats'>, end: number): LiftTrendView {
  const t = ex.trackingType;
  const pts = monthlyLiftTrend(workouts, ex.id, t, settings.countWarmupsInStats, end);
  const s = summarize(pts);
  const fmt = (v: number) => {
    if (hasLoadVolume(t)) return formatKg(v, settings.unit);
    if (t === 'assisted_bodyweight') return `${formatKg(-v, settings.unit)} assist`;
    if (t === 'duration') return formatClock(v);
    if (t === 'distance_duration') return formatDistance(v);
    return `${Math.round(v)}`;
  };
  // Assisted values are stored negated (less help = higher); show the change in assistance as a drop.
  return {
    name: ex.name,
    values: pts.map((p) => (p.value === undefined ? undefined : hasLoadVolume(t) ? toDisplayWeight(p.value, settings.unit) : p.value)),
    latest: s.last === undefined ? '–' : fmt(s.last),
    metric: hasLoadVolume(t) ? 'e1RM' : t === 'assisted_bodyweight' ? 'Best' : t === 'reps_only' ? 'Best reps' : t === 'duration' ? 'Longest' : 'Longest',
    pct: t === 'assisted_bodyweight' ? undefined : s.pct,
  };
}

const one = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });

/** Muscles trained in the window, most average weekly sets first. */
export function muscleTrendViews(
  workouts: Workout[],
  exMap: Map<string, Exercise>,
  settings: Pick<Settings, 'countWarmupsInStats' | 'weeklySetTarget' | 'muscleTargets'>,
  end: number,
  limit?: number,
): (MuscleTrendView & { muscle: string; avgSets: number })[] {
  const rows = monthlyMuscleTrends(workouts, exMap, settings.countWarmupsInStats, settings, end)
    .filter((m) => m.avg > 0)
    .sort((a, b) => b.avg - a.avg)
    .map((m) => ({ muscle: m.muscle, name: MUSCLE_LABELS[m.muscle], values: m.points.map((p) => p.value), target: m.target, avg: `${one(m.avg)} sets/wk`, avgSets: m.avg }));
  return limit ? rows.slice(0, limit) : rows;
}
