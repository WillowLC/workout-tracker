import { describe, expect, it } from 'vitest';
import type { Insight } from './analysis/insights';
import { isTestedInsight } from './analysis/insights';
import {
  adoptLabel, adoptSummary, adoptedTargets, basedOnText, tileBasedOnText, highRepMismatchText, binLabel, chancePct, chartBins, chartText, comebackLines, droppedWindowsText, emptyText,
  evidenceLines, groupInsights, isAdopted, learningItems, monthRange, skippedSessionsText, strengthLabel, suspectLine, topInsight, unreliableLiftText,
} from './insightsDisplay';
import {
  FIX_COMEBACK, FIX_GOOD_DAY, FIX_GOOD_DAY_LIFT, FIX_INSIGHTS, FIX_REP_RANGE, FIX_SET_RANGE, FIX_SET_RANGE_MERGED, FIX_VIEW_EMPTY, FIX_VIEW_NEW,
  FIX_VIEW_NOTHING, FIX_VIEW_SOME, fixName,
} from '../screens/dev/insightFixtures';
import { computeInsights } from './insightsCompute';
import { generateDemoData } from '../domain/demo';
import { SEED_EXERCISES } from '../db/seed';

const ids = (xs: Insight[]) => xs.map((i) => i.id);

/** Every line a card can show, for the wording rules. */
function allText(i: Insight): string[] {
  const out = [i.title, i.sentence, basedOnText(i), strengthLabel(i)];
  if (isTestedInsight(i)) {
    out.push(...evidenceLines(i), chartText(i), ...chartBins(i).map((b) => b.value));
    if (i.action) out.push(adoptLabel(i.action), ...adoptSummary(i.action, { weeklySetTarget: { min: 10, max: 20 } }));
  } else {
    const c = comebackLines(i);
    out.push(...c.summary, ...c.breaks);
  }
  const d = droppedWindowsText(i.excluded.windowsDropped);
  if (d) out.push(d);
  const s = skippedSessionsText(i.excluded.sessionsSkipped);
  if (s) out.push(s);
  out.push(...i.excluded.suspects.map((x) => suspectLine(x, fixName(x.exerciseId), 'kg').text));
  return out;
}

function expectWording(lines: string[]) {
  for (const l of lines) {
    expect(l, l).not.toMatch(/\b(causes?|caused|makes you|made you|because of|due to)\b/i);
    // At most one decimal anywhere (times like 17:00 aren't decimals).
    expect(l, l).not.toMatch(/\d\.\d{2,}/);
    expect(l, l).not.toMatch(/NaN|Infinity|undefined/);
  }
}

describe('grouping', () => {
  it('groups by kind with strong groups first, comeback history last, pooled good days before per-lift ones', () => {
    const groups = groupInsights(FIX_INSIGHTS);
    expect(groups.map((g) => g.kind)).toEqual(['setRange', 'goodDay', 'repRange', 'comeback']);
    expect(ids(groups[0].insights)).toEqual([FIX_SET_RANGE.id, FIX_SET_RANGE_MERGED.id]);
    expect(ids(groups[1].insights)).toEqual([FIX_GOOD_DAY.id, FIX_GOOD_DAY_LIFT.id]);
    // A per-lift good day listed before its pooled one still ends up under it.
    expect(ids(groupInsights([FIX_GOOD_DAY_LIFT, FIX_GOOD_DAY])[0].insights)).toEqual([FIX_GOOD_DAY.id, FIX_GOOD_DAY_LIFT.id]);
    expect(groupInsights([])).toEqual([]);
  });

  it('the home tile shows the first insight not hidden', () => {
    expect(topInsight(FIX_INSIGHTS, () => false)?.id).toBe(FIX_SET_RANGE.id);
    expect(topInsight(FIX_INSIGHTS, (i) => i.kind === 'setRange')?.id).toBe(FIX_GOOD_DAY.id);
    expect(topInsight(FIX_INSIGHTS, () => true)).toBeUndefined();
  });
});

describe('card text', () => {
  it('labels strength in words', () => {
    expect([FIX_SET_RANGE, FIX_REP_RANGE, FIX_COMEBACK].map(strengthLabel)).toEqual(['Strong', 'Moderate', 'Summary']);
  });

  it('formats month ranges', () => {
    expect(monthRange(new Date(2026, 2, 3).getTime(), new Date(2026, 11, 1).getTime())).toBe('Mar–Dec 2026');
    expect(monthRange(new Date(2025, 10, 3).getTime(), new Date(2026, 1, 1).getTime())).toBe('Nov 2025–Feb 2026');
    expect(monthRange(new Date(2026, 11, 3).getTime(), new Date(2026, 11, 9).getTime())).toBe('Dec 2026');
  });

  it('states n and the date range for every kind', () => {
    expect(basedOnText(FIX_SET_RANGE)).toMatch(/^Based on 19 4-week blocks · \w{3} 2025–\w{3} 2026$/);
    expect(basedOnText(FIX_GOOD_DAY)).toMatch(/^Based on 634 sessions · /);
    expect(basedOnText(FIX_COMEBACK)).toMatch(/^Based on 2 breaks and 32 lift restarts · /);
    // The home tile's one line (D11): no "Based on", so the period fits at 360 px.
    expect(tileBasedOnText(FIX_SET_RANGE)).toMatch(/^19 4-week blocks · \w{3} 2025–\w{3} 2026$/);
    expect(tileBasedOnText(FIX_GOOD_DAY)).toMatch(/^634 sessions · /);
    expect(tileBasedOnText(FIX_COMEBACK)).toMatch(/^2 breaks, 32 restarts · /);
  });

  it('words the high-rep sense check (D12)', () => {
    expect(highRepMismatchText('Lat Pulldown', { ratio: 1.14, sessions: 3 })).toBe('Lat Pulldown: 3 sessions with more than 12 reps, whose estimates came out 14% above your heavier sets');
    expect(highRepMismatchText('Leg Curl', { ratio: 0.87, sessions: 1 })).toBe('Leg Curl: 1 session with more than 12 reps, whose estimates came out 13% below your heavier sets');
    expect(basedOnText({ ...FIX_REP_RANGE, id: 'repRange:all', exerciseId: undefined })).toMatch(/^Based on 13 4-week blocks across 1 lift · /);
  });

  it('labels bins for people and marks the best one', () => {
    expect(binLabel(FIX_SET_RANGE, '12–16')).toBe('12–16 sets');
    expect(binLabel(FIX_REP_RANGE, 'heavy (1–5)')).toBe('Heavy (1–5 reps)');
    expect(binLabel(FIX_GOOD_DAY, 'started after 17:00')).toBe('Started after 17:00');
    expect(chartBins(FIX_SET_RANGE).map((b) => [b.value, b.best])).toEqual([['+0.4%', false], ['+0.8%', false], ['+2.1%', true]]);
    expect(chartText(FIX_GOOD_DAY)).toBe('Median session against expected. Started before 12:00: −5.4%, 52 sessions; Started after 17:00: 0%, 582 sessions (best).');
  });

  it('explains the checks in plain words', () => {
    const lines = evidenceLines(FIX_SET_RANGE);
    expect(lines[0]).toBe('12–16 sets: +2.1% a month (median of 7 blocks), against +0.6% a month for the rest (12 blocks).');
    expect(lines[1]).toBe('Difference: 1.5 points a month. Resampling your data, it stayed between 0.7 points a month and 2.4 points a month nine times out of ten.');
    expect(lines[2]).toBe('It held in both halves of your history: 1.8 points a month in the older half, 1.2 points a month in the newer.');
    expect(lines.some((l) => l.includes('Leaving out any single 4-week block'))).toBe(true);
    expect(lines.some((l) => l.includes('false find is 2%'))).toBe(true);
    expect(lines[lines.length - 1]).toMatch(/^Strong:/);
    // Good days: no leave-one-out line when it wasn't computed.
    expect(evidenceLines(FIX_GOOD_DAY_LIFT).some((l) => l.startsWith('Leaving out'))).toBe(false);
    expect(chancePct(0.0004)).toBe('below 0.1%');
    expect(chancePct(0.0065)).toBe('0.7%');
    expect(chancePct(0.083)).toBe('8%');
  });

  it('describes comeback history break by break', () => {
    const c = comebackLines(FIX_COMEBACK);
    expect(c.summary[0]).toBe('2 breaks of 21 to 24 days, with 32 lifts restarted after them.');
    expect(c.summary[1]).toBe('First session back: a median of 94% of where you were before.');
    expect(c.summary[2]).toBe('Back to where you were (97% or more): 27 of 32; 3 not within 8 weeks; 2 still on the way back.');
    expect(c.breaks[0]).toMatch(/^24 days off, back on .+: restarted around 92% \(3 lifts\), back in 2 sessions\.$/);
    expect(c.breaks[1]).toMatch(/restarted around 93% \(2 lifts\), back in 3 sessions\.$/);
    expect(comebackLines(FIX_SET_RANGE)).toEqual({ summary: [], breaks: [] });
  });

  it('says what was left out and why', () => {
    expect(droppedWindowsText(FIX_REP_RANGE.excluded.windowsDropped)).toBe(
      '5 4-week blocks left out: 1 with a break of 10 days or more, 2 with fewer than 4 workouts, 1 with days noted sick or injured and 1 with no main rep range.');
    expect(droppedWindowsText([])).toBeUndefined();
    expect(skippedSessionsText(0)).toBeUndefined();
    expect(unreliableLiftText('Lateral Raise', 20)).toBe('Lateral Raise (median 20 reps)');
    expect(unreliableLiftText('Lateral Raise', NaN)).toBe('Lateral Raise');
    const [hi, lo] = FIX_SET_RANGE.excluded.suspects;
    expect(suspectLine(hi, 'Bench', 'kg').text).toMatch(/^Bench, .+: 152\.5 kg estimated, about 1\.5 times the sessions around it\.$/);
    expect(suspectLine(hi, 'Bench', 'lb').text).toMatch(/336\.2 lb estimated/);
    expect(suspectLine(lo, 'Fly', 'kg').text).toMatch(/only 0\.4 times/);
    expect(suspectLine({ ...hi, direction: 'invalid' }, 'Bench', 'kg').text).toMatch(/a value that can’t be right\.$/);
  });

  it('follows the wording rules on every fixture and on the real demo output', () => {
    for (const i of FIX_INSIGHTS) expectWording(allText(i));
    let n = 0;
    const now = new Date(2026, 11, 13, 12).getTime();
    const demo = generateDemoData(now, () => `demo-${++n}`);
    const view = computeInsights({ workouts: demo.workouts, exercises: SEED_EXERCISES, overrides: [], bodyweight: demo.bodyweight, dayNotes: demo.dayNotes, gyms: demo.gyms, countWarmups: false, now });
    expect(view.insights.length).toBeGreaterThan(0);
    for (const i of view.insights) expectWording(allText(i));
  });
});

describe('adopting a weekly set target', () => {
  const settings = { weeklySetTarget: { min: 10, max: 20 }, muscleTargets: { calves: { min: 6, max: 10 } } };

  it('labels, summarises and applies it to each muscle, leaving others alone', () => {
    const a = FIX_SET_RANGE_MERGED.action!;
    expect(adoptLabel(a)).toBe('Use 9–11 as my quads and glutes target');
    expect(adoptSummary(a, { ...settings, muscleTargets: { ...settings.muscleTargets, glutes: { min: 8, max: 12 } } })).toEqual([
      'Quads: 10–20 sets a week (your general target) becomes 9–11.',
      'Glutes: 8–12 sets a week becomes 9–11.',
    ]);
    const next = adoptedTargets(a, settings.muscleTargets);
    expect(next).toEqual({ calves: { min: 6, max: 10 }, quads: { min: 9, max: 11 }, glutes: { min: 9, max: 11 } });
    expect(settings.muscleTargets).toEqual({ calves: { min: 6, max: 10 } });
    expect(isAdopted(a, settings)).toBe(false);
    expect(isAdopted(a, { ...settings, muscleTargets: next })).toBe(true);
    expect(isAdopted(a, { ...settings, muscleTargets: { quads: { min: 9, max: 11 } } })).toBe(false);
    expect(adoptedTargets(a, undefined)).toEqual({ quads: { min: 9, max: 11 }, glutes: { min: 9, max: 11 } });
  });
});

describe('still learning and the empty state', () => {
  it('lists what each kind needs, in kind order, with a rough date for window-based kinds', () => {
    const items = learningItems(FIX_VIEW_SOME);
    expect(items.map((x) => x.kind)).toEqual(['setRange', 'repRange', 'comeback']);
    expect(items[0]).toMatchObject({ heading: 'Set ranges', text: 'Needs 12 usable 4-week windows; you have 3.', have: 3, need: 12, progress: 0.25 });
    // 9 more windows, 3 of every 4 usable so far: 12 windows of 28 days from now.
    const eta = new Date(FIX_VIEW_SOME.computedAt + 12 * 28 * 86_400_000).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    expect(items[0].eta).toBe(`At your current pace, around ${eta}.`);
    expect(items[1].eta).toBeUndefined();
    expect(items[2]).toMatchObject({ heading: 'Comebacks', progress: 0 });
    // With no closed window yet, every future one is assumed usable.
    expect(learningItems(FIX_VIEW_NEW)[0].eta).toBeDefined();
    expect(learningItems(FIX_VIEW_NOTHING)).toEqual([]);
  });

  it('tells new users what to do, and says when everything was checked', () => {
    expect(emptyText(FIX_VIEW_EMPTY).title).toBe('Nothing to learn from yet');
    expect(emptyText(FIX_VIEW_NEW).title).toBe('Still learning your patterns');
    expect(emptyText(FIX_VIEW_NOTHING).title).toBe('Nothing clear yet');
  });
});
