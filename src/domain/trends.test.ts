import { describe, expect, it } from 'vitest';
import { monthlyLiftTrend, monthlyMuscleTrends, summarize, topTrendLifts, trendMonths } from './trends';
import { set, we, workout } from '../test/fixtures';
import type { Exercise } from './types';

const exMap = new Map<string, Exercise>([
  ['bench', { id: 'bench', name: 'Bench', bodyPart: 'Chest', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, primaryMuscles: ['chest_mid'], secondaryMuscles: ['triceps_lateral'] }],
  ['pullup', { id: 'pullup', name: 'Pull Up', bodyPart: 'Back', equipment: 'Bodyweight', trackingType: 'reps_only', isCustom: false, primaryMuscles: ['lats'], secondaryMuscles: [] }],
]);
const d = (y: number, m: number, day: number) => new Date(y, m, day, 18).getTime();

describe('trend months', () => {
  it('runs 12 months ending with the month of the end', () => {
    const ms = trendMonths(d(2026, 11, 9));
    expect(ms).toHaveLength(12);
    expect(new Date(ms[0].start).getMonth()).toBe(0);
    expect(new Date(ms[11].start).getMonth()).toBe(11);
  });
  it('an exclusive end on a month boundary belongs to the month before', () => {
    const ms = trendMonths(new Date(2027, 0, 1).getTime());
    expect(new Date(ms[11].start).getFullYear()).toBe(2026);
    expect(new Date(ms[11].start).getMonth()).toBe(11);
  });
});

describe('monthly lift trend', () => {
  const ws = [
    workout(d(2026, 2, 3), [we('bench', [set(80, 5), set(70, 10)])]),
    workout(d(2026, 2, 20), [we('bench', [set(85, 3)])]),
    workout(d(2026, 5, 1), [we('bench', [set(90, 5), set(40, 10, 'warmup')]), we('pullup', [set(undefined, 8)])]),
    workout(d(2025, 5, 1), [we('bench', [set(200, 1)])]),
  ];
  const pts = monthlyLiftTrend(ws, 'bench', 'weight_reps', false, d(2026, 11, 9));
  it('takes the best e1RM per month and leaves untrained months empty', () => {
    expect(pts[2].value).toBeCloseTo(93.5, 5);
    expect(pts[5].value).toBe(105);
    expect(pts[0].value).toBeUndefined();
    expect(pts.filter((p) => p.value !== undefined)).toHaveLength(2);
  });
  it('summarizes first to last', () => {
    const s = summarize(pts);
    expect(s.months).toBe(2);
    expect(s.pct).toBeCloseTo(12.3, 1);
    expect(s.best).toBe(105);
  });
  it('follows reps for bodyweight lifts', () => {
    expect(monthlyLiftTrend(ws, 'pullup', 'reps_only', false, d(2026, 11, 9))[5].value).toBe(8);
  });
  it('picks the most-trained lifts', () => {
    expect(topTrendLifts(ws, exMap, false, d(2026, 11, 9))).toEqual(['bench', 'pullup']);
  });
});

describe('monthly muscle trends', () => {
  it('averages weekly sets per month, empty before the first workout', () => {
    const ws = [
      workout(d(2026, 10, 2), [we('bench', [set(80, 5), set(80, 5)])]),
      workout(d(2026, 10, 16), [we('bench', [set(80, 5), set(80, 5)])]),
    ];
    const t = monthlyMuscleTrends(ws, exMap, false, { weeklySetTarget: { min: 10, max: 20 } }, new Date(2026, 11, 1).getTime());
    const chest = t.find((m) => m.muscle === 'chest_mid')!;
    expect(chest.points[0].value).toBeUndefined();
    // November counts from Monday Nov 2, the week of the first workout: 29 days, 4 sets.
    expect(chest.points[11].value).toBeCloseTo(4 / (29 / 7), 2);
    const tri = t.find((m) => m.muscle === 'triceps_lateral')!;
    expect(tri.points[11].value).toBeCloseTo(2 / (29 / 7), 2);
    expect(chest.target).toEqual({ min: 10, max: 20 });
  });
});
