// Comeback weights (docs/feature-plan.md, Phase 8): last time's weight times
// the comeback factor, rounded DOWN to the exercise's step or, for a barbell,
// to a weight the gym's plates and bar can make. Never above last time's
// weight, and never down to nothing.
import type { Bar, GymInventory, TrackingType, Workout } from './types';
import { loadBarbell, unitToKg } from './inventory';

/** Tracking types a comeback suggestion scales: the weight, or the added weight. Assistance would have to grow instead, so assisted lifts get none. */
export const comebackScales = (t: TrackingType | undefined) => t === 'weight_reps' || t === 'weighted_bodyweight';

/** Round down to a multiple of `step` (tolerant of float noise). */
export function floorToStep(kg: number, step: number): number {
  if (!(step > 0)) return kg;
  return Math.round(Math.floor(kg / step + 1e-9) * step * 1000) / 1000;
}

/**
 * `kg` × `factor`, rounded down: to a loadable weight when `barbell` is given
 * (exact or the nearest below; unchanged if only the bar or less is left), else
 * to the step. A result of zero or less keeps `kg` (a 2 kg dumbbell stays 2 kg).
 */
export function comebackWeightKg(kg: number, factor: number, stepKg: number, barbell?: { inventory: GymInventory; bar: Bar }): number {
  if (!(kg > 0) || !(factor > 0) || factor >= 1) return kg;
  const target = kg * factor;
  let out: number | undefined;
  if (barbell) {
    const r = loadBarbell(target, barbell.inventory, barbell.bar);
    const pick = r.exact ?? r.below;
    // Nothing loadable at or below (lighter than the bar): leave it, never below the bar.
    if (!pick) return kg;
    out = Math.round(unitToKg(pick.total, r.plateUnit) * 1000) / 1000;
  }
  if (out === undefined) out = floorToStep(target, stepKg);
  return out > 0 && out <= kg ? out : kg;
}

/**
 * A workout's comeback answer from an untrusted source (backups): kept only on
 * an unfinished workout and only when well formed (an applied factor between
 * 0.5 and 1); otherwise dropped, so the banner simply asks again.
 */
export function sanitizeWorkoutComeback(w: Workout): Workout {
  if (w.comeback === undefined) return w;
  const c = w.comeback as unknown as Record<string, unknown> | null;
  const ok = w.finishedAt === undefined && typeof c === 'object' && c !== null &&
    (c.state === 'dismissed' || (c.state === 'applied' && typeof c.factor === 'number' && c.factor >= 0.5 && c.factor <= 1));
  if (ok) return c.state === 'dismissed' ? { ...w, comeback: { state: 'dismissed' } } : w;
  const { comeback: _c, ...rest } = w;
  return rest;
}
