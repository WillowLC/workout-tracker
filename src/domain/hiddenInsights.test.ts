import { describe, expect, it } from 'vitest';
import {
  HIDDEN_INSIGHTS_MAX, hideInsight, hiddenInsightKey, isInsightHidden, mergeHiddenInsights, sanitizeHiddenInsights, unhideInsight, withoutDemoHidden,
} from './hiddenInsights';
import { mergeAppState, sanitizeAppState } from './backup';

describe('hidden insights', () => {
  it('hides per source, once, and shows again', () => {
    let h = hideInsight(undefined, 'real', 'setRange:chest_mid');
    h = hideInsight(h, 'real', 'setRange:chest_mid');
    h = hideInsight(h, 'demo', 'goodDay:timeOfDay');
    expect(h).toEqual(['real:setRange:chest_mid', 'demo:goodDay:timeOfDay']);
    expect(isInsightHidden(h, 'real', 'setRange:chest_mid')).toBe(true);
    // Hiding a demo insight never hides the same insight in your own data.
    expect(isInsightHidden(h, 'real', 'goodDay:timeOfDay')).toBe(false);
    expect(unhideInsight(h, 'real', 'setRange:chest_mid')).toEqual(['demo:goodDay:timeOfDay']);
    expect(withoutDemoHidden(h)).toEqual(['real:setRange:chest_mid']);
    expect(hiddenInsightKey('demo', 'x')).toBe('demo:x');
  });

  it('keeps at most the newest HIDDEN_INSIGHTS_MAX', () => {
    let h: string[] = [];
    for (let i = 0; i < HIDDEN_INSIGHTS_MAX + 5; i++) h = hideInsight(h, 'real', `goodDay:${i}`);
    expect(h).toHaveLength(HIDDEN_INSIGHTS_MAX);
    expect(h[h.length - 1]).toBe(`real:goodDay:${HIDDEN_INSIGHTS_MAX + 4}`);
  });

  it('sanitises untrusted lists (backups, meta)', () => {
    expect(sanitizeHiddenInsights('nope')).toBeUndefined();
    expect(sanitizeHiddenInsights(['real:a', 'real:a', 'other:b', 3, 'demo:', 'demo:c', 'x'.repeat(300)])).toEqual(['real:a', 'demo:c']);
  });

  it('travels in app state: sanitised on import, merged as a union', () => {
    expect(sanitizeAppState({ hiddenInsights: ['real:a', 'bad'] })).toEqual({ hiddenInsights: ['real:a'] });
    expect(sanitizeAppState({})).toEqual({});
    expect(mergeAppState({ hiddenInsights: ['real:a'] }, { hiddenInsights: ['real:b', 'real:a'] }).hiddenInsights).toEqual(['real:a', 'real:b']);
    expect(mergeAppState({}, { dismissedRecaps: [] }).hiddenInsights).toBeUndefined();
    expect(mergeHiddenInsights(undefined, ['demo:x'])).toEqual(['demo:x']);
  });
});
