// Shared set-up of the "What works for you" validation harness (tests only):
// scenarios, seed counts and how a planted effect counts as found.
import { syntheticHistory, type SyntheticOptions } from './syntheticHistory';
import { expectSound } from './insightChecks';
import { calibrateGyms } from '../lib/analysis/calibration';
import { whatWorksForYou, type WhatWorksResult } from '../lib/analysis/insights';

/** `npm run test:harness` sets HARNESS_FULL for the full seed counts; CI runs a few. */
export const FULL = !!process.env.HARNESS_FULL;
export const SEEDS = { power: FULL ? 50 : 6, null: FULL ? 100 : 12 };
export const TIMEOUT = FULL ? 1_800_000 : 120_000;

export function run(opts: SyntheticOptions): WhatWorksResult {
  const h = syntheticHistory(opts);
  const gymFactor = calibrateGyms({ workouts: h.workouts, exercises: h.exercises, countWarmups: false, overrides: [] }).gymFactor;
  const result = whatWorksForYou({ workouts: h.workouts, exercises: h.exercises, countWarmups: false, dayNotes: h.dayNotes, gymFactor, now: h.now });
  // Invariants: nothing shown ever fails a check, in any scenario or seed.
  for (const i of result.insights) expectSound(i, h);
  return result;
}

export const seeds = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
export const share = (xs: boolean[]) => xs.filter(Boolean).length / xs.length;
export const pct = (x: number) => `${Math.round(x * 100)}%`;

const SQUAT = 'seed-squat-barbell';
/** Was the planted effect found? Set ranges: an insight for quads (possibly merged with a twin muscle). */
export const foundDose = (r: WhatWorksResult) => r.insights.some((i) => i.kind === 'setRange' && i.muscles?.includes('quads'));
export const foundHeavy = (r: WhatWorksResult) => r.insights.some((i) => i.id === `repRange:${SQUAT}`);
/** Good days: the pooled time-of-day insight, with mornings as the better bin. */
export const foundMorning = (r: WhatWorksResult) =>
  r.insights.some((i) => i.id === 'goodDay:timeOfDay:all' && i.kind === 'goodDay' && i.evidence.bins[i.evidence.best].label === 'started before 12:00');

/** Power of a scenario: the share of seeds where the planted effect is shown. */
export function power(label: string, base: Omit<SyntheticOptions, 'seed'>, firstSeed: number, found: (r: WhatWorksResult) => boolean): number {
  const hits = seeds(firstSeed, SEEDS.power).map((seed) => found(run({ ...base, seed })));
  const p = share(hits);
  console.log(`[harness] ${label}: found in ${hits.filter(Boolean).length} of ${hits.length} seeds (${pct(p)})`);
  return p;
}

/** The plan's scenario: 14 months, 3–5% session noise. */
export const PLAN = { months: 14 } as const;
/** Set and rep ranges: a moderate effect of +3 points a month (3× the minimum effect). */
export const MODERATE = 3;
/** Positive control: a clear signal (24 months, 1–1.5% noise, +6 points a month) the gates must let through. */
export const CONTROL = { months: 24, noise: [0.01, 0.015] as [number, number] };
export const CLEAR = 6;
/** Good days: a moderate planted effect, 1.5× the minimum (sessions in morning workouts 3% better). */
export const MORNING = 3;

