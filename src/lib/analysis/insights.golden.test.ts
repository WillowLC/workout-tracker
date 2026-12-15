// Golden file for "What works for you" on the demo data (docs/feature-plan.md,
// Phase 10B). The file was reviewed by hand when it was committed; any later
// change to it must be explained in docs/PROGRESS.md. Update it with
// `npx vitest run src/lib/analysis/insights.golden.test.ts -u` and review the diff.
import { describe, expect, it } from 'vitest';
import type { Exercise } from '../../domain/types';
import { generateDemoData } from '../../domain/demo';
import { SEED_BY_ID } from '../../db/seed';
import { expectSound } from '../../test/insightChecks';
import { calibrateGyms } from './calibration';
import { isoDay } from '../../domain/dayNotes';
import { whatWorksForYou } from './insights';

const NOW = new Date(2026, 11, 13, 12).getTime();
const r1 = (x: number | undefined) => (x === undefined || !Number.isFinite(x) ? String(x) : Math.round(x * 10) / 10);
const r2 = (x: number | undefined) => (x === undefined || !Number.isFinite(x) ? String(x) : Math.round(x * 100) / 100);
const r4 = (x: number | undefined) => (x === undefined || !Number.isFinite(x) ? String(x) : Math.round(x * 10_000) / 10_000);

function demoRun() {
  let n = 0;
  const demo = generateDemoData(NOW, () => `demo-${++n}`);
  const exercises = new Map<string, Exercise>();
  for (const w of demo.workouts) for (const e of w.exercises) exercises.set(e.exerciseId, SEED_BY_ID.get(e.exerciseId)!);
  const gymFactor = calibrateGyms({ workouts: demo.workouts, exercises, countWarmups: false, overrides: [] }).gymFactor;
  const result = whatWorksForYou({
    workouts: demo.workouts, exercises, countWarmups: false, dayNotes: demo.dayNotes, bodyweightEntries: demo.bodyweight, gymFactor, now: NOW,
    gymNames: new Map(demo.gyms.map((g) => [g.id, g.name])),
  });
  return { demo, exercises, result };
}

describe('what works for you on the demo data (golden file)', () => {
  it('matches the reviewed output', async () => {
    const { demo, exercises, result } = demoRun();
    for (const i of result.insights) expectSound(i, { workouts: demo.workouts, exercises });
    const summary = {
      now: isoDay(NOW),
      source: result.source,
      windows: { total: result.windows.length, usable: result.windows.filter((w) => !w.dropped).length },
      insights: result.insights.map((i) => ({
        id: i.id,
        title: i.title,
        sentence: i.sentence,
        strength: i.strength,
        n: i.evidence.n,
        dateRange: [isoDay(i.evidence.dateRange.from), isoDay(i.evidence.dateRange.to)],
        ...(i.kind === 'comeback'
          ? { breaks: i.evidence.breaks, gapDays: i.evidence.gapDays, restartMedian: r4(i.evidence.restartMedian), sessionsToReturnMedian: r1(i.evidence.sessionsToReturnMedian) }
          : {
              bins: i.evidence.bins.map((b) => `${b.label}: n ${b.n}, median ${r2(b.median)}`),
              effect: r2(i.evidence.effect),
              ci90: i.evidence.ci90.map(r2),
              q: r4(i.evidence.qFdr),
              splitHalf: [r2(i.evidence.splitHalf.first), r2(i.evidence.splitHalf.second)],
            }),
      })),
      candidates: result.candidates.map((c) =>
        `${c.id}: n ${c.n} [${c.binSizes.join(', ')}]${c.tested && c.kind !== 'comeback' ? `, effect ${r2(c.effect)}, q ${r4(c.q)}` : ''}, ${c.shown ? 'shown' : `failed ${c.failed.join(' ')}`}`,
      ),
      notEnough: result.notEnough.map((x) => x.text),
    };
    await expect(`${JSON.stringify(summary, null, 2)}\n`).toMatchFileSnapshot('./__golden__/what-works-demo.json');
  });

  it('shows a good-day insight and the comeback history, and says what the window kinds still need', () => {
    const { result } = demoRun();
    expect(result.insights.map((i) => i.id)).toEqual(['goodDay:timeOfDay:all', 'comeback:21']);
    // Since the rep cut-off went from 12 to 15 (D12) the demo has enough rep-range windows to test; that test fails its gates.
    expect(result.notEnough.map((x) => x.kind)).toEqual(['setRange']);
    expect(result.notEnough[0].text).toBe('Set ranges: needs 12 usable 4-week windows; you have 9.');
  });
});
