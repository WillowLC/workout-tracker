import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Magnitude, canCountUp, countUpFrame } from './CountUp';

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

describe('magnitude letter', () => {
  const html = (text: string) => renderToStaticMarkup(createElement(Magnitude, { text }));
  it('picks out the k or M of a compact weight', () => {
    expect(html('110.9k kg')).toBe('110.9<span data-magnitude="true" class="text-accent">k</span> kg');
    expect(html('1.24M kg')).toContain('>M</span> kg');
  });
  it('leaves other text alone', () => {
    expect(html('8,450 kg')).toBe('8,450 kg');
    expect(html('Kick 9km')).toBe('Kick 9km');
  });
});
