import { describe, expect, it } from 'vitest';
import type { Exercise } from './types';
import { conversionFor, convertKg, convertValues, hintSessions, isAdjusted, type GymFactorLookup } from './gymConversion';
import { previousForRows, previousSessions, placeholderFrom, type PreviousPerformance } from './previous';
import { suggestProgression } from './progression';
import { makeOverride } from './calibrationOverrides';
import { DEMO_GYM_MAIN, DEMO_GYM_TRAVEL, generateDemoData } from './demo';
import { SEED_BY_ID } from '../db/seed';
import { calibrateGyms } from '../lib/analysis/calibration';
import { set, we, workout } from '../test/fixtures';

const DAY = 86_400_000;
const T0 = new Date(2026, 0, 5, 18).getTime();
const at = (gymId: string | undefined, otherGym: boolean, sets = [set(40, 10), set(40, 10)]): PreviousPerformance => ({
  workoutId: `w-${gymId}`, startedAt: T0, sets, ...(gymId !== undefined ? { gymId } : {}), ...(otherGym ? { otherGym } : {}),
});
// Gym A reads 15% heavier than B: 40 kg at A is 46 kg at B.
const lookup: GymFactorLookup = (from, to) => (from === 'A' && to === 'B' ? 1.15 : from === 'B' && to === 'A' ? 1 / 1.15 : from === 'S' || to === 'S' ? 1 : undefined);

describe('conversionFor', () => {
  it('only for eligible exercises in the "other gym" case', () => {
    expect(conversionFor(at('A', true), 'B', true, lookup)).toEqual({ from: 'A', to: 'B', factor: 1.15 });
    expect(conversionFor(at('A', true), 'B', false, lookup)).toBeUndefined(); // free weights: never
    expect(conversionFor(at('B', false), 'B', true, lookup)).toBeUndefined(); // same gym
    expect(conversionFor(at(undefined, false), 'B', true, lookup)).toBeUndefined(); // a gym-less session: as before
    expect(conversionFor(at('A', true), undefined, true, lookup)).toBeUndefined(); // workout with no gym
    expect(conversionFor(undefined, 'B', true, lookup)).toBeUndefined();
  });

  it('a provisional factor carries how many sessions it rests on (D7)', () => {
    const provisional: GymFactorLookup = () => ({ factor: 0.88, provisionalFrom: 1 });
    expect(conversionFor(at('A', true), 'B', true, provisional)).toEqual({ from: 'A', to: 'B', factor: 0.88, provisionalFrom: 1 });
    expect(conversionFor(at('A', true), 'B', true, () => ({ factor: 0.88 }))).toEqual({ from: 'A', to: 'B', factor: 0.88 });
  });

  it('no usable factor: a conversion without a factor (weights stay as they are)', () => {
    const c = conversionFor(at('C', true), 'B', true, lookup);
    expect(c).toEqual({ from: 'C', to: 'B' });
    expect(isAdjusted(c)).toBe(false);
    expect(conversionFor(at('A', true), 'B', true, undefined)).toEqual({ from: 'A', to: 'B' }); // calibration not ready yet
    expect(conversionFor(at('A', true), 'B', true, () => NaN)).toEqual({ from: 'A', to: 'B' });
  });

  it('a factor of 1 ("about the same") is not adjusted', () => {
    const c = conversionFor(at('S', true), 'B', true, lookup);
    expect(c?.factor).toBe(1);
    expect(isAdjusted(c)).toBe(false);
  });
});

describe('converting weights', () => {
  it('previous weight × factor, rounded to the weight step', () => {
    expect(convertKg(40, 1.15, 5)).toBe(45); // 46 → 45
    expect(convertKg(40, 1.15, 2.5)).toBe(45); // 46 → 45
    expect(convertKg(40, 1.15, 1)).toBe(46);
    expect(convertKg(40, 1 / 1.15, 10)).toBe(30); // 34.8 → 30
    expect(convertKg(45.36, 1.1, 2.268)).toBeCloseTo(49.896, 3); // lb steps (5 lb) stay on the lb grid
  });

  it('ghost values keep reps and RPE, change the weight only when adjusted', () => {
    const c = conversionFor(at('A', true), 'B', true, lookup);
    expect(convertValues({ weight: 40, reps: 10, rpe: 8 }, c, 5)).toEqual({ weight: 45, reps: 10, rpe: 8 });
    expect(convertValues({ reps: 10 }, c, 5)).toEqual({ reps: 10 });
    expect(convertValues(undefined, c, 5)).toBeUndefined();
    const none = { weight: 40, reps: 10 };
    expect(convertValues(none, { from: 'C', to: 'B' }, 5)).toBe(none);
    expect(convertValues(none, undefined, 5)).toBe(none);
  });
});

describe('progression hints from another gym', () => {
  const range = { min: 8, max: 12 };
  const hint = (pool: PreviousPerformance[], eligible = true, lk: GymFactorLookup | undefined = lookup) => {
    const sessions = hintSessions(pool, 'B', eligible, lk, 5);
    return sessions ? suggestProgression({ sessions, range, stepKg: 5, tracking: 'weight_reps' }) : null;
  };

  it('converts the weight with the same factor as the ghosts', () => {
    // 40 × 12, 12 at A: increase. 40 kg at A ≈ 45 kg here, so try 50 kg (not 45).
    expect(hint([at('A', true, [set(40, 12), set(40, 12)])])).toEqual({ kind: 'increase', weightKg: 50, reps: 8 });
    expect(hint([at('A', true, [set(40, 10), set(40, 9)])])).toEqual({ kind: 'hold', weightKg: 45, targetReps: 10 });
  });

  it('suppresses the hint when there is no usable factor', () => {
    expect(hint([at('C', true, [set(40, 12), set(40, 12)])])).toBeNull();
    expect(hintSessions([at('A', true)], 'B', true, undefined, 5)).toBeNull(); // calibration not ready yet
  });

  it('leaves free weights and same-gym sessions as they were', () => {
    expect(hint([at('C', true, [set(40, 12), set(40, 12)])], false)).toEqual({ kind: 'increase', weightKg: 45, reps: 8 });
    expect(hint([at('B', false, [set(40, 10), set(40, 9)])])).toEqual({ kind: 'hold', weightKg: 40, targetReps: 10 });
  });

  it('decrease needs both sessions: one from an unconvertible gym drops out', () => {
    const low = [set(40, 6), set(40, 6)];
    expect(hint([at('A', true, low), at('A', true, low)])).toEqual({ kind: 'decrease', weightKg: 40 }); // 45 here − 5
    expect(hint([at('A', true, low), at('C', true, low)])).toBeNull(); // only the latest is usable: no decrease, nothing in range
  });
});

describe('PREVIOUS matching is unchanged; rows get converted ghosts', () => {
  it('the same session and sets are matched; only the ghost weight changes', () => {
    const history = [workout(T0, [we('lp', [set(40, 10), set(40, 8)])], { gymId: 'A' })];
    const pool = previousSessions('lp', history, { gymId: 'B' });
    expect(pool[0].otherGym).toBe(true);
    const rows = previousForRows([{ type: 'normal' }, { type: 'normal' }, { type: 'normal' }], pool[0].sets);
    expect(rows.map((r) => r?.reps)).toEqual([10, 8, 8]);
    const c = conversionFor(pool[0], 'B', true, lookup);
    expect(rows.map((r) => convertValues(placeholderFrom(r), c, 5)?.weight)).toEqual([45, 45, 45]);
    expect(rows.map((r) => r?.weight)).toEqual([40, 40, 40]); // what PREVIOUS shows: what was lifted
  });
});

describe('with real calibration results', () => {
  const NOW = new Date(2026, 11, 13, 12).getTime();
  let n = 0;
  const { workouts } = generateDemoData(NOW, () => `demo-${++n}`);
  const exercises = new Map<string, Exercise>();
  for (const w of workouts) for (const e of w.exercises) exercises.set(e.exerciseId, SEED_BY_ID.get(e.exerciseId)!);
  const res = calibrateGyms({ workouts, exercises, countWarmups: false });
  const LP = 'seed-leg-press';
  const lpAt = (gym: string) => workouts.filter((w) => w.gymId === gym && w.exercises.some((e) => e.exerciseId === LP)).sort((a, b) => a.startedAt - b.startedAt);

  it('editing the first hotel leg press: PREVIOUS is from downtown and the ghost is converted (hotel reads ~15% heavier)', () => {
    const first = lpAt(DEMO_GYM_TRAVEL)[0];
    const prior = workouts.filter((w) => w.startedAt < first.startedAt);
    const pool = previousSessions(LP, prior, { gymId: DEMO_GYM_TRAVEL });
    expect(pool[0].gymId).toBe(DEMO_GYM_MAIN);
    const c = conversionFor(pool[0], DEMO_GYM_TRAVEL, true, (f, t) => res.factor(LP, f, t));
    expect(isAdjusted(c)).toBe(true);
    expect(Math.abs(c!.factor! * 1.15 - 1)).toBeLessThan(0.04);
    const w0 = pool[0].sets.find((s) => s.type === 'normal')!.weight!;
    expect(convertValues({ weight: w0 }, c, 10)?.weight).toBe(Math.round((w0 * c!.factor!) / 10) * 10);
  });

  it('a brand-new gym has nothing learned; an override converts, "different machine" does not', () => {
    const pool = previousSessions(LP, workouts, { gymId: 'gym-new' });
    expect(pool[0].otherGym).toBe(true);
    expect(conversionFor(pool[0], 'gym-new', true, (f, t) => res.factor(LP, f, t))?.factor).toBeUndefined();

    const from = pool[0].gymId!;
    for (const [kind, percent, expected] of [['custom', 10, 'adjusted'], ['same', undefined, 'same'], ['different', undefined, 'none']] as const) {
      const o = makeOverride(LP, 'gym-new', res.exercises.get(LP)!.referenceGym!, kind, percent, 1);
      const r2 = calibrateGyms({ workouts, exercises, countWarmups: false, overrides: [o] });
      const c = conversionFor(pool[0], 'gym-new', true, (f, t) => r2.factor(LP, f, t));
      if (expected === 'none') expect(c?.factor).toBeUndefined();
      else if (expected === 'same') expect(isAdjusted(c)).toBe(false);
      else {
        // New gym reads 10% heavier than downtown: weight there ÷ 1.1 here (through the hotel's learned factor when PREVIOUS was at the hotel).
        expect(isAdjusted(c)).toBe(true);
        expect(c!.factor!).toBeCloseTo((from === DEMO_GYM_MAIN ? 1 : res.exercises.get(LP)!.gym(from).toReference!) / 1.1, 6);
      }
    }
  });

  it('free weights are never converted, even with a factor-like lookup', () => {
    const bench = 'seed-bench-press-barbell';
    const pool = previousSessions(bench, workouts, { gymId: 'gym-new' });
    expect(conversionFor(pool[0], 'gym-new', false, () => 1.5)).toBeUndefined();
    expect(res.exercises.has(bench)).toBe(false);
  });

  it('demo sessions span both gyms', () => {
    expect(lpAt(DEMO_GYM_MAIN).length).toBeGreaterThan(10);
    expect(lpAt(DEMO_GYM_TRAVEL).length).toBeGreaterThan(5);
    expect(DAY).toBe(86_400_000);
  });
});
