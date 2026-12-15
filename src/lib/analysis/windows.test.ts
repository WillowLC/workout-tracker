import { describe, expect, it } from 'vitest';
import type { DayNote } from '../../domain/types';
import { set, we, workout } from '../../test/fixtures';
import { localDay } from './sessions';
import { dayStartMs, monthlyPercent, progressRate, trainingWindows } from './windows';
import { DAYS_PER_MONTH } from './config';

// Wednesday 7 Jan 2026, 18:00 local; the first window starts Monday 5 Jan.
const at = (dayOffset: number) => new Date(2026, 0, 7 + dayOffset, 18).getTime();
const w = (dayOffset: number) => workout(at(dayOffset), [we('lift', [set(100, 5)])]);
const note = (from: string, to: string, category: DayNote['category']): DayNote => ({ id: from, from, to, text: '', category, createdAt: 0, updatedAt: 0 });

/** Four workouts a week from `from` to `to` (day offsets), every other day. */
function steady(from: number, to: number) {
  const out = [];
  for (let d = from; d <= to; d += 2) out.push(w(d));
  return out;
}

describe('trainingWindows', () => {
  it('starts on the Monday on or before the first workout and runs in 28-day blocks', () => {
    const workouts = steady(0, 80);
    const wins = trainingWindows({ workouts, dayNotes: [], now: at(200) });
    expect(new Date(dayStartMs(wins[0].startDay))).toEqual(new Date(2026, 0, 5));
    expect(new Date(dayStartMs(wins[0].startDay)).getDay()).toBe(1);
    expect(wins.map((x) => x.endDay - x.startDay)).toEqual([28, 28, 28]);
    expect(wins[1].startDay).toBe(wins[0].endDay);
    // Every workout lands in exactly one window.
    expect(wins.reduce((a, x) => a + x.workouts.length, 0)).toBe(workouts.length);
    for (const x of wins) for (const wo of x.workouts) expect(localDay(wo.startedAt) >= x.startDay && localDay(wo.startedAt) < x.endDay).toBe(true);
    expect(wins.every((x) => !x.dropped)).toBe(true);
  });

  it('drops the window in progress, including its last day', () => {
    const workouts = steady(0, 30);
    // Window 1 runs 2 Feb to 1 Mar; today = 1 Mar is still in it.
    const wins = trainingWindows({ workouts, dayNotes: [], now: new Date(2026, 2, 1, 23).getTime() });
    expect(wins.map((x) => x.dropped)).toEqual([undefined, 'in-progress']);
    const later = trainingWindows({ workouts, dayNotes: [], now: new Date(2026, 2, 2, 0, 5).getTime() });
    expect(later[1].dropped).toBe('few-workouts');
  });

  it('drops windows touched by a break of 10 days or more, and only those', () => {
    // Gap from day 20 to day 31: the days between run 21–30, across windows 0 and 1.
    const workouts = [...steady(0, 20), ...steady(31, 80)];
    const wins = trainingWindows({ workouts, dayNotes: [], now: at(200) });
    expect(wins.map((x) => x.dropped)).toEqual(['break', 'break', undefined]);
    // A 9-day gap (8 days between) is not a break.
    const short = trainingWindows({ workouts: [...steady(0, 20), ...steady(29, 80)], dayNotes: [], now: at(200) });
    expect(short.map((x) => x.dropped)).toEqual([undefined, undefined, undefined]);
  });

  it('drops windows with a day noted sick or injured, not other notes', () => {
    const workouts = steady(0, 80);
    const wins = trainingWindows({
      workouts,
      dayNotes: [note('2026-02-10', '2026-02-11', 'sick'), note('2026-01-10', '2026-01-12', 'travel'), note('2026-03-01', '2026-03-02', 'injured')],
      now: at(200),
    });
    expect(wins.map((x) => x.dropped)).toEqual([undefined, 'sick-or-injured', 'sick-or-injured']);
  });

  it('drops windows with fewer than 4 workouts, and returns nothing for no workouts', () => {
    // Window 1 (days 26–53) has three workouts, 9 days apart: no break.
    const workouts = [...steady(0, 24), w(33), w(42), w(51), ...steady(56, 80)];
    const wins = trainingWindows({ workouts, dayNotes: [], now: at(200) });
    expect(wins.map((x) => x.dropped)).toEqual([undefined, 'few-workouts', undefined]);
    expect(trainingWindows({ workouts: [], dayNotes: [], now: at(0) })).toEqual([]);
  });
});

describe('progressRate', () => {
  it('turns a steady exponential climb into its monthly rate', () => {
    // 2% a month exactly.
    const perDay = Math.log(1.02) / DAYS_PER_MONTH;
    const sessions = [0, 3, 7, 10, 14, 17, 21, 24].map((d) => ({ day: 1000 + d, valueKg: 100 * Math.exp(perDay * d) }));
    expect(progressRate(sessions)).toBeCloseTo(2, 9);
    expect(monthlyPercent(0)).toBe(0);
  });

  it('is robust to one outlier (Theil–Sen) and needs 3 sessions on 2 days', () => {
    const sessions = [0, 4, 8, 12, 16, 20].map((d) => ({ day: d, valueKg: 100 }));
    sessions[2].valueKg = 140;
    expect(progressRate(sessions)).toBe(0);
    expect(progressRate(sessions.slice(0, 2))).toBeUndefined();
    expect(progressRate([0, 0, 0].map((d) => ({ day: d, valueKg: 100 })))).toBeUndefined();
  });
});
