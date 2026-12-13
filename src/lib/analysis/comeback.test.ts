import { describe, expect, it, vi } from 'vitest';
import type { DayNote, Exercise, Workout } from '../../domain/types';
import { set, we, workout } from '../../test/fixtures';
import {
  chooseFactor, comebackHistory, comebackProgress, defaultComebackFactor, gapReason, lengthGroup, lengthGroupLabel,
  workoutComeback, type ComebackBreak,
} from './comeback';
import { localDay } from './sessions';
import { median } from './stats';
import { comebackWeightKg, floorToStep } from '../../domain/comebackWeights';
import { defaultInventory } from '../../domain/inventory';
import { DEFAULT_SETTINGS } from '../../domain/types';
import { isoDay } from '../../domain/dayNotes';

const BASE = new Date(2026, 0, 5, 18, 0).getTime();
/** Local 6 pm, `d` calendar days after BASE (DST-safe). */
const at = (d: number) => {
  const x = new Date(BASE);
  x.setDate(x.getDate() + d);
  return x.getTime();
};
const iso = (d: number) => isoDay(at(d));
const note = (from: number, to: number, category: DayNote['category'], text = ''): DayNote => ({ id: `n${from}-${to}-${category}`, from: iso(from), to: iso(to), text, category, createdAt: 0, updatedAt: 0 });

const ex = (id: string, equipment: Exercise['equipment'] = 'Barbell'): Pick<Exercise, 'id' | 'trackingType' | 'equipment'> => ({ id, trackingType: 'weight_reps', equipment });
const EXS = new Map([ex('bench'), ex('squat'), ex('row'), ex('press', 'Machine')].map((e) => [e.id, e]));

/** One workout on day `d` with each lift at its weight × 5 reps. */
const session = (d: number, weights: Record<string, number>, extra: Partial<Workout> = {}) =>
  workout(at(d), Object.entries(weights).map(([id, kg]) => we(id, [set(kg, 5), set(kg, 5)])), extra);

describe('break lengths and defaults', () => {
  it('groups lengths 10–20, 21–41, 42+', () => {
    expect([9, 10, 20, 21, 41, 42, 400].map(lengthGroup)).toEqual([-1, 0, 0, 1, 1, 2, 2]);
    expect([0, 1, 2].map(lengthGroupLabel)).toEqual(['10–20', '21–41', '42+']);
  });
  it('uses the cautious table, 5 points lower after illness or injury', () => {
    expect([10, 20, 21, 41, 42, 83, 84, 300].map((d) => defaultComebackFactor(d))).toEqual([0.95, 0.95, 0.9, 0.9, 0.8, 0.8, 0.7, 0.7]);
    expect(defaultComebackFactor(16, 'sick')).toBe(0.9);
    expect(defaultComebackFactor(30, 'injured')).toBe(0.85);
    expect(defaultComebackFactor(30, 'travel')).toBe(0.9);
    expect(defaultComebackFactor(5)).toBe(1);
  });
});

describe('gapReason', () => {
  it('picks the category covering the most days between the workouts', () => {
    // Workout on day 0 and day 17: the gap is days 1..16.
    expect(gapReason([note(1, 10, 'travel'), note(11, 16, 'sick')], localDay(at(0)), localDay(at(17)))).toBe('travel');
    expect(gapReason([note(2, 4, 'sick')], localDay(at(0)), localDay(at(17)))).toBe('sick');
  });
  it('ignores days outside the gap and notes without a category', () => {
    const notes = [note(-30, 0, 'holiday'), note(17, 40, 'holiday'), { ...note(3, 9, undefined, 'stuff') }];
    expect(gapReason(notes, localDay(at(0)), localDay(at(17)))).toBeUndefined();
  });
  it('reads old notes whose text is a category label', () => {
    expect(gapReason([{ ...note(3, 9, undefined), text: 'Sick' }], localDay(at(0)), localDay(at(17)))).toBe('sick');
  });
  it('breaks ties towards injury, then illness', () => {
    expect(gapReason([note(1, 3, 'holiday'), note(4, 6, 'sick')], localDay(at(0)), localDay(at(12)))).toBe('sick');
    expect(gapReason([note(1, 3, 'sick'), note(4, 6, 'injured')], localDay(at(0)), localDay(at(12)))).toBe('injured');
  });
  it('counts overlapping notes of one category once', () => {
    expect(gapReason([note(1, 5, 'sick'), note(3, 5, 'sick'), note(6, 9, 'work')], localDay(at(0)), localDay(at(12)))).toBe('sick');
  });
});

/** Four weeks of training every 3 days, a break, then a return with dips. */
function history(gap: number, restart: number[], start = 0, base = { bench: 100, squat: 140, row: 80 }): Workout[] {
  const out: Workout[] = [];
  let d = start;
  for (let i = 0; i < 9; i++, d += 3) out.push(session(d, base));
  d += gap - 3;
  for (const f of restart) {
    out.push(session(d, { bench: base.bench * f, squat: base.squat * f, row: base.row * f }));
    d += 3;
  }
  return out;
}

describe('comebackHistory', () => {
  it('finds breaks of 10 days or more, with their reason', () => {
    const ws = [session(0, { bench: 100 }), session(9, { bench: 100 }), session(19, { bench: 95 }), session(50, { bench: 80 })];
    const h = comebackHistory({ workouts: ws, exercises: EXS, countWarmups: false, dayNotes: [note(25, 40, 'injured')] });
    expect(h.breaks.map((b) => [b.gapDays, b.reason])).toEqual([[10, undefined], [31, 'injured']]);
    expect(h.breaks[0].returnWorkoutId).toBe(ws[2].id);
    expect(h.breaks[0].trackUntilDay).toBe(h.breaks[1].returnDay);
    expect(h.breaks[1].trackUntilDay).toBe(h.breaks[1].returnDay + 56);
  });

  it('measures the baseline, restart ratio and sessions to get back', () => {
    const ws = history(16, [0.9, 0.95, 0.96, 0.98, 1]);
    const h = comebackHistory({ workouts: ws, exercises: EXS, countWarmups: false, dayNotes: [] });
    expect(h.breaks).toHaveLength(1);
    const bench = h.breaks[0].lifts.find((l) => l.exerciseId === 'bench')!;
    // e1RM at 5 reps is weight × 7/6; the ratio is the weight ratio.
    expect(bench.baselineKg).toBeCloseTo(100 * (1 + 5 / 30), 6);
    expect(bench.baselineWorkoutIds).toEqual(ws.slice(6, 9).map((w) => w.id));
    expect(bench.restartRatio).toBeCloseTo(0.9, 6);
    // 0.96 is short of 0.97; 0.98 is back, the fourth session.
    expect(bench.sessionsToReturn).toBe(4);
    expect(bench.backAt?.workoutId).toBe(ws[12].id);
    expect(bench.sessionsTracked).toBe(5);
  });

  it('counts "back" as the first session if it already is', () => {
    const h = comebackHistory({ workouts: history(12, [0.97]), exercises: EXS, countWarmups: false, dayNotes: [] });
    expect(h.breaks[0].lifts[0].sessionsToReturn).toBe(1);
  });

  it('leaves "not yet" when the lift never gets back in the window', () => {
    const h = comebackHistory({ workouts: history(12, [0.85, 0.9, 0.92]), exercises: EXS, countWarmups: false, dayNotes: [] });
    const l = h.breaks[0].lifts[0];
    expect(l.sessionsToReturn).toBeUndefined();
    expect(l.backAt).toBeUndefined();
    expect(l.sessionsTracked).toBe(3);
  });

  it('stops tracking after 8 weeks', () => {
    // Every 3 days at 90%, then back to 100% on day 57 after the return: outside the window.
    const ws = history(12, [...Array(19).fill(0.9), 1]);
    const l = comebackHistory({ workouts: ws, exercises: EXS, countWarmups: false, dayNotes: [] }).breaks[0].lifts[0];
    expect(l.sessionsToReturn).toBeUndefined();
    expect(l.sessionsTracked).toBe(19);
  });

  it('has no baseline (and no entry) for a lift not trained in the 6 weeks before', () => {
    const ws = [session(0, { row: 80 }), ...history(16, [0.9], 50, { bench: 100, squat: 140, row: 0 }).map((w) => ({ ...w, exercises: w.exercises.filter((e) => e.exerciseId !== 'row') }))];
    const h = comebackHistory({ workouts: ws, exercises: EXS, countWarmups: false, dayNotes: [] });
    const b = h.breaks[h.breaks.length - 1];
    expect(b.lifts.map((l) => l.exerciseId)).toEqual(['bench', 'squat']);
  });

  it('needs the first session within 3 weeks of the return for a restart ratio', () => {
    // Row comes back only 24 days after the return (the others train every 3 days).
    const ws = history(16, [0.9, 0.95, 1, 1, 1, 1, 1, 1, 0.98, 1]).map((w, i) => (i >= 9 && i !== 17 ? { ...w, exercises: w.exercises.filter((e) => e.exerciseId !== 'row') } : w));
    const row = comebackHistory({ workouts: ws, exercises: EXS, countWarmups: false, dayNotes: [] }).breaks[0].lifts.find((l) => l.exerciseId === 'row')!;
    expect(row.restartRatio).toBeUndefined();
    expect(row.sessionsToReturn).toBe(1);
  });

  it('leaves out unreliable (high-rep) lifts', () => {
    const ws = history(16, [0.9]).map((w) => ({ ...w, exercises: [...w.exercises, we('raise', [set(8, 30), set(8, 30)])] }));
    const exs = new Map([...EXS, ['raise', ex('raise', 'Dumbbell')]]);
    const h = comebackHistory({ workouts: ws, exercises: exs, countWarmups: false, dayNotes: [] });
    expect(h.breaks[0].lifts.map((l) => l.exerciseId)).not.toContain('raise');
  });

  it('uses gym-adjusted baselines for calibrated machines', () => {
    // Before the break at gym A (100), after it at gym B, which reads 25% heavier: 72 there = 90 at A.
    const ws: Workout[] = [];
    for (let d = 0; d < 27; d += 3) ws.push(session(d, { press: 100 }, { gymId: 'A' }));
    ws.push(session(42, { press: 72 }, { gymId: 'B' }), session(45, { press: 78 }, { gymId: 'B' }));
    const gymFactor = (_id: string, gym: string, ref: string) => (gym === 'B' && ref === 'A' ? 1.25 : undefined);
    const h = comebackHistory({ workouts: ws, exercises: EXS, countWarmups: false, dayNotes: [], gymFactor });
    const press = h.breaks[0].lifts[0];
    expect(press.restartRatio).toBeCloseTo(0.9, 6);
    expect(press.sessionsToReturn).toBe(2); // 78 × 1.25 = 97.5 ≥ 97
    // Without a factor, the other gym's sessions are left out: no restart to measure.
    const raw = comebackHistory({ workouts: ws, exercises: EXS, countWarmups: false, dayNotes: [] });
    expect(raw.breaks[0].lifts[0].restartRatio).toBeUndefined();
  });

  it('uses only real workouts when there are any', () => {
    const demo = history(16, [0.9]).map((w) => ({ ...w, demo: true }));
    const real = [session(400, { bench: 60 }), session(403, { bench: 60 })];
    const h = comebackHistory({ workouts: [...demo, ...real], exercises: EXS, countWarmups: false, dayNotes: [] });
    expect(h.source).toBe('real');
    expect(h.breaks).toEqual([]);
  });
});

const fakeBreak = (gapDays: number, ratios: number[], reason?: DayNote['category']): ComebackBreak => ({
  lastDay: 0, returnDay: gapDays, lastWorkoutId: 'a', returnWorkoutId: 'b', returnAt: 0, gapDays, reason, trackUntilDay: gapDays + 56,
  lifts: ratios.map((r, i) => ({ exerciseId: `e${i}`, baselineKg: 100, baselineWorkoutIds: [], restartRatio: r, sessionsTracked: 1 })),
});

describe('chooseFactor (personal vs default)', () => {
  it('uses the median restart ratio of matching breaks when there are 2+ breaks and 6+ observations', () => {
    const f = chooseFactor([fakeBreak(14, [0.9, 0.92, 0.94]), fakeBreak(18, [0.91, 0.92, 0.95, 0.97])], 16);
    expect(f).toMatchObject({ source: 'personal', factor: 0.92, breaks: 2, observations: 7 });
  });
  it('falls back to the default with too few breaks or observations', () => {
    expect(chooseFactor([fakeBreak(14, [0.9, 0.92, 0.94, 0.9, 0.9, 0.9])], 16)).toMatchObject({ source: 'default', factor: 0.95 });
    expect(chooseFactor([fakeBreak(14, [0.9, 0.92]), fakeBreak(18, [0.91, 0.93, 0.95])], 16)).toMatchObject({ source: 'default' });
  });
  it('only matches the same length group and reason group', () => {
    const breaks = [fakeBreak(14, [0.8, 0.8, 0.8]), fakeBreak(18, [0.8, 0.8, 0.8]), fakeBreak(25, [0.7, 0.7, 0.7]), fakeBreak(30, [0.7, 0.7, 0.7], 'sick')];
    expect(chooseFactor(breaks, 12).source).toBe('personal');
    expect(chooseFactor(breaks, 12, 'sick')).toMatchObject({ source: 'default', factor: 0.9 });
    expect(chooseFactor(breaks, 30)).toMatchObject({ source: 'default', factor: 0.9 });
    // Travel and holiday are both "everything else".
    expect(chooseFactor(breaks, 12, 'travel')).toMatchObject({ source: 'personal', factor: 0.8 });
  });
  it('never suggests more than last time', () => {
    expect(chooseFactor([fakeBreak(14, [1.05, 1.1, 1.0]), fakeBreak(15, [1.02, 1.04, 1.06])], 14)).toMatchObject({ source: 'personal', factor: 1 });
  });
  it('drops an implausible personal factor (logged) and uses the default', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(chooseFactor([fakeBreak(14, [0.3, 0.3, 0.3]), fakeBreak(15, [0.31, 0.32, 0.33])], 14)).toMatchObject({ source: 'default', factor: 0.95 });
    spy.mockRestore();
  });
  it('works end to end from history', () => {
    // Two 2-week breaks, each restarting at 90%: a third gets the personal 90%.
    const first = history(14, [0.9, 1]);
    const lastDay = (first[first.length - 1].startedAt - BASE) / 86_400_000;
    const second = history(14, [0.9, 1], Math.round(lastDay) + 3);
    const h = comebackHistory({ workouts: [...first, ...second], exercises: EXS, countWarmups: false, dayNotes: [] });
    expect(h.breaks).toHaveLength(2);
    expect(h.factorFor(15)).toMatchObject({ source: 'personal', factor: 0.9, breaks: 2, observations: 6 });
    expect(h.factorFor(30)).toMatchObject({ source: 'default', factor: 0.9 });
  });
});

describe('workoutComeback', () => {
  const factorFor = (gapDays: number, reason?: DayNote['category']) => chooseFactor([], gapDays, reason);
  const past = [session(0, { bench: 100, squat: 140 }), session(3, { bench: 100 }), session(6, { row: 80 })];

  it('detects a whole-workout break with its reason; every lift done before gets a cue', () => {
    const c = workoutComeback({ startedAt: at(22), history: past, exerciseIds: ['bench', 'squat', 'new'], dayNotes: [note(8, 20, 'sick')], factorFor });
    expect(c.break).toMatchObject({ gapDays: 16, reason: 'sick', factor: { factor: 0.9, source: 'default' } });
    expect(c.lifts.get('bench')).toMatchObject({ gapDays: 19, kind: 'workout', factor: { factor: 0.9 } });
    // Squat's own gap is 22 days: a lower factor of its own.
    expect(c.lifts.get('squat')).toMatchObject({ gapDays: 22, kind: 'workout', factor: { factor: 0.85 } });
    // No baseline, no suggestion.
    expect(c.lifts.has('new')).toBe(false);
  });

  it('gives no break under 10 days, but cues a lift skipped for 21+ days', () => {
    const ws = [...past, session(20, { row: 80 })];
    const c = workoutComeback({ startedAt: at(25), history: ws, exerciseIds: ['bench', 'squat', 'row'], dayNotes: [], factorFor });
    expect(c.break).toBeUndefined();
    expect(c.lifts.get('bench')).toMatchObject({ gapDays: 22, kind: 'lift', factor: { factor: 0.9 } });
    expect(c.lifts.get('squat')).toMatchObject({ gapDays: 25, kind: 'lift' });
    expect(c.lifts.has('row')).toBe(false);
  });

  it('ignores the workout itself, unfinished and later workouts', () => {
    const active = { ...session(22, { bench: 50 }), finishedAt: undefined };
    const later = session(30, { bench: 100 });
    const c = workoutComeback({ startedAt: at(22), workoutId: active.id, history: [...past, active, later], exerciseIds: ['bench'], dayNotes: [], factorFor });
    expect(c.break?.gapDays).toBe(16);
  });

  it('has nothing to say with no history', () => {
    expect(workoutComeback({ startedAt: at(0), history: [], exerciseIds: ['bench'], dayNotes: [], factorFor })).toEqual({ lifts: new Map() });
  });
});

describe('comebackProgress', () => {
  const ws = history(16, [0.9, 0.98, 0.9, 1.0]);
  const h = comebackHistory({ workouts: ws, exercises: EXS, countWarmups: false, dayNotes: [] });
  it('counts lifts back as of each workout, until all are back', () => {
    expect(comebackProgress(h, ws[8])).toBeUndefined(); // before the break
    expect(comebackProgress(h, ws[9])).toEqual({ back: 0, total: 3, gapDays: 16 });
    expect(comebackProgress(h, ws[10])).toEqual({ back: 3, total: 3, gapDays: 16 });
    // Everyone was back before this one: the comeback is over.
    expect(comebackProgress(h, ws[11])).toBeUndefined();
  });
  it('ends after 8 weeks', () => {
    const slow = history(16, [0.8, 0.85]);
    const hs = comebackHistory({ workouts: slow, exercises: EXS, countWarmups: false, dayNotes: [] });
    const ret = slow[9].startedAt;
    expect(comebackProgress(hs, { id: 'x', startedAt: ret + 50 * 86_400_000 })).toMatchObject({ back: 0, total: 3 });
    expect(comebackProgress(hs, { id: 'x', startedAt: ret + 57 * 86_400_000 })).toBeUndefined();
  });
});

describe('comeback weights', () => {
  it('rounds down to the step', () => {
    expect(floorToStep(85.5, 2.5)).toBe(85);
    expect(floorToStep(87.4999999999, 2.5)).toBe(87.5);
    expect(comebackWeightKg(100, 0.92, 2.5)).toBe(90);
    expect(comebackWeightKg(100, 0.93, 2.5)).toBe(92.5);
    expect(comebackWeightKg(100, 0.93, 5)).toBe(90);
    expect(comebackWeightKg(12, 0.9, 2)).toBe(10);
  });
  it('never goes to zero or above the weight, and leaves factor 1 alone', () => {
    expect(comebackWeightKg(2, 0.9, 2)).toBe(2);
    expect(comebackWeightKg(80, 1, 2.5)).toBe(80);
    expect(comebackWeightKg(0, 0.9, 2.5)).toBe(0);
  });
  it('rounds down to a loadable barbell weight with the gym plates', () => {
    const inv = defaultInventory(DEFAULT_SETTINGS);
    const bar = inv.bars[0];
    // 100 × 0.93 = 93: 92.5 is loadable with 1.25 plates.
    expect(comebackWeightKg(100, 0.93, 2.5, { inventory: inv, bar })).toBe(92.5);
    // Only 20 and 10 kg plates, limited: 93 → 80 (bar + 2×20 + 2×10) since 90 needs more 5s.
    const lim = { ...inv, plates: [{ weight: 20, pairs: 1 }, { weight: 10, pairs: 1 }] };
    expect(comebackWeightKg(100, 0.93, 2.5, { inventory: lim, bar })).toBe(80);
    // lb plates: 102.06 kg (225 lb) × 0.9 = 91.85 kg = 202.5 lb → 200 lb.
    const lb = { ...inv, plateUnit: 'lb' as const, plates: [{ weight: 45, pairs: null }, { weight: 25, pairs: null }, { weight: 10, pairs: null }, { weight: 5, pairs: null }, { weight: 2.5, pairs: null }], bars: [{ id: 'b', name: 'b', weightKg: 20.4117 }], defaultBarId: 'b' };
    expect(comebackWeightKg(102.058, 0.9, 2.5, { inventory: lb, bar: lb.bars[0] })).toBeCloseTo(90.718, 2);
    // Never below the bar: 20 kg × 0.9 has nothing loadable below it, so it stays.
    expect(comebackWeightKg(20, 0.9, 2.5, { inventory: inv, bar })).toBe(20);
  });
});

describe('demo data', () => {
  it('has a work trip, two weeks sick and a holiday, with dips and recoveries', async () => {
    const { generateDemoData, DEMO_SKIPPED_LIFT } = await import('../../domain/demo');
    const { SEED_BY_ID } = await import('../../db/seed');
    const { calibrateGyms } = await import('./calibration');
    const NOW = new Date(2026, 11, 13, 21, 0).getTime();
    let n = 0;
    const demo = generateDemoData(NOW, () => `demo-${++n}`);
    const exercises = new Map<string, Exercise>();
    for (const w of demo.workouts) for (const e of w.exercises) exercises.set(e.exerciseId, SEED_BY_ID.get(e.exerciseId)!);
    const cal = calibrateGyms({ workouts: demo.workouts, exercises, countWarmups: false });
    const t0 = performance.now();
    const h = comebackHistory({ workouts: demo.workouts, exercises, countWarmups: false, dayNotes: demo.dayNotes, bodyweightEntries: demo.bodyweight, gymFactor: cal.gymFactor });
    console.log(`comeback history over demo: ${(performance.now() - t0).toFixed(1)} ms`);
    expect(demo.dayNotes.every((x) => x.demo)).toBe(true);
    expect(h.breaks.map((b) => b.reason)).toEqual(['travel', 'sick', 'holiday']);
    for (const b of h.breaks) {
      expect(b.gapDays).toBeGreaterThanOrEqual(10);
      expect(b.lifts.length).toBeGreaterThanOrEqual(6);
      const ratios = b.lifts.map((l) => l.restartRatio).filter((r): r is number => r !== undefined);
      // Realistic dips: most restart lighter, nobody far below.
      expect(median(ratios)).toBeLessThan(0.97);
      // Dumbbells move in 2 kg steps, so a light one can dip further.
      expect(Math.min(...ratios)).toBeGreaterThan(0.7);
      // Most lifts are back within a few sessions.
      expect(b.lifts.filter((l) => l.sessionsToReturn !== undefined && l.sessionsToReturn <= 4).length / b.lifts.length).toBeGreaterThan(0.7);
    }
    const [trip, sick, holiday] = h.breaks;
    expect(lengthGroup(sick.gapDays)).toBe(0);
    expect(lengthGroup(trip.gapDays)).toBe(1);
    expect(lengthGroup(holiday.gapDays)).toBe(1);
    // Two breaks of about 3 weeks for "everything else": a personal factor. Sick has only one: the default.
    expect(h.factorFor(25)).toMatchObject({ source: 'personal', breaks: 2 });
    expect(h.factorFor(25).factor).toBeGreaterThan(0.85);
    expect(h.factorFor(25).factor).toBeLessThan(0.97);
    expect(h.factorFor(14, 'sick')).toMatchObject({ source: 'default', factor: 0.9 });
    // The skipped lift gets its own comeback cue in a workout today.
    const c = workoutComeback({ startedAt: NOW, history: demo.workouts, exerciseIds: [DEMO_SKIPPED_LIFT.id, 'seed-bench-press-barbell'], dayNotes: demo.dayNotes, factorFor: h.factorFor });
    expect(c.break).toBeUndefined();
    expect(c.lifts.get(DEMO_SKIPPED_LIFT.id)).toMatchObject({ kind: 'lift', factor: { source: 'personal' } });
    expect(c.lifts.has('seed-bench-press-barbell')).toBe(false);
  });
});
