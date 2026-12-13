import { describe, expect, it } from 'vitest';
import type { BodyweightEntry } from './types';
import {
  bodyweightChange, bodyweightLookupFrom, bodyweightSeries, bodyweightToCsv, formatRelativeStrength, latestEntry, mergeBodyweight,
  monthlyBodyweight, newestFirst, relativeStrength, sanitizeBodyweight, upsertBodyweight, windowStart,
} from './bodyweight';
import { isoDay, isoToNoon } from './dayNotes';
import { generateDemoBodyweight, DEMO_BW_GAP } from './demo';
import { kgToLb } from './units';

const e = (date: string, weightKg: number, extra: Partial<BodyweightEntry> = {}): BodyweightEntry => ({ id: `bw-${date}`, date, weightKg, ...extra });
const at = (date: string, hour = 18) => isoToNoon(date) + (hour - 12) * 3_600_000;

describe('sanitizing untrusted entries (backups)', () => {
  it('keeps well-formed entries and drops the rest without throwing', () => {
    const raw = [
      e('2026-01-01', 80),
      { id: 'x', date: '2026-02-30', weightKg: 80 }, // not a real day
      { id: 'y', date: '2026-01-02', weightKg: '80' },
      { id: 'z', date: '2026-01-03', weightKg: Number.NaN },
      { id: 'w', date: '2026-01-04', weightKg: 5 }, // implausible
      { id: '', date: '2026-01-05', weightKg: 80 },
      null,
      'junk',
      { ...e('2026-01-06', 81.5), note: '  after holiday  ', demo: true, extra: 1 },
      { id: 'dup-day', date: '2026-01-01', weightKg: 79 },
      { id: 'bw-2026-01-06', date: '2026-01-07', weightKg: 79 }, // duplicate ID
    ];
    expect(sanitizeBodyweight(raw)).toEqual([e('2026-01-01', 80), { ...e('2026-01-06', 81.5), note: 'after holiday', demo: true }]);
    expect(sanitizeBodyweight('nope')).toEqual([]);
    expect(sanitizeBodyweight(undefined)).toEqual([]);
  });

  it('drops blank notes and caps long ones', () => {
    const [a, b] = sanitizeBodyweight([{ ...e('2026-01-01', 80), note: '   ' }, { ...e('2026-01-02', 80), note: 'x'.repeat(500) }]);
    expect(a.note).toBeUndefined();
    expect(b.note).toHaveLength(200);
  });
});

describe('one entry per day', () => {
  it('replaces the same ID, and any other entry on the same day', () => {
    const list = [e('2026-01-01', 80), e('2026-01-02', 81)];
    const edited = upsertBodyweight(list, { ...list[0], weightKg: 79.5 });
    expect(edited.replaced).toEqual([]);
    expect(edited.entries.find((x) => x.id === 'bw-2026-01-01')?.weightKg).toBe(79.5);
    const sameDay = upsertBodyweight(list, { id: 'new', date: '2026-01-02', weightKg: 82 });
    expect(sameDay.replaced).toEqual([list[1]]);
    expect(sameDay.entries.map((x) => x.id).sort()).toEqual(['bw-2026-01-01', 'new']);
    // Moving an entry to another day that has one replaces that one.
    const moved = upsertBodyweight(list, { ...list[0], date: '2026-01-02' });
    expect(moved.entries).toEqual([{ ...list[0], date: '2026-01-02' }]);
  });

  it('merges a backup by ID and by day, keeping yours on a clash', () => {
    const mine = [e('2026-01-01', 80), e('2026-01-02', 81)];
    const theirs = [e('2026-01-01', 99), { id: 'other', date: '2026-01-02', weightKg: 70 }, e('2026-01-03', 82)];
    const m = mergeBodyweight(mine, theirs);
    expect(m.items).toEqual([...mine, e('2026-01-03', 82)]);
    expect(m).toMatchObject({ added: 1, skipped: 2 });
    expect(mergeBodyweight(m.items, theirs).added).toBe(0);
  });

  it('sorts newest first and finds the latest', () => {
    const list = [e('2026-01-02', 81), e('2026-03-01', 79), e('2025-12-31', 82)];
    expect(newestFirst(list).map((x) => x.date)).toEqual(['2026-03-01', '2026-01-02', '2025-12-31']);
    expect(latestEntry(list)?.date).toBe('2026-03-01');
    expect(latestEntry([])).toBeUndefined();
  });
});

describe('bodyweight on a date (analysis lookup)', () => {
  const list = [e('2026-01-01', 80), e('2026-01-10', 82), e('2026-03-01', 78)];
  const bw = bodyweightLookupFrom(list);

  it('uses the nearest entry, any time of day', () => {
    expect(bw(at('2026-01-01', 23))).toBe(80);
    expect(bw(at('2026-01-04', 7))).toBe(80);
    expect(bw(at('2026-01-07', 7))).toBe(82);
    expect(bw(at('2026-01-24'))).toBe(82); // 14 days after the last one
  });

  it('is unknown more than 14 days from any entry', () => {
    expect(bw(at('2026-01-25'))).toBeUndefined();
    expect(bw(at('2025-12-18'))).toBe(80);
    expect(bw(at('2025-12-17'))).toBeUndefined();
    expect(bodyweightLookupFrom([])(at('2026-01-01'))).toBeUndefined();
  });

  it('ignores implausible entries', () => {
    expect(bodyweightLookupFrom([e('2026-01-01', 0), e('2026-01-02', Number.NaN)])(at('2026-01-01'))).toBeUndefined();
  });
});

describe('30-day change', () => {
  it('compares the latest entry with the one nearest 30 days before it', () => {
    const list = [e('2026-01-01', 83), e('2026-01-29', 82), e('2026-02-03', 81.2), e('2026-03-01', 80.4)];
    // 30 days before 1 March is 30 January: 29 January is nearest.
    expect(bodyweightChange(list)).toMatchObject({ from: { date: '2026-01-29' }, to: { date: '2026-03-01' }, days: 31 });
    expect(bodyweightChange(list)!.deltaKg).toBeCloseTo(-1.6, 10);
  });

  it('needs an entry within a week of that point', () => {
    expect(bodyweightChange([e('2026-01-01', 83), e('2026-03-01', 80)])).toBeUndefined();
    expect(bodyweightChange([e('2026-03-01', 80)])).toBeUndefined();
    expect(bodyweightChange([])).toBeUndefined();
    expect(bodyweightChange([e('2026-02-06', 81), e('2026-03-01', 80)])?.days).toBe(23);
  });
});

describe('12-month chart and its text equivalent', () => {
  const now = new Date(2026, 11, 13, 9).getTime();

  it('starts on the first of the month 11 months back', () => {
    expect(isoDay(windowStart(now))).toBe('2026-01-01');
  });

  it('splits into segments where more than 14 days pass, and leaves out older and future entries', () => {
    const list = [e('2025-12-31', 90), e('2026-01-01', 80), e('2026-01-15', 81), e('2026-01-30', 79), e('2026-02-01', 78), e('2026-12-14', 70)];
    const s = bodyweightSeries(list, now);
    expect(s.segments.map((seg) => seg.map((p) => p.date))).toEqual([['2026-01-01', '2026-01-15'], ['2026-01-30', '2026-02-01']]);
    expect({ min: s.minKg, max: s.maxKg }).toEqual({ min: 78, max: 81 });
    expect(bodyweightSeries([], now)).toMatchObject({ segments: [], points: [], minKg: undefined });
  });

  it('summarises each month with entries', () => {
    const list = [e('2026-01-01', 80), e('2026-01-15', 81), e('2026-03-10', 78)];
    const m = monthlyBodyweight(list, now);
    expect(m.map((x) => ({ month: isoDay(x.start), avg: x.avgKg, min: x.minKg, max: x.maxKg, n: x.count }))).toEqual([
      { month: '2026-01-01', avg: 80.5, min: 80, max: 81, n: 2 },
      { month: '2026-03-01', avg: 78, min: 78, max: 78, n: 1 },
    ]);
  });
});

describe('relative strength', () => {
  const bw = bodyweightLookupFrom([e('2026-01-01', 80)]);

  it('is best e1RM ÷ bodyweight at the time', () => {
    expect(relativeStrength(100, at('2026-01-05'), bw)).toEqual({ ratio: 1.25, bodyweightKg: 80 });
    expect(formatRelativeStrength(1.25)).toBe('1.25 × bodyweight');
    expect(formatRelativeStrength(2)).toBe('2.00 × bodyweight');
  });

  it('is not shown without a bodyweight within 14 days, or for a broken number', () => {
    expect(relativeStrength(100, at('2026-02-01'), bw)).toBeUndefined();
    expect(relativeStrength(undefined, at('2026-01-01'), bw)).toBeUndefined();
    expect(relativeStrength(100, undefined, bw)).toBeUndefined();
    expect(relativeStrength(Number.NaN, at('2026-01-01'), bw)).toBeUndefined();
    expect(relativeStrength(0, at('2026-01-01'), bw)).toBeUndefined();
    expect(relativeStrength(10_000, at('2026-01-01'), bw)).toBeUndefined();
  });
});

describe('CSV', () => {
  it('has one row per entry, oldest first, in the user unit, with notes escaped', () => {
    const list = [e('2026-01-02', 80.25, { note: 'after "the" holiday, tired' }), e('2026-01-01', 81)];
    expect(bodyweightToCsv(list, 'kg')).toBe('Date,Weight (kg),Note\n2026-01-01,81,\n2026-01-02,80.3,"after ""the"" holiday, tired"\n');
    expect(bodyweightToCsv([e('2026-01-01', 100)], 'lb')).toBe(`Date,Weight (lb),Note\n2026-01-01,${Math.round(kgToLb(100) * 10) / 10},\n`);
    expect(bodyweightToCsv([], 'kg')).toBe('Date,Weight (kg),Note\n');
  });
});

describe('demo bodyweight', () => {
  const now = new Date(2026, 8, 25, 20).getTime();
  let n = 0;
  const list = generateDemoBodyweight(now, () => `bw${++n}`);
  const sorted = [...list].sort((a, b) => (a.date < b.date ? -1 : 1));

  it('covers about 14 months, a few entries a week, all tagged demo and valid', () => {
    expect(sanitizeBodyweight(list)).toEqual(list); // valid, one per day, unique IDs
    expect(list.every((x) => x.demo)).toBe(true);
    const days = (isoToNoon(sorted[sorted.length - 1].date) - isoToNoon(sorted[0].date)) / 86_400_000;
    expect(days).toBeGreaterThan(400);
    const perWeek = list.length / ((days - (DEMO_BW_GAP[0] - DEMO_BW_GAP[1])) / 7);
    expect(perWeek).toBeGreaterThan(2);
    expect(perWeek).toBeLessThan(4.5);
    expect(sorted[sorted.length - 1].date <= isoDay(now)).toBe(true);
  });

  it('drifts gently and realistically, with one gap the chart shows', () => {
    const kgs = sorted.map((x) => x.weightKg);
    expect(Math.min(...kgs)).toBeGreaterThan(77);
    expect(Math.max(...kgs)).toBeLessThan(85);
    for (let i = 1; i < sorted.length; i++) {
      const gap = (isoToNoon(sorted[i].date) - isoToNoon(sorted[i - 1].date)) / 86_400_000;
      if (gap <= 7) expect(Math.abs(kgs[i] - kgs[i - 1])).toBeLessThan(1.5);
    }
    expect(bodyweightSeries(list, now).segments.length).toBe(2);
    expect(list.filter((x) => x.note).length).toBe(2);
  });

  it('is deterministic', () => {
    let m = 0;
    expect(generateDemoBodyweight(now, () => `bw${++m}`)).toEqual(list);
  });
});
