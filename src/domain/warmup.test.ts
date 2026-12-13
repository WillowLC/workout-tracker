import { describe, expect, it } from 'vitest';
import { describeScheme, firstWorkingSet, insertWarmups, planWarmups } from './warmup';
import { nearestLoadableKg, standardPlates } from './inventory';
import { roundToStep } from './weightSteps';
import { previousForRows } from './previous';
import { setLabels } from './sets';
import { statSets, workoutVolume } from './records';
import type { GymInventory, Workout } from './types';
import { lbToKg } from './units';

const kgInv: GymInventory = { plateUnit: 'kg', plates: standardPlates('kg'), bars: [{ id: 'b', name: 'Bar', weightKg: 20 }], defaultBarId: 'b' };
const barbell = (inv: GymInventory) => ({ barKg: inv.bars[0].weightKg, round: (kg: number) => nearestLoadableKg(kg, inv, inv.bars[0]) ?? kg });
const step = (s: number) => ({ round: (kg: number) => roundToStep(kg, s) });
const flat = (xs: { weightKg: number; reps: number }[]) => xs.map((s) => `${Math.round(s.weightKg * 100) / 100}x${s.reps}`);

describe('planWarmups', () => {
  it('standard barbell: bar x 10, 40/60/80% rounded to plates', () => {
    expect(flat(planWarmups({ workingKg: 100, scheme: 'standard', ...barbell(kgInv) }))).toEqual(['20x10', '40x5', '60x3', '80x2']);
    // 40% of 82.5 = 33 -> 32.5; 60% = 49.5 -> 50; 80% = 66 -> 65.
    expect(flat(planWarmups({ workingKg: 82.5, scheme: 'standard', ...barbell(kgInv) }))).toEqual(['20x10', '32.5x5', '50x3', '65x2']);
  });

  it('short scheme', () => {
    expect(flat(planWarmups({ workingKg: 100, scheme: 'short', ...barbell(kgInv) }))).toEqual(['50x5', '75x3']);
    expect(describeScheme('standard')).toBe('bar × 10, 40% × 5, 60% × 3, 80% × 2');
    expect(describeScheme('short')).toBe('50% × 5, 75% × 3');
  });

  it('drops steps at or below the bar, keeping a single bar set', () => {
    // 40 kg: 40% = 16 -> the bar (kept once, with the bar step's reps); 60% = 24 -> 25; 80% = 32 -> 32.5.
    expect(flat(planWarmups({ workingKg: 40, scheme: 'standard', ...barbell(kgInv) }))).toEqual(['20x10', '25x3', '32.5x2']);
    // 30 kg: 12 and 18 both collapse into the one bar set.
    expect(flat(planWarmups({ workingKg: 30, scheme: 'standard', ...barbell(kgInv) }))).toEqual(['20x10', '25x2']);
    // Short scheme has no bar step, but 50% of 30 is under the bar: one bar set with that step's reps.
    expect(flat(planWarmups({ workingKg: 30, scheme: 'short', ...barbell(kgInv) }))).toEqual(['20x5', '22.5x3']);
  });

  it('drops duplicates after rounding and anything at or above the working weight', () => {
    expect(flat(planWarmups({ workingKg: 25, scheme: 'standard', ...barbell(kgInv) }))).toEqual(['20x10']);
    expect(planWarmups({ workingKg: 20, scheme: 'standard', ...barbell(kgInv) })).toEqual([]);
    expect(planWarmups({ workingKg: 0, scheme: 'standard', ...barbell(kgInv) })).toEqual([]);
    // Dumbbell 10 kg, 2 kg step: 4, 6, 8.
    expect(flat(planWarmups({ workingKg: 10, scheme: 'standard', ...step(2) }))).toEqual(['4x5', '6x3', '8x2']);
    // Dumbbell 4 kg: 1.6 -> 2, 2.4 -> 2 (duplicate), 3.2 -> 4 (= working).
    expect(flat(planWarmups({ workingKg: 4, scheme: 'standard', ...step(2) }))).toEqual(['2x5']);
  });

  it('skips the bar step for dumbbells and machines and rounds to the weight step', () => {
    expect(flat(planWarmups({ workingKg: 70, scheme: 'standard', ...step(5) }))).toEqual(['30x5', '40x3', '55x2']);
  });

  it('rounds to lb plates in a kg app', () => {
    const lbInv: GymInventory = { plateUnit: 'lb', plates: standardPlates('lb'), bars: [{ id: 'b', name: 'Bar', weightKg: lbToKg(45) }], defaultBarId: 'b' };
    const out = planWarmups({ workingKg: lbToKg(225), scheme: 'standard', ...barbell(lbInv) });
    expect(out.map((s) => Math.round((s.weightKg / lbToKg(1)) * 100) / 100)).toEqual([45, 90, 135, 180]);
  });
});

describe('insertWarmups', () => {
  const w: Workout = {
    id: 'w', name: 'Push', startedAt: 0,
    exercises: [{ id: 'we', exerciseId: 'bench', order: 0, sets: [
      { id: 'old-w', type: 'warmup', weight: 20, reps: 10, completed: true },
      { id: 's1', type: 'normal', weight: 100, reps: 5, completed: false },
      { id: 's2', type: 'normal', weight: 100, reps: 5, completed: false },
    ] }],
  };
  const plan = [{ weightKg: 40, reps: 5 }, { weightKg: 60, reps: 3 }];

  it('inserts before the first working set, as warm-ups with values, not completed', () => {
    const next = insertWarmups(w, 'we', plan, false);
    const sets = next.exercises[0].sets;
    expect(setLabels(sets)).toEqual(['W', 'W', 'W', '1', '2']);
    expect(sets.slice(1, 3)).toMatchObject([{ type: 'warmup', weight: 40, reps: 5, completed: false }, { type: 'warmup', weight: 60, reps: 3, completed: false }]);
    expect(sets[3].id).toBe('s1');
    expect(w.exercises[0].sets).toHaveLength(3); // pure
  });

  it('replaces existing warm-ups when asked', () => {
    const sets = insertWarmups(w, 'we', plan, true).exercises[0].sets;
    expect(sets.map((s) => s.type)).toEqual(['warmup', 'warmup', 'normal', 'normal']);
    expect(sets.some((s) => s.id === 'old-w')).toBe(false);
  });

  it('keeps PREVIOUS matched as before: working sets still match working sets', () => {
    const prev = [{ id: 'p1', type: 'normal' as const, weight: 95, reps: 5, completed: true }, { id: 'p2', type: 'normal' as const, weight: 97.5, reps: 5, completed: true }];
    const sets = insertWarmups(w, 'we', plan, true).exercises[0].sets;
    expect(previousForRows(sets, prev).map((s) => s?.id)).toEqual([undefined, undefined, 'p1', 'p2']);
  });

  it('finds the first working set (normal or failure, not warm-up or drop)', () => {
    expect(firstWorkingSet(w.exercises[0].sets)?.id).toBe('s1');
    expect(firstWorkingSet([{ id: 'd', type: 'drop', completed: false }, { id: 'f', type: 'failure', completed: false }])?.id).toBe('f');
    expect(firstWorkingSet([])).toBeUndefined();
  });

  it('generated warm-ups count in stats only with "Count warm-ups in stats"', () => {
    const next = insertWarmups(w, 'we', plan, true);
    // Check everything off, as if the sets were done.
    const done: Workout = { ...next, exercises: next.exercises.map((we) => ({ ...we, sets: we.sets.map((s) => ({ ...s, completed: true })) })) };
    const base: Workout = { ...w, exercises: w.exercises.map((we) => ({ ...we, sets: we.sets.filter((s) => s.type !== 'warmup').map((s) => ({ ...s, completed: true })) })) };
    const t = () => 'weight_reps' as const;
    expect(workoutVolume(done, t, false)).toBe(workoutVolume(base, t, false));
    expect(statSets(done.exercises[0], false)).toHaveLength(2);
    expect(statSets(done.exercises[0], true)).toHaveLength(4);
    expect(workoutVolume(done, t, true)).toBe(workoutVolume(base, t, false) + 40 * 5 + 60 * 3);
  });
});
