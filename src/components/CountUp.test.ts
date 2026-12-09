import { describe, expect, it } from 'vitest';
import { canCountUp, countUpFrame } from './CountUp';

describe('count-up', () => {
  it('counts the number and keeps its format', () => {
    expect(countUpFrame('1,128', 0.5)).toBe('564');
    expect(countUpFrame('12,128', 0.5)).toBe('6,064');
    expect(countUpFrame('110.9k kg', 0)).toBe('0.0k kg');
    expect(countUpFrame('+22.4%', 1)).toBe('+22.4%');
    expect(countUpFrame('13', 0.5)).toBe('7');
  });
  it('leaves text with several numbers or none alone', () => {
    expect(canCountUp('9h 46m')).toBe(false);
    expect(canCountUp('4/4')).toBe(false);
    expect(canCountUp('Monday')).toBe(false);
    expect(countUpFrame('Monday', 0.5)).toBe('Monday');
  });
});
