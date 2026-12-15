import { describe, expect, it } from 'vitest';
import type { Exercise } from '../../domain/types';
import { SEED_BY_ID } from '../../db/seed';
import { set, we, workout } from '../../test/fixtures';
import { daysOffRange, expectedAt, goodDayBinLabel, goodDaySentence, goodDaySessions, mergeOrderedBins, timeRange } from './goodDay';
import { prepareAnalysis, type SessionPerformance } from './sessions';

const SQUAT = 'seed-squat-barbell';
const BENCH = 'seed-bench-press-barbell';
const LEG_PRESS = 'seed-leg-press';
const exercises = new Map<string, Exercise>([SQUAT, BENCH, LEG_PRESS].map((id) => [id, SEED_BY_ID.get(id)!]));

/** Monday 5 January 2026 plus `d` days, at `h`:00 local. */
const at = (d: number, h = 18) => new Date(2026, 0, 5 + d, h).getTime();

const sp = (day: number, valueKg: number): SessionPerformance => ({
  exerciseId: SQUAT, workoutId: `w${day}`, at: day * 86_400_000, day, gymKey: '', e1rmKg: valueKg, valueKg, gymFactor: 1,
  setId: `s${day}`, loadKg: valueKg, reps: 1, heaviestLoadKg: valueKg, performanceSets: 1, medianWorkingReps: 1,
});

describe('expected value from earlier sessions only', () => {
  it('extends a Theil–Sen line through the previous sessions (exact on a clean trend)', () => {
    const earlier = [0, 3, 7, 10].map((d) => sp(d, 100 * Math.exp(0.01 * d)));
    const e = expectedAt(earlier, 14)!;
    expect(Math.exp(e.ln)).toBeCloseTo(100 * Math.exp(0.14), 6);
    expect(e.basis.map((s) => s.day)).toEqual([0, 3, 7, 10]);
  });

  it('needs 4 earlier sessions within 70 days, uses the last 6, and skips after a gap of more than 21 days', () => {
    expect(expectedAt([0, 3, 7].map((d) => sp(d, 100)), 10)).toBeUndefined();
    // Day 0 is more than 70 days before day 80, so only 3 count.
    expect(expectedAt([0, 60, 65, 70].map((d) => sp(d, 100)), 80)).toBeUndefined();
    const many = [0, 2, 4, 6, 8, 10, 12, 14].map((d) => sp(d, 100));
    expect(expectedAt(many, 16)!.basis.map((s) => s.day)).toEqual([4, 6, 8, 10, 12, 14]);
    expect(expectedAt([0, 3, 7, 10].map((d) => sp(d, 100)), 31)).toBeDefined();
    expect(expectedAt([0, 3, 7, 10].map((d) => sp(d, 100)), 32)).toBeUndefined();
    // Sessions on the same day (or later) are never used.
    expect(expectedAt([0, 3, 7, 10, 14].map((d) => sp(d, 100)), 10)).toBeUndefined();
  });
});

describe('sessions and their conditions', () => {
  // Squat on Mon / Wed / Fri, a clean 0.2% a day trend (5 reps), bench first on Mondays, leg press after.
  const days = [0, 2, 4, 7, 9, 11, 14, 16, 18];
  const squatKg = (d: number) => 100 * Math.exp(0.002 * d);
  const history = (bump: Record<number, number> = {}) =>
    days.map((d) => {
      const monday = d % 7 === 0;
      const list = [we(SQUAT, [set(squatKg(d) * (1 + (bump[d] ?? 0)), 5)]), we(LEG_PRESS, [set(200, 8)])];
      if (monday) list.unshift(we(BENCH, [set(80, 5)]));
      return workout(at(d, d === 16 ? 7 : 18), list, { id: `w${d}`, gymId: 'g1' });
    });
  const run = (bump?: Record<number, number>) => {
    const workouts = history(bump);
    const data = prepareAnalysis({ workouts, exercises, countWarmups: false });
    const lifts = [...data.lifts.values()].map((l) => ({ exerciseId: l.exerciseId, sessions: l.sessions, gymSpecific: l.gymSpecific }));
    return goodDaySessions({ lifts, workouts: data.workouts, exercises, countWarmups: false });
  };

  it('measures each session against its expected value and records every condition', () => {
    const { units, skipped } = run({ 16: 0.05 });
    const squat = units.filter((u) => u.session.exerciseId === SQUAT);
    // The first four squat sessions have fewer than 4 earlier ones.
    expect(squat.map((u) => u.session.day - squat[0].session.day)).toEqual([0, 2, 5, 7, 9]);
    expect(skipped).toBe(4 * 2 + 3); // squat and leg press 4 each, bench (3 sessions) all
    const clean = squat.find((u) => u.session.workoutId === 'w9')!;
    expect(clean.residualPct).toBeCloseTo(0, 6);
    expect(clean.atoms).toEqual({ timeOfDay: 2, dayBefore: 1, order: 0, daysOff: 1, gym: 'g1' });
    // Day 14 is a Monday: bench is first, so squat is later; quads last trained on day 11 (3 days).
    expect(squat.find((u) => u.session.workoutId === 'w14')!.atoms).toMatchObject({ order: 1, daysOff: 2 });
    // Day 16: a 7:00 workout, 5% above the trend.
    const bumped = squat.find((u) => u.session.workoutId === 'w16')!;
    expect(bumped.residualPct).toBeCloseTo(5, 6);
    expect(bumped.atoms.timeOfDay).toBe(0);
    // Machines get no gym condition.
    expect(units.filter((u) => u.session.exerciseId === LEG_PRESS).every((u) => u.atoms.gym === undefined)).toBe(true);
  });

  it('never looks ahead: changing a later session leaves earlier residuals alone', () => {
    const a = run();
    const b = run({ 18: 0.2 });
    const before = (r: ReturnType<typeof run>) => r.units.filter((u) => u.session.day < b.units.find((x) => x.session.workoutId === 'w18')!.session.day);
    expect(before(b).map((u) => u.residual)).toEqual(before(a).map((u) => u.residual));
  });

  it('counts days off from training on an earlier day, as primary or secondary muscle', () => {
    // Same-day double: the earlier workout that day doesn't count as a day off.
    const workouts = [0, 2, 4, 7, 9].map((d) => workout(at(d), [we(SQUAT, [set(100, 5)])], { id: `a${d}` }));
    workouts.push(workout(at(11, 8), [we(LEG_PRESS, [set(200, 8)])], { id: 'early' }), workout(at(11, 19), [we(SQUAT, [set(100, 5)])], { id: 'late' }));
    const data = prepareAnalysis({ workouts, exercises, countWarmups: false });
    const lift = data.lifts.get(SQUAT)!;
    const { units } = goodDaySessions({ lifts: [{ exerciseId: SQUAT, sessions: lift.sessions, gymSpecific: false }], workouts: data.workouts, exercises, countWarmups: false });
    expect(units.find((u) => u.session.workoutId === 'late')!.atoms.daysOff).toBe(1); // day 9 → day 11
  });
});

describe('bins', () => {
  it('merges small ordered bins into their smaller neighbour until each has the minimum', () => {
    expect(mergeOrderedBins([20, 3, 2, 30], 8)).toEqual([[0, 1, 2], [3]]);
    expect(mergeOrderedBins([10, 9, 8, 30], 8)).toEqual([[0], [1], [2], [3]]);
    expect(mergeOrderedBins([0, 10, 10, 0], 8)).toEqual([[1], [2]]);
    expect(mergeOrderedBins([5, 3], 8)).toEqual([[0, 1]]);
    expect(mergeOrderedBins([0, 0], 8)).toEqual([]);
    // Values nobody has are dropped, so they never widen a label.
    expect(mergeOrderedBins([52, 0, 582], 8)).toEqual([[0], [2]]);
    expect(mergeOrderedBins([5, 0, 4, 30], 8)).toEqual([[0, 2], [3]]);
    // Ties: the first smallest bin goes, into the earlier neighbour.
    expect(mergeOrderedBins([9, 4, 4, 9], 8)).toEqual([[0], [1, 2], [3]]);
  });
});

describe('wording', () => {
  it('labels ranges', () => {
    expect([daysOffRange(0, 0), daysOffRange(1, 1), daysOffRange(0, 1), daysOffRange(2, 3), daysOffRange(3, 3)]).toEqual(['1 day', '2 days', '1–2 days', '3 or more days', '4 or more days']);
    expect([timeRange(0, 0), timeRange(1, 1), timeRange(2, 2), timeRange(0, 1), timeRange(1, 2)]).toEqual(['before 12:00', 'between 12:00 and 17:00', 'after 17:00', 'before 17:00', 'after 12:00']);
    expect(goodDayBinLabel('daysOff', [2, 3])).toBe('3 or more days off');
    expect(goodDayBinLabel('timeOfDay', [0, 2])).toBe('started before 12:00 or after 17:00');
    expect(goodDayBinLabel('gym', ['g1'], new Map([['g1', 'Downtown']]))).toBe('Downtown');
  });

  it('words the plan example and each condition, never causally', () => {
    const base = { who: 'Your lifts', effectPct: 3.2, nBest: 41, nRest: 57 };
    expect(goodDaySentence({ ...base, condition: 'daysOff', best: [2, 3], rest: [0, 1] })).toBe(
      'Your lifts went about 3% better when the muscle had 3 or more days off (41 sessions) than after 1–2 days (57 sessions).',
    );
    expect(goodDaySentence({ ...base, condition: 'daysOff', best: [1], rest: [0, 2, 3] })).toBe(
      'Your lifts went about 3% better when the muscle had 2 days off (41 sessions) than after 1 day or 3 or more days (57 sessions).',
    );
    expect(goodDaySentence({ ...base, condition: 'timeOfDay', best: [0], rest: [1, 2] })).toBe(
      'Your lifts went about 3% better in workouts started before 12:00 (41 sessions) than in those started after 12:00 (57 sessions).',
    );
    expect(goodDaySentence({ ...base, condition: 'dayBefore', best: [1], rest: [0] })).toBe(
      "Your lifts went about 3% better when you hadn't trained the day before (41 sessions) than when you had (57 sessions).",
    );
    expect(goodDaySentence({ ...base, who: 'Your Squat (Barbell)', condition: 'order', best: [0], rest: [1] })).toBe(
      'Your Squat (Barbell) went about 3% better as the first exercise of the workout (41 sessions) than later in it (57 sessions).',
    );
    expect(goodDaySentence({ ...base, condition: 'gym', best: ['a'], rest: ['b', ''], gymNames: new Map([['a', 'Downtown'], ['b', 'Hotel']]) })).toBe(
      'Your lifts went about 3% better at Downtown (41 sessions) than at Hotel or with no gym chosen (57 sessions).',
    );
  });
});
