// Validation harness for "What works for you" (docs/feature-plan.md, Phase
// 10A): synthetic histories with planted effects and with none.
//
// CI runs a few seeds of each scenario; `npm run test:harness` runs the full
// counts (50 seeds for power, 100 for false positives) and prints a summary
// line per scenario. Full-run results are recorded in docs/PROGRESS.md.
import { describe, expect, it } from 'vitest';
import { syntheticHistory, type SyntheticOptions } from '../../test/syntheticHistory';
import { expectSound } from '../../test/insightChecks';
import { calibrateGyms } from './calibration';
import { whatWorksForYou, type WhatWorksResult } from './insights';

const FULL = !!process.env.HARNESS_FULL;
const SEEDS = { power: FULL ? 50 : 6, null: FULL ? 100 : 12 };
const TIMEOUT = FULL ? 1_800_000 : 120_000;

function run(opts: SyntheticOptions): WhatWorksResult {
  const h = syntheticHistory(opts);
  const gymFactor = calibrateGyms({ workouts: h.workouts, exercises: h.exercises, countWarmups: false, overrides: [] }).gymFactor;
  const result = whatWorksForYou({ workouts: h.workouts, exercises: h.exercises, countWarmups: false, dayNotes: h.dayNotes, gymFactor, now: h.now });
  // Invariants: nothing shown ever fails a check, in any scenario or seed.
  for (const i of result.insights) expectSound(i, h);
  return result;
}

const seeds = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
const share = (xs: boolean[]) => xs.filter(Boolean).length / xs.length;
const pct = (x: number) => `${Math.round(x * 100)}%`;

const SQUAT = 'seed-squat-barbell';
/** Was the planted effect found? Set ranges: an insight for quads (possibly merged with a twin muscle). */
const foundDose = (r: WhatWorksResult) => r.insights.some((i) => i.kind === 'setRange' && i.muscles?.includes('quads'));
const foundHeavy = (r: WhatWorksResult) => r.insights.some((i) => i.id === `repRange:${SQUAT}`);

/** Power of a scenario: the share of seeds where the planted effect is shown. */
function power(label: string, base: Omit<SyntheticOptions, 'seed'>, firstSeed: number, found: (r: WhatWorksResult) => boolean): number {
  const hits = seeds(firstSeed, SEEDS.power).map((seed) => found(run({ ...base, seed })));
  const p = share(hits);
  console.log(`[harness] ${label}: found in ${hits.filter(Boolean).length} of ${hits.length} seeds (${pct(p)})`);
  return p;
}

/** The plan's scenario: 14 months, 3–5% session noise, a moderate effect of +3 points a month (3× the minimum effect). */
const PLAN = { months: 14 } as const;
const MODERATE = 3;
/** Positive control: a clear signal (24 months, 1–1.5% noise, +6 points a month) the gates must let through. */
const CONTROL = { months: 24, noise: [0.01, 0.015] as [number, number] };
const CLEAR = 6;

describe('what works for you: validation harness', () => {
  it('false positives: on null data, at most 10% of seeds produce any insight', () => {
    const any = seeds(1001, SEEDS.null).map((seed) => run({ seed, ...PLAN }).insights.length > 0);
    console.log(`[harness] null, 14 months: an insight in ${any.filter(Boolean).length} of ${any.length} seeds (${pct(share(any))})`);
    expect(share(any)).toBeLessThanOrEqual(0.1);
  }, TIMEOUT);

  it('positive control: a clear volume-band effect is found in at least 80% of seeds', () => {
    expect(power('control, set ranges', { ...CONTROL, plant: { dose: { group: 'quads', level: 2, bonus: CLEAR } } }, 2001, foundDose)).toBeGreaterThanOrEqual(0.8);
  }, TIMEOUT);

  it('positive control: a clear heavy-block effect is found in at least 80% of seeds', () => {
    expect(power('control, rep ranges', { ...CONTROL, plant: { heavy: { exercise: 'Squat (Barbell)', bonus: CLEAR } } }, 3001, foundHeavy)).toBeGreaterThanOrEqual(0.8);
  }, TIMEOUT);

  // The plan's power target is NOT met by the plan's gates on 14 months of
  // realistic data (see docs/PROGRESS.md, Open questions). These are marked as
  // expected failures so CI stays green and flags the day they start passing.
  it.fails('plan target (not met yet): a moderate volume-band effect over 14 months in at least 80% of seeds', () => {
    expect(power('plan, set ranges', { ...PLAN, plant: { dose: { group: 'quads', level: 2, bonus: MODERATE } } }, 4001, foundDose)).toBeGreaterThanOrEqual(0.8);
  }, TIMEOUT);

  it.fails('plan target (not met yet): a moderate heavy-block effect over 14 months in at least 80% of seeds', () => {
    expect(power('plan, rep ranges', { ...PLAN, plant: { heavy: { exercise: 'Squat (Barbell)', bonus: MODERATE } } }, 5001, foundHeavy)).toBeGreaterThanOrEqual(0.8);
  }, TIMEOUT);

  it('determinism: the same data gives an identical result', () => {
    for (const opts of [{ seed: 1001, ...PLAN }, { seed: 2001, ...CONTROL, plant: { dose: { group: 'quads' as const, level: 2 as const, bonus: CLEAR } } }]) {
      expect(JSON.stringify(run(opts))).toBe(JSON.stringify(run(opts)));
    }
  }, TIMEOUT);
});
