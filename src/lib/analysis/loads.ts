// Effective load and performance sets (docs/feature-plan.md, "Sets and loads").
// Weights are kg throughout. Bodyweight comes from a lookup that returns
// "unknown" until the bodyweight log (Phase 3) exists: Phase 3 only has to
// build a lookup with bodyweightLookup() and pass it in.
import type { TrackingType, WorkoutSet } from '../../domain/types';
import { countsInStats } from '../../domain/sets';
import { calendarDaysBetween } from '../../domain/muscles';
import { BW_MAX_GAP_DAYS, E1RM_MAX_REPS } from './config';

/** Bodyweight in kg on the day of `at` (ms), or undefined when unknown. */
export type BodyweightLookup = (at: number) => number | undefined;

/** No bodyweight log yet: bodyweight-based loads are unknown, so those sets are skipped. */
export const NO_BODYWEIGHT: BodyweightLookup = () => undefined;

export interface BodyweightPoint {
  /** When it was measured (ms). */
  at: number;
  kg: number;
}

/**
 * Lookup over bodyweight entries: the nearest entry within `maxGapDays`
 * calendar days (default BW_MAX_GAP_DAYS). Equally near entries: the earlier
 * one wins. Invalid weights are ignored.
 */
export function bodyweightLookup(points: readonly BodyweightPoint[], maxGapDays = BW_MAX_GAP_DAYS): BodyweightLookup {
  const sorted = points.filter((p) => Number.isFinite(p.kg) && p.kg > 0 && Number.isFinite(p.at)).sort((a, b) => a.at - b.at);
  if (!sorted.length) return NO_BODYWEIGHT;
  return (at) => {
    // Binary search for the first entry after `at`.
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid].at <= at) lo = mid + 1;
      else hi = mid;
    }
    const before = sorted[lo - 1];
    const after = sorted[lo];
    let best: BodyweightPoint | undefined;
    if (before && after) best = at - before.at <= after.at - at ? before : after;
    else best = before ?? after;
    if (!best || Math.abs(calendarDaysBetween(best.at, at)) > maxGapDays) return undefined;
    return best.kg;
  };
}

/** Tracking types that have an effective load (weight-based, including bodyweight-based). */
export function hasEffectiveLoad(t: TrackingType): boolean {
  return t === 'weight_reps' || t === 'weighted_bodyweight' || t === 'assisted_bodyweight';
}

/** Tracking types whose effective load needs a bodyweight. */
export function needsBodyweight(t: TrackingType): boolean {
  return t === 'weighted_bodyweight' || t === 'assisted_bodyweight';
}

const positive = (x: number | undefined): x is number => x !== undefined && Number.isFinite(x) && x > 0;

/**
 * Effective load of a set in kg, or undefined when there is none or it is
 * unknown:
 * - weight & reps: the weight;
 * - weighted bodyweight: bodyweight on that date + added weight;
 * - assisted bodyweight: bodyweight on that date − assistance;
 * - reps only, duration, distance: none.
 * Zero, negative and non-finite loads count as none.
 */
export function effectiveLoadKg(
  set: Pick<WorkoutSet, 'weight'>,
  t: TrackingType,
  at: number,
  bodyweight: BodyweightLookup = NO_BODYWEIGHT,
): number | undefined {
  switch (t) {
    case 'weight_reps':
      return positive(set.weight) ? set.weight : undefined;
    case 'weighted_bodyweight':
    case 'assisted_bodyweight': {
      const bw = bodyweight(at);
      if (!positive(bw)) return undefined;
      const extra = set.weight ?? 0;
      if (!Number.isFinite(extra)) return undefined;
      const load = t === 'weighted_bodyweight' ? bw + extra : bw - extra;
      return positive(load) ? load : undefined;
    }
    default:
      return undefined;
  }
}

/** Reps usable in analysis: a finite whole number ≥ 1. */
export function validReps(reps: number | undefined): reps is number {
  return reps !== undefined && Number.isInteger(reps) && reps >= 1;
}

export interface PerformanceSet {
  set: WorkoutSet;
  loadKg: number;
  reps: number;
}

/**
 * The set as a performance set, or undefined: a completed working set of
 * type normal or failure (not warm-up, not drop), with 1 to `maxReps` reps
 * (default E1RM_MAX_REPS) and an effective load > 0.
 */
export function asPerformanceSet(
  set: WorkoutSet,
  t: TrackingType,
  at: number,
  bodyweight: BodyweightLookup = NO_BODYWEIGHT,
  maxReps = E1RM_MAX_REPS,
): PerformanceSet | undefined {
  if (!set.completed || (set.type !== 'normal' && set.type !== 'failure')) return undefined;
  // Normal and failure sets are always working sets; checked through the app's rule all the same.
  if (!countsInStats(set, false)) return undefined;
  if (!validReps(set.reps) || set.reps > maxReps) return undefined;
  const loadKg = effectiveLoadKg(set, t, at, bodyweight);
  if (loadKg === undefined) return undefined;
  return { set, loadKg, reps: set.reps };
}
