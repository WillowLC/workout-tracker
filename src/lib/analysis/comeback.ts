// Comeback cues (docs/feature-plan.md, Phase 8): breaks in training, how you
// restarted after past breaks, and the factor to suggest after this one.
//
// Two parts:
// - comebackHistory(): the heavy part, from prepareAnalysis (gym-adjusted,
//   suspects removed). Every past break and, per lift, the baseline before it,
//   the restart ratio and the sessions it took to get back. Computed off the
//   active-workout render path (lib/comebackCache) and exposed for Phase 10B.
// - workoutComeback(): the cheap part, run when a workout is open: the break
//   before it, and per exercise the gap and the factor to suggest.
//
// Nothing here is stored: like the PR table, it is all derived from history.
import type { BodyweightEntry, DayNote, DayNoteCategory, Exercise, Workout } from '../../domain/types';
import { DAY_NOTE_CATEGORIES, isoToNoon, noteCategory } from '../../domain/dayNotes';
import {
  BACK_TO_BASELINE, BREAK_MIN_DAYS, COMEBACK_AFTER_DAYS, COMEBACK_BASELINE_SESSIONS, COMEBACK_BEFORE_DAYS,
  COMEBACK_DEFAULTS, COMEBACK_ILLNESS_OR_INJURY, COMEBACK_LENGTH_GROUPS, COMEBACK_MIN_BREAKS, COMEBACK_MIN_OBSERVATIONS,
  COMEBACK_TRACK_WEEKS, LIFT_BREAK_MIN_DAYS,
} from './config';
import { localDay, prepareAnalysis, selectAnalysisWorkouts, type AnalysisSource, type GymFactor } from './sessions';
import { median } from './stats';
import { checkCount, checkFinite, checkRate, guardItem } from './invariants';

export type ReasonGroup = 'illness' | 'other';

/** Sick and injured count as illness or injury; every other reason (or none) doesn't. */
export const reasonGroup = (r: DayNoteCategory | undefined): ReasonGroup => (r === 'sick' || r === 'injured' ? 'illness' : 'other');

/** Personal-factor group of a break length: 0 = 10–20 days, 1 = 21–41, 2 = 42+; -1 = not a break. */
export function lengthGroup(days: number): number {
  let g = -1;
  COMEBACK_LENGTH_GROUPS.forEach((min, i) => {
    if (days >= min) g = i;
  });
  return g;
}

/** "10–20", "21–41", "42+" days. */
export function lengthGroupLabel(g: number): string {
  const lo = COMEBACK_LENGTH_GROUPS[g];
  const next = COMEBACK_LENGTH_GROUPS[g + 1];
  return next === undefined ? `${lo}+` : `${lo}–${next - 1}`;
}

/** The cautious default factor for a break of `days` (rounded to whole percent). */
export function defaultComebackFactor(days: number, reason?: DayNoteCategory): number {
  let f = 1;
  for (const row of COMEBACK_DEFAULTS) if (days >= row.minDays) f = row.factor;
  if (f < 1 && reasonGroup(reason) === 'illness') f += COMEBACK_ILLNESS_OR_INJURY;
  return Math.round(f * 100) / 100;
}

/** The days strictly between two workout days, as [first, last] day numbers (local days). */
const gapRange = (lastDay: number, returnDay: number): [number, number] => [lastDay + 1, returnDay - 1];

const PRIORITY: DayNoteCategory[] = ['injured', 'sick', ...DAY_NOTE_CATEGORIES.map((c) => c.id).filter((c) => c !== 'injured' && c !== 'sick')];

/**
 * Reason for a break: the day-note category covering the most days of the gap
 * (the days between the last workout and the return, both excluded). Ties go
 * to injury, then illness (the more cautious factor), then the category order.
 * Undefined when no categorised note covers any of those days.
 */
export function gapReason(notes: readonly DayNote[], lastDay: number, returnDay: number): DayNoteCategory | undefined {
  const [first, last] = gapRange(lastDay, returnDay);
  if (last < first) return undefined;
  const days = new Map<DayNoteCategory, Set<number>>();
  for (const n of notes) {
    const c = noteCategory(n);
    if (!c) continue;
    const from = Math.max(first, localDay(isoToNoon(n.from)));
    const to = Math.min(last, localDay(isoToNoon(n.to)));
    if (to < from) continue;
    const set = days.get(c) ?? new Set<number>();
    for (let d = from; d <= to; d++) set.add(d);
    days.set(c, set);
  }
  let best: DayNoteCategory | undefined;
  for (const c of PRIORITY) {
    const n = days.get(c)?.size ?? 0;
    if (n > 0 && (best === undefined || n > days.get(best)!.size)) best = c;
  }
  return best;
}

export interface LiftComeback {
  exerciseId: string;
  /** Median gym-adjusted session performance of the baseline sessions (kg). */
  baselineKg: number;
  /** The baseline sessions' workouts, oldest first (up to COMEBACK_BASELINE_SESSIONS within COMEBACK_BEFORE_DAYS). */
  baselineWorkoutIds: string[];
  /** First session after the break, if within COMEBACK_AFTER_DAYS of the return. */
  firstAfter?: { workoutId: string; day: number; valueKg: number };
  /** firstAfter ÷ baseline. */
  restartRatio?: number;
  /** Sessions until performance ≥ BACK_TO_BASELINE × baseline (1 = back in the first one); undefined = not yet. */
  sessionsToReturn?: number;
  /** The session that got back. */
  backAt?: { workoutId: string; at: number };
  /** Sessions of the lift in the tracking window (return day up to COMEBACK_TRACK_WEEKS, or the next break). */
  sessionsTracked: number;
}

export interface ComebackBreak {
  /** Local day numbers (see localDay) of the last workout before and the first one after. */
  lastDay: number;
  returnDay: number;
  lastWorkoutId: string;
  returnWorkoutId: string;
  returnAt: number;
  /** returnDay − lastDay. */
  gapDays: number;
  reason?: DayNoteCategory;
  /** Tracking ends before this day: COMEBACK_TRACK_WEEKS after the return, or the next return. */
  trackUntilDay: number;
  /** Reliable lifts trained in the COMEBACK_BEFORE_DAYS before the break (those with a baseline). */
  lifts: LiftComeback[];
}

export interface ComebackFactor {
  /** Fraction of last time's weights, rounded to whole percent (0.92). Never above 1. */
  factor: number;
  source: 'personal' | 'default';
  gapDays: number;
  reason?: DayNoteCategory;
  /** Personal only: how many past breaks and lift restarts it is the median of. */
  breaks?: number;
  observations?: number;
}

export interface ComebackHistory {
  source: AnalysisSource;
  breaks: ComebackBreak[];
  /** Factor for a break of `gapDays` with this reason: personal when the matching group has enough history. */
  factorFor: (gapDays: number, reason?: DayNoteCategory) => ComebackFactor;
}

export interface ComebackInput {
  workouts: readonly Workout[];
  exercises: ReadonlyMap<string, Pick<Exercise, 'id' | 'trackingType' | 'equipment'>>;
  countWarmups: boolean;
  dayNotes: readonly DayNote[];
  bodyweightEntries?: readonly BodyweightEntry[];
  /** Gym calibration (Phase 7A), so machine baselines at different gyms compare. */
  gymFactor?: GymFactor;
}

/** Every past break and how each lift came back from it. */
export function comebackHistory(input: ComebackInput): ComebackHistory {
  const data = prepareAnalysis({
    workouts: input.workouts,
    exercises: input.exercises,
    countWarmups: input.countWarmups,
    gymFactor: input.gymFactor,
    bodyweightEntries: input.bodyweightEntries,
  });
  const ws = data.workouts;
  const days = ws.map((w) => localDay(w.startedAt));
  const raw: { i: number; lastDay: number; returnDay: number }[] = [];
  for (let i = 1; i < ws.length; i++) {
    if (days[i] - days[i - 1] >= BREAK_MIN_DAYS) raw.push({ i, lastDay: days[i - 1], returnDay: days[i] });
  }

  const breaks: ComebackBreak[] = raw.map((b, k) => {
    const next = raw[k + 1];
    const trackUntilDay = Math.min(b.returnDay + COMEBACK_TRACK_WEEKS * 7, next ? next.returnDay : Infinity);
    const lifts: LiftComeback[] = [];
    for (const lift of data.lifts.values()) {
      if (!lift.reliable) continue;
      const before = lift.sessions.filter((s) => s.day <= b.lastDay && s.day > b.lastDay - COMEBACK_BEFORE_DAYS);
      if (!before.length) continue;
      const base = before.slice(-COMEBACK_BASELINE_SESSIONS);
      const baselineKg = median(base.map((s) => s.valueKg));
      if (!(baselineKg > 0)) continue;
      const after = lift.sessions.filter((s) => s.day >= b.returnDay && s.day < trackUntilDay);
      const out: LiftComeback = { exerciseId: lift.exerciseId, baselineKg, baselineWorkoutIds: base.map((s) => s.workoutId), sessionsTracked: after.length };
      const first = after[0];
      if (first && first.day < b.returnDay + COMEBACK_AFTER_DAYS) {
        out.firstAfter = { workoutId: first.workoutId, day: first.day, valueKg: first.valueKg };
        out.restartRatio = first.valueKg / baselineKg;
      }
      const back = after.findIndex((s) => s.valueKg >= BACK_TO_BASELINE * baselineKg - 1e-9);
      if (back >= 0) {
        out.sessionsToReturn = back + 1;
        out.backAt = { workoutId: after[back].workoutId, at: after[back].at };
      }
      // Invariants: a number that fails is left out (and logged), never shown or used.
      const ok = guardItem('comeback.lift', [
        ...checkFinite('baselineKg', baselineKg),
        ...(out.restartRatio !== undefined ? checkFinite('restartRatio', out.restartRatio) : []),
        ...(out.sessionsToReturn !== undefined ? checkCount('sessionsToReturn', out.sessionsToReturn) : []),
      ]);
      if (ok) lifts.push(out);
    }
    lifts.sort((x, y) => (x.exerciseId < y.exerciseId ? -1 : 1));
    return {
      lastDay: b.lastDay,
      returnDay: b.returnDay,
      lastWorkoutId: ws[b.i - 1].id,
      returnWorkoutId: ws[b.i].id,
      returnAt: ws[b.i].startedAt,
      gapDays: b.returnDay - b.lastDay,
      reason: gapReason(input.dayNotes, b.lastDay, b.returnDay),
      trackUntilDay,
      lifts,
    };
  });

  return { source: data.source, breaks, factorFor: (gapDays, reason) => chooseFactor(breaks, gapDays, reason) };
}

/**
 * Personal factor (median restart ratio of past breaks in the same length and
 * reason group, with at least COMEBACK_MIN_BREAKS breaks and
 * COMEBACK_MIN_OBSERVATIONS lift restarts), else the cautious default. Capped
 * at 1: a suggestion never goes above last time's weights.
 */
export function chooseFactor(breaks: readonly ComebackBreak[], gapDays: number, reason?: DayNoteCategory): ComebackFactor {
  const g = lengthGroup(gapDays);
  const group = reasonGroup(reason);
  const fallback: ComebackFactor = { factor: defaultComebackFactor(gapDays, reason), source: 'default', gapDays, ...(reason ? { reason } : {}) };
  if (g < 0) return fallback;
  const ratios: number[] = [];
  let count = 0;
  for (const b of breaks) {
    if (lengthGroup(b.gapDays) !== g || reasonGroup(b.reason) !== group) continue;
    const rs = b.lifts.map((l) => l.restartRatio).filter((r): r is number => r !== undefined);
    if (!rs.length) continue;
    count++;
    ratios.push(...rs);
  }
  if (count < COMEBACK_MIN_BREAKS || ratios.length < COMEBACK_MIN_OBSERVATIONS) return fallback;
  const m = median(ratios);
  if (!guardItem('comeback.factor', checkRate('comebackFactor', m))) return fallback;
  return { factor: Math.min(1, Math.round(m * 100) / 100), source: 'personal', gapDays, ...(reason ? { reason } : {}), breaks: count, observations: ratios.length };
}

/** The break before a workout: days since the last finished workout, and why. */
export interface CurrentBreak {
  gapDays: number;
  lastDay: number;
  day: number;
  reason?: DayNoteCategory;
}

export interface LiftComebackCue {
  /** Days since this exercise was last done (analysis workouts). */
  gapDays: number;
  reason?: DayNoteCategory;
  factor: ComebackFactor;
  /** 'workout': part of a whole-workout comeback (the banner); 'lift': only this exercise had a long break. */
  kind: 'workout' | 'lift';
}

export interface WorkoutComeback {
  /** Set when the workout comes BREAK_MIN_DAYS or more after the last finished one. */
  break?: CurrentBreak & { factor: ComebackFactor };
  /** Exercises that get a comeback suggestion. */
  lifts: Map<string, LiftComebackCue>;
}

/**
 * The cheap, per-workout part: the break before a workout starting at
 * `startedAt` and, for each of its exercises, whether it gets a comeback cue.
 * In a comeback workout, every exercise done before gets one (its own gap and
 * factor, so a lift skipped even longer gets a lower one); otherwise only
 * exercises not done for LIFT_BREAK_MIN_DAYS or more. Uses the same real /
 * demo workout rule as all v2 analysis.
 */
export function workoutComeback(opts: {
  startedAt: number;
  workoutId?: string;
  history: readonly Workout[];
  exerciseIds: readonly string[];
  dayNotes: readonly DayNote[];
  factorFor: ComebackHistory['factorFor'];
}): WorkoutComeback {
  const day = localDay(opts.startedAt);
  const ws = selectAnalysisWorkouts(opts.history).workouts.filter((w) => w.id !== opts.workoutId && w.startedAt < opts.startedAt);
  const lifts = new Map<string, LiftComebackCue>();
  const last = ws[ws.length - 1];
  if (!last) return { lifts };
  const lastDay = localDay(last.startedAt);
  const gapAll = day - lastDay;
  const brk = gapAll >= BREAK_MIN_DAYS ? { gapDays: gapAll, lastDay, day, reason: gapReason(opts.dayNotes, lastDay, day) } : undefined;

  const wanted = new Set(opts.exerciseIds);
  const lastOf = new Map<string, number>();
  for (let i = ws.length - 1; i >= 0 && lastOf.size < wanted.size; i--) {
    for (const we of ws[i].exercises) {
      if (wanted.has(we.exerciseId) && !lastOf.has(we.exerciseId) && we.sets.some((s) => s.completed)) lastOf.set(we.exerciseId, localDay(ws[i].startedAt));
    }
  }
  for (const [id, d] of lastOf) {
    const gap = day - d;
    if (!(brk ? gap >= BREAK_MIN_DAYS : gap >= LIFT_BREAK_MIN_DAYS)) continue;
    const reason = brk && gap === brk.gapDays ? brk.reason : gapReason(opts.dayNotes, d, day);
    lifts.set(id, { gapDays: gap, ...(reason ? { reason } : {}), factor: opts.factorFor(gap, reason), kind: brk ? 'workout' : 'lift' });
  }
  return { ...(brk ? { break: { ...brk, factor: opts.factorFor(brk.gapDays, brk.reason) } } : {}), lifts };
}

/** Comeback progress after a finished workout: how many tracked lifts are back. */
export interface ComebackProgress {
  back: number;
  total: number;
  gapDays: number;
}

/**
 * The summary line for a finished workout in a comeback period (from the
 * return until every tracked lift is back, or COMEBACK_TRACK_WEEKS): lifts back
 * to BACK_TO_BASELINE of their baseline as of this workout. Undefined outside
 * a comeback period, when nothing is tracked, or when every lift was already
 * back before this workout.
 */
export function comebackProgress(history: Pick<ComebackHistory, 'breaks'>, workout: Pick<Workout, 'id' | 'startedAt'>): ComebackProgress | undefined {
  const day = localDay(workout.startedAt);
  const b = [...history.breaks].reverse().find((x) => x.returnDay <= day);
  if (!b || day >= b.trackUntilDay || !b.lifts.length) return undefined;
  const backBy = (at: number) => b.lifts.filter((l) => l.backAt && l.backAt.at <= at).length;
  const total = b.lifts.length;
  const back = backBy(workout.startedAt);
  // Already all back before this workout: the comeback is over.
  if (backBy(workout.startedAt - 1) === total) return undefined;
  return { back, total, gapDays: b.gapDays };
}
