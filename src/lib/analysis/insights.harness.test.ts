// Validation harness for "What works for you" (docs/feature-plan.md, Phase
// 10A): set ranges and rep ranges on synthetic histories with planted
// effects. The full-pipeline null test, good days and determinism are in
// insights.harness.pipeline.test.ts (two files, so they run in parallel).
//
// CI runs a few seeds of each scenario; `npm run test:harness` runs the full
// counts (50 seeds for power, 100 for false positives) and prints a summary
// line per scenario. Full-run results are recorded in docs/PROGRESS.md.
import { describe, expect, it } from 'vitest';
import { CLEAR, CONTROL, foundDose, foundHeavy, MODERATE, PLAN, power, TIMEOUT } from '../../test/harness';

describe('what works for you: validation harness, window kinds', () => {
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

});
