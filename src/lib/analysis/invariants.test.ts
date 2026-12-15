import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Exercise, SetType, TrackingType, Workout, WorkoutSet } from '../../domain/types';
import { generateDemoData } from '../../domain/demo';
import { SEED_BY_ID } from '../../db/seed';
import { setInvariantReporter, type InvariantFailure } from '../invariants';
import {
  checkBestE1RMInScope,
  checkCount,
  checkE1RMAgainstLoads,
  checkE1RMCeiling,
  checkEvidence,
  checkFinite,
  checkRate,
  checkSessionPerformances,
  checkShare,
  guardItem,
  heaviestEffectiveLoadKg,
  type Citation,
} from './invariants';
import { prepareAnalysis } from './sessions';
import { mulberry32 } from './random';
import { set, we, workout } from '../../test/fixtures';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 13, 12).getTime();
const T0 = new Date(2026, 0, 5, 18).getTime();

describe('simple checks catch planted violations', () => {
  it('finite, share, count', () => {
    expect(checkFinite('x', 1.5)).toEqual([]);
    expect(checkFinite('x', NaN)[0].check).toBe('analysis.not-finite');
    expect(checkFinite('x', -Infinity)).toHaveLength(1);
    expect(checkShare('s', 0)).toEqual([]);
    expect(checkShare('s', 1)).toEqual([]);
    expect(checkShare('s', 1.2)[0].check).toBe('analysis.share-out-of-range');
    expect(checkShare('s', -0.01)).toHaveLength(1);
    expect(checkShare('s', NaN)[0].check).toBe('analysis.not-finite');
    expect(checkCount('n', 0)).toEqual([]);
    expect(checkCount('n', 12)).toEqual([]);
    expect(checkCount('n', -1)).toHaveLength(1);
    expect(checkCount('n', 2.5)).toHaveLength(1);
    expect(checkCount('n', Infinity)).toHaveLength(1);
  });

  it('plausibility bounds for rates', () => {
    expect(checkRate('progressPctPerMonth', 15)).toEqual([]);
    expect(checkRate('progressPctPerMonth', -15)).toEqual([]);
    expect(checkRate('progressPctPerMonth', 15.1)[0].check).toBe('analysis.implausible-rate');
    expect(checkRate('goodDayResidualPct', -25.5)).toHaveLength(1);
    expect(checkRate('goodDayResidualPct', 24)).toEqual([]);
    expect(checkRate('calibrationFactor', 0.49)).toHaveLength(1);
    expect(checkRate('calibrationFactor', 2.01)).toHaveLength(1);
    expect(checkRate('calibrationFactor', 1.15)).toEqual([]);
    expect(checkRate('calibrationFactor', NaN)[0].check).toBe('analysis.not-finite');
  });

  it('e1RM against the loads it came from', () => {
    expect(checkE1RMAgainstLoads(116.7, [100, 90], { exerciseId: 'a' })).toEqual([]);
    const v = checkE1RMAgainstLoads(95, [100, 90], { exerciseId: 'a' });
    expect(v).toEqual([{ check: 'analysis.e1rm-below-heaviest', detail: { exerciseId: 'a', valueKg: 95, heaviestKg: 100 } }]);
    expect(checkE1RMAgainstLoads(NaN, [100], {})[0].check).toBe('analysis.e1rm-not-finite');
    expect(checkE1RMAgainstLoads(0, [], {})[0].check).toBe('analysis.e1rm-not-positive');
  });

  it('e1RM no higher than the formula allows at the rep cut-off (the sense check from above)', () => {
    // 100 kg × 15 is the most a 100 kg set can claim: about 146.6 kg.
    expect(checkE1RMCeiling(146.5, 100, 15, { exerciseId: 'a' })).toEqual([]);
    expect(checkE1RMCeiling(150, 100, 15, { exerciseId: 'a' })[0].check).toBe('analysis.e1rm-above-ceiling');
    // A pound/kilogram mix-up (2.2 times) never passes.
    expect(checkE1RMCeiling(220, 100, 15, {})).toHaveLength(1);
    expect(checkE1RMCeiling(NaN, 100, 15, {})).toEqual([]); // finiteness is the floor check's job
  });

  it('best e1RM in a scope against the heaviest load lifted there, high reps included', () => {
    const scope = [workout(T0, [we('lat', [set(8, 12), set(12, 30), set(14, 2, 'warmup')])])];
    // 12 kg × 30 was lifted, so a "best" of 11.2 kg (8 × 12 by Epley) is the Phase 0 bug.
    expect(heaviestEffectiveLoadKg(scope, 'lat', 'weight_reps', false)).toBe(12);
    expect(checkBestE1RMInScope(11.2, scope, 'lat', 'weight_reps', false)[0].check).toBe('analysis.best-e1rm-below-heaviest');
    expect(checkBestE1RMInScope(20.6, scope, 'lat', 'weight_reps', false)).toEqual([]);
    // Counting warm-ups in stats makes the 14 kg warm-up part of the scope.
    expect(checkBestE1RMInScope(13, scope, 'lat', 'weight_reps', true)).toHaveLength(1);
  });
});

describe('evidence checks', () => {
  const w1 = workout(T0, [we('bench', [set(100, 5), set(90, 8)])]);
  const exercises = new Map([['bench', { trackingType: 'weight_reps' as TrackingType }]]);
  const ctx = { workouts: [w1], exercises, countWarmups: false };
  const sp = prepareAnalysis({ workouts: [w1], exercises: new Map([['bench', { id: 'bench', trackingType: 'weight_reps' as TrackingType, equipment: 'Barbell' as const }]]), countWarmups: false })
    .lifts.get('bench')!.sessions[0];

  it('accepts citations that match the data', () => {
    const good: Citation[] = [
      { kind: 'workout', workoutId: w1.id, at: w1.startedAt },
      { kind: 'set', workoutId: w1.id, setId: w1.exercises[0].sets[0].id, weightKg: 100, reps: 5 },
      { kind: 'session', workoutId: w1.id, exerciseId: 'bench', at: w1.startedAt, e1rmKg: sp.e1rmKg },
    ];
    expect(checkEvidence(good, ctx)).toEqual([]);
  });

  it('catches missing workouts, sets and sessions, wrong dates and wrong values', () => {
    const bad: Citation[] = [
      { kind: 'workout', workoutId: 'nope' },
      { kind: 'workout', workoutId: w1.id, at: w1.startedAt + DAY },
      { kind: 'set', workoutId: w1.id, setId: 'nope' },
      { kind: 'set', workoutId: w1.id, setId: w1.exercises[0].sets[0].id, weightKg: 102.5 },
      { kind: 'set', workoutId: w1.id, setId: w1.exercises[0].sets[0].id, reps: 6 },
      { kind: 'session', workoutId: w1.id, exerciseId: 'squat', e1rmKg: 100 },
      { kind: 'session', workoutId: w1.id, exerciseId: 'bench', e1rmKg: sp.e1rmKg + 1 },
    ];
    expect(checkEvidence(bad, ctx).map((v) => v.check)).toEqual([
      'analysis.evidence-missing-workout',
      'analysis.evidence-wrong-date',
      'analysis.evidence-missing-set',
      'analysis.evidence-wrong-set',
      'analysis.evidence-wrong-set',
      'analysis.evidence-missing-session',
      'analysis.evidence-wrong-value',
    ]);
  });
});

describe('guardItem', () => {
  afterEach(() => vi.restoreAllMocks());

  it('suppresses a failing item and reports every violation', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const seen: InvariantFailure[] = [];
    const off = setInvariantReporter((f) => seen.push(f));
    expect(guardItem('test.ok', [])).toBe(true);
    const violations = [...checkShare('guard-share', 1.7), ...checkRate('calibrationFactor', 3.1)];
    expect(guardItem('test.bad', violations)).toBe(false);
    off();
    expect(seen.map((f) => [f.check, f.where])).toEqual([
      ['analysis.share-out-of-range', 'test.bad'],
      ['analysis.implausible-rate', 'test.bad'],
    ]);
  });
});

// ---------- property: real pipeline output passes every invariant ----------

function demoInput() {
  let n = 0;
  const { workouts } = generateDemoData(NOW, () => `demo-${++n}`);
  const exercises = new Map<string, Exercise>();
  for (const w of workouts) for (const e of w.exercises) { const x = SEED_BY_ID.get(e.exerciseId); if (x) exercises.set(x.id, x); }
  return { workouts, exercises };
}

function randomInput(seed: number) {
  const r = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const exercises = new Map<string, Exercise>();
  const types: TrackingType[] = ['weight_reps', 'weight_reps', 'weighted_bodyweight', 'assisted_bodyweight', 'reps_only'];
  for (let i = 0; i < 6; i++) {
    exercises.set(`ex${i}`, { id: `ex${i}`, name: `ex${i}`, bodyPart: 'Other', equipment: pick(['Barbell', 'Machine', 'Cable', 'Dumbbell'] as const), trackingType: pick(types), isCustom: true });
  }
  const setTypes: SetType[] = ['normal', 'normal', 'normal', 'failure', 'warmup', 'drop'];
  const workouts: Workout[] = [];
  let n = 0;
  for (let d = 430; d > 0; d -= 1 + Math.floor(r() * 6)) {
    const startedAt = NOW - d * DAY;
    const exs = [...exercises.keys()].filter(() => r() < 0.5).map((exerciseId, order) => {
      const base = 1 + r() * 200;
      const sets: WorkoutSet[] = Array.from({ length: 1 + Math.floor(r() * 5) }, () => ({
        id: `s${++n}`,
        type: pick(setTypes),
        // Includes typos (×10), zero and missing weights, 0 to 50 reps.
        weight: r() < 0.05 ? undefined : r() < 0.03 ? base * 10 : Math.round(base * (0.4 + r() * 0.8) * 4) / 4,
        reps: r() < 0.05 ? undefined : r() < 0.2 ? 13 + Math.floor(r() * 38) : Math.floor(r() * 13),
        completed: r() < 0.92,
      }));
      return { id: `we${++n}`, exerciseId, order, sets };
    });
    if (exs.length) workouts.push({ id: `w${++n}`, name: 'W', startedAt, finishedAt: startedAt + 3_600_000, exercises: exs, gymId: pick([undefined, 'g1', 'g2']), demo: r() < 0.1 });
  }
  return { workouts, exercises };
}

describe('pipeline output always passes the invariants', () => {
  const datasets = [{ name: 'demo', ...demoInput() }, ...Array.from({ length: 30 }, (_, i) => ({ name: `random ${i}`, ...randomInput(i + 1) }))];

  it.each(datasets.map((d) => [d.name, d] as const))('%s', (_, d) => {
    for (const countWarmups of [false, true]) {
      const bodyweight = (at: number) => 70 + ((at / DAY) % 20);
      const out = prepareAnalysis({ workouts: d.workouts, exercises: d.exercises, countWarmups, bodyweight });
      const ctx = { workouts: out.workouts, exercises: d.exercises, countWarmups, bodyweight };
      for (const lift of out.lifts.values()) {
        expect(checkSessionPerformances(lift.sessions)).toEqual([]);
        if (!lift.sessions.length) continue;
        // The best session e1RM is at least the heaviest load of a performance set in the analysed sessions.
        const best = Math.max(...lift.sessions.map((s) => s.e1rmKg));
        expect(checkE1RMAgainstLoads(best, lift.sessions.map((s) => s.heaviestLoadKg), { exerciseId: lift.exerciseId })).toEqual([]);
        // Every session can be cited as evidence and checks out against the raw data.
        const cites: Citation[] = lift.sessions.flatMap((s) => [
          { kind: 'session', workoutId: s.workoutId, exerciseId: s.exerciseId, at: s.at, e1rmKg: s.e1rmKg },
          { kind: 'set', workoutId: s.workoutId, setId: s.setId, reps: s.reps },
        ]);
        expect(checkEvidence(cites, ctx)).toEqual([]);
        for (const s of lift.sessions) expect(checkCount('reps', s.reps)).toEqual([]);
      }
      for (const s of out.excluded.suspects) expect(['high', 'low', 'invalid']).toContain(s.direction);
    }
  });
});
