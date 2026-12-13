// Comeback history (Phase 8), computed from history and cached by data
// version, like gym calibration (lib/calibrationCache.ts): the identity of the
// store's workouts, exercises, overrides, bodyweight log and day notes, and the
// warm-up setting. The active workout only looks it up (useIdleComeback);
// ComebackKeeper computes it at idle after app start and each change.
import { useEffect, useState } from 'react';
import type { BodyweightEntry, DayNote, Exercise, GymCalibrationOverride, Workout } from '../domain/types';
import { comebackHistory, type ComebackHistory } from './analysis';
import { calibrationFor, whenIdle } from './calibrationCache';
import { useAppStore } from '../store/appStore';

export interface ComebackKey {
  workouts: readonly Workout[];
  exercises: readonly Exercise[];
  overrides: readonly GymCalibrationOverride[];
  bodyweight: readonly BodyweightEntry[];
  dayNotes: readonly DayNote[];
  countWarmups: boolean;
}

let cached: { key: ComebackKey; result: ComebackHistory } | undefined;

const sameKey = (a: ComebackKey, b: ComebackKey) =>
  a.workouts === b.workouts && a.exercises === b.exercises && a.overrides === b.overrides &&
  a.bodyweight === b.bodyweight && a.dayNotes === b.dayNotes && a.countWarmups === b.countWarmups;

export function peekComeback(key: ComebackKey): ComebackHistory | undefined {
  return cached && sameKey(cached.key, key) ? cached.result : undefined;
}

/** Comeback history for this data: cached, or computed now (with gym calibration, itself cached). */
export function comebackFor(key: ComebackKey): ComebackHistory {
  const hit = peekComeback(key);
  if (hit) return hit;
  const exercises = new Map(key.exercises.map((e) => [e.id, e]));
  const calibration = calibrationFor({ workouts: key.workouts, exercises: key.exercises, overrides: key.overrides, countWarmups: key.countWarmups });
  const result = comebackHistory({
    workouts: key.workouts,
    exercises,
    countWarmups: key.countWarmups,
    dayNotes: key.dayNotes,
    bodyweightEntries: key.bodyweight,
    gymFactor: calibration.gymFactor,
  });
  cached = { key, result };
  return result;
}

/** For tests. */
export function resetComebackCache() {
  cached = undefined;
}

function useComebackKey(): ComebackKey {
  const workouts = useAppStore((s) => s.workouts);
  const exercises = useAppStore((s) => s.exercises);
  const overrides = useAppStore((s) => s.calibrationOverrides);
  const bodyweight = useAppStore((s) => s.bodyweight);
  const dayNotes = useAppStore((s) => s.dayNotes);
  const countWarmups = useAppStore((s) => s.settings.countWarmupsInStats);
  return { workouts, exercises, overrides, bodyweight, dayNotes, countWarmups };
}

/** Comeback history for the current data, computed now if needed (undefined when not `enabled`). Not for the active workout. */
export function useComeback(enabled = true): ComebackHistory | undefined {
  const key = useComebackKey();
  return enabled ? comebackFor(key) : undefined;
}

/**
 * Comeback history by lookup only: the cached result when it matches the data,
 * otherwise the last one this component saw (or undefined) while the new one
 * is computed at an idle moment. Nothing is computed when `enabled` is false.
 */
export function useIdleComeback(enabled = true): ComebackHistory | undefined {
  const key = useComebackKey();
  const ready = enabled ? peekComeback(key) : undefined;
  const [last, setLast] = useState<ComebackHistory | undefined>(ready);
  const { workouts, exercises, overrides, bodyweight, dayNotes, countWarmups } = key;
  useEffect(() => {
    if (!enabled) return;
    if (ready) {
      setLast(ready);
      return;
    }
    const h = whenIdle(() => setLast(comebackFor({ workouts, exercises, overrides, bodyweight, dayNotes, countWarmups })));
    return h.cancel;
  }, [enabled, ready, workouts, exercises, overrides, bodyweight, dayNotes, countWarmups]);
  return enabled ? ready ?? last : undefined;
}

/** Mounted once in the layout: keeps the comeback history warm while comeback suggestions are on. */
export function ComebackKeeper() {
  useIdleComeback(useAppStore((s) => s.settings.comebackSuggestions));
  return null;
}
