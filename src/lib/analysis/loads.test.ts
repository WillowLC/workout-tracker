import { describe, expect, it } from 'vitest';
import { asPerformanceSet, bodyweightLookup, effectiveLoadKg, NO_BODYWEIGHT } from './loads';
import { set } from '../../test/fixtures';

const DAY = 86_400_000;
const T0 = new Date(2026, 5, 1, 18).getTime();
const bw80: (at: number) => number = () => 80;

describe('effective load', () => {
  it('follows the tracking type', () => {
    expect(effectiveLoadKg({ weight: 100 }, 'weight_reps', T0)).toBe(100);
    expect(effectiveLoadKg({ weight: 20 }, 'weighted_bodyweight', T0, bw80)).toBe(100);
    expect(effectiveLoadKg({ weight: undefined }, 'weighted_bodyweight', T0, bw80)).toBe(80);
    expect(effectiveLoadKg({ weight: 30 }, 'assisted_bodyweight', T0, bw80)).toBe(50);
    for (const t of ['reps_only', 'duration', 'distance_duration'] as const) expect(effectiveLoadKg({ weight: 50 }, t, T0, bw80)).toBeUndefined();
  });

  it('is unknown for bodyweight-based lifts until a bodyweight exists (Phase 3 plugs in)', () => {
    expect(effectiveLoadKg({ weight: 20 }, 'weighted_bodyweight', T0)).toBeUndefined();
    expect(effectiveLoadKg({ weight: 20 }, 'assisted_bodyweight', T0, NO_BODYWEIGHT)).toBeUndefined();
  });

  it('treats zero, negative and non-finite loads as none', () => {
    expect(effectiveLoadKg({ weight: 0 }, 'weight_reps', T0)).toBeUndefined();
    expect(effectiveLoadKg({ weight: -5 }, 'weight_reps', T0)).toBeUndefined();
    expect(effectiveLoadKg({ weight: NaN }, 'weight_reps', T0)).toBeUndefined();
    expect(effectiveLoadKg({ weight: Infinity }, 'weight_reps', T0)).toBeUndefined();
    expect(effectiveLoadKg({ weight: 90 }, 'assisted_bodyweight', T0, bw80)).toBeUndefined();
    expect(effectiveLoadKg({ weight: 80 }, 'assisted_bodyweight', T0, bw80)).toBeUndefined();
    expect(effectiveLoadKg({ weight: 10 }, 'weighted_bodyweight', T0, () => NaN)).toBeUndefined();
  });
});

describe('bodyweight lookup', () => {
  const lookup = bodyweightLookup([
    { at: T0, kg: 80 },
    { at: T0 + 10 * DAY, kg: 82 },
    { at: T0 + 60 * DAY, kg: 85 },
    { at: T0 + 61 * DAY, kg: -1 },
  ]);

  it('takes the nearest entry, the earlier one on a tie', () => {
    expect(lookup(T0)).toBe(80);
    expect(lookup(T0 + 4 * DAY)).toBe(80);
    expect(lookup(T0 + 5 * DAY)).toBe(80);
    expect(lookup(T0 + 6 * DAY)).toBe(82);
    expect(lookup(T0 - 3 * DAY)).toBe(80);
  });

  it('allows up to 14 calendar days, then is unknown', () => {
    expect(lookup(T0 + 24 * DAY)).toBe(82);
    expect(lookup(T0 + 25 * DAY)).toBeUndefined();
    expect(lookup(T0 - 15 * DAY)).toBeUndefined();
    expect(lookup(T0 + 61 * DAY)).toBe(85);
    expect(bodyweightLookup([])(T0)).toBeUndefined();
    expect(bodyweightLookup([{ at: T0, kg: 80 }], 3)(T0 + 4 * DAY)).toBeUndefined();
  });
});

describe('performance sets', () => {
  it('accepts completed normal and failure sets with 1 to 15 reps and a load', () => {
    expect(asPerformanceSet(set(100, 5), 'weight_reps', T0)).toMatchObject({ loadKg: 100, reps: 5 });
    expect(asPerformanceSet(set(100, 1, 'failure'), 'weight_reps', T0)).toMatchObject({ reps: 1 });
    expect(asPerformanceSet(set(100, 15), 'weight_reps', T0)).toBeDefined();
    expect(asPerformanceSet(set(10, 2), 'weighted_bodyweight', T0, bw80)).toMatchObject({ loadKg: 90 });
  });

  it('rejects warm-ups, drops, unfinished sets, bad reps and missing loads', () => {
    expect(asPerformanceSet(set(100, 5, 'warmup'), 'weight_reps', T0)).toBeUndefined();
    expect(asPerformanceSet(set(100, 5, 'drop'), 'weight_reps', T0)).toBeUndefined();
    expect(asPerformanceSet(set(100, 5, 'normal', { completed: false }), 'weight_reps', T0)).toBeUndefined();
    expect(asPerformanceSet(set(100, 16), 'weight_reps', T0)).toBeUndefined();
    expect(asPerformanceSet(set(100, 0), 'weight_reps', T0)).toBeUndefined();
    expect(asPerformanceSet(set(100, -3), 'weight_reps', T0)).toBeUndefined();
    expect(asPerformanceSet(set(100, 2.5), 'weight_reps', T0)).toBeUndefined();
    expect(asPerformanceSet(set(100, undefined), 'weight_reps', T0)).toBeUndefined();
    expect(asPerformanceSet(set(0, 5), 'weight_reps', T0)).toBeUndefined();
    expect(asPerformanceSet(set(undefined, 5), 'weight_reps', T0)).toBeUndefined();
    expect(asPerformanceSet(set(10, 5), 'reps_only', T0)).toBeUndefined();
    expect(asPerformanceSet(set(10, 5), 'weighted_bodyweight', T0)).toBeUndefined();
  });

  it('takes a higher rep cap when asked (calibration uses 15)', () => {
    expect(asPerformanceSet(set(60, 15), 'weight_reps', T0, NO_BODYWEIGHT, 15)).toBeDefined();
    expect(asPerformanceSet(set(60, 16), 'weight_reps', T0, NO_BODYWEIGHT, 15)).toBeUndefined();
  });
});
