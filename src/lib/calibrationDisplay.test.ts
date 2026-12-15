import { describe, expect, it } from 'vitest';
import { makeOverride } from '../domain/calibrationOverrides';
import { calibrateExercise, type CalibrationSession } from './analysis/calibration';
import { mulberry32 } from './analysis/random';
import { calibrationSentence, customPercent, formatFactor, gymLabel, gymStatus, percentOf, readsText, sheetGym } from './calibrationDisplay';

const DAY = 86_400_000;
const T0 = new Date(2026, 0, 5, 18).getTime();

/** A every 3 days, B every `bEvery`, B reading `heavier` times heavier, with a little noise. */
function sessions(heavier: number, opts: { bEvery?: number; noise?: number; days?: number } = {}): CalibrationSession[] {
  const rng = mulberry32(3);
  const out: CalibrationSession[] = [];
  const add = (gym: string, day: number, f: number) =>
    out.push({ workoutId: `${gym}${day}`, gymKey: gym, day, at: T0 + day * DAY, e1rmKg: (100 / f) * (1 + (opts.noise ?? 0.01) * (rng() - 0.5)), reps: 8 });
  for (let d = 0; d < (opts.days ?? 300); d += 3) add('A', d, 1);
  for (let d = 1; d < (opts.days ?? 300); d += opts.bEvery ?? 10) add('B', d, heavier);
  return out;
}

describe('words', () => {
  it('percent and "reads" text', () => {
    expect(percentOf(1.15)).toBe(15);
    expect(percentOf(0.87)).toBe(-13);
    expect(readsText(1.15)).toBe('reads about 15% heavier');
    expect(readsText(0.92)).toBe('reads about 8% lighter');
    expect(readsText(1.002)).toBe('reads about the same');
    expect(formatFactor(2.43)).toBe('2.4×');
    expect(formatFactor(0.456)).toBe('0.46×');
  });

  it('gym names, including no gym and deleted gyms', () => {
    const gyms = [{ id: 'g1', name: 'Downtown' }];
    expect(gymLabel('g1', gyms)).toBe('Downtown');
    expect(gymLabel('', gyms)).toBe('No gym');
    expect(gymLabel('gone', gyms)).toBe('A deleted gym');
  });

  it('custom percent: direction, bounds and rounding', () => {
    expect(customPercent(15, 'heavier')).toBe(15);
    expect(customPercent(10, 'lighter')).toBe(-10);
    expect(customPercent(12.345, 'heavier')).toBe(12.3);
    expect(customPercent(100, 'heavier')).toBe(100);
    expect(customPercent(101, 'heavier')).toBeUndefined();
    expect(customPercent(50, 'lighter')).toBe(-50);
    expect(customPercent(51, 'lighter')).toBeUndefined();
    expect(customPercent(0, 'heavier')).toBeUndefined();
    expect(customPercent(undefined, 'heavier')).toBeUndefined();
  });

  it('the workout sheet is about the gym of the pair that is not the reference', () => {
    expect(sheetGym({ referenceGym: 'A' }, 'A', 'B')).toBe('B');
    expect(sheetGym({ referenceGym: 'B' }, 'A', 'B')).toBe('A');
    expect(sheetGym({ referenceGym: 'R' }, 'A', 'B')).toBe('B');
    expect(sheetGym(undefined, 'A', 'B')).toBe('B');
  });
});

describe('every status', () => {
  it('reference', () => {
    const c = calibrateExercise('x', sessions(1.15));
    const s = gymStatus(c.gym('A'), 'Downtown');
    expect(s).toMatchObject({ kind: 'reference', label: 'Reference', converted: false, yours: false });
    expect(calibrationSentence('Leg Press', 'Downtown', 'Downtown', c.gym('A'))).toBeUndefined();
  });

  it('reads N% heavier (learned) and its sentence', () => {
    const c = calibrateExercise('x', sessions(1.15));
    const g = c.gym('B');
    const s = gymStatus(g, 'Downtown');
    expect(s).toMatchObject({ kind: 'heavier', label: 'Reads 15% heavier', short: '+15%', converted: true, yours: false });
    expect(s.detail).toBe(`Learned from ${g.pairs} sessions.`);
    expect(calibrationSentence('Leg Press', 'Hotel', 'Downtown', g)).toBe(`Leg Press at Hotel reads about 15% heavier than at Downtown (learned from ${g.pairs} sessions).`);
  });

  it('reads N% lighter', () => {
    const s = gymStatus(calibrateExercise('x', sessions(0.9)).gym('B'), 'Downtown');
    expect(s).toMatchObject({ kind: 'lighter', label: 'Reads 10% lighter', short: '−10%', converted: true });
  });

  it('about the same', () => {
    const s = gymStatus(calibrateExercise('x', sessions(1.01)).gym('B'), 'Downtown');
    expect(s).toMatchObject({ kind: 'same', label: 'About the same', converted: false });
    expect(s.detail).toMatch(/aren’t converted/);
  });

  it('still learning with an estimate: ghosts use part of it (D7)', () => {
    const c = calibrateExercise('x', sessions(1.15, { days: 20, bEvery: 14 }));
    const s = gymStatus(c.gym('B'), 'Downtown');
    // Two sessions measured 15%; ghosts use about 13% until a third agrees.
    expect(s).toMatchObject({ kind: 'learning', label: 'Estimate: about 13% heavier', short: '~+13%', converted: true });
    expect(s.detail).toBe('Measured 15% heavier from 2 sessions. Ghosts use 13% until 1 more session agrees.');
  });

  it('still learning with nothing to go on: needs N more sessions', () => {
    const c = calibrateExercise('x', sessions(1.15, { days: 20, bEvery: 14 }));
    // A gym with no sessions at all.
    expect(gymStatus(c.gym('new'), 'Downtown')).toMatchObject({ label: 'Still learning: needs 3 more sessions', converted: false });
  });

  it('noisy sessions say why, and are used even more cautiously', () => {
    const g = calibrateExercise('x', sessions(1.15, { noise: 0.6 })).gym('B');
    const s = gymStatus(g, 'Downtown');
    expect(s.kind).toBe('learning');
    expect(s.detail).toMatch(/vary a lot|changes the answer/);
    expect(g.provisional!.toReference - 1).toBeLessThan((g.estimate!.factor - 1) * 0.8);
  });

  it('might be a different machine', () => {
    const s = gymStatus(calibrateExercise('x', sessions(2.5)).gym('B'), 'Downtown');
    expect(s).toMatchObject({ kind: 'different', label: 'Might be a different machine', converted: false });
    expect(s.detail).toMatch(/2\.5× those at Downtown/);
  });

  it('your settings: custom, same, different, and one that cannot be applied', () => {
    const base = sessions(1.15);
    const custom = calibrateExercise('x', base, [makeOverride('x', 'B', 'A', 'custom', 20, 1)]).gym('B');
    expect(gymStatus(custom, 'Downtown')).toMatchObject({ kind: 'heavier', label: 'Reads 20% heavier', yours: true, converted: true });
    expect(calibrationSentence('Leg Press', 'Hotel', 'Downtown', custom)).toBe('Leg Press at Hotel reads about 20% heavier than at Downtown (your setting).');
    const same = calibrateExercise('x', base, [makeOverride('x', 'B', 'A', 'same', undefined, 1)]).gym('B');
    expect(gymStatus(same, 'Downtown')).toMatchObject({ kind: 'same', label: 'Same as Downtown', yours: true });
    const diff = calibrateExercise('x', base, [makeOverride('x', 'B', 'A', 'different', undefined, 1)]).gym('B');
    expect(gymStatus(diff, 'Downtown')).toMatchObject({ kind: 'different', label: 'Different machine', yours: true, converted: false });
    // Compared with a gym that has no factor: not converted, and it says so.
    const lost = calibrateExercise('x', base, [makeOverride('x', 'C', 'nowhere', 'custom', 10, 1)]).gym('C');
    expect(gymStatus(lost, 'Downtown')).toMatchObject({ kind: 'unresolved', yours: true, converted: false });
  });
});
