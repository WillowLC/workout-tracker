import { describe, expect, it } from 'vitest';
import { computeRecap } from '../domain/recap';
import { buildPRHistory } from '../domain/prs';
import { set, we, workout } from '../test/fixtures';
import type { Exercise, Settings, Workout } from '../domain/types';
import { buildRecapDisplay, lifterPersona, pushPullView, ratioText2 } from './recapDisplay';
import { safePixelRatio } from './share';

const exMap = new Map<string, Exercise>([
  ['squat', { id: 'squat', name: 'Squat', bodyPart: 'Legs', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, primaryMuscles: ['quads', 'glutes'], secondaryMuscles: [] }],
  ['bench', { id: 'bench', name: 'Bench', bodyPart: 'Chest', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, primaryMuscles: ['chest_mid'], secondaryMuscles: [] }],
]);
const d = (m: number, day: number) => new Date(2026, m, day, 18).getTime();
const settings = { unit: 'kg', countWarmupsInStats: false, weeklySetTarget: { min: 10, max: 20 } } as unknown as Settings;

function recap(ws: Workout[], month: number) {
  const trackingOf = (id: string) => exMap.get(id)?.trackingType;
  return computeRecap({ kind: 'month', year: 2026, month }, { workouts: ws, exMap, prs: buildPRHistory(ws, trackingOf, false), gyms: [], settings }, d(11, 9));
}

describe('lifter type', () => {
  it('heavy singles to triples make a Powerhouse', () => {
    const ws = [3, 10, 17].map((day) => workout(d(5, day), [we('bench', Array.from({ length: 8 }, () => set(100, 3)))]));
    expect(lifterPersona(recap(ws, 5)).name).toBe('The Powerhouse');
  });
  it('mostly legs makes a Leg Day Loyalist', () => {
    const ws = [3, 10, 17].map((day) => workout(d(5, day), [we('squat', Array.from({ length: 12 }, () => set(100, 8)))]));
    expect(lifterPersona(recap(ws, 5)).name).toBe('The Leg Day Loyalist');
  });
  it('falls back to the Steady Grinder', () => {
    const ws = [workout(d(5, 3), [we('bench', [set(60, 8)])])];
    const p = lifterPersona(recap(ws, 5));
    expect(p.name).toBe('The Steady Grinder');
    expect(p.traits).toEqual(['1 workout']);
  });
});

describe('recap story display', () => {
  it('builds the story, summary and 12-month trends', () => {
    const ws = [
      workout(d(3, 6), [we('bench', [set(80, 5)])]),
      workout(d(5, 3), [we('bench', [set(85, 5), set(85, 5)]), we('squat', [set(100, 5)])]),
      workout(d(5, 10), [we('bench', [set(90, 5)])]),
    ];
    const v = buildRecapDisplay(recap(ws, 5), exMap, settings, d(11, 9), undefined, ws);
    expect(v.story?.showedUp.workouts).toBe(2);
    expect(v.story?.topLifts.map((l) => l.name)).toEqual(['Bench', 'Squat']);
    expect(v.story?.summary.topLifts[0]).toBe('Bench');
    const sum = v.story!.summary;
    expect(sum.stats.map((x) => x.label)).toEqual(['Workouts', 'Hours', 'Volume', 'PRs', 'Sets', 'Weeks']);
    expect(sum.moments.find((m) => m.label === 'Heaviest set')?.value).toMatch(/^Squat 100/);
    expect(sum.rhythm.bars.reduce((n, b) => n + b.value, 0)).toBe(2);
    expect(sum.topRegion).toMatch(/^Chest · \d+%$/);
    const bench = v.trends!.lifts.find((l) => l.name === 'Bench')!;
    expect(bench.values).toHaveLength(12);
    // June is the last month; April had 80 × 5, June 90 × 5.
    expect(bench.values[11]).toBe(105);
    expect(bench.values[9]).toBeCloseTo(93.33, 1);
    expect(bench.values[10]).toBeUndefined();
    expect(v.trends!.months[11]).toBe('Jun 26');
    expect(v.trends!.muscles[0].name).toBe('Mid chest');
  });
  it('has no trends without the workout list', () => {
    const ws = [workout(d(5, 3), [we('bench', [set(85, 5)])])];
    expect(buildRecapDisplay(recap(ws, 5), exMap, settings, d(11, 9)).trends).toBeUndefined();
  });
});

describe('push : pull', () => {
  it('shows two decimals, larger side first', () => {
    expect(ratioText2(1.0833)).toBe('1.08 : 1');
    expect(ratioText2(0.8)).toBe('1 : 1.25');
  });
  it('rates the balance', () => {
    const sets = { push: 10, pull: 10 };
    expect(pushPullView(1.05, sets)).toMatchObject({ tone: 'good', verdict: 'Balanced' });
    expect(pushPullView(0.75, sets)).toMatchObject({ tone: 'good', verdict: 'Pull-leaning' });
    expect(pushPullView(0.5, sets)).toMatchObject({ tone: 'warn', verdict: 'Pull-heavy' });
    expect(pushPullView(1.25, sets)).toMatchObject({ tone: 'warn', verdict: 'Push-leaning' });
    expect(pushPullView(1.6, sets, 1.2)).toMatchObject({ tone: 'bad', verdict: 'Push-heavy', prev: '1.20 : 1' });
    expect(pushPullView(1, sets).pushShare).toBe(0.5);
  });
});

describe('poster pixel ratio', () => {
  it('keeps 2x for a normal card', () => {
    expect(safePixelRatio(390, 600)).toBe(2);
  });
  it('drops to stay within mobile canvas limits', () => {
    const r = safePixelRatio(420, 9000);
    expect(420 * 9000 * r * r).toBeLessThanOrEqual(16_000_000);
    expect(9000 * r).toBeLessThanOrEqual(16_000);
  });
});
