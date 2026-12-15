// Invariant checkers for numbers the v2 analysis shows (docs/feature-plan.md,
// "Invariants"). Each checker returns the violations it finds (empty = fine).
// guardItem() turns violations into the rule "a failing item is never shown"
// and reports each one through lib/invariants (the error log from Phase 2).
//
// Evidence is checked against the raw workouts, recomputed independently of
// the pipeline, so a pipeline bug cannot vouch for itself.
import type { Exercise, TrackingType, Workout } from '../../domain/types';
import { checkE1RM } from '../../domain/e1rmCheck';
import { estimate1RM } from '../../domain/records';
import { statSets } from '../../domain/records';
import { reportInvariant } from '../invariants';
import { BOUNDS, E1RM_MAX_REPS } from './config';
import { effectiveLoadKg, NO_BODYWEIGHT, validReps, type BodyweightLookup } from './loads';
import { sessionPerformance, type SessionPerformance } from './sessions';

export interface Violation {
  /** Which rule, e.g. "analysis.e1rm-below-load". */
  check: string;
  /** Numbers and IDs only, never anything the user typed. */
  detail: Record<string, string | number | boolean | undefined>;
}

const EPS = 1e-6;

/** No NaN or Infinity. */
export function checkFinite(name: string, value: number): Violation[] {
  return Number.isFinite(value) ? [] : [{ check: 'analysis.not-finite', detail: { name, value: String(value) } }];
}

/** Shares are within [0, 1]. */
export function checkShare(name: string, value: number): Violation[] {
  if (!Number.isFinite(value)) return checkFinite(name, value);
  return value >= 0 && value <= 1 ? [] : [{ check: 'analysis.share-out-of-range', detail: { name, value } }];
}

/** Counts are non-negative whole numbers. */
export function checkCount(name: string, value: number): Violation[] {
  return Number.isInteger(value) && value >= 0 ? [] : [{ check: 'analysis.bad-count', detail: { name, value: String(value) } }];
}

export type RateKind = keyof typeof BOUNDS;

/** Rates are within their plausibility bounds (progress, good-day residual, calibration factor). */
export function checkRate(kind: RateKind, value: number): Violation[] {
  if (!Number.isFinite(value)) return checkFinite(kind, value);
  const [lo, hi] = BOUNDS[kind];
  return value >= lo && value <= hi ? [] : [{ check: 'analysis.implausible-rate', detail: { kind, value, lo, hi } }];
}

/**
 * An e1RM is at least the effective load of every performance set it was
 * computed from (and finite, positive).
 */
export function checkE1RMAgainstLoads(e1rmKg: number, loadsKg: Iterable<number>, where: Record<string, string | number>): Violation[] {
  let heaviest: number | undefined;
  for (const l of loadsKg) if (Number.isFinite(l) && (heaviest === undefined || l > heaviest)) heaviest = l;
  const v = checkE1RM(e1rmKg, heaviest);
  return v ? [{ check: `analysis.e1rm-${v.rule}`, detail: { ...where, valueKg: v.valueKg, heaviestKg: v.heaviestKg } }] : [];
}

/**
 * Sense check from above (decision D12): an e1RM from sets of at most
 * `maxReps` reps is never more than the heaviest of those sets times what the
 * formula gives at `maxReps` (about 1.47 at 15 reps). A higher value means a
 * pipeline or unit bug (a pound/kilogram mix-up is 2.2 times), never a real lift.
 */
export function checkE1RMCeiling(e1rmKg: number, heaviestKg: number, maxReps: number, where: Record<string, string | number>): Violation[] {
  if (!Number.isFinite(e1rmKg) || !(heaviestKg > 0)) return [];
  const ceiling = estimate1RM(heaviestKg, maxReps)!;
  return e1rmKg <= ceiling * (1 + EPS) ? [] : [{ check: 'analysis.e1rm-above-ceiling', detail: { ...where, valueKg: e1rmKg, heaviestKg, ceilingKg: ceiling } }];
}

/** Each session performance passes the e1RM rules (floor and ceiling) against its own performance sets. */
export function checkSessionPerformances(sessions: readonly SessionPerformance[], maxReps = E1RM_MAX_REPS): Violation[] {
  return sessions.flatMap((s) => [
    ...checkE1RMAgainstLoads(s.e1rmKg, [s.heaviestLoadKg, s.loadKg], { exerciseId: s.exerciseId, workoutId: s.workoutId }),
    ...checkE1RMCeiling(s.e1rmKg, s.heaviestLoadKg, maxReps, { exerciseId: s.exerciseId, workoutId: s.workoutId }),
    ...checkFinite('valueKg', s.valueKg),
    ...checkCount('performanceSets', s.performanceSets),
  ]);
}

/**
 * Heaviest effective load lifted for at least one rep among the working sets
 * of a lift in a scope (any rep count, positive loads only).
 */
export function heaviestEffectiveLoadKg(
  workouts: readonly Workout[],
  exerciseId: string,
  t: TrackingType,
  countWarmups: boolean,
  bodyweight: BodyweightLookup = NO_BODYWEIGHT,
): number | undefined {
  let max: number | undefined;
  for (const w of workouts) {
    for (const we of w.exercises) {
      if (we.exerciseId !== exerciseId) continue;
      for (const s of statSets(we, countWarmups)) {
        if (!validReps(s.reps)) continue;
        const l = effectiveLoadKg(s, t, w.startedAt, bodyweight);
        if (l !== undefined && (max === undefined || l > max)) max = l;
      }
    }
  }
  return max;
}

/**
 * The best e1RM shown for a lift in a scope (all time, a month, a gym) is at
 * least the heaviest effective load lifted for ≥ 1 rep in that scope.
 */
export function checkBestE1RMInScope(
  bestKg: number,
  scope: readonly Workout[],
  exerciseId: string,
  t: TrackingType,
  countWarmups: boolean,
  bodyweight?: BodyweightLookup,
): Violation[] {
  const heaviest = heaviestEffectiveLoadKg(scope, exerciseId, t, countWarmups, bodyweight);
  const v = checkE1RM(bestKg, heaviest);
  return v ? [{ check: `analysis.best-e1rm-${v.rule}`, detail: { exerciseId, valueKg: v.valueKg, heaviestKg: v.heaviestKg } }] : [];
}

/** Something an insight cites as evidence. */
export type Citation =
  | { kind: 'workout'; workoutId: string; at?: number }
  | { kind: 'set'; workoutId: string; setId: string; weightKg?: number; reps?: number }
  | { kind: 'session'; workoutId: string; exerciseId: string; at?: number; e1rmKg: number };

export interface EvidenceContext {
  workouts: readonly Workout[];
  exercises: ReadonlyMap<string, Pick<Exercise, 'trackingType'>>;
  countWarmups: boolean;
  bodyweight?: BodyweightLookup;
  maxReps?: number;
}

const close = (a: number, b: number) => Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * Every workout, set and session cited exists in the data and matches the
 * cited value. Session values are recomputed from the raw workout.
 */
export function checkEvidence(citations: readonly Citation[], ctx: EvidenceContext): Violation[] {
  const byId = new Map(ctx.workouts.map((w) => [w.id, w]));
  const out: Violation[] = [];
  for (const c of citations) {
    const w = byId.get(c.workoutId);
    if (!w) {
      out.push({ check: 'analysis.evidence-missing-workout', detail: { kind: c.kind, workoutId: c.workoutId } });
      continue;
    }
    if ((c.kind === 'workout' || c.kind === 'session') && c.at !== undefined && c.at !== w.startedAt) {
      out.push({ check: 'analysis.evidence-wrong-date', detail: { workoutId: c.workoutId, cited: c.at, actual: w.startedAt } });
    }
    if (c.kind === 'set') {
      const s = w.exercises.flatMap((we) => we.sets).find((x) => x.id === c.setId);
      if (!s) out.push({ check: 'analysis.evidence-missing-set', detail: { workoutId: c.workoutId, setId: c.setId } });
      else if ((c.weightKg !== undefined && (s.weight === undefined || !close(s.weight, c.weightKg))) || (c.reps !== undefined && s.reps !== c.reps)) {
        out.push({
          check: 'analysis.evidence-wrong-set',
          detail: { workoutId: c.workoutId, setId: c.setId, citedKg: c.weightKg, actualKg: s.weight, citedReps: c.reps, actualReps: s.reps },
        });
      }
    }
    if (c.kind === 'session') {
      const t = ctx.exercises.get(c.exerciseId)?.trackingType;
      const sp = t
        ? sessionPerformance(w, c.exerciseId, t, { countWarmups: ctx.countWarmups, bodyweight: ctx.bodyweight, maxReps: ctx.maxReps ?? E1RM_MAX_REPS })
        : undefined;
      if (!sp) out.push({ check: 'analysis.evidence-missing-session', detail: { workoutId: c.workoutId, exerciseId: c.exerciseId } });
      else if (!close(sp.e1rmKg, c.e1rmKg)) {
        out.push({ check: 'analysis.evidence-wrong-value', detail: { workoutId: c.workoutId, exerciseId: c.exerciseId, citedKg: c.e1rmKg, actualKg: sp.e1rmKg } });
      }
    }
  }
  return out;
}

/**
 * Apply the rule "a failing item is never shown": returns true when the item
 * may be shown, otherwise reports every violation and returns false.
 */
export function guardItem(where: string, violations: readonly Violation[]): boolean {
  for (const v of violations) reportInvariant({ check: v.check, where, detail: v.detail });
  return violations.length === 0;
}
