import { describe, expect, it } from 'vitest';
import { averageIntensity, intensityBand, intensityLabel, intensityOf } from './intensity';
import { computeRecap } from './recap';
import { buildPRHistory } from './prs';
import { intensityInsights } from '../lib/recapDisplay';
import { set, we, workout } from '../test/fixtures';
import type { Exercise, Workout } from './types';

describe('intensity rating', () => {
  it('only whole numbers 1-10 count', () => {
    expect(intensityOf({ intensity: 7 })).toBe(7);
    expect(intensityOf({})).toBeUndefined();
    expect(intensityOf({ intensity: 0 })).toBeUndefined();
    expect(intensityOf({ intensity: 11 })).toBeUndefined();
    expect(intensityOf({ intensity: 6.5 })).toBeUndefined();
  });
  it('labels and bands', () => {
    expect(intensityLabel(1)).toBe('Very easy');
    expect(intensityLabel(7.4)).toBe('Hard');
    expect(intensityLabel(10)).toBe('All out');
    expect([4, 5, 7, 8].map(intensityBand)).toEqual(['easy', 'moderate', 'moderate', 'hard']);
  });
  it('averages only rated workouts', () => {
    expect(averageIntensity([{ intensity: 6 }, {}, { intensity: 9 }] as Workout[])).toEqual({ avg: 7.5, n: 2 });
    expect(averageIntensity([])).toEqual({ avg: undefined, n: 0 });
  });
});

const exMap = new Map<string, Exercise>([
  ['squat', { id: 'squat', name: 'Squat', bodyPart: 'Legs', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, primaryMuscles: ['quads'], secondaryMuscles: [] }],
  ['bench', { id: 'bench', name: 'Bench', bodyPart: 'Chest', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, primaryMuscles: ['chest_mid'], secondaryMuscles: [] }],
]);
const at = (m: number, day: number, h: number) => new Date(2026, m, day, h).getTime();
const legs = (ts: number, intensity: number | undefined, kg = 100) => workout(ts, [we('squat', [set(kg, 5), set(kg, 5), set(kg, 5)])], { name: 'Leg Day', intensity, finishedAt: ts + 80 * 60_000 });
const push = (ts: number, intensity: number | undefined) => workout(ts, [we('bench', [set(60, 8)])], { name: 'Push Day', intensity, finishedAt: ts + 40 * 60_000 });

describe('intensity in the recap', () => {
  // September 2026: Mondays 7, 14, 21 are hard evening leg days; Wednesdays 9 and 16 easy morning push days.
  const aug = [push(at(7, 5, 7), 5), push(at(7, 12, 7), 5), legs(at(7, 17, 18), 5)];
  const sep = [
    legs(at(8, 7, 18), 9), push(at(8, 9, 7), 5), legs(at(8, 14, 18), 8, 102.5), push(at(8, 16, 7), 6),
    legs(at(8, 21, 18), 9, 105), push(at(8, 23, 7), undefined),
  ];
  const all = [...aug, ...sep];
  const trackingOf = (id: string) => exMap.get(id)?.trackingType;
  const r = computeRecap({ kind: 'month', year: 2026, month: 8 }, { workouts: all, exMap, prs: buildPRHistory(all, trackingOf, false), gyms: [], settings: { countWarmupsInStats: false } }, at(9, 10, 12));
  const x = r.intensity!;

  it('averages the rated workouts and compares with the month before', () => {
    expect(x.rated).toBe(5);
    expect(x.of).toBe(6);
    expect(x.avg).toBeCloseTo(37 / 5);
    expect(x.prevAvg).toBe(5);
    expect(x.bands).toEqual({ easy: 0, moderate: 2, hard: 3 });
  });
  it('splits by weekday, time of day, week and workout name', () => {
    expect(x.byWeekday[0]).toEqual({ avg: 26 / 3, n: 3 });
    expect(x.byWeekday[2]).toEqual({ avg: 5.5, n: 2 });
    expect(x.byWeekday[4]).toEqual({ avg: undefined, n: 0 });
    expect(x.byTime.evening.avg).toBeCloseTo(26 / 3);
    expect(x.byTime.morning.avg).toBe(5.5);
    expect(x.buckets.map((b) => b.start)).toEqual(r.buckets.map((b) => b.start));
    expect(x.buckets.reduce((a, b) => a + b.n, 0)).toBe(5);
    expect(x.byName.map((n) => n.name)).toEqual(['Leg Day', 'Push Day']);
    expect(x.months).toHaveLength(12);
    expect(x.months![10]).toEqual(expect.objectContaining({ avg: 5, n: 3 }));
  });
  it('picks the hardest (latest on a tie) and easiest sessions', () => {
    expect(x.hardest).toEqual(expect.objectContaining({ name: 'Leg Day', value: 9, date: at(8, 21, 18) }));
    expect(x.easiest).toEqual(expect.objectContaining({ name: 'Push Day', value: 5 }));
  });
  it('compares harder sessions and PR days with the rest', () => {
    expect(x.harderSessions!.n).toBe(3);
    expect(x.harderSessions!.volumePct!).toBeGreaterThan(100);
    expect(x.harderSessions!.minutesPct!).toBeCloseTo(100);
    expect(x.prDays).toBeDefined();
  });
  it('makes a highlight when it moved by most of a point', () => {
    expect(r.highlights).toContainEqual({ kind: 'intensity', avg: x.avg, delta: x.avg - 5 });
  });
  it('turns into plain sentences', () => {
    const lines = intensityInsights(x);
    expect(lines).toContain('Mondays felt hardest (8.7), Wednesdays easiest (5.5).');
    expect(lines).toContain('Leg Day was your toughest workout (8.7 on average); Push Day the gentlest (5.5).');
    expect(lines).toContain('Evening sessions felt harder than morning ones: 8.7 vs 5.5.');
    expect(lines.some((l) => l.startsWith('Sessions you rated above your average moved'))).toBe(true);
  });
  it('is left out when nothing was rated', () => {
    const plain = sep.map((w) => ({ ...w, intensity: undefined }));
    const r2 = computeRecap({ kind: 'month', year: 2026, month: 8 }, { workouts: plain, exMap, prs: [], gyms: [], settings: { countWarmupsInStats: false } }, at(9, 10, 12));
    expect(r2.intensity).toBeUndefined();
  });
});
