import { describe, expect, it } from 'vitest';
import type { RaceResult } from '../domain/race';
import { extraSetsText, raceLine, raceSummaryText, raceVisible, volumePair } from './raceDisplay';
import { fromDisplayWeight } from '../domain/units';

const result = (p: Partial<RaceResult>): RaceResult => ({
  comparedId: 'w1', comparedName: 'Push Day', matched: 17, beat: 11, extra: 0, todayKg: 8450, lastKg: 7970,
  change: 8450 / 7970 - 1, beaten: new Set(), notConverted: [], ...p,
});

describe('raceLine', () => {
  it('ahead, behind and level, always in words', () => {
    expect(raceLine(result({ change: 0.04 }))).toMatchObject({ standing: 'ahead', text: '4% ahead of last Push Day' });
    expect(raceLine(result({ change: -0.031 }))).toMatchObject({ standing: 'behind', text: '3% behind last Push Day' });
    expect(raceLine(result({ change: 0.002 }))).toMatchObject({ standing: 'level', text: 'Level with last Push Day' });
  });
  it('extra sets are shown apart from the percentage', () => {
    const l = raceLine(result({ change: 0.04, extra: 2 }));
    expect(l).toMatchObject({ text: '4% ahead of last Push Day', extra: '+2 extra sets' });
    expect(extraSetsText(1)).toBe('+1 extra set');
  });
  it('without weighted sets: the sets beaten', () => {
    expect(raceLine(result({ change: undefined, matched: 3, beat: 2 }))).toMatchObject({ standing: 'sets', text: '2 of 3 sets beat last Push Day' });
    expect(raceLine(result({ change: undefined, matched: 1, beat: 0 })).text).toBe('0 of 1 set beat last Push Day');
  });
  it('is hidden until a comparable set is done', () => {
    expect(raceVisible(undefined)).toBe(false);
    expect(raceVisible(result({ matched: 0 }))).toBe(false);
    expect(raceVisible(result({ matched: 1 }))).toBe(true);
  });
});

describe('raceSummaryText', () => {
  it('matches the plan\'s example', () => {
    expect(raceSummaryText(result({}), 'kg')).toBe('Beat last Push Day by 6% (8,450 vs 7,970 kg) · 11 of 17 sets beat last time.');
  });
  it('behind, level, extra sets', () => {
    expect(raceSummaryText(result({ todayKg: 7570, change: 7570 / 7970 - 1, beat: 3 }), 'kg')).toBe('5% behind last Push Day (7,570 vs 7,970 kg) · 3 of 17 sets beat last time.');
    expect(raceSummaryText(result({ todayKg: 7980, change: 7980 / 7970 - 1, extra: 1 }), 'kg')).toBe('Level with last Push Day (7,980 vs 7,970 kg) · 11 of 17 sets beat last time · 1 extra set.');
  });
  it('in lb, and with big numbers', () => {
    expect(volumePair(fromDisplayWeight(18630, 'lb'), fromDisplayWeight(17570, 'lb'), 'lb')).toBe('18,630 vs 17,570 lb');
    expect(volumePair(1_240_000, 1_200_000, 'kg')).toBe('1,240,000 vs 1,200,000 kg');
  });
  it('nothing comparable: no line; no weighted sets: sets only', () => {
    expect(raceSummaryText(result({ matched: 0, beat: 0 }), 'kg')).toBeUndefined();
    expect(raceSummaryText(result({ change: undefined, matched: 4, beat: 1, extra: 2 }), 'kg')).toBe('1 of 4 sets beat last Push Day · 2 extra sets.');
  });
});
