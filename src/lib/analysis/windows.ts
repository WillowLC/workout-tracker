// Training windows and progress rates for "What works for you"
// (docs/feature-plan.md, Phase 10A).
//
// Windows are consecutive 28-day blocks starting on the Monday on or before
// the first analysed workout. The window still in progress is dropped, and so
// is any window that contains a break, a day noted sick or injured, or too few
// workouts. A lift's progress rate in a window is the Theil–Sen slope of
// ln(session performance) against days, using only that window's sessions, so
// rep-range changes between windows don't bias it.
import type { DayNote, Workout } from '../../domain/types';
import { isoToNoon, noteCategory } from '../../domain/dayNotes';
import { BREAK_MIN_DAYS, DAYS_PER_MONTH, WINDOW_DAYS, WINDOW_MIN_SESSIONS, WINDOW_MIN_WORKOUTS } from './config';
import { localDay } from './sessions';
import { theilSen } from './stats';

/** Why a window (or a window for one muscle or lift) was left out. */
export type WindowDropReason =
  | 'in-progress'
  | 'break'
  | 'sick-or-injured'
  | 'few-workouts'
  /** For one muscle or lift: fewer than WINDOW_MIN_SESSIONS sessions to measure progress. */
  | 'few-sessions'
  /** For one lift: no rep range had REP_RANGE_DOMINANT_SHARE of the working sets. */
  | 'mixed-reps';

export interface TrainingWindow {
  /** 0 for the first window. */
  index: number;
  /** Local day numbers (see localDay): first day, and the day after the last. */
  startDay: number;
  endDay: number;
  /** The window's analysed workouts, oldest first. */
  workouts: Workout[];
  /** Undefined = usable. */
  dropped?: WindowDropReason;
}

/** Day of the week of a local day number, Monday = 0 (1 Jan 1970 was a Thursday). */
const mondayIndex = (day: number) => (((day + 3) % 7) + 7) % 7;

/** Local midnight (ms) of a local day number. */
export function dayStartMs(day: number): number {
  const u = new Date(day * 86_400_000);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()).getTime();
}

export interface WindowInput {
  /** Analysed workouts (finished, real or demo), oldest first: see selectAnalysisWorkouts. */
  workouts: readonly Workout[];
  dayNotes: readonly DayNote[];
  /** Now (ms): the window containing today is in progress. */
  now: number;
}

/**
 * Split the history into 28-day windows and mark the ones to leave out.
 * Windows run from the Monday on or before the first workout to the window
 * holding the last workout (or today, if that is later and has workouts).
 */
export function trainingWindows({ workouts, dayNotes, now }: WindowInput): TrainingWindow[] {
  if (!workouts.length) return [];
  const days = workouts.map((w) => localDay(w.startedAt));
  const first = days[0] - mondayIndex(days[0]);
  const today = localDay(now);
  const lastDay = days[days.length - 1];

  // Gaps of BREAK_MIN_DAYS or more between workouts: the days strictly between.
  const gaps: [number, number][] = [];
  for (let i = 1; i < days.length; i++) if (days[i] - days[i - 1] >= BREAK_MIN_DAYS) gaps.push([days[i - 1] + 1, days[i] - 1]);
  // Days noted sick or injured.
  const unwell: [number, number][] = [];
  for (const n of dayNotes) {
    const c = noteCategory(n);
    if (c === 'sick' || c === 'injured') unwell.push([localDay(isoToNoon(n.from)), localDay(isoToNoon(n.to))]);
  }
  const overlaps = (ranges: [number, number][], start: number, end: number) => ranges.some(([a, b]) => a < end && b >= start);

  const out: TrainingWindow[] = [];
  let wi = 0;
  for (let index = 0; ; index++) {
    const startDay = first + index * WINDOW_DAYS;
    if (startDay > lastDay) break;
    const endDay = startDay + WINDOW_DAYS;
    const ws: Workout[] = [];
    while (wi < workouts.length && days[wi] < endDay) ws.push(workouts[wi++]);
    let dropped: WindowDropReason | undefined;
    if (today < endDay) dropped = 'in-progress';
    else if (overlaps(gaps, startDay, endDay)) dropped = 'break';
    else if (overlaps(unwell, startDay, endDay)) dropped = 'sick-or-injured';
    else if (ws.length < WINDOW_MIN_WORKOUTS) dropped = 'few-workouts';
    out.push({ index, startDay, endDay, workouts: ws, dropped });
  }
  return out;
}

/** A slope of ln(value) per day as percent per month. */
export const monthlyPercent = (slopePerDay: number) => (Math.exp(slopePerDay * DAYS_PER_MONTH) - 1) * 100;

/**
 * Progress rate (% a month) of one lift's sessions in one window: Theil–Sen
 * slope of ln(value) against local day. Undefined with fewer than
 * WINDOW_MIN_SESSIONS sessions or no slope (all on one day).
 */
export function progressRate(sessions: readonly { day: number; valueKg: number }[]): number | undefined {
  if (sessions.length < WINDOW_MIN_SESSIONS) return undefined;
  const { slope } = theilSen(
    sessions.map((s) => s.day),
    sessions.map((s) => Math.log(s.valueKg)),
  );
  if (!Number.isFinite(slope)) return undefined;
  const rate = monthlyPercent(slope);
  return Number.isFinite(rate) ? rate : undefined;
}
