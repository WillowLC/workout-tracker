import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Exercise } from '../domain/types';
import { generateDemoData } from '../domain/demo';
import { SEED_BY_ID } from '../db/seed';
import { comebackFor, peekComeback, resetComebackCache, type ComebackKey } from './comebackCache';
import { resetCalibrationCache } from './calibrationCache';

const NOW = new Date(2026, 11, 13, 12).getTime();
let n = 0;
const { workouts, bodyweight, dayNotes } = generateDemoData(NOW, () => `demo-${++n}`);
const exercises: Exercise[] = [...new Set(workouts.flatMap((w) => w.exercises.map((e) => e.exerciseId)))].map((id) => SEED_BY_ID.get(id)!);

describe('comeback cache (by data version)', () => {
  beforeEach(() => {
    resetComebackCache();
    resetCalibrationCache();
  });
  const key: ComebackKey = { workouts, exercises, overrides: [], bodyweight, dayNotes, countWarmups: false };

  it('nothing is computed by a lookup', () => {
    expect(peekComeback(key)).toBeUndefined();
  });

  it('computes once and reuses the result while the data is the same', () => {
    const a = comebackFor(key);
    expect(peekComeback({ ...key })).toBe(a);
    expect(a.breaks.map((b) => b.reason)).toEqual(['travel', 'sick', 'holiday']);
  });

  it('any write (a new array) is a new version, day notes included', () => {
    const a = comebackFor(key);
    expect(peekComeback({ ...key, dayNotes: [] })).toBeUndefined();
    expect(peekComeback({ ...key, bodyweight: [...bodyweight] })).toBeUndefined();
    expect(peekComeback({ ...key, workouts: [...workouts] })).toBeUndefined();
    // Without the notes, the breaks have no reasons.
    const b = comebackFor({ ...key, dayNotes: [] });
    expect(b).not.toBe(a);
    expect(b.breaks.every((x) => x.reason === undefined)).toBe(true);
  });
});
