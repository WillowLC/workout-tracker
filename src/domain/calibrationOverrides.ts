// Manual gym calibration overrides (docs/feature-plan.md, Phase 7A): per
// exercise and gym, "Same as reference", "Custom: ±N%" or "Different machine:
// don't convert". The only stored calibration data: everything else is
// learned from history each time (lib/analysis/calibration.ts).
//
// An override is a statement about a pair of gyms: this gym compared with the
// reference gym at the time it was set. The engine keeps honouring it when the
// reference gym later changes (see resolveOverrides there).
import type { GymCalibrationOverride } from './types';
import { BOUNDS } from '../lib/analysis/config';

/** Custom percentages allowed: the factor 1 + percent / 100 stays within the calibration bounds (0.5 to 2.0). */
export const OVERRIDE_PERCENT_MIN = Math.round((BOUNDS.calibrationFactor[0] - 1) * 100);
export const OVERRIDE_PERCENT_MAX = Math.round((BOUNDS.calibrationFactor[1] - 1) * 100);

const SEP = '::';

/** Row ID of the override for an exercise at a gym ('' = no gym). */
export const calibrationOverrideId = (exerciseId: string, gymId: string) => `${exerciseId}${SEP}${gymId}`;

export const isValidOverridePercent = (p: unknown): p is number =>
  typeof p === 'number' && Number.isFinite(p) && p >= OVERRIDE_PERCENT_MIN && p <= OVERRIDE_PERCENT_MAX;

/**
 * Factor from a weight at the override's gym to the same effort at its
 * `relativeToGymId`; undefined for "different machine".
 */
export function overrideFactor(o: Pick<GymCalibrationOverride, 'kind' | 'percent'>): number | undefined {
  if (o.kind === 'same') return 1;
  if (o.kind === 'custom' && isValidOverridePercent(o.percent)) return 1 + o.percent / 100;
  return undefined;
}

/** Build an override row (percent rounded to 0.1, kept only for custom). */
export function makeOverride(
  exerciseId: string,
  gymId: string,
  relativeToGymId: string,
  kind: GymCalibrationOverride['kind'],
  percent: number | undefined,
  now: number,
): GymCalibrationOverride {
  const o: GymCalibrationOverride = { id: calibrationOverrideId(exerciseId, gymId), exerciseId, gymId, kind, relativeToGymId, updatedAt: now };
  if (kind === 'custom') {
    if (!isValidOverridePercent(percent)) throw new RangeError('Custom percent out of range');
    o.percent = Math.round(percent * 10) / 10;
  }
  return o;
}

/**
 * Keep only well-formed overrides from untrusted data (backups). The row ID
 * is rebuilt from the exercise and gym, so there is one per pair (the first
 * wins). Never throws.
 */
export function sanitizeCalibrationOverrides(raw: unknown): GymCalibrationOverride[] {
  if (!Array.isArray(raw)) return [];
  const out: GymCalibrationOverride[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (typeof r !== 'object' || r === null || Array.isArray(r)) continue;
    const { exerciseId, gymId, kind, percent, relativeToGymId, updatedAt } = r as Record<string, unknown>;
    if (typeof exerciseId !== 'string' || !exerciseId || exerciseId.includes(SEP)) continue;
    if (typeof gymId !== 'string' || typeof relativeToGymId !== 'string' || gymId === relativeToGymId) continue;
    if (kind !== 'same' && kind !== 'custom' && kind !== 'different') continue;
    if (kind === 'custom' && !isValidOverridePercent(percent)) continue;
    const id = calibrationOverrideId(exerciseId, gymId);
    if (seen.has(id)) continue;
    seen.add(id);
    const time = typeof updatedAt === 'number' && Number.isFinite(updatedAt) ? updatedAt : 0;
    const o: GymCalibrationOverride = { id, exerciseId, gymId, kind, relativeToGymId, updatedAt: time };
    if (kind === 'custom') o.percent = percent as number;
    out.push(o);
  }
  return out;
}

/** Backup merge: yours win; incoming overrides are added only for exercise and gym pairs you haven't set. */
export function mergeCalibrationOverrides(existing: readonly GymCalibrationOverride[], incoming: readonly GymCalibrationOverride[]) {
  const ids = new Set(existing.map((o) => o.id));
  const add: GymCalibrationOverride[] = [];
  for (const o of incoming) {
    if (ids.has(o.id)) continue;
    add.push(o);
    ids.add(o.id);
  }
  return { items: [...existing, ...add], add, added: add.length, skipped: incoming.length - add.length };
}

/** Put an override in the list (replacing the same exercise and gym), or remove it with `undefined`. */
export function upsertOverride(list: readonly GymCalibrationOverride[], id: string, value: GymCalibrationOverride | undefined): GymCalibrationOverride[] {
  const rest = list.filter((o) => o.id !== id);
  return value ? [...rest, value] : rest;
}

/** Overrides that mention any of these gyms (as the gym or the one it is compared with). */
export const overridesTouchingGyms = (list: readonly GymCalibrationOverride[], gymIds: ReadonlySet<string>) =>
  list.filter((o) => gymIds.has(o.gymId) || gymIds.has(o.relativeToGymId));
