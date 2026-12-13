// e1RM invariants (docs/feature-plan.md, "Shared definitions"): an estimated
// 1RM is never below a weight actually lifted for at least one rep in the
// same scope, and is always a finite positive number. Used by the property
// tests over every e1RM-producing function and by the display guard
// (lib/e1rmDisplay.ts).
//
// Loads are compared in the same terms the e1RM is computed in: the set's
// weight (added weight for weighted bodyweight). Bodyweight-based effective
// loads arrive with the bodyweight log (Phase 3 of the plan).
import type { TrackingType, WorkoutSet } from './types';
import { hasLoadVolume } from './records';

/** Heaviest weight lifted for at least one rep among `sets`, or undefined when none qualifies. */
export function heaviestLoadKg(sets: Iterable<Pick<WorkoutSet, 'weight' | 'reps'>>, t: TrackingType): number | undefined {
  if (!hasLoadVolume(t)) return undefined;
  let max: number | undefined;
  for (const s of sets) {
    if (s.weight === undefined || !(s.weight > 0) || !Number.isFinite(s.weight)) continue;
    if (s.reps === undefined || !(s.reps >= 1)) continue;
    if (max === undefined || s.weight > max) max = s.weight;
  }
  return max;
}

export interface E1RMViolation {
  rule: 'not-finite' | 'not-positive' | 'below-heaviest';
  valueKg: number;
  heaviestKg?: number;
}

/** Tolerance for float noise, far below anything shown (0.1 kg / lb). */
const EPS = 1e-6;

/**
 * Check an e1RM against the heaviest load lifted in its scope. Returns null
 * when it holds. `heaviestKg` undefined means nothing in scope qualifies, so
 * only finiteness and sign are checked.
 */
export function checkE1RM(valueKg: number, heaviestKg: number | undefined): E1RMViolation | null {
  if (!Number.isFinite(valueKg)) return { rule: 'not-finite', valueKg, heaviestKg };
  if (!(valueKg > 0)) return { rule: 'not-positive', valueKg, heaviestKg };
  if (heaviestKg !== undefined && valueKg < heaviestKg - EPS) return { rule: 'below-heaviest', valueKg, heaviestKg };
  return null;
}

/** Shorthand: check an e1RM against the sets of its scope. */
export function checkE1RMOverSets(valueKg: number, sets: Iterable<Pick<WorkoutSet, 'weight' | 'reps'>>, t: TrackingType): E1RMViolation | null {
  return checkE1RM(valueKg, heaviestLoadKg(sets, t));
}
