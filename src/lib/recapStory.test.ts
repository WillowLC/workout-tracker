import { describe, expect, it } from 'vitest';
import { computeRecap } from '../domain/recap';
import { buildPRHistory } from '../domain/prs';
import { set, we, workout } from '../test/fixtures';
import type { Exercise, Settings, Workout } from '../domain/types';
import { PERSONA_NAMES, buildRecapDisplay, lifterPersona, pushPullView, ratioText2, timeComparisons } from './recapDisplay';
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

describe('recap wording and extra data', () => {
  it('fresh lifts show the best set of the first log vs the best set ever, with dates', () => {
    const ws = [
      workout(d(5, 3), [we('bench', [set(60, 8), set(80, 5), set(70, 6)])]),
      workout(d(5, 10), [we('bench', [set(85, 5)])]),
      // After the recap month: still counts as the best ever.
      workout(d(7, 2), [we('bench', [set(92.5, 3)])]),
    ];
    const v = buildRecapDisplay(recap(ws, 5), exMap, settings, d(11, 9));
    expect(v.strength?.counts).toBeUndefined();
    const bench = v.strength!.lifts[0];
    expect(bench.e1rm).toBeUndefined();
    expect(bench.first).toMatchObject({ set: '80 kg × 5', best: { set: '92.5 kg × 3' }, stillBest: false });
    expect(bench.first?.date).toMatch(/3/);
    expect(bench.first?.best.date).toMatch(/2/);
  });
  it('says so when the first log is still the best', () => {
    const ws = [workout(d(5, 3), [we('bench', [set(80, 5)])]), workout(d(5, 10), [we('bench', [set(70, 5)])])];
    expect(buildRecapDisplay(recap(ws, 5), exMap, settings, d(11, 9)).strength!.lifts[0].first?.stillBest).toBe(true);
  });
  it('picks one time comparison per opening', () => {
    const ws = [3, 10, 17].map((day) => workout(d(5, day), [we('bench', [set(60, 8)])]));
    const r = recap(ws, 5);
    const picks = new Set([0, 0.3, 0.6, 0.99].map((x) => buildRecapDisplay(r, exMap, settings, d(11, 9), undefined, undefined, () => x).story!.showedUp.comparison));
    expect(picks.size).toBeGreaterThan(1);
  });
  it('compared lifts keep the e1RM, with no first sets', () => {
    const ws = [workout(d(4, 3), [we('bench', [set(80, 5)])]), workout(d(5, 3), [we('bench', [set(85, 5)])])];
    const lift = buildRecapDisplay(recap(ws, 5), exMap, settings, d(11, 9)).strength!.lifts[0];
    expect(lift.first).toBeUndefined();
    expect(lift.e1rm).toBeDefined();
  });
  it('labels PR kinds in the plural and adds per-week and per-month rows', () => {
    const ws = [3, 10, 17, 24].flatMap((day) => [4, 5].map((m) => workout(d(m, day), [we('bench', [set(80, 5), set(80, 5)])])));
    const all = [...ws, ...[3, 10].map((day) => workout(d(3, day), [we('bench', [set(75, 5)])]))];
    const v = buildRecapDisplay(recap(all, 5), exMap, settings, d(11, 9));
    expect(v.records?.byKind[0].label).toBe('Best sets');
    expect(v.perWeek?.map((r) => r.label)).toEqual(['Workouts', 'Training days', 'Sets', 'Reps', 'Volume', 'Time training']);
    expect(v.perMonth?.prev).toBe('Avg');
    expect(v.perMonth?.rows.find((r) => r.label === 'Workouts')?.value).toBe('4');
    expect(v.totals.map((r) => r.label)).toContain('Biggest session');
  });
  it('lists up to 10 top lifts', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `ex${i}`);
    const map = new Map(exMap);
    for (const id of ids) map.set(id, { ...exMap.get('bench')!, id, name: id });
    const ws = [workout(d(5, 3), ids.map((id, i) => we(id, Array.from({ length: 12 - i }, () => set(50, 10)))))];
    const trackingOf = (id: string) => map.get(id)?.trackingType;
    const r = computeRecap({ kind: 'month', year: 2026, month: 5 }, { workouts: ws, exMap: map, prs: buildPRHistory(ws, trackingOf, false), gyms: [], settings }, d(11, 9));
    const v = buildRecapDisplay(r, map, settings, d(11, 9));
    expect(v.story?.topLifts).toHaveLength(10);
    expect(v.story?.topLifts[0].name).toBe('ex0');
  });
  it('compares training time with many things, not just movies', () => {
    const lines = timeComparisons(14 * 3_600_000);
    expect(lines.length).toBeGreaterThan(6);
    expect(lines).toContain("That's about 7 movies back to back.");
    expect(lines.filter((l) => l.includes('flight')).length).toBeGreaterThanOrEqual(4);
    expect(lines.every((l) => l.startsWith("That's about ") && l.endsWith('.'))).toBe(true);
    expect(timeComparisons(0)).toEqual([]);
  });
  it('spins through the other lifter types before the reveal', () => {
    const ws = [workout(d(5, 3), [we('bench', [set(60, 8)])])];
    const p = buildRecapDisplay(recap(ws, 5), exMap, settings, d(11, 9)).story!.persona;
    expect(p.decoys).not.toContain(p.name);
    expect(p.decoys).toHaveLength(PERSONA_NAMES.length - 1);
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
