import { describe, expect, it } from 'vitest';
import {
  calibrationOverrideId,
  isValidOverridePercent,
  makeOverride,
  mergeCalibrationOverrides,
  OVERRIDE_PERCENT_MAX,
  OVERRIDE_PERCENT_MIN,
  overrideFactor,
  overridesTouchingGyms,
  sanitizeCalibrationOverrides,
  upsertOverride,
} from './calibrationOverrides';

describe('gym calibration overrides', () => {
  it('custom percentages stay within the 0.5 to 2.0 factor bounds', () => {
    expect([OVERRIDE_PERCENT_MIN, OVERRIDE_PERCENT_MAX]).toEqual([-50, 100]);
    expect(isValidOverridePercent(-50)).toBe(true);
    expect(isValidOverridePercent(100)).toBe(true);
    for (const bad of [-50.1, 100.1, NaN, Infinity, '10', undefined]) expect(isValidOverridePercent(bad)).toBe(false);
    expect(() => makeOverride('e', 'g', 'r', 'custom', 150, 1)).toThrow(RangeError);
  });

  it('turn into factors towards the gym they were compared with', () => {
    expect(overrideFactor({ kind: 'same' })).toBe(1);
    expect(overrideFactor({ kind: 'custom', percent: 15 })).toBeCloseTo(1.15, 12);
    expect(overrideFactor({ kind: 'custom', percent: -10 })).toBeCloseTo(0.9, 12);
    expect(overrideFactor({ kind: 'different' })).toBeUndefined();
    expect(overrideFactor({ kind: 'custom', percent: 500 })).toBeUndefined();
  });

  it('are made with a derived ID, percent only for custom, rounded to 0.1', () => {
    expect(makeOverride('leg', 'hotel', 'main', 'custom', 12.345, 9)).toEqual({ id: 'leg::hotel', exerciseId: 'leg', gymId: 'hotel', relativeToGymId: 'main', kind: 'custom', percent: 12.3, updatedAt: 9 });
    expect(makeOverride('leg', '', 'main', 'same', 40, 9)).toEqual({ id: 'leg::', exerciseId: 'leg', gymId: '', relativeToGymId: 'main', kind: 'same', updatedAt: 9 });
    expect(calibrationOverrideId('a', 'b')).not.toBe(calibrationOverrideId('a', 'c'));
  });

  it('from a backup: malformed rows are dropped, IDs rebuilt, one per exercise and gym', () => {
    const raw = [
      { id: 'whatever', exerciseId: 'leg', gymId: 'hotel', relativeToGymId: 'main', kind: 'custom', percent: 15, updatedAt: 3, extra: 'x' },
      { exerciseId: 'leg', gymId: 'hotel', relativeToGymId: 'main', kind: 'same' }, // duplicate pair: first wins
      { exerciseId: 'row', gymId: '', relativeToGymId: 'main', kind: 'different' }, // no time: 0
      { exerciseId: 'row', gymId: 'main', relativeToGymId: 'main', kind: 'same' }, // compared with itself
      { exerciseId: 'a', gymId: 'g', relativeToGymId: 'r', kind: 'custom', percent: 300 },
      { exerciseId: 'a', gymId: 'g', relativeToGymId: 'r', kind: 'maybe' },
      { exerciseId: '', gymId: 'g', relativeToGymId: 'r', kind: 'same' },
      { exerciseId: 'a::b', gymId: 'g', relativeToGymId: 'r', kind: 'same' },
      { exerciseId: 'a', gymId: 7, relativeToGymId: 'r', kind: 'same' },
      null, 'x', [],
    ];
    expect(sanitizeCalibrationOverrides(raw)).toEqual([
      { id: 'leg::hotel', exerciseId: 'leg', gymId: 'hotel', relativeToGymId: 'main', kind: 'custom', percent: 15, updatedAt: 3 },
      { id: 'row::', exerciseId: 'row', gymId: '', relativeToGymId: 'main', kind: 'different', updatedAt: 0 },
    ]);
    expect(sanitizeCalibrationOverrides('nope')).toEqual([]);
    // A stray percent on a non-custom override is dropped.
    expect(sanitizeCalibrationOverrides([{ exerciseId: 'e', gymId: 'g', relativeToGymId: 'r', kind: 'same', percent: 5, updatedAt: 1 }])[0]).not.toHaveProperty('percent');
  });

  it('merge keeps yours and adds pairs you have not set', () => {
    const mine = makeOverride('leg', 'hotel', 'main', 'same', undefined, 1);
    const theirs = [makeOverride('leg', 'hotel', 'main', 'different', undefined, 2), makeOverride('row', 'hotel', 'main', 'custom', 10, 2)];
    const m = mergeCalibrationOverrides([mine], theirs);
    expect(m.items).toEqual([mine, theirs[1]]);
    expect(m).toMatchObject({ added: 1, skipped: 1 });
    expect(mergeCalibrationOverrides(m.items, theirs).added).toBe(0);
  });

  it('upsert replaces or removes by ID; gyms find the overrides that mention them', () => {
    const a = makeOverride('leg', 'hotel', 'main', 'same', undefined, 1);
    const b = makeOverride('leg', 'hotel', 'main', 'custom', 5, 2);
    const c = makeOverride('row', 'home', 'hotel', 'same', undefined, 3);
    expect(upsertOverride([a, c], a.id, b)).toEqual([c, b]);
    expect(upsertOverride([a, c], a.id, undefined)).toEqual([c]);
    expect(overridesTouchingGyms([a, c], new Set(['hotel'])).map((o) => o.id)).toEqual([a.id, c.id]);
    expect(overridesTouchingGyms([a, c], new Set(['home'])).map((o) => o.id)).toEqual([c.id]);
  });
});
