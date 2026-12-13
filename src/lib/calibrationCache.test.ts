import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Exercise } from '../domain/types';
import { makeOverride } from '../domain/calibrationOverrides';
import { generateDemoData } from '../domain/demo';
import { SEED_BY_ID } from '../db/seed';
import { calibrationFor, peekCalibration, resetCalibrationCache, type CalibrationKey } from './calibrationCache';

const NOW = new Date(2026, 11, 13, 12).getTime();
let n = 0;
const { workouts } = generateDemoData(NOW, () => `demo-${++n}`);
const exercises: Exercise[] = [...new Set(workouts.flatMap((w) => w.exercises.map((e) => e.exerciseId)))].map((id) => SEED_BY_ID.get(id)!);

describe('calibration cache (by data version)', () => {
  beforeEach(() => resetCalibrationCache());
  const key: CalibrationKey = { workouts, exercises, overrides: [], countWarmups: false };

  it('nothing is computed by a lookup', () => {
    expect(peekCalibration(key)).toBeUndefined();
  });

  it('computes once and reuses the result while the data is the same', () => {
    const a = calibrationFor(key);
    expect(peekCalibration({ ...key })).toBe(a); // same arrays, new key object: still a hit
    expect(calibrationFor({ ...key })).toBe(a);
    expect(a.exercises.get('seed-leg-press')).toBeDefined();
  });

  it('any write (a new array) is a new version', () => {
    const a = calibrationFor(key);
    expect(peekCalibration({ ...key, workouts: [...workouts] })).toBeUndefined();
    expect(peekCalibration({ ...key, exercises: [...exercises] })).toBeUndefined();
    expect(peekCalibration({ ...key, countWarmups: true })).toBeUndefined();
    const o = makeOverride('seed-leg-press', 'gym-new', a.exercises.get('seed-leg-press')!.referenceGym!, 'custom', 10, 1);
    const b = calibrationFor({ ...key, overrides: [o] });
    expect(b).not.toBe(a);
    expect(b.exercises.get('seed-leg-press')!.gym('gym-new').source).toBe('override');
  });
});
