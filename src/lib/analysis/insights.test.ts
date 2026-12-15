import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Exercise } from '../../domain/types';
import { generateDemoData } from '../../domain/demo';
import { SEED_BY_ID } from '../../db/seed';
import { set, we, workout } from '../../test/fixtures';
import { syntheticHistory, type SyntheticOptions } from '../../test/syntheticHistory';
import { calibrateGyms } from './calibration';
import { expectSound } from '../../test/insightChecks';
import { dominantRepRange, formatRate, isTestedInsight, repRangeOf, setRangeLabel, tertileBins, whatWorksForYou, type WhatWorksResult } from './insights';

function runSynthetic(opts: SyntheticOptions, extra: { gym?: boolean } = {}): { result: WhatWorksResult; h: ReturnType<typeof syntheticHistory> } {
  const h = syntheticHistory(opts);
  const gymFactor = extra.gym === false ? undefined : calibrateGyms({ workouts: h.workouts, exercises: h.exercises, countWarmups: false, overrides: [] }).gymFactor;
  const result = whatWorksForYou({ workouts: h.workouts, exercises: h.exercises, countWarmups: false, dayNotes: h.dayNotes, gymFactor, now: h.now });
  return { result, h };
}

/** A clear signal (24 months, 1–1.5% noise, +6 points a month): the positive control. */
const CONTROL: SyntheticOptions = {
  seed: 1,
  months: 24,
  noise: [0.01, 0.015],
  plant: { dose: { group: 'quads', level: 2, bonus: 6 }, heavy: { exercise: 'Squat (Barbell)', bonus: 6 } },
};
let control: ReturnType<typeof runSynthetic> | undefined;
const getControl = () => (control ??= runSynthetic(CONTROL));

afterEach(() => vi.restoreAllMocks());

describe('helpers', () => {
  it('splits into tertiles, keeping equal values together and the bins as even as possible', () => {
    const xs = [7, 1, 12, 4, 10, 2, 9, 3, 11, 5, 8, 6];
    const t = tertileBins(xs);
    expect([0, 1, 2].map((b) => t.bins.filter((x) => x === b).length)).toEqual([4, 4, 4]);
    expect(t.ranges).toEqual([[1, 4], [5, 8], [9, 12]]);
    // A run of 4s at the first cut: below would leave 7/1/4, above 3/5/4.
    const tied = tertileBins([1, 2, 3, 4, 4, 4, 4, 5, 6, 7, 8, 9]);
    expect(tied.ranges).toEqual([[1, 3], [4, 5], [6, 9]]);
    // Equal values never split; on a draw the run goes below.
    const draw = tertileBins([9, 10.5, 10.5, 12, 12, 13.5, 18, 18, 26, 30, 30, 30]);
    expect([0, 1, 2].map((b) => draw.bins.filter((x) => x === b).length)).toEqual([5, 3, 4]);
    expect(tertileBins([])).toEqual({ bins: [], ranges: [] });
  });

  it('labels set ranges in whole sets', () => {
    expect(setRangeLabel([11.6, 16.2])).toBe('12–16');
    expect(setRangeLabel([11.8, 12.2])).toBe('12');
  });

  it('classifies rep ranges and finds the dominant one (60% of working sets)', () => {
    expect([1, 5, 6, 12, 13, 30].map(repRangeOf)).toEqual(['heavy', 'heavy', 'moderate', 'moderate', 'light', 'light']);
    const w = (sets: ReturnType<typeof set>[]) => [workout(0, [we('a', sets)])];
    expect(dominantRepRange(w([set(100, 5), set(100, 5), set(100, 3), set(80, 8), set(80, 8)]), 'a', false)).toBe('heavy');
    expect(dominantRepRange(w([set(100, 5), set(100, 5), set(80, 8), set(80, 8)]), 'a', false)).toBe('mixed');
    // Warm-ups only count with the setting.
    const warm = w([set(40, 10, 'warmup'), set(40, 10, 'warmup'), set(100, 5)]);
    expect(dominantRepRange(warm, 'a', false)).toBe('heavy');
    expect(dominantRepRange(warm, 'a', true)).toBe('moderate');
    expect(dominantRepRange(w([set(100, 5)]), 'b', false)).toBeUndefined();
  });

  it('formats rates with a sign and at most one decimal', () => {
    expect([2.14, -0.44, 0.04, -0.04, 10].map(formatRate)).toEqual(['+2.1%', '−0.4%', '0%', '0%', '+10.0%']);
  });
});

describe('whatWorksForYou on a clear planted signal', () => {
  it('finds the planted set range and rep-range effects, worded and with sound evidence', () => {
    const { result, h } = getControl();
    expect(result.source).toBe('real');
    const tested = result.insights.filter(isTestedInsight);
    const dose = tested.find((i) => i.kind === 'setRange' && i.muscles?.includes('quads'));
    const heavy = tested.find((i) => i.id === `repRange:${h.idOf('Squat (Barbell)')}`);
    expect(dose).toBeDefined();
    expect(heavy).toBeDefined();
    for (const i of result.insights) expectSound(i, h);

    // Set ranges: the best bin is the high-volume one, and the action adopts its range.
    const best = dose!.evidence.bins[dose!.evidence.best];
    const xs = dose!.evidence.units.filter((u) => u.bin === dose!.evidence.best).map((u) => u.x!);
    expect(dose!.evidence.best).toBe(2);
    expect(dose!.action).toEqual({ kind: 'adoptTarget', muscles: dose!.muscles, min: Math.round(Math.min(...xs)), max: Math.round(Math.max(...xs)) });
    expect(dose!.sentence).toMatch(/^Your quads( and [a-z ]+)? lifts progressed fastest at about \d+–\d+ sets a week \(\+\d+\.\d% a month\), compared with [+−]?\d+(\.\d)?% at other amounts\.$/);
    expect(dose!.sentence).toContain(best.label);
    expect(dose!.title).toMatch(/^Set ranges: quads/);

    // Rep ranges: heavy blocks of the squat.
    expect(heavy!.evidence.bins[heavy!.evidence.best].label).toBe('heavy (1–5)');
    expect(heavy!.sentence).toMatch(/^Your Squat \(Barbell\) progressed faster in blocks of mostly heavy sets \(1–5 reps\): \+\d+\.\d% a month, against [+−]?\d+(\.\d)?% in moderate blocks\.$/);
    expect(heavy!.action).toBeUndefined();
    expect(heavy!.title).toBe('Rep ranges: Squat (Barbell)');
  });

  it('reports what was left out: high-rep lifts by name, dropped windows with reasons', () => {
    const { result, h } = getControl();
    const lateral = h.idOf('Lateral Raise (Dumbbell)');
    expect(result.excluded.unreliableLifts.map((u) => u.exerciseId)).toContain(lateral);
    const dose = result.insights.find((i) => i.kind === 'setRange' && i.muscles?.includes('quads'))!;
    expect(dose.excluded.unreliableLifts).toEqual([]);
    const reasons = new Set(dose.excluded.windowsDropped.map((d) => d.reason));
    expect(reasons.has('break')).toBe(true);
    expect(reasons.has('sick-or-injured')).toBe(true);
    expect(reasons.has('in-progress')).toBe(false);
    expect(result.windows[result.windows.length - 1].dropped).toBe('in-progress');
    // Candidates that weren't shown say which gates they failed.
    for (const c of result.candidates) {
      expect(c.shown).toBe(c.failed.length === 0);
      if (!c.tested) expect(c.failed).toEqual(['G1']);
    }
    expect(result.candidates.filter((c) => c.shown)).toHaveLength(result.insights.length);
  });

  it('is deterministic: the same data gives the same output', () => {
    const again = runSynthetic(CONTROL).result;
    expect(JSON.stringify(again)).toBe(JSON.stringify(getControl().result));
  });

  it('suppresses and logs an implausible rate (G8)', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = runSynthetic({ ...CONTROL, seed: 2, plant: { dose: { group: 'quads', level: 2, bonus: 20 } } });
    const quads = result.candidates.find((c) => c.id.startsWith('setRange:') && c.id.includes('quads'))!;
    expect(quads.failed).toEqual(['G8']);
    expect(result.insights.some((i) => i.muscles?.includes('quads'))).toBe(false);
    expect(errors.mock.calls.some((args) => String(args[0]).includes('analysis.implausible-rate'))).toBe(true);
  });

  it('leaves out other-gym machine sessions without a gym factor', () => {
    const { result } = runSynthetic({ ...CONTROL, months: 14 }, { gym: false });
    expect(result.excluded.otherGymSessions.length).toBeGreaterThan(0);
  });
});

describe('not enough data', () => {
  it('says what each kind still needs on a short history', () => {
    const day = 86_400_000;
    const now = new Date(2026, 11, 13, 12).getTime();
    const workouts = Array.from({ length: 12 }, (_, i) => workout(now - (60 - i * 4) * day, [we('seed-squat-barbell', [set(100 + i, 5)])]));
    const exercises = new Map<string, Exercise>([['seed-squat-barbell', SEED_BY_ID.get('seed-squat-barbell')!]]);
    const r = whatWorksForYou({ workouts, exercises, countWarmups: false, dayNotes: [], now });
    expect(r.insights).toEqual([]);
    expect(r.notEnough.map((x) => x.text)).toEqual([
      `Set ranges: needs 12 usable 4-week windows; you have ${r.windows.filter((w) => !w.dropped).length}.`,
      'Rep ranges: needs a lift trained in 4-week blocks of different rep ranges (heavy 1–5, moderate 6–12, light 13+); so far each lift has stayed in one.',
      'Good days: needs 8 comparable sessions in each of two groups (for example, mornings and evenings); your closest has 0.',
      'Comeback history: needs 2 past breaks of 10 days or more; you have none.',
    ]);
    expect(r.notEnough.every((x) => Number.isInteger(x.have) && x.have < x.need)).toBe(true);
  });

  it('lists nothing for a kind that was tested, even when it found nothing', () => {
    const { result } = getControl();
    expect(result.notEnough.map((x) => x.kind)).not.toContain('setRange');
    expect(result.notEnough.map((x) => x.kind)).not.toContain('goodDay');
  });
});

describe('whatWorksForYou edge cases', () => {
  it('returns nothing (and does not throw) without history', () => {
    const r = whatWorksForYou({ workouts: [], exercises: new Map(), countWarmups: false, dayNotes: [], now: Date.now() });
    expect(r).toMatchObject({ source: 'none', insights: [], candidates: [], windows: [] });
  });

  it('runs over the demo data; anything it shows is sound', () => {
    const now = new Date(2026, 11, 13, 12).getTime();
    let n = 0;
    const demo = generateDemoData(now, () => `demo-${++n}`);
    const exercises = new Map<string, Exercise>();
    for (const w of demo.workouts) for (const e of w.exercises) { const x = SEED_BY_ID.get(e.exerciseId); if (x) exercises.set(x.id, x); }
    const gymFactor = calibrateGyms({ workouts: demo.workouts, exercises, countWarmups: false, overrides: [] }).gymFactor;
    const t0 = performance.now();
    const r = whatWorksForYou({ workouts: demo.workouts, exercises, countWarmups: false, dayNotes: demo.dayNotes, bodyweightEntries: demo.bodyweight, gymFactor, now });
    const ms = performance.now() - t0;
    console.log(`[what works, demo] ${ms.toFixed(0)} ms: ${r.windows.filter((w) => !w.dropped).length} usable windows of ${r.windows.length}, ` +
      `${r.candidates.filter((c) => c.tested).length} tested of ${r.candidates.length} candidates, ${r.insights.length} shown (${r.insights.map((i) => i.id).join(', ')})`);
    expect(r.source).toBe('demo');
    expect(r.candidates.length).toBeGreaterThan(0);
    for (const i of r.insights) expectSound(i, { workouts: demo.workouts, exercises });
    // Single workout: no candidates.
    const one = whatWorksForYou({ workouts: [workout(now - 86_400_000, [we('seed-squat-barbell', [set(100, 5)])])], exercises, countWarmups: false, dayNotes: [], now });
    expect(one.insights).toEqual([]);
  });
});
