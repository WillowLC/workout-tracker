// Gym calibration engine (Phase 7A), checked against synthetic histories with
// planted gym differences, as the plan asks: a 15% difference, three gyms
// linked only through the middle one, a strength trend, too little data, a
// 2.5× difference, determinism. Plus overrides and the demo data.
import { describe, expect, it } from 'vitest';
import type { Equipment, Exercise, GymCalibrationOverride, TrackingType } from '../../domain/types';
import { makeOverride } from '../../domain/calibrationOverrides';
import { DEMO_GYM_MAIN, DEMO_GYM_TRAVEL, generateDemoData } from '../../domain/demo';
import { SEED_BY_ID } from '../../db/seed';
import { set, we, workout } from '../../test/fixtures';
import { calibrateExercise, calibrateGyms, isCalibrationEligible, type CalibrationSession } from './calibration';
import { CAL_MIN_PAIRS, CAL_WINDOW_DAYS } from './config';
import { mulberry32, type Rng } from './random';
import { prepareAnalysis } from './sessions';

const DAY = 86_400_000;
const T0 = new Date(2026, 0, 5, 18).getTime();

/** Standard normal from a seeded generator (Box–Muller). */
const normal = (rng: Rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

interface Visit {
  gym: string;
  day: number;
}

/**
 * Sessions for visits, with strength 100 kg × exp(trendPerDay × day), each gym
 * reading `heavier[gym]` times heavier (the number lifted is divided by it),
 * and log-normal noise.
 */
function synth(visits: Visit[], heavier: Record<string, number>, opts: { noise?: number; trendPerDay?: number; seed?: number } = {}): CalibrationSession[] {
  const rng = mulberry32(opts.seed ?? 1);
  return visits.map((v, i) => {
    const strength = 100 * Math.exp((opts.trendPerDay ?? 0) * v.day);
    const e1rmKg = (strength / (heavier[v.gym] ?? 1)) * Math.exp((opts.noise ?? 0) * normal(rng));
    return { workoutId: `w${i}`, gymKey: v.gym, day: v.day, at: T0 + v.day * DAY + i, e1rmKg, reps: 8 };
  });
}

/** Visits to `gym` every `every` days from `from` to `to` (inclusive). */
const visits = (gym: string, from: number, to: number, every: number): Visit[] => {
  const out: Visit[] = [];
  for (let d = from; d <= to; d += every) out.push({ gym, day: d });
  return out;
};

describe('two gyms with a planted 15% difference', () => {
  const sessions = synth([...visits('A', 0, 364, 3), ...visits('B', 1, 364, 14)], { B: 1.15 }, { noise: 0.03, trendPerDay: 0.0008 });
  const cal = calibrateExercise('lp', sessions);

  it('recovers about 15% and converts both ways', () => {
    expect(cal.referenceGym).toBe('A');
    const b = cal.gym('B');
    expect(b.learned.kind).toBe('calibrated');
    expect(b.source).toBe('learned');
    expect(b.toReference!).toBeGreaterThan(1.12);
    expect(b.toReference!).toBeLessThan(1.18);
    expect(cal.factor('B', 'A')).toBeCloseTo(b.toReference!, 12);
    expect(cal.factor('A', 'B')! * cal.factor('B', 'A')!).toBeCloseTo(1, 12);
    expect(cal.factor('A', 'A')).toBe(1);
    expect(b.pairs).toBeGreaterThanOrEqual(CAL_MIN_PAIRS);
    expect(b.estimate!.se).toBeLessThan(0.04);
    expect(b.estimate!.looMaxShift!).toBeLessThan(0.05);
  });

  it('lists the reference first and gives it no estimate', () => {
    expect(cal.gyms.map((g) => g.gymKey)).toEqual(['A', 'B']);
    expect(cal.gyms[0]).toMatchObject({ learned: { kind: 'reference' }, source: 'reference', toReference: 1 });
  });

  it('recovers a gym that reads lighter just as well', () => {
    const light = calibrateExercise('lp', synth([...visits('A', 0, 364, 3), ...visits('B', 1, 364, 14)], { B: 0.85 }, { noise: 0.03, seed: 7 }));
    expect(light.gym('B').toReference!).toBeGreaterThan(0.82);
    expect(light.gym('B').toReference!).toBeLessThan(0.88);
  });

  it('stays within tolerance over many noise seeds', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const c = calibrateExercise('lp', synth([...visits('A', 0, 364, 3), ...visits('B', 1, 364, 14)], { B: 1.15 }, { noise: 0.03, trendPerDay: 0.0008, seed }));
      const f = c.gym('B').toReference;
      expect(f, `seed ${seed}`).toBeDefined();
      expect(Math.abs(f! / 1.15 - 1), `seed ${seed}`).toBeLessThan(0.03);
    }
  });
});

describe('three gyms where A and C only connect through B', () => {
  // A: the first half year (the most sessions). C: the second half, starting more than
  // CAL_WINDOW_DAYS after A's last session. B: all year, so it overlaps both.
  const v = [...visits('A', 0, 180, 2), ...visits('B', 1, 364, 7), ...visits('C', 212, 364, 4)];
  const sessions = synth(v, { B: 1.1, C: 0.9 }, { noise: 0.02, trendPerDay: 0.0005, seed: 3 });
  const cal = calibrateExercise('row', sessions);

  it('really has no direct A–C comparison', () => {
    const lastA = Math.max(...v.filter((x) => x.gym === 'A').map((x) => x.day));
    const firstC = Math.min(...v.filter((x) => x.gym === 'C').map((x) => x.day));
    expect(firstC - lastA).toBeGreaterThan(CAL_WINDOW_DAYS);
  });

  it('resolves C through B', () => {
    expect(cal.referenceGym).toBe('A');
    expect(cal.gym('B').toReference!).toBeCloseTo(1.1, 1);
    expect(Math.abs(cal.gym('B').toReference! / 1.1 - 1)).toBeLessThan(0.03);
    expect(cal.gym('C').learned.kind).toBe('calibrated');
    expect(Math.abs(cal.gym('C').toReference! / 0.9 - 1)).toBeLessThan(0.03);
    // C to B: 0.9 / 1.1.
    expect(Math.abs(cal.factor('C', 'B')! / (0.9 / 1.1) - 1)).toBeLessThan(0.04);
  });

  it('stays anchored when the middle gym is seen mostly next to the third gym', () => {
    // B meets A only in its first weeks; most of B's sessions sit among C's. Started from 0,
    // the refinement would settle with B and C wrong together; seeding outwards from A doesn't.
    const vv = [...visits('A', 0, 120, 2), ...visits('B', 100, 364, 7), ...visits('C', 150, 364, 4)];
    const c = calibrateExercise('row', synth(vv, { B: 1.2, C: 0.85 }, { noise: 0.02, seed: 31 }));
    expect(c.referenceGym).toBe('A');
    expect(Math.abs(c.gym('B').toReference! / 1.2 - 1)).toBeLessThan(0.03);
    expect(Math.abs(c.gym('C').toReference! / 0.85 - 1)).toBeLessThan(0.03);
  });

  it('leaves a gym that never meets any other one still learning', () => {
    const lonely = calibrateExercise('row', [...sessions, ...synth(visits('D', 600, 700, 7), {}, { seed: 4 }).map((s, i) => ({ ...s, workoutId: `d${i}` }))]);
    expect(lonely.gym('D')).toMatchObject({ pairs: 0, learned: { kind: 'learning', needMore: CAL_MIN_PAIRS, reason: 'few' }, source: 'none' });
    expect(lonely.gym('D').toReference).toBeUndefined();
    expect(lonely.factor('D', 'A')).toBeUndefined();
  });
});

describe('a strength trend is not a gym difference', () => {
  it('two identical gyms during fast progress read about the same', () => {
    // 2% a week stronger; B visited only in the middle months, where a naive comparison
    // with all of A's sessions would make B look about 10% heavier or lighter.
    const s = synth([...visits('A', 0, 364, 3), ...visits('B', 120, 300, 10)], {}, { trendPerDay: 0.02 / 7, noise: 0.01, seed: 11 });
    const cal = calibrateExercise('x', s);
    const b = cal.gym('B');
    expect(['same', 'calibrated']).toContain(b.learned.kind);
    expect(Math.abs(b.estimate!.factor - 1)).toBeLessThan(0.03);
    expect(b.learned.kind).toBe('same');
    // "About the same" isn't applied: conversion uses 1.
    expect(b.toReference).toBe(1);
  });

  it('a planted difference on top of a trend is still recovered', () => {
    const s = synth([...visits('A', 0, 364, 3), ...visits('B', 2, 364, 12)], { B: 1.2 }, { trendPerDay: 0.02 / 7, noise: 0.02, seed: 12 });
    expect(Math.abs(calibrateExercise('x', s).gym('B').toReference! / 1.2 - 1)).toBeLessThan(0.03);
  });
});

describe('not enough data', () => {
  it('gives no factor with no sessions, one gym, or too few comparisons', () => {
    const none = calibrateExercise('x', []);
    expect(none.referenceGym).toBeUndefined();
    expect(none.gyms).toEqual([]);
    expect(none.factor('A', 'B')).toBeUndefined();
    expect(none.gym('B')).toMatchObject({ sessions: 0, learned: { kind: 'learning', needMore: CAL_MIN_PAIRS } });

    const one = calibrateExercise('x', synth(visits('A', 0, 60, 3), {}));
    expect(one.gyms.map((g) => g.gymKey)).toEqual(['A']);

    const two = calibrateExercise('x', synth([...visits('A', 0, 100, 3), { gym: 'B', day: 40 }, { gym: 'B', day: 70 }], { B: 1.15 }));
    expect(two.gym('B')).toMatchObject({ sessions: 2, pairs: 2, learned: { kind: 'learning', needMore: 1, reason: 'few' }, source: 'none' });
    expect(two.gym('B').toReference).toBeUndefined();
    expect(two.factor('B', 'A')).toBeUndefined();
  });

  it('needs at least two neighbours with similar reps', () => {
    // B's sessions each have one A session nearby: never compared.
    const sparse = calibrateExercise('x', synth([...visits('A', 0, 400, 60), ...visits('B', 1, 400, 60)], { B: 1.15 }));
    expect(sparse.gym('B').pairs).toBe(0);
    // Plenty of A sessions, but at 25 reps vs 8: not like for like.
    const a = synth(visits('A', 0, 200, 3), {}).map((s) => ({ ...s, reps: 14 }));
    const b = synth(visits('B', 1, 200, 10), { B: 1.15 }, { seed: 2 }).map((s, i) => ({ ...s, workoutId: `b${i}`, reps: 8 }));
    expect(calibrateExercise('x', [...a, ...b]).gym('B').pairs).toBe(0);
    // Within ±4 reps they are compared.
    const c = b.map((s) => ({ ...s, reps: 10 }));
    expect(calibrateExercise('x', [...a, ...c]).gym('B').pairs).toBe(c.length);
  });

  it('noisy data keeps learning and says how many more sessions it needs', () => {
    const s = synth([...visits('A', 0, 364, 3), ...visits('B', 1, 364, 40)], { B: 1.15 }, { noise: 0.12, seed: 5 });
    const b = calibrateExercise('x', s).gym('B');
    expect(b.learned).toMatchObject({ kind: 'learning', reason: 'noisy' });
    expect((b.learned as { needMore: number }).needMore).toBeGreaterThan(0);
    expect(b.toReference).toBeUndefined();
  });

  it('a factor that hangs on one session is still learning', () => {
    // Every B session is compared with the same three A sessions; drop one and the factor moves 15%.
    const s: CalibrationSession[] = [
      { workoutId: 'a1', gymKey: 'A', day: 0, at: 0, e1rmKg: 100, reps: 8 },
      { workoutId: 'a2', gymKey: 'A', day: 1, at: 1, e1rmKg: 130, reps: 8 },
      { workoutId: 'a3', gymKey: 'A', day: 2, at: 2, e1rmKg: 100, reps: 8 },
      { workoutId: 'a4', gymKey: 'A', day: 200, at: 200, e1rmKg: 100, reps: 8 },
      { workoutId: 'b1', gymKey: 'B', day: 3, at: 3, e1rmKg: 100, reps: 8 },
      { workoutId: 'b2', gymKey: 'B', day: 4, at: 4, e1rmKg: 100, reps: 8 },
      { workoutId: 'b3', gymKey: 'B', day: 5, at: 5, e1rmKg: 100, reps: 8 },
    ];
    const b = calibrateExercise('x', s).gym('B');
    expect(b.estimate!.se).toBe(0);
    expect(b.learned).toEqual({ kind: 'learning', needMore: 1, reason: 'unstable' });
    expect(b.estimate!.looMaxShift!).toBeGreaterThan(0.05);
  });
});

describe('a planted 2.5× difference', () => {
  const s = synth([...visits('A', 0, 364, 3), ...visits('B', 1, 364, 14)], { B: 2.5 }, { noise: 0.02, seed: 9 });
  const cal = calibrateExercise('x', s);
  it('is flagged as a different machine and never converted', () => {
    const b = cal.gym('B');
    expect(b.learned.kind).toBe('different');
    expect((b.learned as { factor: number }).factor).toBeGreaterThan(2.3);
    expect(b.toReference).toBeUndefined();
    expect(cal.factor('B', 'A')).toBeUndefined();
    expect(cal.factor('A', 'B')).toBeUndefined();
  });
  it('is not mistaken for typos (judged within each gym)', () => {
    expect(cal.gym('B').sessions).toBe(s.filter((x) => x.gymKey === 'B').length);
  });
});

describe('typos', () => {
  it('a typo at the other gym is left out before comparing', () => {
    const s = synth([...visits('A', 0, 364, 3), ...visits('B', 1, 364, 14)], { B: 1.15 }, { noise: 0.02, seed: 21 });
    const bIdx = s.findIndex((x, i) => x.gymKey === 'B' && i > s.length - 10);
    const clean = calibrateExercise('x', s).gym('B');
    s[bIdx] = { ...s[bIdx], e1rmKg: s[bIdx].e1rmKg * 10 };
    const typo = calibrateExercise('x', s).gym('B');
    expect(typo.sessions).toBe(clean.sessions - 1);
    expect(Math.abs(typo.toReference! / clean.toReference! - 1)).toBeLessThan(0.01);
  });
});

describe('determinism', () => {
  const s = synth([...visits('A', 0, 364, 3), ...visits('B', 1, 364, 14), ...visits('C', 5, 364, 21)], { B: 1.15, C: 0.95 }, { noise: 0.03, seed: 13 });
  const shape = (c: ReturnType<typeof calibrateExercise>) => JSON.stringify(c.gyms);
  it('gives the same answer every time and in any input order', () => {
    const a = calibrateExercise('x', s);
    expect(shape(calibrateExercise('x', s))).toBe(shape(a));
    const shuffled = [...s];
    const rng = mulberry32(99);
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    expect(shape(calibrateExercise('x', shuffled))).toBe(shape(a));
  });
});

describe('manual overrides', () => {
  const s = synth([...visits('A', 0, 364, 3), ...visits('B', 1, 364, 14), ...visits('C', 2, 364, 14)], { B: 1.15, C: 1.1 }, { noise: 0.02, seed: 17 });
  const o = (gymId: string, relativeTo: string, kind: GymCalibrationOverride['kind'], percent?: number) => makeOverride('x', gymId, relativeTo, kind, percent, 1);

  it('always win over what was learned', () => {
    const cal = calibrateExercise('x', s, [o('B', 'A', 'different'), o('C', 'A', 'custom', 20)]);
    expect(cal.gym('B')).toMatchObject({ learned: { kind: 'calibrated' }, source: 'override', override: { kind: 'different' } });
    expect(cal.gym('B').toReference).toBeUndefined();
    expect(cal.factor('B', 'A')).toBeUndefined();
    expect(cal.gym('C').toReference).toBeCloseTo(1.2, 12);
    expect(cal.factor('A', 'C')).toBeCloseTo(1 / 1.2, 12);
  });

  it('"Same as reference" applies even while still learning, and to a gym with no sessions', () => {
    const few = synth([...visits('A', 0, 100, 3), { gym: 'B', day: 50 }], { B: 1.15 });
    const cal = calibrateExercise('x', few, [o('B', 'A', 'same'), o('Z', 'A', 'custom', -10)]);
    expect(cal.gym('B')).toMatchObject({ learned: { kind: 'learning' }, source: 'override', toReference: 1 });
    expect(cal.gym('Z')).toMatchObject({ sessions: 0, source: 'override' });
    expect(cal.gym('Z').toReference).toBeCloseTo(0.9, 12);
    expect(cal.gyms.map((g) => g.gymKey)).toEqual(['A', 'B', 'Z']);
  });

  it('keep their meaning when the reference gym changes', () => {
    // Set when C was the reference: B reads 10% heavier than C. A is the reference now.
    const cal = calibrateExercise('x', s, [o('B', 'C', 'custom', 10)]);
    const c = cal.gym('C').toReference!;
    expect(cal.gym('B').toReference).toBeCloseTo(1.1 * c, 12);
    // Set on A when B was the reference: A reads 20% heavier than B, so B → A is 1 / 1.2.
    const back = calibrateExercise('x', s, [o('A', 'B', 'custom', 20)]);
    expect(back.gym('B')).toMatchObject({ source: 'override' });
    expect(back.gym('B').toReference).toBeCloseTo(1 / 1.2, 12);
    expect(back.gym('A')).toMatchObject({ source: 'reference', override: { gymId: 'A' } });
  });

  it("don't convert when the gym they were compared with has no factor", () => {
    const cal = calibrateExercise('x', s, [o('B', 'Q', 'custom', 10)]);
    expect(cal.gym('B')).toMatchObject({ learned: { kind: 'calibrated' }, source: 'override' });
    expect(cal.gym('B').toReference).toBeUndefined();
  });

  it('never convert between two gyms further apart than the bounds', () => {
    const cal = calibrateExercise('x', s, [o('B', 'A', 'custom', 90), o('C', 'A', 'custom', -45)]);
    expect(cal.factor('B', 'A')).toBeCloseTo(1.9, 12);
    expect(cal.factor('C', 'A')).toBeCloseTo(0.55, 12);
    expect(cal.factor('B', 'C')).toBeUndefined();
  });
});

describe('workouts in, factors out', () => {
  const ex = (id: string, equipment: Equipment, trackingType: TrackingType = 'weight_reps'): Exercise => ({ id, name: id, bodyPart: 'Other', equipment, trackingType, isCustom: true });

  it('learns machines, cables and Smith machines only', () => {
    expect(isCalibrationEligible(ex('a', 'Machine'))).toBe(true);
    expect(isCalibrationEligible(ex('a', 'Cable'))).toBe(true);
    expect(isCalibrationEligible(ex('a', 'Smith Machine'))).toBe(true);
    for (const e of ['Barbell', 'Dumbbell', 'Kettlebell', 'Assisted', 'Bodyweight', 'Band', 'Other'] as Equipment[]) expect(isCalibrationEligible(ex('a', e))).toBe(false);
    expect(isCalibrationEligible(ex('a', 'Machine', 'weighted_bodyweight'))).toBe(false);
    expect(isCalibrationEligible(ex('a', 'Machine', 'assisted_bodyweight'))).toBe(false);
  });

  it('uses sets up to 15 reps, and only eligible exercises', () => {
    const ws = [
      ...Array.from({ length: 40 }, (_, i) => workout(T0 + i * 3 * DAY, [we('m', [set(100, 14)]), we('bb', [set(100, 5)])], { gymId: 'A' })),
      ...Array.from({ length: 10 }, (_, i) => workout(T0 + (i * 12 + 1) * DAY, [we('m', [set(85, 14)]), we('bb', [set(100, 5)])], { gymId: 'B' })),
    ];
    const exercises = new Map([ex('m', 'Machine'), ex('bb', 'Barbell')].map((e) => [e.id, e]));
    const res = calibrateGyms({ workouts: ws, exercises, countWarmups: false });
    expect([...res.exercises.keys()]).toEqual(['m']);
    expect(res.exercises.get('m')!.gym('B').toReference!).toBeCloseTo(100 / 85, 6);
    expect(res.factor('m', 'B', 'A')).toBeCloseTo(100 / 85, 6);
    expect(res.factor('bb', 'B', 'A')).toBeUndefined();
    expect(res.factor('bb', 'A', 'A')).toBe(1);
    // 16-rep sets are left out entirely.
    const high = ws.map((w) => ({ ...w, exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, reps: 16 })) })) }));
    expect(calibrateGyms({ workouts: high, exercises, countWarmups: false }).exercises.size).toBe(0);
  });
});

describe('demo data', () => {
  const NOW = new Date(2026, 11, 13, 12).getTime();
  let n = 0;
  const { workouts } = generateDemoData(NOW, () => `demo-${++n}`);
  const exercises = new Map<string, Exercise>();
  for (const w of workouts) for (const e of w.exercises) exercises.set(e.exerciseId, SEED_BY_ID.get(e.exerciseId)!);
  const res = calibrateGyms({ workouts, exercises, countWarmups: false });

  it('the hotel gym leg press, seated cable row and lat pulldown read about 15% heavier', () => {
    expect(res.source).toBe('demo');
    for (const id of ['seed-leg-press', 'seed-seated-row-cable', 'seed-lat-pulldown-cable']) {
      const c = res.exercises.get(id)!;
      expect(c.referenceGym, id).toBe(DEMO_GYM_MAIN);
      const hotel = c.gym(DEMO_GYM_TRAVEL);
      expect(hotel.learned.kind, id).toBe('calibrated');
      expect(Math.abs(hotel.toReference! / 1.15 - 1), id).toBeLessThan(0.04);
    }
  });

  it('prepareAnalysis converts those sessions instead of leaving them out', () => {
    const without = prepareAnalysis({ workouts, exercises, countWarmups: false });
    const withCal = prepareAnalysis({ workouts, exercises, countWarmups: false, gymFactor: res.gymFactor });
    const leftOut = (d: typeof without, id: string) => d.excluded.otherGymSessions.filter((x) => x.exerciseId === id).length;
    expect(leftOut(without, 'seed-leg-press')).toBeGreaterThan(5);
    expect(leftOut(withCal, 'seed-leg-press')).toBe(0);
    expect(withCal.excluded.otherGymSessions.length).toBeLessThan(without.excluded.otherGymSessions.length);
    const hotel = withCal.lifts.get('seed-leg-press')!.sessions.filter((x) => x.gymKey === DEMO_GYM_TRAVEL);
    expect(hotel.length).toBeGreaterThan(5);
    for (const x of hotel) expect(x.valueKg).toBeCloseTo(x.e1rmKg * x.gymFactor, 9);
  });

  it('is fast enough to run off the logging screen', () => {
    const t0 = performance.now();
    calibrateGyms({ workouts, exercises, countWarmups: false });
    const ms = performance.now() - t0;
    console.log(`[calibration budget] ${ms.toFixed(0)} ms over ${workouts.length} demo workouts`);
    expect(ms).toBeLessThan(1500);
  });
});

describe('provisional factors for ghosts (D7)', () => {
  // Downtown (A) every 3 days; one hotel visit (B) whose machine reads 15% heavier, no noise.
  const one = calibrateExercise('lp', synth([...visits('A', 0, 60, 3), { gym: 'B', day: 30 }], { B: 1.15 }));

  it('after one visit: not confident, but ghosts get about 80% of the measured difference', () => {
    const b = one.gym('B');
    expect(b.learned.kind).toBe('learning');
    expect(one.factor('B', 'A')).toBeUndefined(); // analysis, race and Records still wait
    expect(b.provisional!.sessions).toBe(1);
    // One session: se = 5%, prior ±10%: weight 0.01 / (0.01 + 0.0025) = 0.8 of ln 1.15.
    expect(b.provisional!.toReference).toBeCloseTo(Math.exp(0.8 * Math.log(1.15)), 6);
    const g = one.ghostFactor('B', 'A')!;
    expect(g.factor).toBeCloseTo(b.provisional!.toReference, 12);
    expect(g.provisionalFrom).toBe(1);
    expect(one.ghostFactor('A', 'B')!.factor * g.factor).toBeCloseTo(1, 12);
  });

  it('trusts more with each agreeing visit, and fully once confident', () => {
    const shareAfter = (n: number) => {
      const c = calibrateExercise('lp', synth([...visits('A', 0, 120, 3), ...visits('B', 10, 10 + 14 * (n - 1), 14)], { B: 1.15 }));
      const g = c.ghostFactor('B', 'A')!;
      return { share: Math.log(g.factor) / Math.log(1.15), provisional: g.provisionalFrom };
    };
    const [a, b, c] = [1, 2, 4].map(shareAfter);
    expect(a.share).toBeCloseTo(0.8, 6);
    expect(b.share).toBeGreaterThan(a.share);
    expect(b.provisional).toBe(2);
    expect(c.share).toBeCloseTo(1, 6);
    expect(c.provisional).toBeUndefined();
  });

  it('never for a likely different machine, nor against the user’s own setting', () => {
    const diff = calibrateExercise('lp', synth([...visits('A', 0, 60, 3), { gym: 'B', day: 30 }], { B: 2.5 }));
    expect(diff.gym('B').provisional).toBeUndefined();
    expect(diff.ghostFactor('B', 'A')).toBeUndefined();
    const own = calibrateExercise('lp', synth([...visits('A', 0, 60, 3), { gym: 'B', day: 30 }], { B: 1.15 }), [makeOverride('lp', 'B', 'A', 'different', undefined, 1)]);
    expect(own.gym('B').provisional).toBeUndefined();
    expect(own.ghostFactor('B', 'A')).toBeUndefined();
  });

  it('is reachable through calibrateGyms', () => {
    const exercises = new Map([['lp', { id: 'lp', trackingType: 'weight_reps' as TrackingType, equipment: 'Machine' as Equipment }]]);
    const ws = [...visits('A', 0, 60, 3), { gym: 'B', day: 30 }].map((v) => workout(T0 + v.day * DAY, [we('lp', [set(v.gym === 'B' ? 115 : 100, 8)])], { gymId: v.gym }));
    const r = calibrateGyms({ workouts: ws, exercises, countWarmups: false });
    expect(r.factor('lp', 'B', 'A')).toBeUndefined();
    expect(r.ghostFactor('lp', 'B', 'A')!.provisionalFrom).toBe(1);
    expect(r.ghostFactor('lp', 'A', 'A')).toEqual({ factor: 1 });
  });
});
