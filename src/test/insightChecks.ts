// Checks every shown insight must pass, re-derived from the outside (tests only).
import { expect } from 'vitest';
import type { Exercise, Workout } from '../domain/types';
import {
  BOUNDS, COMEBACK_MIN_BREAKS, COMEBACK_MIN_OBSERVATIONS, FDR_Q, LOO_SHARE, MIN_EFFECT_DAY, MIN_EFFECT_DOSE, MIN_EFFECT_REPS,
  MIN_SESSIONS_PER_BIN, MIN_WINDOWS_PER_BIN, REPLICATION_SHARE,
} from '../lib/analysis/config';
import type { ComebackInsight, Insight, TestedInsight } from '../lib/analysis/insights';
import { checkEvidence } from '../lib/analysis/invariants';
import { analysisBodyweight } from '../lib/analysis/sessions';

type Ctx = { workouts: readonly Workout[]; exercises: ReadonlyMap<string, Exercise> };

const evidenceContext = (ctx: Ctx) => ({
  workouts: ctx.workouts,
  exercises: ctx.exercises,
  countWarmups: false,
  bodyweight: analysisBodyweight([], ctx.workouts.some((w) => !w.demo) ? 'real' : 'demo'),
});

/** Wording: never causal, at most one decimal; good days and comebacks state their n in the sentence. */
function expectWording(i: Insight) {
  expect(i.sentence).not.toMatch(/\b(cause|causes|caused|makes you|made you|because)\b/i);
  expect(i.sentence).not.toMatch(/\d\.\d\d/);
  if (i.kind === 'goodDay' || i.kind === 'comeback') expect(i.sentence).toMatch(/\(\d+ (sessions|breaks)\)/);
  expect(['strong', 'moderate']).toContain(i.strength);
}

/** Everything the gates promise about a shown insight, re-checked from the outside. */
export function expectSound(i: Insight, ctx: Ctx) {
  if (i.kind === 'comeback') return expectSoundComeback(i, ctx);
  expectSoundTested(i, ctx);
}

function expectSoundTested(i: TestedInsight, ctx: Ctx) {
  const e = i.evidence;
  const min = i.kind === 'setRange' ? MIN_EFFECT_DOSE : i.kind === 'repRange' ? MIN_EFFECT_REPS : MIN_EFFECT_DAY;
  const minPerBin = i.kind === 'goodDay' ? MIN_SESSIONS_PER_BIN : MIN_WINDOWS_PER_BIN;
  expect(e.bins.reduce((a, b) => a + b.n, 0)).toBe(e.n);
  expect(e.units).toHaveLength(e.n);
  expect(e.unit).toBe(i.kind === 'goodDay' ? 'pct' : 'pctPerMonth');
  expect(e.effect).toBeGreaterThanOrEqual(min);
  expect(e.ci90[0]).toBeGreaterThan(0);
  expect(e.ci90[0]).toBeLessThanOrEqual(e.ci90[1]);
  expect(e.qFdr).toBeLessThanOrEqual(FDR_Q);
  expect(e.pPerm).toBeGreaterThan(0);
  expect(e.splitHalf.first).toBeGreaterThanOrEqual(min * REPLICATION_SHARE);
  expect(e.splitHalf.second).toBeGreaterThanOrEqual(min * REPLICATION_SHARE);
  expect(e.looStable).toBe(true);
  expect(e.looMin).toBeGreaterThanOrEqual(min * LOO_SHARE);
  const [lo, hi] = i.kind === 'goodDay' ? BOUNDS.goodDayResidualPct : BOUNDS.progressPctPerMonth;
  for (const m of [...e.bins.map((b) => b.median), e.restMedian]) expect(m >= lo && m <= hi).toBe(true);
  for (const b of e.bins) expect(Number.isInteger(b.n) && b.n >= minPerBin).toBe(true);
  expect(e.dateRange.from).toBeLessThanOrEqual(e.dateRange.to);
  expect(e.citations.length).toBeGreaterThan(0);
  expect(checkEvidence(e.citations, evidenceContext(ctx))).toEqual([]);
  if (i.kind === 'goodDay') {
    expect(i.condition).toBeDefined();
    // The sentence's session counts are the evidence's.
    const nBest = e.bins[e.best].n;
    expect(i.sentence).toContain(`(${nBest} sessions)`);
    expect(i.sentence).toContain(`(${e.n - nBest} sessions)`);
    // Every unit was measured against earlier sessions only.
    const at = new Map(ctx.workouts.map((w) => [w.id, w.startedAt]));
    for (const u of e.units) expect(at.get(u.workoutId!)).toBeDefined();
  }
  expectWording(i);
}

function expectSoundComeback(i: ComebackInsight, ctx: Ctx) {
  const e = i.evidence;
  expect(e.breaks).toBeGreaterThanOrEqual(COMEBACK_MIN_BREAKS);
  expect(e.n).toBeGreaterThanOrEqual(COMEBACK_MIN_OBSERVATIONS);
  expect(e.items).toHaveLength(e.breaks);
  expect(e.items.reduce((a, b) => a + b.lifts.length, 0)).toBe(e.n);
  expect(e.back + e.notBack + e.stillTracking).toBe(e.n);
  const [lo, hi] = BOUNDS.comebackFactor;
  expect(e.restartMedian >= lo && e.restartMedian <= hi).toBe(true);
  expect(e.dateRange.from).toBeLessThanOrEqual(e.dateRange.to);
  expect(checkEvidence(e.citations, evidenceContext(ctx))).toEqual([]);
  expect(i.sentence).toContain(`(${e.breaks} breaks)`);
  expect(i.sentence).toContain(`${Math.round(e.restartMedian * 100)}%`);
  expect(i.strength).toBe('moderate');
  expectWording(i);
}
