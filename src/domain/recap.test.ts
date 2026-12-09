import { describe, expect, it } from 'vitest';
import { availableRecaps, computeRecap, dueRecaps, longestWeekStreak, monthSummaries, parseRecapKey, periodWeekStarts, recapKey, recapTitle } from './recap';
import { monthPeriod } from './muscles';
import { buildPRHistory } from './prs';
import { set, we, workout } from '../test/fixtures';
import type { Exercise, Workout } from './types';

const exMap = new Map<string, Exercise>([
  ['bench', { id: 'bench', name: 'Bench', bodyPart: 'Chest', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, primaryMuscles: ['chest_mid'], secondaryMuscles: ['triceps_lateral'] }],
  ['squat', { id: 'squat', name: 'Squat', bodyPart: 'Legs', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, primaryMuscles: ['quads', 'glutes'], secondaryMuscles: [] }],
  ['plank', { id: 'plank', name: 'Plank', bodyPart: 'Core', equipment: 'Bodyweight', trackingType: 'duration', isCustom: false, primaryMuscles: ['abs'], secondaryMuscles: [] }],
]);
const d = (m: number, day: number, h = 18) => new Date(2026, m, day, h).getTime();

function ctx(workouts: Workout[]) {
  const trackingOf = (id: string) => exMap.get(id)?.trackingType;
  return { workouts, exMap, prs: buildPRHistory(workouts, trackingOf, false), gyms: [{ id: 'a', name: 'Gym A' }, { id: 'b', name: 'Gym B' }], settings: { countWarmupsInStats: false } };
}

describe('recap aggregation', () => {
  const july = [workout(d(6, 6), [we('bench', [set(80, 8), set(80, 8)])])];
  const aug = [
    workout(d(7, 3, 7), [we('bench', [set(85, 5), set(40, 10, 'warmup')]), we('plank', [set(undefined, undefined, 'normal', { durationSec: 60 })])], { gymId: 'a', finishedAt: d(7, 3, 8) }),
    workout(d(7, 5), [we('squat', [set(100, 5), set(100, 5), set(100, 5)])], { gymId: 'a' }),
    workout(d(7, 12), [we('bench', [set(90, 3)])], { gymId: 'b' }),
    workout(d(7, 26), [we('squat', [set(110, 3)])], { gymId: 'a' }),
  ];
  const all = [...july, ...aug];
  const r = computeRecap({ kind: 'month', year: 2026, month: 7 }, ctx(all), d(8, 10));

  it('totals: workouts, time, sets, reps, volume (working sets only)', () => {
    expect(r.workouts).toBe(4);
    expect(r.sets).toBe(7);
    expect(r.reps).toBe(5 + 15 + 3 + 3);
    expect(r.volumeKg).toBe(425 + 1500 + 270 + 330);
    expect(r.totalTimeMs).toBe(3600_000 * 4);
    expect(r.partial).toBe(false);
  });
  it('change vs the previous period', () => {
    expect(r.change.workouts).toBe(300);
    expect(r.change.sets).toBeCloseTo(250);
    expect(recapTitle({ kind: 'month', year: 2026, month: 7 }, d(8, 1))).toBe('Your August in lifting');
  });
  it('PRs, biggest e1RM jump and heaviest set', () => {
    expect(r.prCount).toBeGreaterThan(0);
    expect(r.biggestJump).toMatchObject({ exerciseId: 'squat' }); // 110×3 (121) beat 100×5 (116.7)
    expect(r.biggestJump!.pct).toBeCloseTo(3.71, 1);
    expect(r.heaviestSet).toMatchObject({ exerciseId: 'squat', set: { weight: 110, reps: 3 } });
  });
  it('favourites, top exercise and muscle, streak, top gym', () => {
    expect(r.topExercise).toEqual({ exerciseId: 'squat', sets: 4 });
    expect(r.topMuscle?.muscle).toBe('quads');
    expect(r.favouriteTime).toBe('evening');
    expect(r.topGym).toEqual({ gymId: 'a', name: 'Gym A', workouts: 3 });
    // Weeks of Aug 3 and Aug 10 trained, Aug 17 not, Aug 24 trained.
    expect(r.longestWeekStreak).toBe(2);
  });
  it('one gym only → no top gym', () => {
    expect(computeRecap({ kind: 'month', year: 2026, month: 6 }, ctx(all), d(8, 10)).topGym).toBeUndefined();
  });
  it('year: monthly volume, top exercises, you vs a year ago', () => {
    const lastYear = workout(new Date(2025, 5, 1).getTime(), [we('bench', [set(60, 5)])]);
    const y = computeRecap({ kind: 'year', year: 2026 }, ctx([lastYear, ...all]), new Date(2027, 0, 5).getTime());
    expect(y.monthlyVolume).toHaveLength(12);
    expect(y.monthlyVolume![7].volumeKg).toBe(r.volumeKg);
    expect(y.topExercises![0].exerciseId).toBe('bench');
    const bench = y.vsYearAgo!.find((v) => v.exerciseId === 'bench')!;
    expect(bench.then).toBe(70); // 60×5 e1RM
    expect(bench.now).toBeCloseTo(101.33, 1); // 80×8 in July
    expect(y.prCount).toBe(buildPRHistory([lastYear, ...all], (id) => exMap.get(id)?.trackingType, false).filter((p) => p.date >= new Date(2026, 0, 1).getTime()).length);
  });
  it('a year in progress is "so far" and compares with the same dates last year', () => {
    const y = computeRecap({ kind: 'year', year: 2026 }, ctx(all), d(11, 5));
    expect(y.partial).toBe(true);
    expect(recapTitle({ kind: 'year', year: 2026 }, d(11, 5))).toBe('Your 2026 so far');
  });
  it('longest week streak', () => {
    const ws = [d(8, 1), d(8, 8), d(8, 15), d(8, 29)].map((t) => workout(t, []));
    expect(longestWeekStreak(ws, monthPeriod(2026, 8))).toBe(3);
  });
  it('time training ignores a workout left open overnight', () => {
    const t = d(7, 4);
    const forgot = workout(t, [we('bench', [set(80, 8, 'normal', { completedAt: t + 30 * 60_000 })])], { finishedAt: t + 20 * 3600_000 });
    expect(computeRecap({ kind: 'month', year: 2026, month: 7 }, ctx([forgot]), d(8, 10)).totalTimeMs).toBe(31 * 60_000);
  });
});

describe('relative stats, rankings and highlights', () => {
  const all = [
    workout(d(6, 6), [we('bench', [set(80, 8), set(80, 8)])]),
    workout(d(7, 3, 7), [we('bench', [set(85, 5), set(40, 10, 'warmup')]), we('plank', [set(undefined, undefined, 'normal', { durationSec: 60 })])], { gymId: 'a', finishedAt: d(7, 3, 8) }),
    workout(d(7, 5), [we('squat', [set(100, 5), set(100, 5), set(100, 5)])], { gymId: 'a' }),
    workout(d(7, 12), [we('bench', [set(90, 3)])], { gymId: 'b' }),
    workout(d(7, 26), [we('squat', [set(110, 3)])], { gymId: 'a' }),
  ];
  const r = computeRecap({ kind: 'month', year: 2026, month: 7 }, ctx(all), d(8, 10));

  it('per session, per week, per set and per minute', () => {
    expect(r.curRates.volumePerSession).toBeCloseTo(2525 / 4);
    expect(r.curRates.setsPerSession).toBeCloseTo(7 / 4);
    expect(r.curRates.sessionsPerWeek).toBeCloseTo(4 / (31 / 7));
    // Average weight per rep: weighted volume / weighted reps (the plank has no load).
    expect(r.curRates.kgPerRep).toBeCloseTo(2525 / 26);
    expect(r.curRates.kgPerMinute).toBeCloseTo(2525 / 240);
    expect(r.prevRates.volumePerSession).toBe(1280);
    expect(r.cur.trainingDays).toBe(4);
  });
  it('ranks the month against every other month', () => {
    expect(r.rankings.find((x) => x.metric === 'workouts')).toEqual({ metric: 'workouts', rank: 1, of: 2 });
    // Per-session rankings need 3+ workouts: July (1 workout) is left out of the pool.
    expect(r.rankings.find((x) => x.metric === 'volumePerSession')).toEqual({ metric: 'volumePerSession', rank: 1, of: 1 });
  });
  it('strength: best e1RM per lift vs the previous period, else the last session before', () => {
    const bench = r.lifts.find((l) => l.exerciseId === 'bench')!;
    expect(bench.before).toBeCloseTo(80 * (1 + 8 / 30));
    expect(bench.e1rm).toBeCloseTo(85 * (1 + 5 / 30)); // 85×5 beats 90×3
    expect(bench.allTimeBest).toBe(false); // July's 80×8 (101.3) is still the best
    expect(bench.pct).toBeCloseTo(((85 * (1 + 5 / 30)) / (80 * (1 + 8 / 30)) - 1) * 100);
    const squat = r.lifts.find((l) => l.exerciseId === 'squat')!;
    expect(squat.before).toBeUndefined(); // never done before August
    expect(r.strength).toMatchObject({ up: 0, flat: 0, down: 1 });
  });
  it('records: PRs by kind, exercises tried for the first time', () => {
    expect(r.prsByKind.weight + r.prsByKind.e1rm + r.prsByKind.volume).toBe(r.prCount);
    expect(r.newExercises.sort()).toEqual(['plank', 'squat']);
  });
  it('balance: share of sets by body part and push : pull', () => {
    const legs = r.regions.find((x) => x.region === 'Legs')!;
    expect(legs.sets).toBe(8); // 4 squat sets × (quads + glutes)
    expect(r.regions.reduce((a, x) => a + x.share, 0)).toBeCloseTo(1);
    expect(r.pushPull).toBeUndefined(); // no pulling
    expect(r.upperLower).toBeCloseTo(3 / 8); // chest 2 + triceps 0.5 + 0.5 vs legs 8
    expect(r.underTarget[0].perWeek).toBe(0);
  });
  it('effort: weighted sets by rep range, warm-ups and RPE', () => {
    expect(r.repZones).toEqual({ heavy: 6, moderate: 0, light: 0 });
    expect(r.setTypes.warmup).toBe(1);
    expect(r.avgRpe).toBeUndefined();
  });
  it('consistency: weeks belong to the month holding their Thursday; gaps between training days', () => {
    // August 2026 starts on a Saturday: its weeks start Aug 3, 10, 17 and 24 (Aug 31 week belongs to September).
    expect(r.buckets.map((b) => new Date(b.start).getDate())).toEqual([1, 10, 17, 24]);
    expect(new Date(r.buckets[3].end - 1).getDate()).toBe(31);
    expect(r.buckets.map((b) => b.workouts)).toEqual([2, 1, 0, 1]);
    expect(r.weeksTrained).toBe(3);
    expect(r.weeksTotal).toBe(4);
    expect(r.avgDaysBetween).toBeCloseTo((2 + 7 + 14) / 3);
    expect(r.longestBreakDays).toBe(13);
  });
  it('highlights: no rankings with fewer than 3 months to compare', () => {
    expect(r.highlights).toEqual([{ kind: 'newExercises', count: 2 }]);
  });
  it('highlights rank and compare, best first', () => {
    const june = [workout(d(5, 2), [we('bench', [set(60, 5)])]), workout(d(5, 9), [we('bench', [set(60, 5)])])];
    const h = computeRecap({ kind: 'month', year: 2026, month: 7 }, ctx([...june, ...all]), d(8, 10)).highlights;
    expect(h[0]).toMatchObject({ kind: 'rank', rank: 1, of: 3 });
    expect(h.length).toBeLessThanOrEqual(5);
    expect(new Set(h.map((x) => ('metric' in x ? x.metric : x.kind))).size).toBe(h.length); // one per metric
  });
  it('baseline: the average of up to 6 earlier months, once there are 2', () => {
    const sept = [workout(d(8, 2), [we('bench', [set(100, 1)])])];
    const s = computeRecap({ kind: 'month', year: 2026, month: 8 }, ctx([...all, ...sept]), d(9, 10));
    expect(s.baseline?.months).toBe(2);
    expect(s.baseline?.totals.workouts).toBe(2.5);
    expect(s.baseline?.rates.volumePerSession).toBeCloseTo((1280 + 2525 / 4) / 2);
  });
  it('the week in progress only counts once trained', () => {
    const now = new Date(2026, 8, 16, 9).getTime(); // Wednesday
    const s = computeRecap({ kind: 'month', year: 2026, month: 8 }, ctx([workout(d(8, 2), [we('bench', [set(100, 1)])])]), now);
    expect(s.partial).toBe(true);
    expect(s.weeksTotal).toBe(2); // Aug 31 week and Sept 7 week; not the current one yet
    expect(recapTitle({ kind: 'month', year: 2026, month: 8 }, now)).toBe('Your September so far');
  });
  it('month summaries for the list', () => {
    const m = monthSummaries(all, (id) => exMap.get(id)?.trackingType, false, d(8, 10));
    expect(m.get('2026-08')).toEqual({ workouts: 4, volumeKg: 2525, change: ((2525 - 1280) / 1280) * 100, partial: false });
    expect(m.get('2026-07')?.change).toBeNull();
    // August in progress on the 4th: compared with July 1–4 (nothing), not all of July.
    const early = monthSummaries(all.filter((w) => w.startedAt < d(7, 4, 9)), (id) => exMap.get(id)?.trackingType, false, d(7, 4, 9));
    expect(early.get('2026-08')).toMatchObject({ workouts: 1, partial: true, change: null });
  });
  it('period weeks follow the ISO rule', () => {
    expect(periodWeekStarts(monthPeriod(2026, 10)).map((t) => new Date(t).getDate())).toEqual([2, 9, 16, 23]); // Nov 2026
  });
});

describe('where recaps appear', () => {
  const ws = [workout(d(7, 20), []), workout(new Date(2025, 11, 3).getTime(), [])];
  it('previous month from the 1st, until dismissed', () => {
    expect(dueRecaps(ws, d(8, 1, 9)).map((r) => r.title)).toEqual(['Your August in lifting']);
    expect(dueRecaps(ws, d(8, 1, 9), ['month:2026-08'])).toEqual([]);
    expect(dueRecaps(ws, d(9, 1))).toEqual([]); // September had no workouts
  });
  it('year so far in December, full year in January', () => {
    expect(dueRecaps([workout(d(11, 2), [])], d(11, 5)).map((r) => r.title)).toContain('Your 2026 so far');
    expect(dueRecaps(ws, new Date(2026, 0, 10).getTime()).map((r) => r.title)).toEqual(['Your 2025 in lifting', 'Your December in lifting']);
    expect(dueRecaps(ws, new Date(2026, 1, 1).getTime()).map((r) => r.title)).not.toContain('Your 2025 in lifting');
  });
  it('lists every month and year with data; keys round-trip', () => {
    const a = availableRecaps(ws);
    expect(a.months.map(recapKey)).toEqual(['2026-08', '2025-12']);
    expect(a.years.map(recapKey)).toEqual(['2026', '2025']);
    expect(parseRecapKey('2026-08')).toEqual({ kind: 'month', year: 2026, month: 7 });
    expect(parseRecapKey('2025')).toEqual({ kind: 'year', year: 2025 });
  });
});
