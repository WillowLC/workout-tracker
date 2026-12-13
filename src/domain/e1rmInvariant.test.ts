// e1RM invariants as a property test: every function that produces an e1RM
// someone sees is run over the demo history and over seeded random histories,
// and every value must be finite, positive and at least the heaviest weight
// lifted for one rep or more in the same scope.
import { describe, expect, it, vi } from 'vitest';
import type { Exercise, SetType, TrackingType, Workout, WorkoutSet } from './types';
import { computeRecords, hasLoadVolume, setE1RM, statSets } from './records';
import { buildPRHistory } from './prs';
import { monthlyLiftTrend, trendMonths } from './trends';
import { availableRecaps, computeRecap } from './recap';
import { generateDemoData } from './demo';
import { checkE1RM, checkE1RMOverSets, heaviestLoadKg } from './e1rmCheck';
import { SEED_BY_ID } from '../db/seed';
import { e1rmForDisplay } from '../lib/e1rmDisplay';
import { reportInvariant, setInvariantReporter, type InvariantFailure } from '../lib/invariants';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 13, 12).getTime();

/** Small seeded PRNG so random datasets are the same on every run. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

interface Dataset { name: string; workouts: Workout[]; exMap: Map<string, Exercise> }

function demoDataset(): Dataset {
  let n = 0;
  const { workouts } = generateDemoData(NOW, () => `demo-${++n}`);
  const exMap = new Map<string, Exercise>();
  for (const w of workouts) for (const e of w.exercises) { const ex = SEED_BY_ID.get(e.exerciseId); if (ex) exMap.set(ex.id, ex); }
  return { name: 'demo', workouts, exMap };
}

/** Random history: light and heavy lifts, 1–50 reps, every set type, gaps, gyms, missing values. */
function randomDataset(seed: number): Dataset {
  const r = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const types: TrackingType[] = ['weight_reps', 'weight_reps', 'weighted_bodyweight', 'assisted_bodyweight', 'reps_only'];
  const exMap = new Map<string, Exercise>();
  for (let i = 0; i < 6; i++) {
    const id = `ex${i}`;
    exMap.set(id, { id, name: id, bodyPart: 'Other', equipment: 'Other', trackingType: pick(types), isCustom: true, primaryMuscles: ['chest_mid'], secondaryMuscles: [] } as Exercise);
  }
  const workouts: Workout[] = [];
  let n = 0;
  const setTypes: SetType[] = ['normal', 'normal', 'normal', 'failure', 'warmup', 'drop'];
  for (let d = 430; d > 0; d -= 1 + Math.floor(r() * 6)) {
    const startedAt = NOW - d * DAY + Math.floor(r() * 12) * 3_600_000;
    const exercises = [...exMap.keys()].filter(() => r() < 0.5).map((exerciseId, order) => {
      const base = 1 + r() * 200;
      const sets: WorkoutSet[] = Array.from({ length: 1 + Math.floor(r() * 5) }, () => ({
        id: `s${++n}`,
        type: pick(setTypes),
        weight: r() < 0.05 ? undefined : Math.round(base * (0.4 + r() * 0.8) * 4) / 4,
        reps: r() < 0.05 ? undefined : r() < 0.2 ? 13 + Math.floor(r() * 38) : Math.floor(r() * 13),
        completed: r() < 0.92,
        completedAt: startedAt + n * 1000,
      }));
      return { id: `we${++n}`, exerciseId, order, sets };
    });
    if (!exercises.length) continue;
    workouts.push({ id: `w${++n}`, name: 'W', startedAt, finishedAt: startedAt + 3_600_000, exercises, gymId: pick([undefined, 'g1', 'g2']) });
  }
  return { name: `random seed ${seed}`, workouts, exMap };
}

const scopeSets = (ws: Workout[], exId: string, cw: boolean) => ws.flatMap((w) => w.exercises.filter((e) => e.exerciseId === exId).flatMap((e) => statSets(e, cw)));

/** Runs every e1RM-producing function over a dataset and returns each violation found. */
function e1rmViolations({ workouts, exMap }: Dataset, cw: boolean, withRecaps: boolean): string[] {
  const out: string[] = [];
  const fail = (where: string, v: ReturnType<typeof checkE1RM>) => { if (v) out.push(`${where}: ${v.rule} ${v.valueKg} < ${v.heaviestKg}`); };
  const trackingOf = (id: string) => exMap.get(id)?.trackingType;
  const finished = workouts.filter((w) => w.finishedAt !== undefined);
  const gyms = [undefined, ...new Set(finished.map((w) => w.gymId).filter(Boolean))];

  for (const ex of exMap.values()) {
    const t = ex.trackingType;
    // Per set.
    for (const s of scopeSets(finished, ex.id, true)) {
      const e = setE1RM(s, t);
      if (e !== undefined) fail(`set ${s.id}`, checkE1RMOverSets(e, [s], t));
    }
    // Records, all gyms and each gym (BestLine, Records tab, gym filter), and the display guard.
    for (const g of gyms) {
      const scope = g ? finished.filter((w) => w.gymId === g) : finished;
      const rec = computeRecords(ex.id, t, scope, cw);
      if (rec.bestE1RM !== undefined) {
        fail(`records ${ex.id} gym=${g}`, checkE1RMOverSets(rec.bestE1RM, scopeSets(scope, ex.id, cw), t));
        if (!e1rmForDisplay(rec, t, 'property-test', ex.id)) out.push(`display guard hid ${ex.id} gym=${g}`);
      } else if (hasLoadVolume(t) && heaviestLoadKg(scopeSets(scope, ex.id, cw), t) !== undefined) {
        out.push(`records ${ex.id} gym=${g}: no e1RM although weight was lifted`);
      }
    }
    // 12-month trend (exercise card, Today's main lift tile, recap Trends).
    const months = trendMonths(NOW);
    monthlyLiftTrend(finished, ex.id, t, cw, NOW).forEach((p, i) => {
      if (p.value === undefined || !hasLoadVolume(t)) return;
      const inMonth = finished.filter((w) => w.startedAt >= months[i].start && w.startedAt < months[i].end);
      fail(`trend ${ex.id} ${new Date(p.start).toISOString().slice(0, 7)}`, checkE1RMOverSets(p.value, scopeSets(inMonth, ex.id, cw), t));
    });
  }

  // PR history (Trophies, summary): each e1RM record vs everything lifted up to and including that workout.
  const sorted = [...finished].sort((a, b) => a.startedAt - b.startedAt);
  for (const p of buildPRHistory(finished, trackingOf, cw)) {
    if (p.kind !== 'e1rm') continue;
    const upTo = sorted.filter((w) => w.startedAt <= p.date);
    fail(`PR ${p.id}`, checkE1RMOverSets(p.value, scopeSets(upTo, p.exerciseId, cw), trackingOf(p.exerciseId)!));
  }

  // Recaps (Strength card), every month and year with data.
  if (withRecaps) {
    const { months, years } = availableRecaps(finished);
    for (const ref of [...months, ...years]) {
      const r = computeRecap(ref, { workouts: finished, exMap, prs: [], gyms: [], settings: { countWarmupsInStats: cw } }, NOW);
      for (const l of r.lifts) {
        if (l.e1rm === undefined) continue;
        fail(`recap ${ref.year}-${ref.month ?? 'y'} ${l.exerciseId}`, checkE1RM(l.e1rm, l.bestSet.weight));
      }
    }
  }
  return out;
}

describe('e1RM invariants hold for every e1RM-producing function', () => {
  it('on the demo history, with and without warm-ups counted', () => {
    const d = demoDataset();
    expect(d.workouts.length).toBeGreaterThan(100);
    for (const cw of [false, true]) expect(e1rmViolations(d, cw, true)).toEqual([]);
  });

  it('on 40 seeded random histories', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const d = randomDataset(seed);
      const cw = seed % 2 === 0;
      expect(e1rmViolations(d, cw, seed <= 8), d.name).toEqual([]);
    }
  });
});

describe('the invariant checker catches planted violations', () => {
  it('flags an e1RM below a lifted weight, NaN, Infinity and non-positive values', () => {
    expect(checkE1RM(11.2, 12)?.rule).toBe('below-heaviest');
    expect(checkE1RMOverSets(11.2, [{ weight: 12, reps: 30 }], 'weight_reps')?.rule).toBe('below-heaviest');
    expect(checkE1RM(NaN, 10)?.rule).toBe('not-finite');
    expect(checkE1RM(Infinity, undefined)?.rule).toBe('not-finite');
    expect(checkE1RM(0, undefined)?.rule).toBe('not-positive');
    expect(checkE1RM(-5, undefined)?.rule).toBe('not-positive');
    expect(checkE1RM(12, 12)).toBeNull();
    expect(checkE1RM(20.6, 12)).toBeNull();
  });

  it('only counts sets with a positive weight and at least one rep', () => {
    expect(heaviestLoadKg([{ weight: 50, reps: 0 }, { weight: 40, reps: undefined }, { weight: 30, reps: 5 }], 'weight_reps')).toBe(30);
    expect(heaviestLoadKg([{ weight: 30, reps: 5 }], 'reps_only')).toBeUndefined();
  });

  it('the display guard hides a bad e1RM, falls back and reports it once', () => {
    const seen: InvariantFailure[] = [];
    const off = setInvariantReporter((f) => seen.push(f));
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = { bestE1RM: 11.2, bestE1RMSet: { id: 's', type: 'normal' as const, weight: 8, reps: 12, completed: true }, repMaxes: [{ reps: 1, weight: 12 }], sessionCount: 3 };
    expect(e1rmForDisplay(bad, 'weight_reps', 'test.where', 'ex-1')).toBeUndefined();
    expect(e1rmForDisplay(bad, 'weight_reps', 'test.where', 'ex-1')).toBeUndefined();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ check: 'e1rm.below-heaviest', where: 'test.where', detail: { exerciseId: 'ex-1', valueKg: 11.2, heaviestKg: 12 } });
    expect(err).toHaveBeenCalledTimes(1);
    err.mockRestore();
    off();
    // A reporter that throws never breaks the caller.
    setInvariantReporter(() => { throw new Error('boom'); });
    expect(() => reportInvariant({ check: 'x', where: 'y', detail: {} })).not.toThrow();
    setInvariantReporter(undefined);
  });

  it('a good e1RM passes, with the high-rep marker only above 12 reps', () => {
    const rec = (weight: number, reps: number, e: number) => ({ bestE1RM: e, bestE1RMSet: { id: 's', type: 'normal' as const, weight, reps, completed: true }, repMaxes: [{ reps: 1, weight }], sessionCount: 1 });
    expect(e1rmForDisplay(rec(100, 5, 116.7), 'weight_reps', 't')).toEqual({ kg: 116.7, highRep: false });
    expect(e1rmForDisplay(rec(100, 12, 140), 'weight_reps', 't')?.highRep).toBe(false);
    expect(e1rmForDisplay(rec(12, 30, 20.6), 'weight_reps', 't')?.highRep).toBe(true);
    expect(e1rmForDisplay(rec(12, 30, 20.6), 'reps_only', 't')).toBeUndefined();
  });
});
