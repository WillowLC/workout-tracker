import { describe, expect, it } from 'vitest';
import { compactWeight, formatTrainingTime, mostRested, pushPullBalance, pushPullSets, timeTrained, usualStart, weekDays, weekStreak, weeklyVolumes } from './homeStats';
import { weekPeriod } from './muscles';
import { set, we, workout } from '../test/fixtures';
import type { Exercise } from './types';

const ex = (id: string, primaryMuscles: Exercise['primaryMuscles']): Exercise =>
  ({ id, name: id, bodyPart: 'Other', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, primaryMuscles, secondaryMuscles: [] });
const exMap = new Map<string, Exercise>([
  ['bench', ex('bench', ['chest_mid'])],
  ['row', ex('row', ['upper_back'])],
  ['curl', ex('curl', ['biceps_short'])],
  ['squat', ex('squat', ['quads'])],
]);
const trackingOf = (id: string) => exMap.get(id)?.trackingType;
const at = (d: number, h = 18, m = 0) => new Date(2026, 11, d, h, m).getTime(); // December 2026
const NOW = at(10, 12); // Thursday 10 Dec 2026, noon

describe('home tile stats', () => {
  it('this week: trained days, today and the days ahead', () => {
    const days = weekDays([workout(at(7), []), workout(at(8), []), workout(at(10, 7), [], { finishedAt: undefined })], NOW);
    expect(days.map((d) => d.trained)).toEqual([true, true, false, false, false, false, false]);
    expect(days.findIndex((d) => d.today)).toBe(3);
    expect(days.map((d) => d.future)).toEqual([false, false, false, false, true, true, true]);
  });

  it('week streak counts back from this week, or last week while this one is still empty', () => {
    const weeks = (offsets: number[]) => offsets.map((o) => workout(weekPeriod(NOW, o).start + 3600_000 * 30, []));
    expect(weekStreak(weeks([0, -1, -2, -4]), NOW).weeks).toBe(3);
    expect(weekStreak(weeks([-1, -2]), NOW)).toMatchObject({ weeks: 2, thisWeek: false });
    expect(weekStreak(weeks([-2]), NOW).weeks).toBe(0);
    const r = weekStreak(weeks([0, -13, -14]), NOW).recent;
    expect(r).toHaveLength(14);
    expect(r[0]).toBe(true);
    expect(r[13]).toBe(true);
    expect(r.filter(Boolean)).toHaveLength(2);
  });

  it('weekly volume per week, this week last', () => {
    const v = weeklyVolumes([workout(at(8), [we('bench', [set(100, 5)])]), workout(at(1), [we('bench', [set(50, 10), set(50, 10)])])], trackingOf, false, NOW, 8);
    expect(v).toHaveLength(8);
    expect(v[7].kg).toBe(500);
    expect(v[6].kg).toBe(1000);
    expect(v[7].start).toBe(weekPeriod(NOW).start);
  });

  it('push : pull sets and balance', () => {
    const p = pushPullSets([workout(at(8), [we('bench', [set(80, 8), set(80, 8)]), we('row', [set(60, 10)]), we('curl', [set(20, 10)]), we('squat', [set(100, 5)])])], exMap, false, { start: at(1, 0), end: at(31, 23) });
    expect(p).toEqual({ push: 2, pull: 2 });
    expect(pushPullBalance(2, 2)).toBe('balanced');
    expect(pushPullBalance(3, 2)).toBe('push');
    expect(pushPullBalance(1, 2)).toBe('pull');
    expect(pushPullBalance(1, 0)).toBe('push');
  });

  it('time trained this week', () => {
    const w = workout(at(8), [we('bench', [set(80, 8, 'normal', { completedAt: at(8, 18, 50) })])], { finishedAt: at(8, 19) });
    expect(timeTrained([w, workout(at(1), [])], weekPeriod(NOW))).toEqual({ ms: 3600_000, sessions: 1 });
    expect(formatTrainingTime(45 * 60_000)).toBe('45 min');
    expect(formatTrainingTime(125 * 60_000)).toBe('2h 05');
  });

  it('usual start: median time and the leading weekday', () => {
    expect(usualStart([workout(at(7), []), workout(at(8), [])], NOW)).toBeUndefined();
    const r = usualStart([workout(at(7, 18, 28), []), workout(at(1, 18, 31), []), workout(at(8, 7), []), workout(at(2, 18, 33), []), workout(at(9, 19), [])], NOW)!;
    expect(r.minutes).toBe(18 * 60 + 30);
    expect(r.n).toBe(5);
  });

  it('most rested: muscle groups trained in the last 4 weeks, longest rest first', () => {
    const ws = [
      workout(at(9), [we('bench', [set(80, 8)])]),
      workout(at(6), [we('row', [set(60, 8)])]),
      workout(at(4), [we('curl', [set(20, 8)])]),
      workout(new Date(2026, 9, 1).getTime(), [we('squat', [set(100, 5)])]),
    ];
    expect(mostRested(ws, exMap, NOW).map((r) => [r.label, r.days])).toEqual([['Biceps', 6], ['Upper back', 4], ['Chest', 1]]);
  });

  it('compact weights', () => {
    expect(compactWeight(845)).toEqual({ num: '845', suffix: '' });
    expect(compactWeight(21_400)).toEqual({ num: '21.4', suffix: 'k' });
    expect(compactWeight(1_234_000)).toEqual({ num: '1.2', suffix: 'M' });
    expect(compactWeight(845_300)).toEqual({ num: '845', suffix: 'k' });
  });
});
