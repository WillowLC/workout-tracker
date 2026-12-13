// Race your last session (docs/feature-plan.md, Phase 9): a running comparison
// with the last time you did this workout. Pure and cheap (one scan of the
// history to find the compared workout, one pass over the sets), so the active
// workout can recompute it on every change.
//
// Reads the existing rules, never changes them: working sets are `countsInStats`,
// volume is `setVolume` (the same numbers as the summary), and sets are matched
// by position the way PREVIOUS matches them (domain/previous.ts): warm-ups to
// warm-ups, every other set to last time's non-warm-up sets.
import type { TrackingType, Workout, WorkoutSet } from './types';
import { countsInStats } from './sets';
import { hasLoadVolume, setVolume } from './records';
import { sortedExercises } from './superset';
import { convertKg } from './gymConversion';

/**
 * The workout to race: the most recent finished workout from the same template
 * that started before this one; if there is none, the workout this one repeats
 * ("Repeat workout"). Undefined: no comparison for this workout.
 */
export function comparedWorkout(
  w: Pick<Workout, 'id' | 'startedAt' | 'templateId' | 'repeatOf'>,
  workouts: readonly Workout[],
): Workout | undefined {
  const earlier = (x: Workout) => x.finishedAt !== undefined && x.id !== w.id && x.startedAt < w.startedAt;
  if (w.templateId) {
    let best: Workout | undefined;
    for (const x of workouts) if (x.templateId === w.templateId && earlier(x) && (!best || x.startedAt > best.startedAt)) best = x;
    if (best) return best;
  }
  if (w.repeatOf) {
    const x = workouts.find((y) => y.id === w.repeatOf);
    if (x && earlier(x)) return x;
  }
  return undefined;
}

export interface RaceExerciseInfo {
  tracking: TrackingType;
  /** Gym calibration applies (weight & reps on a machine, cable or Smith machine). */
  eligible: boolean;
  /** For rounding a converted weight, as the ghosts are. */
  stepKg: number;
}

export interface RaceInput {
  workout: Workout;
  compared: Workout;
  /** Undefined (a deleted exercise): weight & reps, never converted. */
  infoOf: (exerciseId: string) => RaceExerciseInfo | undefined;
  countWarmups: boolean;
  /** Gym factor from gym `from` to gym `to` (calibration); undefined = not confident, don't convert. */
  factor?: (exerciseId: string, from: string, to: string) => number | undefined;
}

export interface RaceResult {
  comparedId: string;
  comparedName: string;
  /** Today's completed working sets that have a matching set last time. */
  matched: number;
  /** Of those, how many beat their match. */
  beat: number;
  /** Today's completed working sets with no match (more sets, or a new exercise). Not in the percentage. */
  extra: number;
  /** Volume of the matched sets (kg; weight & reps and weighted bodyweight only), today and last time. */
  todayKg: number;
  lastKg: number;
  /** (today − last) / last over the matched sets; undefined when last time's matched volume is 0. */
  change?: number;
  /** IDs of today's sets that beat last time. */
  beaten: ReadonlySet<string>;
  /** Exercises left out: last time was at another gym and there is no confident gym factor. */
  notConverted: string[];
}

/** Weights closer than this are the same (unit conversions, rounding). */
const SAME_KG = 0.01;

/**
 * Did `today` beat `last`? More load at the same or more reps, or more reps at
 * the same or more load (assisted: less assistance counts as more load). Reps
 * only: more reps. Time: longer. Distance: further in no more time, or the
 * same distance faster.
 */
export function beatsLast(today: WorkoutSet, last: WorkoutSet, t: TrackingType): boolean {
  const reps = today.reps ?? 0;
  const lastReps = last.reps ?? 0;
  switch (t) {
    case 'weight_reps':
    case 'weighted_bodyweight':
    case 'assisted_bodyweight': {
      // Assisted: the weight is help, so less of it is the heavier set.
      const sign = t === 'assisted_bodyweight' ? -1 : 1;
      const diff = sign * ((today.weight ?? 0) - (last.weight ?? 0));
      return (diff > SAME_KG && reps >= lastReps && reps > 0) || (reps > lastReps && diff > -SAME_KG);
    }
    case 'reps_only':
      return reps > lastReps;
    case 'duration':
      return (today.durationSec ?? 0) > (last.durationSec ?? 0);
    case 'distance_duration': {
      const d = today.distanceM ?? 0;
      const ld = last.distanceM ?? 0;
      const time = today.durationSec;
      const lastTime = last.durationSec;
      if (time === undefined || lastTime === undefined) return d > ld;
      return (d > ld && time <= lastTime) || (d >= ld && d > 0 && time < lastTime);
    }
  }
}

const isWarmup = (s: Pick<WorkoutSet, 'type'>) => s.type === 'warmup';

/** Sets of one exercise in a workout, in card order (an exercise added twice continues where it left off). */
function setsByExercise(w: Workout, completedOnly: boolean): Map<string, WorkoutSet[]> {
  const out = new Map<string, WorkoutSet[]>();
  for (const we of sortedExercises(w)) {
    const list = out.get(we.exerciseId) ?? [];
    for (const s of we.sets) if (!completedOnly || s.completed) list.push(s);
    out.set(we.exerciseId, list);
  }
  return out;
}

/** The running comparison of `workout` with `compared`. */
export function raceAgainst({ workout, compared, infoOf, countWarmups, factor }: RaceInput): RaceResult {
  const last = setsByExercise(compared, true);
  const beaten = new Set<string>();
  const notConverted: string[] = [];
  let matched = 0;
  let extra = 0;
  let todayKg = 0;
  let lastKg = 0;

  for (const [exerciseId, rows] of setsByExercise(workout, false)) {
    const info = infoOf(exerciseId);
    const t = info?.tracking ?? 'weight_reps';
    let lastSets = last.get(exerciseId) ?? [];
    // A machine at another gym: compare in this gym's numbers, or not at all.
    if (lastSets.length && info?.eligible && compared.gymId !== undefined && workout.gymId !== undefined && compared.gymId !== workout.gymId) {
      const f = factor?.(exerciseId, compared.gymId, workout.gymId);
      if (f === undefined || !Number.isFinite(f) || f <= 0) {
        notConverted.push(exerciseId);
        continue;
      }
      if (Math.abs(f - 1) > 1e-9) lastSets = lastSets.map((s) => (s.weight === undefined ? s : { ...s, weight: convertKg(s.weight, f, info.stepKg) }));
    }
    const pools = { warm: lastSets.filter(isWarmup), work: lastSets.filter((s) => !isWarmup(s)) };
    let wi = 0;
    let ni = 0;
    for (const s of rows) {
      const m = isWarmup(s) ? pools.warm[wi++] : pools.work[ni++];
      if (!s.completed || !countsInStats(s, countWarmups)) continue;
      if (!m || !countsInStats(m, countWarmups)) {
        extra += 1;
        continue;
      }
      matched += 1;
      if (beatsLast(s, m, t)) {
        beaten.add(s.id);
      }
      if (hasLoadVolume(t)) {
        todayKg += setVolume(s, t);
        lastKg += setVolume(m, t);
      }
    }
  }
  const change = lastKg > 0 ? (todayKg - lastKg) / lastKg : undefined;
  return {
    comparedId: compared.id,
    comparedName: compared.name,
    matched,
    beat: beaten.size,
    extra,
    todayKg,
    lastKg,
    ...(change !== undefined && Number.isFinite(change) ? { change } : {}),
    beaten,
    notConverted,
  };
}

export type RaceStanding = 'ahead' | 'behind' | 'level';

/** The change as a whole percent, as shown. */
export const racePercent = (change: number) => Math.round(change * 100);

/** Ahead or behind by the shown (rounded) percent, so "+0%" is never called ahead. */
export function raceStanding(change: number | undefined): RaceStanding {
  if (change === undefined) return 'level';
  const p = racePercent(change);
  return p > 0 ? 'ahead' : p < 0 ? 'behind' : 'level';
}

/** Sanitise `Workout.repeatOf` from a backup: a non-empty string, else dropped. */
export function sanitizeRepeatOf(w: Workout): Workout {
  if (w.repeatOf === undefined || (typeof w.repeatOf === 'string' && w.repeatOf.length > 0)) return w;
  const { repeatOf: _r, ...rest } = w;
  return rest;
}
