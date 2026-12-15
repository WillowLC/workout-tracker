// Checks every shown insight must pass, re-derived from the outside (tests only).
import { expect } from 'vitest';
import type { Exercise, Workout } from '../domain/types';
import { BOUNDS, FDR_Q, LOO_SHARE, MIN_EFFECT_DOSE, MIN_EFFECT_REPS, REPLICATION_SHARE } from '../lib/analysis/config';
import type { Insight } from '../lib/analysis/insights';
import { checkEvidence } from '../lib/analysis/invariants';
import { analysisBodyweight } from '../lib/analysis/sessions';

/** Everything the gates promise about a shown insight, re-checked from the outside. */
export function expectSound(i: Insight, ctx: { workouts: readonly Workout[]; exercises: ReadonlyMap<string, Exercise> }) {
  const e = i.evidence;
  const min = i.kind === 'setRange' ? MIN_EFFECT_DOSE : MIN_EFFECT_REPS;
  expect(e.bins.reduce((a, b) => a + b.n, 0)).toBe(e.n);
  expect(e.units).toHaveLength(e.n);
  expect(e.effect).toBeGreaterThanOrEqual(min);
  expect(e.ci90[0]).toBeGreaterThan(0);
  expect(e.ci90[0]).toBeLessThanOrEqual(e.ci90[1]);
  expect(e.qFdr).toBeLessThanOrEqual(FDR_Q);
  expect(e.pPerm).toBeGreaterThan(0);
  expect(e.splitHalf.first).toBeGreaterThanOrEqual(min * REPLICATION_SHARE);
  expect(e.splitHalf.second).toBeGreaterThanOrEqual(min * REPLICATION_SHARE);
  expect(e.looStable).toBe(true);
  expect(e.looMin).toBeGreaterThanOrEqual(min * LOO_SHARE);
  const [lo, hi] = BOUNDS.progressPctPerMonth;
  for (const m of [...e.bins.map((b) => b.median), e.restMedian]) expect(m >= lo && m <= hi).toBe(true);
  for (const b of e.bins) expect(Number.isInteger(b.n) && b.n > 0).toBe(true);
  expect(e.dateRange.from).toBeLessThanOrEqual(e.dateRange.to);
  expect(e.citations.length).toBeGreaterThan(0);
  expect(checkEvidence(e.citations, { workouts: ctx.workouts, exercises: ctx.exercises, countWarmups: false, bodyweight: analysisBodyweight([], ctx.workouts.some((w) => !w.demo) ? 'real' : 'demo') })).toEqual([]);
  // Wording: never causal, at most one decimal.
  expect(i.sentence).not.toMatch(/\b(cause|causes|caused|makes you|made you|because)\b/i);
  expect(i.sentence).not.toMatch(/\d\.\d\d/);
  expect(['strong', 'moderate']).toContain(i.strength);
}
