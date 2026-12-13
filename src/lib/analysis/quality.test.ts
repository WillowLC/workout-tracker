import { describe, expect, it } from 'vitest';
import { findSuspects, splitSuspects } from './quality';
import { mulberry32 } from './random';

describe('suspect filter', () => {
  it('flags a planted 1000 kg among 100 kg sessions, and only it', () => {
    const values = [100, 101, 102, 100, 103, 1000, 104, 102, 105, 106, 104];
    const s = findSuspects(values);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ index: 5, direction: 'high' });
    expect(s[0].neighbourMedian).toBeCloseTo(102.5, 10);
    expect(s[0].ratio).toBeCloseTo(1000 / 102.5, 10);
  });

  it('flags a typo that is too low (10 kg for 100 kg)', () => {
    const s = findSuspects([100, 100, 100, 10, 100, 100, 100]);
    expect(s).toEqual([expect.objectContaining({ index: 3, direction: 'low' })]);
  });

  it('flags several typos without hiding each other', () => {
    const s = findSuspects([100, 100, 1000, 100, 100, 100, 100, 5, 100, 100, 100]);
    expect(s.map((x) => [x.index, x.direction])).toEqual([[2, 'high'], [7, 'low']]);
  });

  it('uses the thresholds exactly: 1.4× and 0.6× are kept, beyond is flagged', () => {
    expect(findSuspects([100, 100, 140, 100, 100])).toEqual([]);
    expect(findSuspects([100, 100, 60, 100, 100])).toEqual([]);
    expect(findSuspects([100, 100, 140.1, 100, 100])).toHaveLength(1);
    expect(findSuspects([100, 100, 59.9, 100, 100])).toHaveLength(1);
  });

  it('needs at least 4 neighbours and uses at most 5 on each side', () => {
    // 4 values: each has only 3 neighbours, so nothing is judged.
    expect(findSuspects([100, 100, 100, 1000])).toEqual([]);
    // At the end of a series the 5 before are enough.
    expect(findSuspects([100, 100, 100, 100, 100, 1000])).toHaveLength(1);
    // A run of three typos is still found, and the clean sessions next to them are not flagged.
    expect(findSuspects([1000, 1000, 1000, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100]).map((x) => x.index)).toEqual([0, 1, 2]);
    // A real step change (a new, heavier block) is not a typo.
    expect(findSuspects([50, 50, 50, 50, 50, 50, 65, 65, 65, 65, 65, 65])).toEqual([]);
  });

  it('does not flag a steady trend or ordinary noise', () => {
    const trend = Array.from({ length: 60 }, (_, i) => 60 * 1.01 ** i);
    expect(findSuspects(trend)).toEqual([]);
    const r = mulberry32(5);
    const noisy = Array.from({ length: 200 }, () => 100 * (1 + (r() - 0.5) * 0.12));
    expect(findSuspects(noisy)).toEqual([]);
  });

  it('marks non-finite and non-positive values as invalid and skips them as neighbours', () => {
    const s = findSuspects([100, NaN, 100, 0, 100, -1, 100, Infinity, 100]);
    expect(s.map((x) => [x.index, x.direction])).toEqual([[1, 'invalid'], [3, 'invalid'], [5, 'invalid'], [7, 'invalid']]);
  });

  it('splits items into kept and suspect, keeping order', () => {
    const items = [100, 100, 100, 1000, 100, 100].map((v, i) => ({ id: i, v }));
    const { kept, suspects } = splitSuspects(items, (x) => x.v);
    expect(kept.map((x) => x.id)).toEqual([0, 1, 2, 4, 5]);
    expect(suspects.map((x) => x.item.id)).toEqual([3]);
  });
});
