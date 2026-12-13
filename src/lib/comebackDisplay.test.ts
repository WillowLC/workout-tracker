import { describe, expect, it } from 'vitest';
import {
  appliedToast, bannerQuestion, breakHeadline, canScale, comebackHintLabel, comebackHintText, defaultRowLabel, factorNote, progressText, showInjuryLine,
} from './comebackDisplay';

describe('comeback words', () => {
  it('headline with and without a reason', () => {
    expect(breakHeadline(16, 'sick')).toBe('First workout in 16 days · Sick');
    expect(breakHeadline(24, 'travel')).toBe('First workout in 24 days · Travelling');
    expect(breakHeadline(10)).toBe('First workout in 10 days');
  });
  it('asks to start around the factor, unless it is 100%', () => {
    expect(bannerQuestion({ factor: 0.9 })).toBe('Start around 90% of your last weights?');
    expect(canScale({ factor: 0.995 })).toBe(false);
    expect(bannerQuestion({ factor: 1 })).toBe('Your usual weights should be fine.');
  });
  it('says what you did for a personal factor, and labels the default as cautious', () => {
    expect(factorNote({ factor: 0.92, source: 'personal', gapDays: 24, breaks: 2, observations: 9 })).toBe("After breaks like this you've usually restarted around 92%.");
    expect(factorNote({ factor: 1, source: 'personal', gapDays: 13 })).toBe("After breaks like this you've usually picked up where you left off.");
    expect(factorNote({ factor: 0.95, source: 'default', gapDays: 16 })).toBe('A cautious default for a break of 10–20 days.');
    expect(factorNote({ factor: 0.85, source: 'default', gapDays: 30, reason: 'injured' })).toBe('A cautious default for a break of 21–41 days, 5 points lower after illness or injury.');
    expect([10, 21, 42, 84, 400].map(defaultRowLabel)).toEqual(['10–20', '21–41', '42–83', '84+', '84+']);
  });
  it('adds the injury line only for injuries', () => {
    expect(showInjuryLine('injured')).toBe(true);
    expect(showInjuryLine('sick')).toBe(false);
    expect(showInjuryLine(undefined)).toBe(false);
  });
  it('chip, toast and summary', () => {
    expect(comebackHintText('72.5 kg')).toBe('Comeback: try 72.5 kg');
    expect(comebackHintLabel('72.5 kg', 1, { factor: 0.9 })).toContain('after 1 day: try 72.5 kg, about 90% of last time');
    expect(appliedToast({ factor: 0.92 })).toBe('Last weights scaled to about 92%');
    expect(progressText({ back: 3, total: 5 })).toBe('Comeback: 3 of 5 lifts back to where you were.');
    expect(progressText({ back: 0, total: 1 })).toBe('Comeback: 0 of 1 lift back to where you were.');
    expect(progressText({ back: 5, total: 5 })).toBe('Comeback: all 5 lifts back to where you were.');
    expect(progressText({ back: 1, total: 1 })).toBe('Comeback: your lift is back to where it was.');
  });
});
