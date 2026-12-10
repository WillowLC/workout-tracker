// Small numbers for the Workout tab tiles: this week's days, the week streak,
// weekly volume, push : pull, time trained, your usual start time and the
// muscles that have rested longest. All take `now` so they're testable.
import type { Exercise, Muscle, TrackingType, Workout } from './types';
import { calendarDaysBetween, inPeriod, lastTrained, muscleSets, weekPeriod, type Period } from './muscles';
import { PULL, PUSH } from './recap';
import { workoutVolume } from './records';
import { workoutDurationMs } from './duration';

const finished = (ws: Workout[]) => ws.filter((w) => w.finishedAt !== undefined);

export interface WeekDay {
  /** Local midnight of the day. */
  start: number;
  trained: boolean;
  today: boolean;
  future: boolean;
}

/** Monday to Sunday of the current week: which days had a finished workout. */
export function weekDays(workouts: Workout[], now: number): WeekDay[] {
  const wk = weekPeriod(now);
  const todayStart = new Date(now).setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(wk.start);
    d.setDate(d.getDate() + i);
    const start = d.getTime();
    const end = new Date(d).setDate(d.getDate() + 1);
    return {
      start,
      trained: workouts.some((w) => w.finishedAt !== undefined && w.startedAt >= start && w.startedAt < end),
      today: start === todayStart,
      future: start > todayStart,
    };
  });
}

/**
 * Consecutive Monday-to-Sunday weeks with at least one workout, up to this
 * week. A week in progress without a workout yet doesn't break the streak.
 * `recent` is whether each of the last `show` weeks was trained, oldest first.
 */
export function weekStreak(workouts: Workout[], now: number, show = 14): { weeks: number; recent: boolean[]; thisWeek: boolean } {
  const trained = new Set(finished(workouts).filter((w) => w.startedAt <= now).map((w) => weekPeriod(w.startedAt).start));
  const thisWeek = trained.has(weekPeriod(now).start);
  let weeks = 0;
  for (let i = thisWeek ? 0 : -1; trained.has(weekPeriod(now, i).start); i--) weeks++;
  const recent = Array.from({ length: show }, (_, i) => trained.has(weekPeriod(now, i - show + 1).start));
  return { weeks, recent, thisWeek };
}

/** Volume (kg) in each of the last `weeks` weeks, oldest first; the last is this week so far. */
export function weeklyVolumes(
  workouts: Workout[],
  trackingOf: (id: string) => TrackingType | undefined,
  countWarmups: boolean,
  now: number,
  weeks = 8,
): { start: number; kg: number }[] {
  const out = Array.from({ length: weeks }, (_, i) => ({ start: weekPeriod(now, i - weeks + 1).start, kg: 0 }));
  const end = weekPeriod(now).end;
  for (const w of finished(workouts)) {
    if (w.startedAt < out[0].start || w.startedAt >= end) continue;
    const i = out.findIndex((x, j) => w.startedAt >= x.start && (j === out.length - 1 || w.startedAt < out[j + 1].start));
    if (i >= 0) out[i].kg += workoutVolume(w, trackingOf, countWarmups);
  }
  return out;
}

/** Sets for push muscles and pull muscles in a period (same rule as the recap's ratio). */
export function pushPullSets(workouts: Workout[], exMap: Map<string, Exercise>, countWarmups: boolean, period: Period): { push: number; pull: number } {
  const ms = muscleSets(workouts, exMap, countWarmups, period);
  const sum = (list: Muscle[]) => list.reduce((a, m) => a + ms[m].total, 0);
  return { push: sum(PUSH), pull: sum(PULL) };
}

export type PushPullBalance = 'balanced' | 'push' | 'pull';
/** Within 20% either way counts as balanced. */
export function pushPullBalance(push: number, pull: number): PushPullBalance {
  if (!pull) return 'push';
  const r = push / pull;
  return r > 1.25 ? 'push' : r < 0.8 ? 'pull' : 'balanced';
}

/** Total time trained in a period and the number of sessions. */
export function timeTrained(workouts: Workout[], period: Period): { ms: number; sessions: number } {
  let ms = 0;
  let sessions = 0;
  for (const w of finished(workouts)) {
    if (!inPeriod(w.startedAt, period)) continue;
    ms += workoutDurationMs(w);
    sessions++;
  }
  return { ms, sessions };
}

/**
 * When you usually start: the median start time (minutes after midnight,
 * rounded to 5) of the last 90 days' workouts, and the weekday you train most
 * (0 = Monday) when one clearly leads. Needs three workouts.
 */
export function usualStart(workouts: Workout[], now: number): { minutes: number; weekday?: number; n: number } | undefined {
  const ws = finished(workouts).filter((w) => w.startedAt <= now && now - w.startedAt <= 90 * 86_400_000);
  if (ws.length < 3) return undefined;
  const mins = ws.map((w) => { const d = new Date(w.startedAt); return d.getHours() * 60 + d.getMinutes(); }).sort((a, b) => a - b);
  const mid = mins.length >> 1;
  const median = mins.length % 2 ? mins[mid] : (mins[mid - 1] + mins[mid]) / 2;
  const counts = Array<number>(7).fill(0);
  for (const w of ws) counts[(new Date(w.startedAt).getDay() + 6) % 7]++;
  const top = Math.max(...counts);
  const leaders = counts.filter((c) => c === top).length;
  return { minutes: (Math.round(median / 5) * 5) % 1440, weekday: leaders === 1 && top >= 2 ? counts.indexOf(top) : undefined, n: ws.length };
}

/** Muscles grouped the way you'd name them in the gym (heads of a muscle together). */
export const REST_GROUPS: { label: string; muscles: Muscle[] }[] = [
  { label: 'Chest', muscles: ['chest_upper', 'chest_mid', 'chest_lower'] },
  { label: 'Front delts', muscles: ['front_delts'] },
  { label: 'Side delts', muscles: ['side_delts'] },
  { label: 'Rear delts', muscles: ['rear_delts'] },
  { label: 'Lats', muscles: ['lats'] },
  { label: 'Upper back', muscles: ['upper_back'] },
  { label: 'Traps', muscles: ['traps'] },
  { label: 'Lower back', muscles: ['lower_back'] },
  { label: 'Biceps', muscles: ['biceps_long', 'biceps_short', 'brachialis'] },
  { label: 'Triceps', muscles: ['triceps_long', 'triceps_lateral'] },
  { label: 'Forearms', muscles: ['forearms'] },
  { label: 'Abs', muscles: ['abs'] },
  { label: 'Obliques', muscles: ['obliques'] },
  { label: 'Quads', muscles: ['quads'] },
  { label: 'Hamstrings', muscles: ['hamstrings'] },
  { label: 'Glutes', muscles: ['glutes'] },
  { label: 'Adductors', muscles: ['adductors'] },
  { label: 'Abductors', muscles: ['abductors'] },
  { label: 'Calves', muscles: ['calves'] },
];

/**
 * The muscle groups you train regularly (at least once in the last 4 weeks)
 * that have rested longest, with full days since.
 */
export function mostRested(workouts: Workout[], exMap: Map<string, Exercise>, now: number, limit = 3): { label: string; muscles: Muscle[]; days: number }[] {
  const last = lastTrained(workouts, exMap, now + 1);
  const out: { label: string; muscles: Muscle[]; days: number }[] = [];
  for (const g of REST_GROUPS) {
    const ts = Math.max(0, ...g.muscles.map((m) => last[m] ?? 0));
    if (!ts) continue;
    const days = calendarDaysBetween(ts, now);
    if (days > 28) continue;
    out.push({ label: g.label, muscles: g.muscles, days });
  }
  return out.sort((a, b) => b.days - a.days).slice(0, limit);
}

/** "2h 05", "45 min". */
export function formatTrainingTime(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}`;
}

/** A big weight split for display: "21.4" + "k", "1.2" + "M", "845". */
export function compactWeight(v: number): { num: string; suffix: string } {
  const f = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: x < 10 ? 1 : x < 100 ? 1 : 0 });
  if (v >= 1e9) return { num: f(v / 1e9), suffix: 'B' };
  if (v >= 1e6) return { num: f(v / 1e6), suffix: 'M' };
  if (v >= 1e4) return { num: f(v / 1e3), suffix: 'k' };
  return { num: Math.round(v).toLocaleString('en-US'), suffix: '' };
}
