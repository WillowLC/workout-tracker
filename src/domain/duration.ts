// How long a workout really took, and spotting one that was left open.
//
// A workout left running overnight would otherwise count as a 20-hour
// session in every stat. The last checked-off set is the best evidence of
// when training actually stopped.
import type { Workout } from './types';

/** Idle time after the last set beyond which the rest is ignored in stats. */
export const IDLE_TAIL_MS = 60 * 60_000;
/** Time added after the last set when finishing a forgotten workout. */
export const FINISH_GRACE_MS = 60_000;
/** An open workout with no checked-off set for this long counts as forgotten. */
export const STALE_AFTER_MS = 3 * 60 * 60_000;
/** Gap between sets checked off while catching up a forgotten workout. */
export const BACKFILL_SET_MS = 2 * 60_000;

/** When the last set was checked off, or undefined if none was (or the times are unusable). */
export function lastActivityAt(w: Workout): number | undefined {
  let last: number | undefined;
  for (const we of w.exercises) {
    for (const s of we.sets) {
      if (!s.completed || s.completedAt === undefined || s.completedAt < w.startedAt) continue;
      if (last === undefined || s.completedAt > last) last = s.completedAt;
    }
  }
  return last;
}

/**
 * Duration used in stats: finish minus start, except that a long idle tail
 * (finished more than an hour after the last set) ends shortly after the last set.
 */
export function workoutDurationMs(w: Workout): number {
  const end = w.finishedAt ?? w.startedAt;
  const raw = Math.max(0, end - w.startedAt);
  const last = lastActivityAt(w);
  if (last === undefined || end - last <= IDLE_TAIL_MS) return raw;
  return Math.max(0, Math.min(raw, last + FINISH_GRACE_MS - w.startedAt));
}

export interface StaleWorkout {
  /** Time since the last checked-off set (or since the start if none). */
  idleMs: number;
  lastActivityAt?: number;
  /** Suggested finish time: just after the last set. Undefined when no set was checked off. */
  finishAt?: number;
}

/**
 * Catching up a forgotten workout (Workout.backfillFrom is set): the time to
 * stamp on the next set checked off, 2 minutes after the latest set so far
 * (or after the point catching up started from). So sets you forgot to log
 * read as if you did them right after the last one you did log.
 */
export function backfillTime(w: Workout): number {
  return Math.max(w.backfillFrom ?? w.startedAt, lastActivityAt(w) ?? w.startedAt) + BACKFILL_SET_MS;
}

/** When a workout being caught up ends: 1 minute after its last set (never in the future). */
export function backfillFinishAt(w: Workout, now: number): number {
  return Math.min(now, (lastActivityAt(w) ?? w.backfillFrom ?? w.startedAt) + FINISH_GRACE_MS);
}

/** An open workout that looks forgotten, or undefined if it still looks active. */
export function staleWorkout(w: Workout, now: number): StaleWorkout | undefined {
  if (w.finishedAt !== undefined) return undefined;
  const last = lastActivityAt(w);
  const idleMs = now - (last ?? w.startedAt);
  if (idleMs < STALE_AFTER_MS) return undefined;
  return { idleMs, lastActivityAt: last, finishAt: last === undefined ? undefined : Math.min(now, last + FINISH_GRACE_MS) };
}
