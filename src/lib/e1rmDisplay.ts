// The guard between computed e1RMs and the screen. An e1RM below a weight
// actually lifted in the same scope is never shown: the caller shows the best
// set instead, and the failure is reported (lib/invariants.ts).
import type { TrackingType } from '../domain/types';
import { EPLEY_MAX_REPS, hasLoadVolume, type ExerciseRecords } from '../domain/records';
import { checkE1RM } from '../domain/e1rmCheck';
import { reportInvariant } from './invariants';

export interface E1RMForDisplay {
  kg: number;
  /** The best estimate comes from a set of more than 12 reps: show it with a quiet "high reps" marker. */
  highRep: boolean;
}

/**
 * The best e1RM of a records scope, if it is safe to show. Undefined when
 * there is none or when it fails the invariant (then the caller shows the
 * best set, and the failure has been reported).
 */
export function e1rmForDisplay(rec: ExerciseRecords | undefined, t: TrackingType, where: string, exerciseId?: string): E1RMForDisplay | undefined {
  if (!rec || !hasLoadVolume(t) || rec.bestE1RM === undefined) return undefined;
  // Rep max at 1 rep = heaviest weight lifted for at least one rep in the same sets.
  const heaviest = rec.repMaxes.find((r) => r.reps === 1)?.weight;
  const v = checkE1RM(rec.bestE1RM, heaviest);
  if (v) {
    reportInvariant({
      check: `e1rm.${v.rule}`,
      where,
      detail: { exerciseId, valueKg: v.valueKg, heaviestKg: v.heaviestKg, fromReps: rec.bestE1RMSet?.reps, fromWeightKg: rec.bestE1RMSet?.weight },
    });
    return undefined;
  }
  return { kg: rec.bestE1RM, highRep: (rec.bestE1RMSet?.reps ?? 0) > EPLEY_MAX_REPS };
}
