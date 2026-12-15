// Validation harness for "What works for you" (docs/feature-plan.md, Phase
// 10B): the full pipeline (every kind, one Benjamini–Hochberg pass) on null
// data, a planted good-day effect, and determinism. Set and rep ranges are in
// insights.harness.test.ts.
import { describe, expect, it } from 'vitest';
import { CLEAR, CONTROL, foundMorning, MORNING, pct, PLAN, power, run, seeds, SEEDS, share, TIMEOUT } from '../../test/harness';

describe('what works for you: validation harness, full pipeline', () => {
  it('false positives, full pipeline: on null data, at most 10% of seeds produce any insight of any kind', () => {
    const results = seeds(1001, SEEDS.null).map((seed) => run({ seed, ...PLAN }));
    const any = results.map((r) => r.insights.length > 0);
    const byKind = (['setRange', 'repRange', 'goodDay', 'comeback'] as const).map((k) => `${k} ${results.filter((r) => r.insights.some((i) => i.kind === k)).length}`);
    console.log(`[harness] null, 14 months, all kinds: an insight in ${any.filter(Boolean).length} of ${any.length} seeds (${pct(share(any))}; ${byKind.join(', ')})`);
    // Every kind was actually tested on this data (otherwise the null test would prove nothing).
    for (const k of ['setRange', 'repRange', 'goodDay'] as const) expect(results.some((r) => r.candidates.some((c) => c.kind === k && c.tested))).toBe(true);
    expect(share(any)).toBeLessThanOrEqual(0.1);
  }, TIMEOUT);

  it('power, good days: a moderate morning effect over 14 months is found in at least 80% of seeds', () => {
    expect(power('plan, good days', { ...PLAN, plant: { morning: MORNING } }, 6001, foundMorning)).toBeGreaterThanOrEqual(0.8);
  }, TIMEOUT);

  it('determinism: the same data gives an identical result', () => {
    for (const opts of [
      { seed: 1001, ...PLAN },
      { seed: 2001, ...CONTROL, plant: { dose: { group: 'quads' as const, level: 2 as const, bonus: CLEAR } } },
      { seed: 6001, ...PLAN, plant: { morning: MORNING } },
    ]) {
      expect(JSON.stringify(run(opts))).toBe(JSON.stringify(run(opts)));
    }
  }, TIMEOUT);
});
