// Budget check: the whole toolkit over ~14 months of demo data, shaped like an
// insights run (Phase 10): clean-up, per-lift 28-day windows with Theil–Sen
// rates, Spearman, bootstrap intervals and best-of-bins permutation tests at
// full resample counts, then Benjamini–Hochberg. Aim: under ~300 ms in Node.
// The assertion is looser so a slow CI machine doesn't fail it; the timing is
// logged and recorded in docs/PROGRESS.md.
import { describe, expect, it } from 'vitest';
import type { Exercise } from '../../domain/types';
import { generateDemoData } from '../../domain/demo';
import { SEED_BY_ID } from '../../db/seed';
import { DAYS_PER_MONTH } from './config';
import { prepareAnalysis } from './sessions';
import { benjaminiHochberg, bestOfBinsTest, bootstrapMedianDiff, quantile, spearman, theilSen } from './stats';
import { checkRate, checkSessionPerformances } from './invariants';
import { seedFrom } from './random';

const NOW = new Date(2026, 11, 13, 12).getTime();
const WINDOW_DAYS = 28;

function analysisRun(workouts: ReturnType<typeof generateDemoData>['workouts'], exercises: Map<string, Exercise>) {
  const data = prepareAnalysis({ workouts, exercises, countWarmups: false });
  const ps: number[] = [];
  let rates = 0;
  for (const lift of data.lifts.values()) {
    if (checkSessionPerformances(lift.sessions).length) throw new Error('invariant');
    if (!lift.reliable || lift.sessions.length < 6) continue;
    // Progress rate per 28-day window.
    const first = lift.sessions[0].day;
    const byWindow = new Map<number, { x: number[]; y: number[] }>();
    for (const s of lift.sessions) {
      const k = Math.floor((s.day - first) / WINDOW_DAYS);
      const w = byWindow.get(k) ?? { x: [], y: [] };
      w.x.push(s.day);
      w.y.push(Math.log(s.valueKg));
      byWindow.set(k, w);
    }
    const windowRates: number[] = [];
    for (const w of byWindow.values()) {
      if (w.x.length < 3) continue;
      const rate = (Math.exp(theilSen(w.x, w.y).slope * DAYS_PER_MONTH) - 1) * 100;
      if (Number.isFinite(rate) && !checkRate('progressPctPerMonth', rate).length) windowRates.push(rate);
    }
    rates += windowRates.length;
    if (windowRates.length < 6) continue;
    spearman(windowRates.map((_, i) => i), windowRates);
    // Tertiles of the window index stand in for a dose variable.
    const cut1 = quantile(windowRates.map((_, i) => i), 1 / 3);
    const cut2 = quantile(windowRates.map((_, i) => i), 2 / 3);
    const bins = windowRates.map((_, i) => (i <= cut1 ? 0 : i <= cut2 ? 1 : 2));
    const best = bestOfBinsTest(windowRates, bins, 3, { seed: seedFrom(`bench:${lift.exerciseId}`) });
    ps.push(best.p);
    const half = windowRates.length >> 1;
    bootstrapMedianDiff(windowRates.slice(half), windowRates.slice(0, half), { seed: seedFrom(`ci:${lift.exerciseId}`) });
  }
  const qs = benjaminiHochberg(ps);
  return { data, tests: ps.length, rates, qs };
}

describe('analysis budget', () => {
  it('runs the toolkit over 14 months of demo data within budget', () => {
    let n = 0;
    const { workouts } = generateDemoData(NOW, () => `demo-${++n}`);
    const exercises = new Map<string, Exercise>();
    for (const w of workouts) for (const e of w.exercises) { const x = SEED_BY_ID.get(e.exerciseId); if (x) exercises.set(x.id, x); }

    analysisRun(workouts, exercises); // warm-up (JIT)
    const t0 = performance.now();
    const out = analysisRun(workouts, exercises);
    const ms = performance.now() - t0;
    const sessions = [...out.data.lifts.values()].reduce((a, l) => a + l.sessions.length, 0);
    console.log(
      `[analysis budget] ${ms.toFixed(0)} ms: ${workouts.length} workouts, ${out.data.lifts.size} lifts, ${sessions} sessions, ` +
        `${out.rates} window rates, ${out.tests} permutation tests + bootstraps (2000 each); ` +
        `left out: ${out.data.excluded.suspects.length} suspects, ${out.data.excluded.otherGymSessions.length} other-gym sessions, ` +
        `${out.data.excluded.unreliableLifts.length} unreliable lifts`,
    );
    expect(out.data.source).toBe('demo');
    expect(out.tests).toBeGreaterThan(5);
    // The demo has no typos. Its only suspects are the first sessions of lifts that start at a
    // single weight step (2.5 kg overhead press, 10 kg leg press) and double within weeks.
    for (const s of out.data.excluded.suspects) {
      const history = workouts.filter((w) => w.exercises.some((e) => e.exerciseId === s.exerciseId)).sort((a, b) => a.startedAt - b.startedAt);
      expect(history.findIndex((w) => w.id === s.workoutId)).toBeLessThan(3);
      expect(s.direction).toBe('low');
    }
    expect(ms).toBeLessThan(1500);
  });
});
