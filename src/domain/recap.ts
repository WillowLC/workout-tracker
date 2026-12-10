// Monthly recap and "Year in Lifting": pure aggregation over a date range.
//
// Every number comes in two flavours: absolute totals (workouts, volume…)
// and relative rates (per session, per week, per set, per minute) so a short
// or long month can still be compared fairly. Each is compared with the
// previous period of the same length, ranked against every other month (or
// year) with data, and, for months, against the average of recent months.
import type { Exercise, Gym, Muscle, PersonalRecord, PRKind, SetValues, Settings, TrackingType, Workout } from './types';
import { MUSCLES } from './types';
import { compareSets, hasLoadVolume, setE1RM, setVolume, statSets } from './records';
import { DAY_MS, calendarDaysBetween, monthPeriod, muscleSets, targetFor, type MuscleSets, type Period, weekPeriod, yearPeriod, periodWeeks } from './muscles';
import { workoutDurationMs } from './duration';
import { dayKey } from './history';
import { averageIntensity, intensityBand, intensityOf, type IntensityBand } from './intensity';

export type RecapKind = 'month' | 'year';

export interface RecapRef {
  kind: RecapKind;
  year: number;
  /** 0-based; months only. */
  month?: number;
}

export const recapKey = (r: RecapRef) => (r.kind === 'month' ? `${r.year}-${String(r.month! + 1).padStart(2, '0')}` : String(r.year));

export function parseRecapKey(key: string): RecapRef | undefined {
  const m = /^(\d{4})(?:-(\d{2}))?$/.exec(key);
  if (!m) return undefined;
  return m[2] ? { kind: 'month', year: Number(m[1]), month: Number(m[2]) - 1 } : { kind: 'year', year: Number(m[1]) };
}

export function recapPeriod(r: RecapRef): Period {
  return r.kind === 'month' ? monthPeriod(r.year, r.month!) : yearPeriod(r.year);
}

const monthName = (m: number) => new Date(2000, m, 1).toLocaleDateString('en-US', { month: 'long' });

export function recapTitle(r: RecapRef, now: number): string {
  const p = recapPeriod(r);
  if (r.kind === 'month') return now < p.end ? `Your ${monthName(r.month!)} so far` : `Your ${monthName(r.month!)} in lifting`;
  return now < p.end ? `Your ${r.year} so far` : `Your ${r.year} in lifting`;
}

export type TimeOfDay = 'morning' | 'afternoon' | 'evening';
export const timeOfDay = (ts: number): TimeOfDay => {
  const h = new Date(ts).getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
};

// ---------------------------------------------------------------------------
// Period totals and rates

export interface PeriodStats {
  workouts: number;
  /** Distinct calendar days with a workout. */
  trainingDays: number;
  /** Sum of workout durations, ignoring time left open after the last set (see domain/duration.ts). */
  timeMs: number;
  sets: number;
  reps: number;
  volumeKg: number;
  /** Reps of weight and weighted-bodyweight sets with a load: the divisor for average weight per rep. */
  loadReps: number;
  /** Sum over workouts of the exercises with at least one working set. */
  exercises: number;
  prs: number;
  /** Length of the period in days (to `now` while it's in progress). */
  days: number;
  /** Days in the period without a workout. */
  restDays: number;
  /** Different exercises with at least one working set. */
  distinctExercises: number;
  /** The single workout with the most volume. */
  bestSessionVolumeKg: number;
  longestSessionMs: number;
}

export const RATE_KEYS = [
  'volumePerSession', 'setsPerSession', 'repsPerSession', 'minutesPerSession', 'exercisesPerSession', 'setsPerExercise',
  'sessionsPerWeek', 'trainingDaysPerWeek', 'setsPerWeek', 'repsPerWeek', 'volumePerWeek', 'minutesPerWeek',
  'sessionsPerMonth', 'trainingDaysPerMonth', 'setsPerMonth', 'repsPerMonth', 'volumePerMonth', 'minutesPerMonth', 'prsPerMonth',
  'repsPerSet', 'volumePerSet', 'kgPerRep', 'kgPerMinute',
] as const;
export type RateKey = (typeof RATE_KEYS)[number];
export type TotalKey =
  | 'workouts' | 'trainingDays' | 'restDays' | 'timeMs' | 'sets' | 'reps' | 'volumeKg' | 'prs'
  | 'distinctExercises' | 'bestSessionVolumeKg' | 'longestSessionMs';
export type MetricKey = TotalKey | RateKey;
export type Rates = Record<RateKey, number | undefined>;

/** Metrics where neither direction is better (a longer session isn't progress). */
export const NEUTRAL_METRICS: ReadonlySet<MetricKey> = new Set<MetricKey>([
  'minutesPerSession', 'exercisesPerSession', 'setsPerExercise', 'repsPerSet', 'restDays', 'distinctExercises', 'longestSessionMs',
]);

const div = (a: number, b: number) => (b > 0 ? a / b : undefined);

/** Average month length in days, for per-month rates. */
const MONTH_DAYS = 365.25 / 12;

export function rates(s: PeriodStats): Rates {
  const weeks = Math.max(7, s.days) / 7;
  const months = Math.max(7, s.days) / MONTH_DAYS;
  const minutes = s.timeMs / 60_000;
  return {
    volumePerSession: div(s.volumeKg, s.workouts),
    setsPerSession: div(s.sets, s.workouts),
    repsPerSession: div(s.reps, s.workouts),
    minutesPerSession: div(minutes, s.workouts),
    exercisesPerSession: div(s.exercises, s.workouts),
    setsPerExercise: div(s.sets, s.exercises),
    sessionsPerWeek: s.workouts / weeks,
    trainingDaysPerWeek: s.trainingDays / weeks,
    setsPerWeek: s.sets / weeks,
    repsPerWeek: s.reps / weeks,
    volumePerWeek: s.volumeKg / weeks,
    minutesPerWeek: minutes / weeks,
    sessionsPerMonth: s.workouts / months,
    trainingDaysPerMonth: s.trainingDays / months,
    setsPerMonth: s.sets / months,
    repsPerMonth: s.reps / months,
    volumePerMonth: s.volumeKg / months,
    minutesPerMonth: minutes / months,
    prsPerMonth: s.prs / months,
    repsPerSet: div(s.reps, s.sets),
    volumePerSet: div(s.volumeKg, s.sets),
    kgPerRep: div(s.volumeKg, s.loadReps),
    kgPerMinute: minutes >= 1 ? s.volumeKg / minutes : undefined,
  };
}

export function metricValue(s: PeriodStats, r: Rates, k: MetricKey): number | undefined {
  return k in r ? r[k as RateKey] : s[k as TotalKey];
}

interface Ctx {
  trackingOf: (id: string) => TrackingType | undefined;
  cw: boolean;
}

function periodStats(ws: Workout[], prs: number, days: number, { trackingOf, cw }: Ctx): PeriodStats {
  const trainingDays = new Set(ws.map((w) => dayKey(w.startedAt))).size;
  const s: PeriodStats = {
    workouts: ws.length, trainingDays, timeMs: 0, sets: 0, reps: 0, volumeKg: 0, loadReps: 0, exercises: 0, prs, days,
    restDays: Math.max(0, days - trainingDays), distinctExercises: 0, bestSessionVolumeKg: 0, longestSessionMs: 0,
  };
  const distinct = new Set<string>();
  for (const w of ws) {
    const ms = workoutDurationMs(w);
    s.timeMs += ms;
    s.longestSessionMs = Math.max(s.longestSessionMs, ms);
    let sessionVolume = 0;
    for (const we of w.exercises) {
      const ss = statSets(we, cw);
      if (!ss.length) continue;
      s.exercises++;
      distinct.add(we.exerciseId);
      s.sets += ss.length;
      const t = trackingOf(we.exerciseId);
      const load = !!t && hasLoadVolume(t);
      for (const set of ss) {
        s.reps += set.reps ?? 0;
        if (!load) continue;
        sessionVolume += setVolume(set, t);
        if ((set.weight ?? 0) > 0) s.loadReps += set.reps ?? 0;
      }
    }
    s.volumeKg += sessionVolume;
    s.bestSessionVolumeKg = Math.max(s.bestSessionVolumeKg, sessionVolume);
  }
  s.distinctExercises = distinct.size;
  return s;
}

const daysIn = (p: Period) => Math.max(1, Math.round((p.end - p.start) / DAY_MS));

// ---------------------------------------------------------------------------
// The recap

export interface Ranking {
  metric: MetricKey;
  /** 1 = best of all periods with data. */
  rank: number;
  of: number;
}

export type Highlight =
  | { kind: 'rank'; metric: MetricKey; rank: number; of: number; value: number }
  | { kind: 'vsPrev'; metric: MetricKey; pct: number; value: number }
  | { kind: 'vsAvg'; metric: MetricKey; pct: number; value: number; avg: number; months: number }
  | { kind: 'stronger'; up: number; of: number }
  | { kind: 'allTimeBests'; count: number }
  | { kind: 'everyWeek'; weeks: number }
  | { kind: 'newExercises'; count: number }
  /** Average intensity moved by `delta` points vs the previous period. */
  | { kind: 'intensity'; avg: number; delta: number };

type Avg = { avg?: number; n: number };

/** How hard the period's workouts felt (Workout.intensity, 1-10). Only rated workouts count. */
export interface IntensityStats {
  avg: number;
  rated: number;
  /** Workouts in the period, rated or not. */
  of: number;
  prevAvg?: number;
  prevRated: number;
  /** Rated workouts per band: easy 1-4, moderate 5-7, hard 8-10. */
  bands: Record<IntensityBand, number>;
  /** 0 = Monday. */
  byWeekday: Avg[];
  byTime: Record<TimeOfDay, Avg>;
  /** The consistency buckets: Monday-Sunday weeks of a month, or the months of a year. */
  buckets: ({ start: number; end: number } & Avg)[];
  /** Months only: the 12 calendar months ending with this one, oldest first. */
  months?: ({ start: number } & Avg)[];
  hardest?: { workoutId: string; name: string; date: number; value: number };
  easiest?: { workoutId: string; name: string; date: number; value: number };
  /** Workout names rated at least twice, hardest first. */
  byName: { name: string; avg: number; n: number }[];
  /** Average rating of workouts with a PR vs without (each side needs 2+ rated). */
  prDays?: { withPR: number; without: number };
  /**
   * Sessions rated above the period's average vs the rest (each side 2+):
   * % more volume and minutes per session.
   */
  harderSessions?: { volumePct: number | null; minutesPct: number | null; n: number };
}

export interface LiftTrend {
  exerciseId: string;
  sessions: number;
  sets: number;
  /** Heaviest set in the period. */
  bestSet: SetValues;
  /** Best estimated 1RM in the period. */
  e1rm?: number;
  /** Best e1RM in the previous period, else in the last session before this period. */
  before?: number;
  pct?: number;
  /** Beat every e1RM before the period. */
  allTimeBest: boolean;
  /**
   * When there's nothing to compare with (no `before`): the best set of the
   * first session it was logged, and the best set ever logged (to now), with dates.
   */
  first?: { date: number; set: SetValues; best: { date: number; set: SetValues } };
  volumePerSession: number;
  prevVolumePerSession?: number;
}

export type Region = 'Chest' | 'Back' | 'Shoulders' | 'Arms' | 'Legs' | 'Core';
export const REGIONS: Record<Region, Muscle[]> = {
  Chest: ['chest_upper', 'chest_mid', 'chest_lower'],
  Back: ['lats', 'upper_back', 'traps', 'lower_back'],
  Shoulders: ['front_delts', 'side_delts', 'rear_delts'],
  Arms: ['biceps_long', 'biceps_short', 'brachialis', 'triceps_long', 'triceps_lateral', 'forearms'],
  Legs: ['quads', 'hamstrings', 'glutes', 'adductors', 'abductors', 'calves'],
  Core: ['abs', 'obliques'],
};
export const PUSH: Muscle[] = ['chest_upper', 'chest_mid', 'chest_lower', 'front_delts', 'side_delts', 'triceps_long', 'triceps_lateral'];
export const PULL: Muscle[] = ['lats', 'upper_back', 'rear_delts', 'biceps_long', 'biceps_short', 'brachialis'];
const UPPER: Muscle[] = [...REGIONS.Chest, ...REGIONS.Back, ...REGIONS.Shoulders, ...REGIONS.Arms];
const LOWER: Muscle[] = REGIONS.Legs;

export interface RecapData {
  ref: RecapRef;
  period: Period;
  /** The period isn't over yet (e.g. "Your 2026 so far"); stats run to `now`. */
  partial: boolean;
  /** The previous period of the same length (a "so far" period compares with the same dates). */
  prevPeriod: Period;
  cur: PeriodStats;
  prev: PeriodStats;
  curRates: Rates;
  prevRates: Rates;
  /** Months only: average rates (and, for full months, totals) of up to 6 earlier months with workouts. */
  baseline?: { months: number; rates: Rates; totals: Partial<Record<TotalKey, number>> };
  /** Where this period ranks among all months (or years) with data. */
  rankings: Ranking[];
  highlights: Highlight[];

  // Kept flat for older callers.
  workouts: number;
  totalTimeMs: number;
  sets: number;
  reps: number;
  volumeKg: number;
  /** % change vs the previous period; null when the previous period had none. */
  change: { workouts: number | null; volume: number | null; sets: number | null };

  // Records
  prCount: number;
  prsByKind: Record<PRKind, number>;
  /** Exercises with at least one PR. */
  prExercises: number;
  biggestJump?: { exerciseId: string; from: number; to: number; pct: number; workoutId: string };
  heaviestSet?: { exerciseId: string; set: SetValues; workoutId: string; date: number };
  /** Exercises done for the first time ever. */
  newExercises: string[];

  // Strength
  lifts: LiftTrend[];
  strength: { up: number; flat: number; down: number; medianPct?: number };

  // Consistency
  /** Months: Monday–Sunday weeks (clipped to the month). Years: months. */
  buckets: { start: number; end: number; workouts: number; sets: number; volumeKg: number }[];
  weeksTrained: number;
  weeksTotal: number;
  longestWeekStreak: number;
  /** Most rest days in a row between two workouts in the period. */
  longestBreakDays?: number;
  /** Average days from one training day to the next. */
  avgDaysBetween?: number;

  // Balance
  muscleSets: Record<Muscle, MuscleSets>;
  prevMuscleSets: Record<Muscle, MuscleSets>;
  /** Weeks in the period, for per-week averages on the muscle map. */
  weeks: number;
  regions: { region: Region; sets: number; share: number; prevShare?: number }[];
  pushPull?: number;
  /** Sets behind the push : pull ratio, and the previous period's ratio. */
  pushPullSets: { push: number; pull: number };
  prevPushPull?: number;
  upperLower?: number;
  /** Average weekly sets per muscle vs its target, worst first. */
  underTarget: { muscle: Muscle; perWeek: number; min: number }[];
  overTarget: { muscle: Muscle; perWeek: number; max: number }[];

  // Effort
  /** Weighted sets by reps: 1–5, 6–12, 13+. */
  repZones: { heavy: number; moderate: number; light: number };
  prevRepZones: { heavy: number; moderate: number; light: number };
  setTypes: { failure: number; drop: number; warmup: number };
  avgRpe?: number;
  rpeSets: number;
  /** Undefined when no workout in the period was rated. */
  intensity?: IntensityStats;

  // Habits
  topExercise?: { exerciseId: string; sets: number };
  topMuscle?: { muscle: Muscle; sets: number };
  /** 0 = Monday. */
  favouriteDay?: number;
  favouriteTime?: TimeOfDay;
  /** Median start time, minutes after midnight. */
  usualStart?: number;
  longestSession?: { workoutId: string; ms: number };
  /** Only when more than one gym was used. */
  topGym?: { gymId: string; name: string; workouts: number };
  gymsUsed: number;
  /** Most sets first, up to 10. */
  topExercises?: { exerciseId: string; sets: number }[];

  // Year only
  monthly?: { month: number; workouts: number; volumeKg: number; sets: number }[];
  /** Kept for older callers: same as `monthly`, volume only. */
  monthlyVolume?: { month: number; volumeKg: number }[];
  bestMonth?: { month: number; volumeKg: number };
  vsYearAgo?: { exerciseId: string; now?: number; then?: number }[];
}

export interface RecapContext {
  workouts: Workout[];
  exMap: Map<string, Exercise>;
  prs: PersonalRecord[];
  gyms: Gym[];
  settings: Pick<Settings, 'countWarmupsInStats'> & Partial<Pick<Settings, 'weeklySetTarget' | 'muscleTargets'>>;
}

export const pctChange = (cur: number | undefined, prev: number | undefined) =>
  cur !== undefined && prev !== undefined && prev > 0 ? ((cur - prev) / prev) * 100 : null;

const argmax = <K>(m: Map<K, number>): [K, number] | undefined => {
  let best: [K, number] | undefined;
  for (const [k, v] of m) if (!best || v > best[1]) best = [k, v];
  return best;
};
const bump = <K>(m: Map<K, number>, k: K, by = 1) => m.set(k, (m.get(k) ?? 0) + by);
const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * Monday-to-Sunday weeks that belong to a period: those whose Thursday falls
 * inside it (the ISO rule), so a month never gets a one-day "week". Weeks
 * starting at or after `until` (now, for a period in progress) are left out.
 */
export function periodWeekStarts(p: Period, until = p.end): number[] {
  const out: number[] = [];
  for (let i = 0; ; i++) {
    const wk = weekPeriod(p.start, i);
    if (wk.start >= until || wk.start >= p.end) break;
    const thu = new Date(wk.start);
    thu.setDate(thu.getDate() + 3);
    if (thu.getTime() >= p.start && thu.getTime() < p.end) out.push(wk.start);
  }
  return out;
}

/** Longest run of consecutive Monday-to-Sunday weeks with at least one workout, over the weeks that belong to the period. */
export function longestWeekStreak(ws: Workout[], period: Period, fullEnd = period.end): number {
  const trained = new Set(ws.map((w) => weekPeriod(w.startedAt).start));
  let best = 0;
  let run = 0;
  for (const start of periodWeekStarts({ start: period.start, end: fullEnd }, period.end)) {
    run = trained.has(start) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function prevPeriodOf(ref: RecapRef, period: Period, partial: boolean): Period {
  const prevFull = ref.kind === 'month' ? monthPeriod(ref.year, ref.month! - 1) : yearPeriod(ref.year - 1);
  let prevEnd = prevFull.end;
  if (partial && ref.kind === 'month') prevEnd = Math.min(prevFull.end, prevFull.start + (period.end - period.start));
  if (partial && ref.kind === 'year') prevEnd = new Date(period.end).setFullYear(new Date(period.end).getFullYear() - 1);
  return { start: prevFull.start, end: prevEnd };
}

function repZones(ws: Workout[], { trackingOf, cw }: Ctx) {
  const z = { heavy: 0, moderate: 0, light: 0 };
  for (const w of ws) {
    for (const we of w.exercises) {
      const t = trackingOf(we.exerciseId);
      if (!t || !hasLoadVolume(t)) continue;
      for (const s of statSets(we, cw)) {
        if (!s.reps) continue;
        if (s.reps <= 5) z.heavy++;
        else if (s.reps <= 12) z.moderate++;
        else z.light++;
      }
    }
  }
  return z;
}

function intensityStats(
  ws: Workout[],
  prevWs: Workout[],
  finished: Workout[],
  ref: RecapRef,
  buckets: { start: number; end: number }[],
  prWorkouts: Set<string>,
  c: Ctx,
): IntensityStats | undefined {
  const rated = ws.map((w) => ({ w, v: intensityOf(w) })).filter((x): x is { w: Workout; v: number } => x.v !== undefined);
  if (!rated.length) return undefined;
  const avgOf = (xs: { v: number }[]): Avg => ({ avg: xs.length ? xs.reduce((a, x) => a + x.v, 0) / xs.length : undefined, n: xs.length });
  const avg = avgOf(rated).avg!;
  const prev = averageIntensity(prevWs);
  const bands: Record<IntensityBand, number> = { easy: 0, moderate: 0, hard: 0 };
  for (const x of rated) bands[intensityBand(x.v)]++;
  const byWeekday = Array.from({ length: 7 }, (_, d) => avgOf(rated.filter((x) => (new Date(x.w.startedAt).getDay() + 6) % 7 === d)));
  const byTime = Object.fromEntries((['morning', 'afternoon', 'evening'] as TimeOfDay[]).map((t) => [t, avgOf(rated.filter((x) => timeOfDay(x.w.startedAt) === t))])) as Record<TimeOfDay, Avg>;
  const inRange = (p: { start: number; end: number }) => rated.filter((x) => x.w.startedAt >= p.start && x.w.startedAt < p.end);
  let months: IntensityStats['months'];
  if (ref.kind === 'month') {
    months = Array.from({ length: 12 }, (_, i) => {
      const p = monthPeriod(ref.year, ref.month! - 11 + i);
      return { start: p.start, ...averageIntensity(finished.filter((w) => w.startedAt >= p.start && w.startedAt < p.end)) };
    });
  }
  // Ties go to the most recent workout.
  const byDate = [...rated].sort((a, b) => b.w.startedAt - a.w.startedAt);
  const pick = (better: (a: number, b: number) => boolean) => {
    const x = byDate.reduce((best, x) => (better(x.v, best.v) ? x : best));
    return { workoutId: x.w.id, name: x.w.name, date: x.w.startedAt, value: x.v };
  };
  const hardest = pick((a, b) => a > b);
  const easiest = pick((a, b) => a < b);
  const names = new Map<string, { v: number }[]>();
  for (const x of rated) names.set(x.w.name, [...(names.get(x.w.name) ?? []), x]);
  const byName = [...names.entries()]
    .filter(([, xs]) => xs.length >= 2)
    .map(([name, xs]) => ({ name, avg: avgOf(xs).avg!, n: xs.length }))
    .sort((a, b) => b.avg - a.avg || b.n - a.n);
  const withPR = rated.filter((x) => prWorkouts.has(x.w.id));
  const without = rated.filter((x) => !prWorkouts.has(x.w.id));
  const harder = rated.filter((x) => x.v > avg);
  const rest = rated.filter((x) => x.v <= avg);
  const perSession = (xs: { w: Workout }[]) => {
    const s = periodStats(xs.map((x) => x.w), 0, 30, c);
    return { volume: s.volumeKg / xs.length, minutes: s.timeMs / 60_000 / xs.length };
  };
  let harderSessions: IntensityStats['harderSessions'];
  if (harder.length >= 2 && rest.length >= 2) {
    const h = perSession(harder);
    const r = perSession(rest);
    harderSessions = { volumePct: r.volume > 0 ? pctChange(h.volume, r.volume) : null, minutesPct: pctChange(h.minutes, r.minutes), n: harder.length };
  }
  return {
    avg,
    rated: rated.length,
    of: ws.length,
    prevAvg: prev.avg,
    prevRated: prev.n,
    bands,
    byWeekday,
    byTime,
    buckets: buckets.map((b) => ({ start: b.start, end: b.end, ...avgOf(inRange(b)) })),
    months,
    hardest,
    easiest: easiest.value < hardest.value ? easiest : undefined,
    byName,
    prDays: withPR.length >= 2 && without.length >= 2 ? { withPR: avgOf(withPR).avg!, without: avgOf(without).avg! } : undefined,
    harderSessions,
  };
}

function regionSets(ms: Record<Muscle, MuscleSets>, list: Muscle[]) {
  return list.reduce((a, m) => a + ms[m].total, 0);
}

/** Best e1RM per exercise over a list of workouts. */
function bestE1RMs(ws: Workout[], { trackingOf, cw }: Ctx): Map<string, number> {
  const out = new Map<string, number>();
  for (const w of ws) {
    for (const we of w.exercises) {
      const t = trackingOf(we.exerciseId);
      if (!t || !hasLoadVolume(t)) continue;
      for (const s of statSets(we, cw)) {
        const e = setE1RM(s, t);
        if (e !== undefined && e > (out.get(we.exerciseId) ?? 0)) out.set(we.exerciseId, e);
      }
    }
  }
  return out;
}

const STRENGTH_FLAT_PCT = 1;

/** The best set ever logged of each exercise in `ids`, with its date. */
function bestSetsEver(ws: Workout[], ids: Set<string>, c: Ctx): Map<string, { date: number; set: SetValues }> {
  const out = new Map<string, { date: number; set: SetValues }>();
  for (const w of [...ws].sort((a, b) => a.startedAt - b.startedAt)) {
    for (const we of w.exercises) {
      if (!ids.has(we.exerciseId)) continue;
      const t = c.trackingOf(we.exerciseId);
      if (!t) continue;
      for (const s of statSets(we, c.cw)) {
        if (s.weight === undefined || !s.reps) continue;
        const b = out.get(we.exerciseId);
        if (!b || compareSets(s, b.set as never, t) > 0) out.set(we.exerciseId, { date: w.startedAt, set: { weight: s.weight, reps: s.reps } });
      }
    }
  }
  return out;
}

function liftTrends(ws: Workout[], prevWs: Workout[], earlier: Workout[], c: Ctx, all: Workout[]): LiftTrend[] {
  const cur = new Map<string, { sessions: number; sets: number; volume: number; best?: SetValues; first?: { date: number; set: SetValues } }>();
  for (const w of [...ws].sort((a, b) => a.startedAt - b.startedAt)) {
    for (const we of w.exercises) {
      const t = c.trackingOf(we.exerciseId);
      if (!t || !hasLoadVolume(t)) continue;
      const ss = statSets(we, c.cw).filter((s) => s.weight !== undefined && s.reps);
      if (!ss.length) continue;
      const e = cur.get(we.exerciseId) ?? { sessions: 0, sets: 0, volume: 0 };
      e.sessions++;
      e.sets += ss.length;
      if (!e.first) {
        const top = ss.reduce((a, s) => (compareSets(s, a, t) > 0 ? s : a));
        e.first = { date: w.startedAt, set: { weight: top.weight, reps: top.reps } };
      }
      for (const s of ss) {
        e.volume += setVolume(s, t);
        if (!e.best || compareSets(s, e.best as never, t) > 0) e.best = { weight: s.weight, reps: s.reps };
      }
      cur.set(we.exerciseId, e);
    }
  }
  const curBest = bestE1RMs(ws, c);
  const prevBest = bestE1RMs(prevWs, c);
  const allBefore = bestE1RMs(earlier, c);
  // Last session before the period, for lifts skipped in the previous period.
  const lastBefore = new Map<string, number>();
  for (const w of [...earlier].sort((a, b) => a.startedAt - b.startedAt)) {
    for (const [id, e] of bestE1RMs([w], c)) lastBefore.set(id, e);
  }
  const prevVol = new Map<string, { v: number; n: number }>();
  for (const w of prevWs) {
    for (const we of w.exercises) {
      const t = c.trackingOf(we.exerciseId);
      if (!t || !hasLoadVolume(t)) continue;
      const ss = statSets(we, c.cw);
      if (!ss.length) continue;
      const e = prevVol.get(we.exerciseId) ?? { v: 0, n: 0 };
      e.v += ss.reduce((a, s) => a + setVolume(s, t), 0);
      e.n++;
      prevVol.set(we.exerciseId, e);
    }
  }
  const fresh = new Set([...cur.keys()].filter((id) => prevBest.get(id) === undefined && lastBefore.get(id) === undefined));
  const ever = bestSetsEver(all, fresh, c);
  return [...cur.entries()]
    .map(([id, e]): LiftTrend => {
      const e1rm = curBest.get(id);
      const before = prevBest.get(id) ?? lastBefore.get(id);
      const pv = prevVol.get(id);
      return {
        exerciseId: id,
        sessions: e.sessions,
        sets: e.sets,
        bestSet: e.best!,
        e1rm,
        before,
        pct: pctChange(e1rm, before) ?? undefined,
        allTimeBest: e1rm !== undefined && allBefore.has(id) && e1rm > allBefore.get(id)!,
        first: before === undefined && e.first ? { ...e.first, best: ever.get(id) ?? e.first } : undefined,
        volumePerSession: e.volume / e.sessions,
        prevVolumePerSession: pv ? pv.v / pv.n : undefined,
      };
    })
    .sort((a, b) => b.sets - a.sets || b.sessions - a.sessions);
}

/** Group finished workouts into months or years: key → workouts. */
function groupPeriods(ws: Workout[], kind: RecapKind): Map<string, Workout[]> {
  const out = new Map<string, Workout[]>();
  for (const w of ws) {
    const d = new Date(w.startedAt);
    const k = recapKey(kind === 'month' ? { kind, year: d.getFullYear(), month: d.getMonth() } : { kind, year: d.getFullYear() });
    if (!out.has(k)) out.set(k, []);
    out.get(k)!.push(w);
  }
  return out;
}

const RANKED_TOTALS: TotalKey[] = ['workouts', 'trainingDays', 'volumeKg', 'sets', 'reps', 'timeMs', 'prs'];
const RANKED_RATES: RateKey[] = ['volumePerSession', 'setsPerSession', 'kgPerRep', 'sessionsPerWeek', 'kgPerMinute'];
/** Months with fewer workouts are left out of per-session rankings (one big session isn't a trend). */
const MIN_WORKOUTS_FOR_RATES = 3;

export function computeRecap(ref: RecapRef, ctx: RecapContext, now: number): RecapData {
  const full = recapPeriod(ref);
  const partial = now < full.end;
  const period: Period = { start: full.start, end: Math.min(full.end, Math.max(full.start, now)) };
  const c: Ctx = { trackingOf: (id: string) => ctx.exMap.get(id)?.trackingType, cw: ctx.settings.countWarmupsInStats };
  const { cw, trackingOf } = c;
  const finished = ctx.workouts.filter((w) => w.finishedAt !== undefined);
  const inP = (p: Period) => finished.filter((w) => w.startedAt >= p.start && w.startedAt < p.end);
  const prsInP = (p: Period) => ctx.prs.filter((x) => x.date >= p.start && x.date < p.end);
  const ws = inP(period);
  const prevPeriod = prevPeriodOf(ref, period, partial);
  const prevWs = inP(prevPeriod);
  const earlier = finished.filter((w) => w.startedAt < period.start);

  const prsIn = prsInP(period);
  const cur = periodStats(ws, prsIn.length, daysIn(period), c);
  const prev = periodStats(prevWs, prsInP(prevPeriod).length, daysIn(prevPeriod), c);
  const curRates = rates(cur);
  const prevRates = rates(prev);

  // --- Records
  let biggestJump: RecapData['biggestJump'];
  const prsByKind: Record<PRKind, number> = { weight: 0, e1rm: 0, volume: 0 };
  for (const p of prsIn) {
    prsByKind[p.kind]++;
    if (p.kind !== 'e1rm' || !p.previous) continue;
    const pct = ((p.value - p.previous) / p.previous) * 100;
    if (!biggestJump || pct > biggestJump.pct) biggestJump = { exerciseId: p.exerciseId, from: p.previous, to: p.value, pct, workoutId: p.workoutId };
  }
  const doneBefore = new Set(earlier.flatMap((w) => w.exercises.filter((we) => statSets(we, cw).length).map((we) => we.exerciseId)));
  const newExercises = [...new Set(ws.flatMap((w) => w.exercises.filter((we) => statSets(we, cw).length).map((we) => we.exerciseId)))].filter((id) => !doneBefore.has(id));

  // --- Habits and the heaviest set
  let heaviestSet: RecapData['heaviestSet'];
  let longestSession: RecapData['longestSession'];
  const exSets = new Map<string, number>();
  const days = new Map<number, number>();
  const times = new Map<TimeOfDay, number>();
  const gymCount = new Map<string, number>();
  const setTypes = { failure: 0, drop: 0, warmup: 0 };
  let rpeSum = 0;
  let rpeSets = 0;
  for (const w of ws) {
    bump(days, (new Date(w.startedAt).getDay() + 6) % 7);
    bump(times, timeOfDay(w.startedAt));
    if (w.gymId) bump(gymCount, w.gymId);
    const ms = workoutDurationMs(w);
    if (!longestSession || ms > longestSession.ms) longestSession = { workoutId: w.id, ms };
    for (const we of w.exercises) {
      for (const s of we.sets) {
        if (!s.completed) continue;
        if (s.type === 'failure') setTypes.failure++;
        if (s.type === 'drop') setTypes.drop++;
        if (s.type === 'warmup') setTypes.warmup++;
      }
      const ss = statSets(we, cw);
      if (!ss.length) continue;
      bump(exSets, we.exerciseId, ss.length);
      for (const s of ss) {
        if (s.rpe !== undefined) {
          rpeSum += s.rpe;
          rpeSets++;
        }
      }
      if (trackingOf(we.exerciseId) !== 'weight_reps') continue;
      for (const s of ss) {
        if (s.weight === undefined || !s.reps) continue;
        if (!heaviestSet || compareSets(s, heaviestSet.set as never, 'weight_reps') > 0) {
          heaviestSet = { exerciseId: we.exerciseId, set: { weight: s.weight, reps: s.reps }, workoutId: w.id, date: w.startedAt };
        }
      }
    }
  }
  const startMinutes = ws.map((w) => {
    const d = new Date(w.startedAt);
    return d.getHours() * 60 + d.getMinutes();
  });

  // --- Balance
  const mSets = muscleSets(ws, ctx.exMap, cw);
  const prevMSets = muscleSets(prevWs, ctx.exMap, cw);
  const weeks = periodWeeks(period);
  const regionTotal = (ms: Record<Muscle, MuscleSets>) => (Object.keys(REGIONS) as Region[]).reduce((a, r) => a + regionSets(ms, REGIONS[r]), 0);
  const curRegionTotal = regionTotal(mSets);
  const prevRegionTotal = regionTotal(prevMSets);
  const regions = (Object.keys(REGIONS) as Region[]).map((region) => {
    const sets = regionSets(mSets, REGIONS[region]);
    return {
      region,
      sets,
      share: curRegionTotal ? sets / curRegionTotal : 0,
      prevShare: prevRegionTotal ? regionSets(prevMSets, REGIONS[region]) / prevRegionTotal : undefined,
    };
  });
  const ratio = (a: number, b: number) => (a > 0 && b > 0 ? a / b : undefined);
  const targets = { weeklySetTarget: ctx.settings.weeklySetTarget ?? { min: 10, max: 20 }, muscleTargets: ctx.settings.muscleTargets };
  const perWeek = (m: Muscle) => mSets[m].total / weeks;
  const underTarget = MUSCLES.filter((m) => perWeek(m) < targetFor(m, targets).min)
    .map((m) => ({ muscle: m, perWeek: perWeek(m), min: targetFor(m, targets).min }))
    .sort((a, b) => a.perWeek / a.min - b.perWeek / b.min);
  const overTarget = MUSCLES.filter((m) => perWeek(m) > targetFor(m, targets).max)
    .map((m) => ({ muscle: m, perWeek: perWeek(m), max: targetFor(m, targets).max }))
    .sort((a, b) => b.perWeek / b.max - a.perWeek / a.max);

  // --- Consistency
  const weekStarts = periodWeekStarts(full, period.end);
  const buckets: RecapData['buckets'] = [];
  if (ref.kind === 'month') {
    // One bar per week; the odd days before the first week and after the last join their neighbour.
    weekStarts.forEach((wkStart, i) => {
      const b = { start: i === 0 ? full.start : wkStart, end: i === weekStarts.length - 1 ? full.end : weekStarts[i + 1] };
      const bw = ws.filter((w) => w.startedAt >= b.start && w.startedAt < b.end);
      const st = periodStats(bw, 0, 7, c);
      buckets.push({ ...b, workouts: bw.length, sets: st.sets, volumeKg: st.volumeKg });
    });
  } else {
    for (let m = 0; m < 12; m++) {
      const p = monthPeriod(ref.year, m);
      const bw = inP(p);
      const st = periodStats(bw, 0, 30, c);
      buckets.push({ ...p, workouts: bw.length, sets: st.sets, volumeKg: st.volumeKg });
    }
  }
  const trainedWeeks = new Set(ws.map((w) => weekPeriod(w.startedAt).start));
  const trainingDayStarts = [...new Set(ws.map((w) => new Date(w.startedAt).setHours(12, 0, 0, 0)))].sort((a, b) => a - b);
  const gaps = trainingDayStarts.slice(1).map((t, i) => calendarDaysBetween(trainingDayStarts[i], t));

  // --- Strength
  const lifts = liftTrends(ws, prevWs, earlier, c, finished);
  const compared = lifts.filter((l) => l.pct !== undefined);
  const strength = {
    up: compared.filter((l) => l.pct! > STRENGTH_FLAT_PCT).length,
    flat: compared.filter((l) => Math.abs(l.pct!) <= STRENGTH_FLAT_PCT).length,
    down: compared.filter((l) => l.pct! < -STRENGTH_FLAT_PCT).length,
    medianPct: median(compared.map((l) => l.pct!)),
  };

  // --- Rankings against every other month/year, and the recent-months baseline
  const groups = groupPeriods(finished, ref.kind);
  const all = [...groups.entries()].map(([key, gws]) => {
    const r = parseRecapKey(key)!;
    const p = recapPeriod(r);
    const st = key === recapKey(ref) ? cur : periodStats(gws, prsInP(p).length, daysIn({ start: p.start, end: Math.min(p.end, Math.max(p.start, now)) }), c);
    return { key, ref: r, stats: st, rates: key === recapKey(ref) ? curRates : rates(st) };
  });
  const rankings: Ranking[] = [];
  if (cur.workouts > 0) {
    // A period in progress only competes on rates: its totals aren't finished yet.
    if (!partial) {
      for (const k of RANKED_TOTALS) {
        const v = cur[k];
        if (!v) continue;
        rankings.push({ metric: k, rank: 1 + all.filter((a) => a.stats[k] > v).length, of: all.length });
      }
    }
    if (cur.workouts >= MIN_WORKOUTS_FOR_RATES || ref.kind === 'year') {
      const pool = all.filter((a) => a.stats.workouts >= MIN_WORKOUTS_FOR_RATES || ref.kind === 'year');
      for (const k of RANKED_RATES) {
        const v = curRates[k];
        if (v === undefined) continue;
        rankings.push({ metric: k, rank: 1 + pool.filter((a) => (a.rates[k] ?? -Infinity) > v).length, of: pool.length });
      }
    }
  }

  let baseline: RecapData['baseline'];
  if (ref.kind === 'month') {
    const before = all
      .filter((a) => recapPeriod(a.ref).start < full.start)
      .sort((a, b) => recapPeriod(b.ref).start - recapPeriod(a.ref).start)
      .slice(0, 6);
    if (before.length >= 2) {
      const avg = (xs: (number | undefined)[]) => {
        const v = xs.filter((x): x is number => x !== undefined);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
      };
      const r = Object.fromEntries(RATE_KEYS.map((k) => [k, avg(before.map((b) => b.rates[k]))])) as Rates;
      const totals: Partial<Record<TotalKey, number>> = {};
      if (!partial) for (const k of RANKED_TOTALS) totals[k] = avg(before.map((b) => b.stats[k]));
      baseline = { months: before.length, rates: r, totals };
    }
  }

  // --- Highlights: the most notable facts, best first
  const scored: { score: number; h: Highlight; down?: boolean }[] = [];
  const seen = new Set<MetricKey>();
  for (const r of rankings) {
    if (r.of < 3 || r.rank > 3 || (r.rank > 1 && r.of < 5)) continue;
    const value = metricValue(cur, curRates, r.metric)!;
    scored.push({ score: (r.rank === 1 ? 100 : r.rank === 2 ? 60 : 40) + Math.min(r.of, 24) + (RANKED_TOTALS.includes(r.metric as TotalKey) ? 5 : 0), h: { kind: 'rank', ...r, value } });
  }
  const HIGHLIGHT_METRICS: MetricKey[] = ['volumePerSession', 'kgPerRep', 'sessionsPerWeek', 'setsPerSession', 'kgPerMinute', 'volumeKg', 'workouts', 'sets'];
  for (const k of HIGHLIGHT_METRICS) {
    if (partial && RANKED_TOTALS.includes(k as TotalKey)) continue;
    const value = metricValue(cur, curRates, k);
    const pct = pctChange(value, metricValue(prev, prevRates, k));
    if (value !== undefined && pct !== null && Math.abs(pct) >= 10 && prev.workouts >= 2) scored.push({ score: Math.min(Math.abs(pct), 80) / 2 + 10, h: { kind: 'vsPrev', metric: k, pct, value }, down: pct < 0 });
    const avg = baseline && (k in baseline.rates ? baseline.rates[k as RateKey] : baseline.totals[k as TotalKey]);
    const pa = pctChange(value, avg);
    if (baseline && value !== undefined && avg !== undefined && pa !== null && Math.abs(pa) >= 15) scored.push({ score: Math.min(Math.abs(pa), 80) / 2 + 12, h: { kind: 'vsAvg', metric: k, pct: pa, value, avg, months: baseline.months }, down: pa < 0 });
  }
  if (compared.length >= 2 && strength.up > compared.length / 2) scored.push({ score: 50 + strength.up, h: { kind: 'stronger', up: strength.up, of: compared.length } });
  const allTimeBests = lifts.filter((l) => l.allTimeBest).length;
  if (allTimeBests >= 2) scored.push({ score: 45 + allTimeBests, h: { kind: 'allTimeBests', count: allTimeBests } });
  if (weekStarts.length >= 3 && weekStarts.every((w) => trainedWeeks.has(w))) scored.push({ score: 48, h: { kind: 'everyWeek', weeks: weekStarts.length } });
  if (newExercises.length >= 2 && earlier.length > 0) scored.push({ score: 20 + newExercises.length, h: { kind: 'newExercises', count: newExercises.length } });
  const intensity = intensityStats(ws, prevWs, finished, ref, buckets, new Set(prsIn.map((p) => p.workoutId)), c);
  if (intensity && intensity.prevAvg !== undefined && intensity.rated >= 3 && intensity.prevRated >= 3) {
    const delta = intensity.avg - intensity.prevAvg;
    // Harder isn't better or worse, so it never counts as the one decline.
    if (Math.abs(delta) >= 0.8) scored.push({ score: 30 + Math.abs(delta) * 10, h: { kind: 'intensity', avg: intensity.avg, delta } });
  }
  scored.sort((a, b) => b.score - a.score);
  const highlights: Highlight[] = [];
  let downs = 0;
  for (const s of scored) {
    const metric = 'metric' in s.h ? s.h.metric : undefined;
    if (metric && seen.has(metric)) continue;
    if (s.down && downs >= 1) continue;
    if (highlights.length >= 5) break;
    if (metric) seen.add(metric);
    if (s.down) downs++;
    highlights.push(s.h);
  }

  const topMuscleEntry = MUSCLES.map((m) => [m, mSets[m].total] as const).sort((a, b) => b[1] - a[1])[0];
  const topEx = argmax(exSets);
  const topGymEntry = gymCount.size > 1 ? argmax(gymCount) : undefined;

  const data: RecapData = {
    ref,
    period,
    partial,
    prevPeriod,
    cur,
    prev,
    curRates,
    prevRates,
    baseline,
    rankings,
    highlights,
    workouts: cur.workouts,
    totalTimeMs: cur.timeMs,
    sets: cur.sets,
    reps: cur.reps,
    volumeKg: cur.volumeKg,
    change: { workouts: pctChange(cur.workouts, prev.workouts), volume: pctChange(cur.volumeKg, prev.volumeKg), sets: pctChange(cur.sets, prev.sets) },
    prCount: prsIn.length,
    prsByKind,
    prExercises: new Set(prsIn.map((p) => p.exerciseId)).size,
    biggestJump,
    heaviestSet,
    newExercises,
    lifts,
    strength,
    buckets,
    weeksTrained: weekStarts.filter((s) => trainedWeeks.has(s)).length,
    // The week in progress only counts once it's trained or over.
    weeksTotal: weekStarts.filter((s) => trainedWeeks.has(s) || weekPeriod(s).end <= period.end).length,
    longestWeekStreak: longestWeekStreak(ws, period, full.end),
    longestBreakDays: gaps.length ? Math.max(...gaps) - 1 : undefined,
    avgDaysBetween: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : undefined,
    muscleSets: mSets,
    prevMuscleSets: prevMSets,
    weeks,
    regions,
    pushPull: ratio(regionSets(mSets, PUSH), regionSets(mSets, PULL)),
    pushPullSets: { push: regionSets(mSets, PUSH), pull: regionSets(mSets, PULL) },
    prevPushPull: ratio(regionSets(prevMSets, PUSH), regionSets(prevMSets, PULL)),
    upperLower: ratio(regionSets(mSets, UPPER), regionSets(mSets, LOWER)),
    underTarget,
    overTarget,
    repZones: repZones(ws, c),
    prevRepZones: repZones(prevWs, c),
    setTypes,
    avgRpe: rpeSets ? rpeSum / rpeSets : undefined,
    rpeSets,
    intensity,
    topExercise: topEx && { exerciseId: topEx[0], sets: topEx[1] },
    topMuscle: topMuscleEntry && topMuscleEntry[1] > 0 ? { muscle: topMuscleEntry[0], sets: topMuscleEntry[1] } : undefined,
    favouriteDay: argmax(days)?.[0],
    favouriteTime: argmax(times)?.[0],
    usualStart: median(startMinutes),
    longestSession,
    topGym: topGymEntry && { gymId: topGymEntry[0], name: ctx.gyms.find((g) => g.id === topGymEntry[0])?.name ?? 'Unknown gym', workouts: topGymEntry[1] },
    gymsUsed: gymCount.size,
  };

  const ranked = [...exSets.entries()].sort((a, b) => b[1] - a[1]);
  data.topExercises = ranked.slice(0, 10).map(([exerciseId, sets]) => ({ exerciseId, sets }));
  if (ref.kind === 'year') {
    data.monthly = buckets.map((b, month) => ({ month, workouts: b.workouts, volumeKg: b.volumeKg, sets: b.sets }));
    data.monthlyVolume = data.monthly.map(({ month, volumeKg }) => ({ month, volumeKg }));
    const best = data.monthly.reduce<RecapData['bestMonth']>((a, m) => (m.volumeKg > (a?.volumeKg ?? 0) ? { month: m.month, volumeKg: m.volumeKg } : a), undefined);
    data.bestMonth = best;
    const yearAgo = new Date(period.end);
    yearAgo.setFullYear(yearAgo.getFullYear() - 1);
    const nowBest = bestE1RMs(finished.filter((w) => w.startedAt < period.end), c);
    const thenBest = bestE1RMs(finished.filter((w) => w.startedAt < yearAgo.getTime()), c);
    data.vsYearAgo = ranked
      .filter(([id]) => {
        const t = trackingOf(id);
        return t && hasLoadVolume(t) && nowBest.has(id);
      })
      .slice(0, 5)
      .map(([id]) => ({ exerciseId: id, now: nowBest.get(id), then: thenBest.get(id) }));
  }
  return data;
}

/** Every month and year with at least one finished workout, newest first. */
export function availableRecaps(workouts: Workout[]): { months: RecapRef[]; years: RecapRef[] } {
  const months = new Map<string, RecapRef>();
  const years = new Map<number, RecapRef>();
  for (const w of workouts) {
    if (w.finishedAt === undefined) continue;
    const d = new Date(w.startedAt);
    const ref: RecapRef = { kind: 'month', year: d.getFullYear(), month: d.getMonth() };
    months.set(recapKey(ref), ref);
    years.set(d.getFullYear(), { kind: 'year', year: d.getFullYear() });
  }
  const sortKey = (r: RecapRef) => r.year * 12 + (r.month ?? 0);
  return {
    months: [...months.values()].sort((a, b) => sortKey(b) - sortKey(a)),
    years: [...years.values()].sort((a, b) => b.year - a.year),
  };
}

/**
 * One line per month for the Recaps list: workouts and volume, with the
 * change in volume vs the month before (for the month in progress, vs the
 * same days of the month before).
 */
export function monthSummaries(
  workouts: Workout[],
  trackingOf: (id: string) => TrackingType | undefined,
  countWarmups: boolean,
  now = Date.now(),
): Map<string, { workouts: number; volumeKg: number; change: number | null; partial: boolean }> {
  const c: Ctx = { trackingOf, cw: countWarmups };
  const finished = workouts.filter((w) => w.finishedAt !== undefined);
  const groups = groupPeriods(finished, 'month');
  const out = new Map<string, { workouts: number; volumeKg: number; change: number | null; partial: boolean }>();
  for (const [k, ws] of groups) {
    const r = parseRecapKey(k)!;
    const p = recapPeriod(r);
    const partial = now < p.end;
    const prev = prevPeriodOf(r, { start: p.start, end: Math.min(p.end, now) }, partial);
    const s = periodStats(ws, 0, 30, c);
    const ps = periodStats(finished.filter((w) => w.startedAt >= prev.start && w.startedAt < prev.end), 0, 30, c);
    out.set(k, { workouts: s.workouts, volumeKg: s.volumeKg, change: ps.workouts ? pctChange(s.volumeKg, ps.volumeKg) : null, partial });
  }
  return out;
}

export interface DueRecap {
  ref: RecapRef;
  /** Key used to remember a dismissal. */
  dismissKey: string;
  title: string;
}

/**
 * Recap cards to show on the home dashboard:
 * - the previous month's recap throughout the current month (if it had workouts);
 * - in December, "Your YEAR so far";
 * - in January, the previous year's full recap.
 */
export function dueRecaps(workouts: Workout[], now: number, dismissed: string[] = []): DueRecap[] {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = d.getMonth();
  const out: DueRecap[] = [];
  const has = (p: Period) => workouts.some((w) => w.finishedAt !== undefined && w.startedAt >= p.start && w.startedAt < p.end);

  if (m === 11 && has(yearPeriod(y))) out.push({ ref: { kind: 'year', year: y }, dismissKey: `yearsofar:${y}`, title: `Your ${y} so far` });
  if (m === 0 && has(yearPeriod(y - 1))) out.push({ ref: { kind: 'year', year: y - 1 }, dismissKey: `year:${y - 1}`, title: `Your ${y - 1} in lifting` });
  const prevMonth: RecapRef = m === 0 ? { kind: 'month', year: y - 1, month: 11 } : { kind: 'month', year: y, month: m - 1 };
  if (has(recapPeriod(prevMonth))) out.push({ ref: prevMonth, dismissKey: `month:${recapKey(prevMonth)}`, title: recapTitle(prevMonth, now) });
  return out.filter((r) => !dismissed.includes(r.dismissKey));
}
