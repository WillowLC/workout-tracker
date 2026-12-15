// "What works for you" plumbing (Phase 11): the run the worker does, and the
// cache that makes the screen and the home tile share one result per data
// version. In Node there is no Worker, so the main-thread runner is the one
// exercised here; the worker runs the same computeInsights.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateDemoData } from '../domain/demo';
import { SEED_EXERCISES } from '../db/seed';
import { computeInsights, type InsightsInput, type InsightsView } from './insightsCompute';
import { insightsFor, peekInsights, resetInsightsCache, type InsightsKey } from './insightsCache';

const NOW = new Date(2026, 11, 13, 12).getTime();

function demoInput(): InsightsInput {
  let n = 0;
  const demo = generateDemoData(NOW, () => `demo-${++n}`);
  return { workouts: demo.workouts, exercises: SEED_EXERCISES, overrides: [], bodyweight: demo.bodyweight, dayNotes: demo.dayNotes, gyms: demo.gyms, countWarmups: false, now: NOW };
}

describe('computeInsights', () => {
  it('gives the demo’s reviewed insights (see the golden file) and what the screen needs', () => {
    const view = computeInsights(demoInput());
    expect(view.source).toBe('demo');
    expect(view.insights.map((i) => i.id)).toEqual(['goodDay:timeOfDay:all', 'comeback:21']);
    expect(view.usableWindows).toBe(9);
    expect(view.closedWindows).toBeGreaterThanOrEqual(view.usableWindows);
    expect(view.workoutCount).toBeGreaterThan(100);
    expect(view.firstWorkoutAt).toBeLessThan(NOW);
    expect(view.notEnough.map((x) => x.kind).sort()).toEqual(['setRange']);
    // Plain data both ways: what the worker receives and sends back survives structured cloning unchanged.
    expect(structuredClone(view)).toEqual(view);
    expect(() => structuredClone(demoInput())).not.toThrow();
  });

  it('has nothing to say, and says what is needed, with no workouts', () => {
    const view = computeInsights({ ...demoInput(), workouts: [], dayNotes: [], bodyweight: [] });
    expect(view).toMatchObject({ source: 'none', insights: [], workoutCount: 0, usableWindows: 0, closedWindows: 0 });
    expect(view.firstWorkoutAt).toBeUndefined();
    expect(view.notEnough.map((x) => x.kind)).toEqual(['setRange', 'repRange', 'goodDay', 'comeback']);
  });
});

describe('insights cache', () => {
  beforeEach(() => resetInsightsCache());
  const key = (over: Partial<InsightsKey> = {}): InsightsKey => ({
    workouts: [], exercises: [], overrides: [], bodyweight: [], dayNotes: [], gyms: [], countWarmups: false, day: 1, ...over,
  });
  const fake = (): InsightsView => ({ source: 'none', insights: [], notEnough: [], excluded: { suspects: [], unreliableLifts: [], highRepMismatch: [], otherGymSessions: [], noBodyweight: [] }, workoutCount: 0, usableWindows: 0, closedWindows: 0, computedAt: 0 });

  it('computes once per data version, and shares a run in progress', async () => {
    const run = vi.fn(async () => fake());
    const k = key();
    const [a, b] = await Promise.all([insightsFor(k, run), insightsFor({ ...k }, run)]);
    expect(a).toBe(b);
    expect(run).toHaveBeenCalledTimes(1);
    expect(peekInsights({ ...k })).toBe(a);
    await insightsFor(k, run);
    expect(run).toHaveBeenCalledTimes(1);
    // New data (a new array), another day or another setting: a new run.
    await insightsFor(key({ workouts: [] }), run);
    await insightsFor(key({ day: 2 }), run);
    await insightsFor(key({ countWarmups: true }), run);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it('never caches a failure', async () => {
    const k = key();
    await expect(insightsFor(k, async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(peekInsights(k)).toBeUndefined();
    const v = await insightsFor(k, async () => fake());
    expect(peekInsights(k)).toBe(v);
  });

  it('falls back to the main thread at idle when there is no worker (Node)', async () => {
    const v = await insightsFor(key());
    expect(v.source).toBe('none');
  });
});
