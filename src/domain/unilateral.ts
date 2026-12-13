// Left/right (unilateral) tracking. A side-tracked set stores reps (or time)
// per side; the canonical `reps` (or `durationSec`) is the weaker side,
// min(left, right), so PREVIOUS, BEST, PRs, e1RM, volume and progression keep
// reading the one value they always read, with unchanged rules.
import type { Exercise, SetValues, TrackingType, WorkoutSet } from './types';

export type SideField = 'repsLeft' | 'repsRight' | 'durationLeft' | 'durationRight';

export interface SideKeys {
  left: 'repsLeft' | 'durationLeft';
  right: 'repsRight' | 'durationRight';
  canonical: 'reps' | 'durationSec';
}

const REPS_KEYS: SideKeys = { left: 'repsLeft', right: 'repsRight', canonical: 'reps' };
const DURATION_KEYS: SideKeys = { left: 'durationLeft', right: 'durationRight', canonical: 'durationSec' };

/** Distance & duration has no per-side value; every other tracking type does. */
export function canTrackSides(t: TrackingType): boolean {
  return t !== 'distance_duration';
}

export function sideKeys(t: TrackingType): SideKeys {
  return t === 'duration' ? DURATION_KEYS : REPS_KEYS;
}

/** The exercise is set to log left and right (and its tracking type allows it). */
export function tracksSides(ex: Pick<Exercise, 'unilateral' | 'trackingType'> | undefined): boolean {
  return !!ex?.unilateral && canTrackSides(ex.trackingType);
}

/**
 * Left and right values of a set. A side not stored falls back to the
 * canonical value, so a set logged before side tracking shows its reps on
 * both sides (and a ghost from such a set fills both sides).
 */
export function sidesOf(v: SetValues | undefined, t: TrackingType): { left?: number; right?: number } {
  if (!v) return {};
  const k = sideKeys(t);
  return { left: v[k.left] ?? v[k.canonical], right: v[k.right] ?? v[k.canonical] };
}

/** Both sides stored on the set itself (not a fallback). */
export function hasSides(v: SetValues | undefined, t: TrackingType): boolean {
  const k = sideKeys(t);
  return v?.[k.left] !== undefined && v?.[k.right] !== undefined;
}

/**
 * Apply an edit to a set and keep the canonical value in step with the sides:
 * - the edit touches a side: canonical = min(left, right) when both are set,
 *   otherwise it is cleared until both are;
 * - the edit sets the canonical value alone (a set row without sides): the
 *   stored sides no longer match it, so they are dropped.
 * Keys whose patch value is undefined are removed.
 */
export function patchSet<T extends SetValues>(set: T, patch: SetValues): T {
  const next = { ...set, ...patch } as T;
  for (const k of Object.keys(patch) as (keyof SetValues)[]) if (patch[k] === undefined) delete next[k];
  for (const k of [REPS_KEYS, DURATION_KEYS]) {
    const touchesSide = k.left in patch || k.right in patch;
    if (touchesSide) {
      const l = next[k.left];
      const r = next[k.right];
      if (l !== undefined && r !== undefined) next[k.canonical] = Math.min(l, r);
      else delete next[k.canonical];
    } else if (k.canonical in patch) {
      delete next[k.left];
      delete next[k.right];
    }
  }
  return next;
}

/**
 * The edit for typing one side in a side-tracked row. The other side keeps
 * what the row shows (its own value, or the canonical value of a set logged
 * before side tracking), so typing L on such a set doesn't lose R.
 */
export function sideEdit(values: SetValues, t: TrackingType, side: 'left' | 'right', v: number | undefined): SetValues {
  const k = sideKeys(t);
  const cur = sidesOf(values, t);
  return side === 'left' ? { [k.left]: v, [k.right]: cur.right } : { [k.left]: cur.left, [k.right]: v };
}

/**
 * Fill both sides when a side-tracked set is checked off: each missing side
 * takes the ghost (last time's side, or last time's reps when that session
 * wasn't side-tracked). Sets the canonical value. Leaves the set unchanged
 * when a side is still missing, so the caller's required-field check fails.
 */
export function commitSides(set: WorkoutSet, placeholder: SetValues | undefined, t: TrackingType): WorkoutSet {
  const k = sideKeys(t);
  const own = sidesOf(set, t);
  const ghost = sidesOf(placeholder, t);
  const left = own.left ?? ghost.left;
  const right = own.right ?? ghost.right;
  if (left === undefined || right === undefined) {
    const out = { ...set };
    delete out[k.canonical];
    return out;
  }
  return { ...set, [k.left]: left, [k.right]: right, [k.canonical]: Math.min(left, right) };
}

/** A finite, non-negative number (a side's reps or seconds). */
export const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/**
 * Side fields from an untrusted backup: values that aren't finite,
 * non-negative numbers are dropped; when both sides survive, the canonical
 * value is set to the weaker side (the rule the app keeps). Returns the same
 * object when nothing needs changing.
 */
export function sanitizeSetSides<T extends Record<string, unknown>>(set: T): T {
  let out: Record<string, unknown> | undefined;
  const edit = () => (out ??= { ...set });
  for (const f of ['repsLeft', 'repsRight', 'durationLeft', 'durationRight'] as const) {
    if (set[f] !== undefined && !isCount(set[f])) delete edit()[f];
  }
  const cur = () => (out ?? set) as Record<string, unknown>;
  for (const k of [REPS_KEYS, DURATION_KEYS]) {
    const l = cur()[k.left];
    const r = cur()[k.right];
    if (isCount(l) && isCount(r) && cur()[k.canonical] !== Math.min(l, r)) edit()[k.canonical] = Math.min(l, r);
  }
  return (out ?? set) as T;
}
