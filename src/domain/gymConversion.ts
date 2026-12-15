// Gym calibration in the workout (docs/feature-plan.md, Phase 7B): converts
// the ghost weights and progression hints that come from another gym's
// session. PREVIOUS chooses the session (domain/previous.ts; since D7 it can
// be a newer one from another gym); this only looks up a factor for it.
//
// Factors come from the calibration engine (lib/analysis/calibration.ts),
// passed in as a lookup so this stays pure and cheap: the active workout only
// does lookups here, never the fitting.
import type { SetValues, WorkoutSet } from './types';
import type { PreviousPerformance } from './previous';
import { roundToStep } from './weightSteps';

/**
 * Factor that turns a weight at gym `from` into the same effort at gym `to`
 * ('' = no gym); undefined = can't convert. A plain number is confident; an
 * object can carry `provisionalFrom`: the estimate rests on that many sessions (D7).
 */
export type GymFactorLookup = (from: string, to: string) => number | { factor: number; provisionalFrom?: number } | undefined;

const lookUp = (lookup: GymFactorLookup | undefined, from: string, to: string) => {
  const r = lookup?.(from, to);
  return typeof r === 'number' ? { factor: r } : r;
};

/** A previous session from another gym, for an exercise calibration applies to. */
export interface GymConversion {
  /** Gym of the previous session. */
  from: string;
  /** Gym of this workout. */
  to: string;
  /** Undefined: no usable factor (still learning with no estimate yet, a different machine, or the user said not to convert). */
  factor?: number;
  /** The factor is a provisional estimate from this many sessions (D7). */
  provisionalFrom?: number;
}

/**
 * Conversion needed for a session PREVIOUS (or a hint) draws from: only for
 * calibration-eligible exercises, and only the existing "other gym" case
 * (the session was at a different gym from this workout's). Undefined: use the
 * weights as they are, as before.
 */
export function conversionFor(
  session: Pick<PreviousPerformance, 'gymId' | 'otherGym'> | undefined,
  currentGymId: string | undefined,
  eligible: boolean,
  lookup: GymFactorLookup | undefined,
): GymConversion | undefined {
  if (!eligible || !session?.otherGym || session.gymId === undefined || currentGymId === undefined) return undefined;
  if (session.gymId === currentGymId) return undefined;
  const r = lookUp(lookup, session.gymId, currentGymId);
  const ok = r !== undefined && Number.isFinite(r.factor) && r.factor > 0;
  return {
    from: session.gymId,
    to: currentGymId,
    ...(ok ? { factor: r.factor } : {}),
    ...(ok && r.provisionalFrom !== undefined ? { provisionalFrom: r.provisionalFrom } : {}),
  };
}

/** Ghosts change only with a factor that isn't 1 ("about the same" and "same" keep the weight). */
export const isAdjusted = (c: GymConversion | undefined): c is GymConversion & { factor: number } =>
  c?.factor !== undefined && Math.abs(c.factor - 1) > 1e-9;

/** Weight at the other gym → this gym, rounded to the exercise's weight step. */
export function convertKg(kg: number, factor: number, stepKg: number): number {
  return roundToStep(kg * factor, stepKg);
}

/** Ghost values for a row: the weight converted when adjusted; everything else as it was. */
export function convertValues<T extends SetValues | undefined>(values: T, c: GymConversion | undefined, stepKg: number): T {
  if (!values || values.weight === undefined || !isAdjusted(c)) return values;
  return { ...values, weight: convertKg(values.weight, c.factor, stepKg) };
}

/**
 * Sessions for the progression hint (newest first, at most two, as before),
 * with weights converted to this gym. A session from another gym with no
 * usable factor can't be used: if it is the latest, there is no hint (rather
 * than a wrong weight); if it is the one before, only the latest is used.
 * Returns null when there is no hint to give.
 */
export function hintSessions(
  pool: readonly PreviousPerformance[],
  currentGymId: string | undefined,
  eligible: boolean,
  lookup: GymFactorLookup | undefined,
  stepKg: number,
): WorkoutSet[][] | null {
  const out: WorkoutSet[][] = [];
  for (const s of pool.slice(0, 2)) {
    const c = conversionFor(s, currentGymId, eligible, lookup);
    if (c && c.factor === undefined) break;
    out.push(isAdjusted(c) ? s.sets.map((x) => (x.weight === undefined ? x : { ...x, weight: convertKg(x.weight, c.factor, stepKg) })) : s.sets);
  }
  return out.length ? out : null;
}
