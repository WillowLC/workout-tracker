import { describe, expect, it } from 'vitest';
import { hasSides } from './PreviousCell';
import { formatSet } from '../lib/format';

describe('PreviousCell: left and right text', () => {
  it('recognises formatSet text with left and right reps', () => {
    expect(hasSides(formatSet({ weight: 30, reps: 12, repsLeft: 12, repsRight: 13 }, 'weight_reps', 'kg'))).toBe(true);
    expect(hasSides(formatSet({ weight: 10, reps: 8, repsLeft: 9, repsRight: 8 }, 'weighted_bodyweight', 'kg'))).toBe(true);
  });
  it('leaves every other text as before v2', () => {
    for (const t of ['80 kg × 8', '317.5 kg × 30', '+10 kg × 8', '—', '6 / 6 reps', '0:45 / 0:50', '1.2 km in 5:00']) expect(hasSides(t)).toBe(false);
  });
});
