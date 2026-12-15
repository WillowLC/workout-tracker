import { describe, expect, it } from 'vitest';
import type { Equipment, Exercise, TrackingType, Workout } from '../../domain/types';
import { estimate1RM } from '../../domain/records';
import { highRepAgreement, highRepDisagrees, localDay, prepareAnalysis, referenceGym, selectAnalysisWorkouts, sessionPerformance } from './sessions';
import { set, we, workout } from '../../test/fixtures';

const DAY = 86_400_000;
const T0 = new Date(2026, 0, 5, 18).getTime();

const ex = (id: string, trackingType: TrackingType = 'weight_reps', equipment: Equipment = 'Barbell'): Exercise => ({
  id,
  name: id,
  bodyPart: 'Other',
  equipment,
  trackingType,
  isCustom: true,
});
const exMap = (...xs: Exercise[]) => new Map(xs.map((x) => [x.id, x]));

/** One session of `id` per `days` entry, at `weight` × 5 (or the given sets). */
function series(id: string, weights: number[], extra: Partial<Workout> = {}, reps = 5): Workout[] {
  return weights.map((w, i) => workout(T0 + i * 3 * DAY, [we(id, [set(w, reps), set(w * 0.9, reps)])], extra));
}

describe('choosing the workouts to analyse', () => {
  const real = workout(T0, [we('a', [set(100, 5)])]);
  const demo = workout(T0 + DAY, [we('a', [set(100, 5)])], { demo: true });
  const open = workout(T0 + 2 * DAY, [we('a', [set(100, 5)])], { finishedAt: undefined });

  it('uses real workouts only once one real finished workout exists', () => {
    expect(selectAnalysisWorkouts([demo, real, open])).toEqual({ source: 'real', workouts: [real] });
  });

  it('uses demo workouts when there are no real ones, and nothing when empty', () => {
    expect(selectAnalysisWorkouts([demo, open])).toEqual({ source: 'demo', workouts: [demo] });
    expect(selectAnalysisWorkouts([open])).toEqual({ source: 'none', workouts: [] });
  });

  it('sorts oldest first', () => {
    const later = workout(T0 + 5 * DAY, []);
    expect(selectAnalysisWorkouts([later, real]).workouts).toEqual([real, later]);
  });
});

describe('session performance', () => {
  it('is the highest e1RM among performance sets, across repeated entries of the lift', () => {
    const w = workout(T0, [
      we('a', [set(60, 8, 'warmup'), set(100, 5), set(105, 3)]),
      we('b', [set(500, 1)]),
      we('a', [set(110, 1, 'failure'), set(120, 2, 'drop'), set(90, 16)]),
    ]);
    const sp = sessionPerformance(w, 'a', 'weight_reps', { countWarmups: false })!;
    // 100 × 5 → 116.7, 105 × 3 → 115.5, 110 × 1 → 110. Drop and 16-rep sets don't count.
    expect(sp.e1rmKg).toBeCloseTo(estimate1RM(100, 5)!, 10);
    expect(sp).toMatchObject({ loadKg: 100, reps: 5, heaviestLoadKg: 110, performanceSets: 3, valueKg: sp.e1rmKg, gymFactor: 1, gymKey: '' });
    // Working sets: 5, 3, 1, 2, 16 → median 3 (warm-up not counted).
    expect(sp.medianWorkingReps).toBe(3);
    expect(sessionPerformance(w, 'a', 'weight_reps', { countWarmups: true })!.medianWorkingReps).toBe(4);
  });

  it('is undefined without performance sets', () => {
    const w = workout(T0, [we('a', [set(10, 30), set(10, 25, 'normal', { completed: false })])]);
    expect(sessionPerformance(w, 'a', 'weight_reps', { countWarmups: false })).toBeUndefined();
    expect(sessionPerformance(w, 'a', 'weight_reps', { countWarmups: false, maxReps: 30 })).toBeDefined();
  });

  it('uses bodyweight for bodyweight-based lifts', () => {
    const w = workout(T0, [we('dip', [set(20, 5)])]);
    expect(sessionPerformance(w, 'dip', 'weighted_bodyweight', { countWarmups: false })).toBeUndefined();
    const sp = sessionPerformance(w, 'dip', 'weighted_bodyweight', { countWarmups: false, bodyweight: () => 80 })!;
    expect(sp.loadKg).toBe(100);
    expect(sp.e1rmKg).toBeCloseTo(estimate1RM(100, 5)!, 10);
  });
});

describe('local days', () => {
  it('counts calendar days across a DST change', () => {
    const before = new Date(2026, 2, 28, 23, 30).getTime();
    const after = new Date(2026, 2, 30, 0, 30).getTime();
    expect(localDay(after) - localDay(before)).toBe(2);
    expect(localDay(new Date(2026, 0, 1, 0, 1).getTime())).toBe(localDay(new Date(2026, 0, 1, 23, 59).getTime()));
  });
});

describe('reference gym', () => {
  it('has the most sessions, ties going to the most recent', () => {
    expect(referenceGym([{ gymKey: 'a', at: 1 }, { gymKey: 'b', at: 2 }, { gymKey: 'a', at: 3 }])).toBe('a');
    expect(referenceGym([{ gymKey: 'a', at: 1 }, { gymKey: 'b', at: 2 }])).toBe('b');
    expect(referenceGym([])).toBeUndefined();
  });
});

describe('prepareAnalysis', () => {
  it('builds a reliable lift series oldest first', () => {
    const ws = series('bench', [80, 82.5, 85, 85, 87.5]);
    const d = prepareAnalysis({ workouts: [...ws].reverse(), exercises: exMap(ex('bench')), countWarmups: false });
    const lift = d.lifts.get('bench')!;
    expect(d.source).toBe('real');
    expect(lift.reliable).toBe(true);
    expect(lift.medianWorkingReps).toBe(5);
    expect(lift.sessions.map((s) => s.loadKg)).toEqual([80, 82.5, 85, 85, 87.5]);
    expect(d.excluded).toEqual({ suspects: [], unreliableLifts: [], highRepMismatch: [], otherGymSessions: [], noBodyweight: [] });
  });

  it('leaves out a typo and lists it with a link to its workout', () => {
    const ws = series('squat', [100, 100, 102.5, 100, 1000, 102.5, 105, 105, 105]);
    const d = prepareAnalysis({ workouts: ws, exercises: exMap(ex('squat')), countWarmups: false });
    expect(d.lifts.get('squat')!.sessions).toHaveLength(8);
    expect(d.excluded.suspects).toEqual([
      expect.objectContaining({ exerciseId: 'squat', workoutId: ws[4].id, direction: 'high', valueKg: estimate1RM(1000, 5) }),
    ]);
  });

  it('marks a lift trained mostly at 30 reps as unreliable, even with no performance sets', () => {
    const lateral = series('lateral', [10, 10, 12, 12], {}, 30);
    const mixed = [...series('curl', [12, 12, 12], {}, 20), ...series('curl', [14, 14], {}, 8)];
    const d = prepareAnalysis({ workouts: [...lateral, ...mixed], exercises: exMap(ex('lateral', 'weight_reps', 'Dumbbell'), ex('curl')), countWarmups: false });
    expect(d.lifts.has('lateral')).toBe(false);
    expect(d.lifts.get('curl')).toMatchObject({ reliable: false, medianWorkingReps: 20 });
    expect(d.lifts.get('curl')!.sessions).toHaveLength(2);
    expect(d.excluded.unreliableLifts).toEqual(
      expect.arrayContaining([{ exerciseId: 'lateral', medianWorkingReps: 30 }, { exerciseId: 'curl', medianWorkingReps: 20 }]),
    );
  });

  it('analyses machine and cable lifts at their reference gym only, unless a confident factor exists', () => {
    const main = series('press', [200, 200, 210, 210], { gymId: 'main' });
    const hotel = series('press', [110, 120], { gymId: 'hotel' }).map((w) => ({ ...w, startedAt: w.startedAt + DAY }));
    const db = series('row', [30, 32], { gymId: 'hotel' });
    const exercises = exMap(ex('press', 'weight_reps', 'Machine'), ex('row', 'weight_reps', 'Dumbbell'));
    const plain = prepareAnalysis({ workouts: [...main, ...hotel, ...db], exercises, countWarmups: false });
    expect(plain.lifts.get('press')!.referenceGym).toBe('main');
    expect(plain.lifts.get('press')!.sessions.map((s) => s.gymKey)).toEqual(['main', 'main', 'main', 'main']);
    expect(plain.excluded.otherGymSessions.map((s) => s.workoutId)).toEqual(hotel.map((w) => w.id));
    // Free weights are never filtered by gym.
    expect(plain.lifts.get('row')!.sessions).toHaveLength(2);

    const calibrated = prepareAnalysis({
      workouts: [...main, ...hotel],
      exercises,
      countWarmups: false,
      gymFactor: (id, gym, ref) => (id === 'press' && gym === 'hotel' && ref === 'main' ? 1.8 : undefined),
    });
    const hotelSessions = calibrated.lifts.get('press')!.sessions.filter((s) => s.gymKey === 'hotel');
    expect(hotelSessions).toHaveLength(2);
    expect(hotelSessions[0].gymFactor).toBe(1.8);
    expect(hotelSessions[0].valueKg).toBeCloseTo(hotelSessions[0].e1rmKg * 1.8, 10);
    expect(calibrated.excluded.otherGymSessions).toEqual([]);
  });

  it('lists bodyweight lifts with no known bodyweight, and analyses them once one exists', () => {
    const ws = series('pullup', [10, 10, 12], {}, 6);
    const exercises = exMap(ex('pullup', 'weighted_bodyweight', 'Bodyweight'));
    const none = prepareAnalysis({ workouts: ws, exercises, countWarmups: false });
    expect(none.lifts.has('pullup')).toBe(false);
    expect(none.excluded.noBodyweight).toEqual([{ exerciseId: 'pullup', sessions: 3 }]);
    const withBw = prepareAnalysis({ workouts: ws, exercises, countWarmups: false, bodyweight: () => 80 });
    expect(withBw.lifts.get('pullup')!.sessions.map((s) => s.loadKg)).toEqual([90, 90, 92]);
    expect(withBw.excluded.noBodyweight).toEqual([]);
  });

  it('takes bodyweight from the log (Phase 3): nearest entry within 14 days, real entries for real workouts', () => {
    // series() puts sessions 3 days apart from T0 (5 Jan 2026): 5, 8 and 11 January.
    const ws = series('dip', [10, 10, 10], {}, 6);
    const exercises = exMap(ex('dip', 'weighted_bodyweight', 'Bodyweight'), ex('assisted', 'assisted_bodyweight', 'Assisted'));
    const entries = [
      { id: 'a', date: '2026-01-04', weightKg: 80 },
      { id: 'b', date: '2026-01-10', weightKg: 82 },
      // Demo entries never feed real workouts.
      { id: 'd', date: '2026-01-05', weightKg: 120, demo: true },
    ];
    const d = prepareAnalysis({ workouts: ws, exercises, countWarmups: false, bodyweightEntries: entries });
    expect(d.lifts.get('dip')!.sessions.map((x) => x.loadKg)).toEqual([90, 92, 92]);
    expect(d.lifts.get('dip')!.sessions[0].e1rmKg).toBeCloseTo(estimate1RM(90, 6)!, 10);

    // Only the demo entry: real workouts get no bodyweight.
    const demoOnly = prepareAnalysis({ workouts: ws, exercises, countWarmups: false, bodyweightEntries: [entries[2]] });
    expect(demoOnly.excluded.noBodyweight).toEqual([{ exerciseId: 'dip', sessions: 3 }]);

    // Demo workouts use demo entries only.
    const demoWs = series('dip', [10], { demo: true }, 6);
    const demo = prepareAnalysis({ workouts: demoWs, exercises, countWarmups: false, bodyweightEntries: entries });
    expect(demo.source).toBe('demo');
    expect(demo.lifts.get('dip')!.sessions[0].loadKg).toBe(130);

    // Assisted: bodyweight minus assistance. More than 14 days from any entry: left out.
    const assisted = [workout(T0, [we('assisted', [set(30, 8)])]), workout(T0 + 30 * DAY, [we('assisted', [set(30, 8)])])];
    const a = prepareAnalysis({ workouts: assisted, exercises, countWarmups: false, bodyweightEntries: entries });
    expect(a.lifts.get('assisted')!.sessions.map((x) => x.loadKg)).toEqual([50]);
    expect(a.excluded.noBodyweight).toEqual([{ exerciseId: 'assisted', sessions: 1 }]);
  });

  it('skips lifts without a load and unknown exercises, and honours the period', () => {
    const ws = [
      workout(T0, [we('plank', [set(undefined, undefined, 'normal', { durationSec: 60 })]), we('ghost', [set(50, 5)]), we('bench', [set(80, 5)])]),
      workout(T0 + 10 * DAY, [we('bench', [set(85, 5)])]),
    ];
    const exercises = exMap(ex('plank', 'duration'), ex('bench'));
    const d = prepareAnalysis({ workouts: ws, exercises, countWarmups: false, period: { start: T0 + DAY, end: T0 + 20 * DAY } });
    expect([...d.lifts.keys()]).toEqual(['bench']);
    expect(d.lifts.get('bench')!.sessions.map((s) => s.loadKg)).toEqual([85]);
    expect(d.workouts).toHaveLength(1);
  });

  it('is deterministic', () => {
    const ws = series('bench', [80, 82.5, 85, 800, 85, 87.5]);
    const a = prepareAnalysis({ workouts: ws, exercises: exMap(ex('bench')), countWarmups: false });
    const b = prepareAnalysis({ workouts: ws, exercises: exMap(ex('bench')), countWarmups: false });
    expect(JSON.stringify([...a.lifts], null, 0) + JSON.stringify(a.excluded)).toBe(JSON.stringify([...b.lifts], null, 0) + JSON.stringify(b.excluded));
  });
});

describe('high-rep sense check (D12)', () => {
  const s = (day: number, reps: number, e1rmKg: number, gymKey = '') => ({ at: T0 + day * DAY, gymKey, reps, e1rmKg });

  it('needs at least three high-rep sessions with lower-rep neighbours to judge', () => {
    expect(highRepAgreement([s(0, 8, 100), s(7, 14, 100), s(14, 14, 100)])).toBeUndefined();
    // Neighbours must be at the same gym and within 28 days.
    expect(highRepAgreement([s(0, 8, 100), s(7, 14, 100), s(14, 14, 100), s(60, 14, 100, 'g2')])).toBeUndefined();
    expect(highRepAgreement([s(0, 8, 100), s(7, 14, 104), s(14, 14, 100), s(21, 14, 98)])).toEqual({ ratio: 1, pairs: 3 });
  });

  it('flags estimates more than 10% away from the heavier sets, either way', () => {
    expect(highRepDisagrees(1.09)).toBe(false);
    expect(highRepDisagrees(1 / 1.09)).toBe(false);
    expect(highRepDisagrees(1.12)).toBe(true);
    expect(highRepDisagrees(0.88)).toBe(true);
  });

  it('leaves out a lift’s high-rep sessions when they disagree, and keeps them when they agree', () => {
    // Heavy 5s at 100 kg (e1RM 116.7) alternate with 15s. At 75 kg the 15s estimate about 110 (agree);
    // at 90 kg they estimate about 132 (13% too high: baloney for this lifter).
    const run = (highKg: number) => {
      const ws: Workout[] = [];
      for (let i = 0; i < 8; i++) ws.push(workout(T0 + i * 7 * DAY, [we('a', i % 2 ? [set(highKg, 15)] : [set(100, 5)])], { id: `w${i}` }));
      return prepareAnalysis({ workouts: ws, exercises: exMap(ex('a')), countWarmups: false });
    };
    const agree = run(75);
    expect(agree.excluded.highRepMismatch).toEqual([]);
    expect(agree.lifts.get('a')!.sessions).toHaveLength(8);
    const off = run(90);
    expect(off.excluded.highRepMismatch).toEqual([{ exerciseId: 'a', ratio: expect.closeTo(estimate1RM(90, 15)! / estimate1RM(100, 5)!, 6), sessions: 4 }]);
    expect(off.lifts.get('a')!.sessions.map((x) => x.reps)).toEqual([5, 5, 5, 5]);
  });

  it('keeps a lift done only at high reps (nothing to check against)', () => {
    const ws = [0, 1, 2, 3].map((i) => workout(T0 + i * 7 * DAY, [we('a', [set(40, 15)])], { id: `w${i}` }));
    const d = prepareAnalysis({ workouts: ws, exercises: exMap(ex('a')), countWarmups: false });
    expect(d.excluded.highRepMismatch).toEqual([]);
    expect(d.lifts.get('a')!.sessions).toHaveLength(4);
  });
});
