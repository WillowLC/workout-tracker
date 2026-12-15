import { describe, expect, it } from 'vitest';
import { endOfDay } from './useNow';

describe('endOfDay (the day clock behind useDayNow)', () => {
  it('is the last millisecond of the local day', () => {
    const t = new Date(2026, 11, 15, 9, 30).getTime();
    expect(endOfDay(t)).toBe(new Date(2026, 11, 16).getTime() - 1);
    expect(endOfDay(endOfDay(t))).toBe(endOfDay(t));
    expect(endOfDay(endOfDay(t) + 1)).toBe(new Date(2026, 11, 17).getTime() - 1);
  });

  it('includes a workout logged later the same day', () => {
    const morning = new Date(2026, 11, 15, 7).getTime();
    const evening = new Date(2026, 11, 15, 21).getTime();
    expect(evening <= endOfDay(morning)).toBe(true);
  });
});
