// Regression: the author saw a lateral-raise e1RM *below* a weight they lift
// for 30 reps. Root cause (fixed in 78df7fd, December 2026): the old Epley
// function returned no estimate above 12 reps, so 30-rep sets dropped out of
// every e1RM scope and an older, lighter 8 kg x 12 set (11.2 kg) stayed the
// "best" while the author was lifting 12 kg for 30. This fixture replays that
// history through every function that produces a shown e1RM.
import { describe, expect, it } from 'vitest';
import type { Exercise, TrackingType, Workout } from './types';
import { computeRecords, estimate1RM } from './records';
import { buildPRHistory, detectPRs } from './prs';
import { monthlyLiftTrend, summarize } from './trends';
import { computeRecap } from './recap';
import { heaviestLoadKg } from './e1rmCheck';
import { e1rmForDisplay } from '../lib/e1rmDisplay';
import { set, we, workout } from '../test/fixtures';

const LR = 'seed-lateral-raise-dumbbell';
const t: TrackingType = 'weight_reps';
const trackingOf = (id: string) => (id === LR ? t : undefined);
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 18).getTime();

/** The pre-fix estimate, kept here only to show the fixture reproduces the bug. */
const oldEpley = (w: number, r: number) => (r >= 1 && r <= 12 && w > 0 ? (r === 1 ? w : w * (1 + r / 30)) : undefined);

// Early in the year: 8 kg x 12 (e1RM 11.2). Later: 10 kg x 15, then 12 kg x 30
// at two gyms, with warm-ups and a drop set mixed in.
const history: Workout[] = [
  workout(day(2026, 1, 12), [we(LR, [set(4, 15, 'warmup'), set(8, 12), set(8, 12), set(8, 10)])], { gymId: 'a' }),
  workout(day(2026, 2, 9), [we(LR, [set(8, 12), set(8, 11)])], { gymId: 'a' }),
  workout(day(2026, 6, 15), [we(LR, [set(10, 15), set(10, 14), set(6, 20, 'drop')])], { gymId: 'b' }),
  workout(day(2026, 11, 2), [we(LR, [set(12, 30), set(12, 28)])], { gymId: 'a' }),
  workout(day(2026, 12, 7), [we(LR, [set(12, 30), set(12, 30), set(12, 26, 'failure')])], { gymId: 'b' }),
];
const allSets = history.flatMap((w) => w.exercises.flatMap((e) => e.sets));
const NOW = day(2026, 12, 13);

describe('e1RM regression: high-rep lateral raises', () => {
  it('the fixture reproduces the bug under the old estimate', () => {
    const oldBest = Math.max(...allSets.filter((s) => s.type !== 'warmup').map((s) => oldEpley(s.weight!, s.reps!) ?? 0));
    expect(oldBest).toBeCloseTo(11.2);
    expect(oldBest).toBeLessThan(12); // shown e1RM below the 12 kg lifted for 30
  });

  it('records (all gyms and each gym) are at least the heaviest weight lifted', () => {
    for (const scope of [history, history.filter((w) => w.gymId === 'a'), history.filter((w) => w.gymId === 'b')]) {
      const rec = computeRecords(LR, t, scope, false);
      const heaviest = heaviestLoadKg(scope.flatMap((w) => w.exercises.flatMap((e) => e.sets)).filter((s) => s.type !== 'warmup'), t)!;
      expect(rec.bestE1RM!).toBeGreaterThanOrEqual(heaviest);
      expect(rec.bestE1RMSet?.reps).toBeGreaterThan(12);
    }
    const rec = computeRecords(LR, t, history, false);
    expect(rec.bestE1RM).toBeCloseTo(estimate1RM(12, 30)!);
    expect(rec.bestE1RM!).toBeGreaterThan(20);
  });

  it('the display guard shows it, marked as a high-rep estimate', () => {
    const d = e1rmForDisplay(computeRecords(LR, t, history, false), t, 'test');
    expect(d).toEqual({ kg: estimate1RM(12, 30), highRep: true });
  });

  it('PR history and live PR detection count the 30-rep sets', () => {
    const prs = buildPRHistory(history, trackingOf, false).filter((p) => p.kind === 'e1rm');
    const nov = prs.find((p) => p.date === day(2026, 11, 2));
    expect(nov?.value).toBeCloseTo(estimate1RM(12, 30)!);
    expect(nov?.set).toMatchObject({ weight: 12, reps: 30 });
    for (const p of prs) expect(p.value).toBeGreaterThanOrEqual(p.set.weight!);
    const live = detectPRs(history[3], history, trackingOf, false);
    expect([...live.values()].some((h) => h.kinds.includes('e1rm'))).toBe(true);
  });

  it('12-month trend: every month is at least its heaviest set', () => {
    const points = monthlyLiftTrend(history, LR, t, false, NOW);
    const dec = points[points.length - 1];
    expect(dec.value!).toBeGreaterThanOrEqual(12);
    expect(summarize(points).last).toBeCloseTo(estimate1RM(12, 30)!);
    for (const p of points) {
      if (p.value === undefined) continue;
      const end = new Date(p.start); end.setMonth(end.getMonth() + 1);
      const sets = history.filter((w) => w.startedAt >= p.start && w.startedAt < end.getTime()).flatMap((w) => w.exercises.flatMap((e) => e.sets)).filter((s) => s.type !== 'warmup');
      expect(p.value).toBeGreaterThanOrEqual(heaviestLoadKg(sets, t)!);
    }
  });

  it('monthly recap Strength card is at least the heaviest set of the month', () => {
    const exMap = new Map<string, Exercise>([[LR, { id: LR, name: 'Lateral Raise (Dumbbell)', bodyPart: 'Shoulders', equipment: 'Dumbbell', trackingType: t, isCustom: false } as Exercise]]);
    for (const month of [10, 11]) {
      const r = computeRecap({ kind: 'month', year: 2026, month }, { workouts: history, exMap, prs: [], gyms: [], settings: { countWarmupsInStats: false } }, NOW);
      const lift = r.lifts.find((l) => l.exerciseId === LR)!;
      expect(lift.e1rm!).toBeGreaterThanOrEqual(lift.bestSet.weight!);
      expect(lift.e1rm!).toBeGreaterThan(12);
    }
  });
});
