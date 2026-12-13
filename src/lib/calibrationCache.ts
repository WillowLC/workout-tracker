// Gym calibration, computed from history and cached by data version (Phase
// 7B). The version is the identity of the store's finished workouts,
// exercises and overrides, and the warm-up setting: each write replaces one of
// them, so a cached result is reused until something it reads changes.
//
// The active workout never computes it in render: `useIdleCalibration` only
// looks the result up, and when it is missing or stale it computes it at an
// idle moment (CalibrationKeeper keeps it warm from app start, so the workout
// screen normally finds it ready). Exercise detail may compute it straight away.
import { useEffect, useState } from 'react';
import type { Exercise, GymCalibrationOverride, Workout } from '../domain/types';
import { calibrateGyms, type CalibrationResult } from './analysis';
import { useAppStore } from '../store/appStore';

export interface CalibrationKey {
  workouts: readonly Workout[];
  exercises: readonly Exercise[];
  overrides: readonly GymCalibrationOverride[];
  countWarmups: boolean;
}

let cached: { key: CalibrationKey; result: CalibrationResult } | undefined;

const sameKey = (a: CalibrationKey, b: CalibrationKey) =>
  a.workouts === b.workouts && a.exercises === b.exercises && a.overrides === b.overrides && a.countWarmups === b.countWarmups;

/** The cached result for exactly this data, if there is one. */
export function peekCalibration(key: CalibrationKey): CalibrationResult | undefined {
  return cached && sameKey(cached.key, key) ? cached.result : undefined;
}

/** Calibration for this data: cached, or computed now and cached. */
export function calibrationFor(key: CalibrationKey): CalibrationResult {
  const hit = peekCalibration(key);
  if (hit) return hit;
  const result = calibrateGyms({
    workouts: key.workouts,
    exercises: new Map(key.exercises.map((e) => [e.id, e])),
    countWarmups: key.countWarmups,
    overrides: key.overrides,
  });
  cached = { key, result };
  return result;
}

/** For tests. */
export function resetCalibrationCache() {
  cached = undefined;
}

function useCalibrationKey(): CalibrationKey {
  const workouts = useAppStore((s) => s.workouts);
  const exercises = useAppStore((s) => s.exercises);
  const overrides = useAppStore((s) => s.calibrationOverrides);
  const countWarmups = useAppStore((s) => s.settings.countWarmupsInStats);
  return { workouts, exercises, overrides, countWarmups };
}

/** Calibration for the current data, computed now if needed. Not for the active workout. */
export function useCalibration(): CalibrationResult {
  return calibrationFor(useCalibrationKey());
}

export type IdleHandle = { cancel: () => void };
export function whenIdle(fn: () => void): IdleHandle {
  const w = globalThis as typeof globalThis & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (w.requestIdleCallback && w.cancelIdleCallback) {
    const id = w.requestIdleCallback(fn, { timeout: 1000 });
    return { cancel: () => w.cancelIdleCallback!(id) };
  }
  const id = setTimeout(fn, 50);
  return { cancel: () => clearTimeout(id) };
}

/**
 * Calibration by lookup only: the cached result when it matches the data,
 * otherwise the last one this component saw (or undefined) while the new one
 * is computed at an idle moment.
 */
export function useIdleCalibration(): CalibrationResult | undefined {
  const key = useCalibrationKey();
  const ready = peekCalibration(key);
  const [last, setLast] = useState<CalibrationResult | undefined>(ready);
  const { workouts, exercises, overrides, countWarmups } = key;
  useEffect(() => {
    if (ready) {
      setLast(ready);
      return;
    }
    const h = whenIdle(() => setLast(calibrationFor({ workouts, exercises, overrides, countWarmups })));
    return h.cancel;
  }, [ready, workouts, exercises, overrides, countWarmups]);
  return ready ?? last;
}

/** Mounted once in the layout: computes calibration at idle after each change, so screens find it ready. */
export function CalibrationKeeper() {
  useIdleCalibration();
  return null;
}
