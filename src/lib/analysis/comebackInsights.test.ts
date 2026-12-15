import { describe, expect, it } from 'vitest';
import type { ComebackBreak, LiftComeback } from './comeback';
import { breakLengthWords, comebackGroups, comebackSentence } from './comebackInsights';

const lift = (exerciseId: string, restartRatio: number | undefined, sessionsToReturn?: number): LiftComeback => ({
  exerciseId,
  baselineKg: 100,
  baselineWorkoutIds: ['b'],
  ...(restartRatio !== undefined ? { restartRatio, firstAfter: { workoutId: 'f', day: 0, valueKg: restartRatio * 100 } } : {}),
  ...(sessionsToReturn !== undefined ? { sessionsToReturn } : {}),
  sessionsTracked: 4,
});

const brk = (gapDays: number, returnDay: number, lifts: LiftComeback[]): ComebackBreak => ({
  lastDay: returnDay - gapDays,
  returnDay,
  lastWorkoutId: `last${returnDay}`,
  returnWorkoutId: `ret${returnDay}`,
  returnAt: returnDay * 86_400_000,
  gapDays,
  trackUntilDay: returnDay + 56,
  lifts,
});

describe('comeback groups', () => {
  it('groups breaks by length and summarises restarts and returns', () => {
    const breaks = [
      brk(14, 100, [lift('a', 0.9, 2), lift('b', 0.94, 3), lift('c', undefined)]),
      brk(18, 300, [lift('a', 0.88, 4), lift('b', 0.92, 3), lift('c', 0.96, 1), lift('d', 0.8)]),
      brk(30, 500, [lift('a', 0.85, 5)]),
    ];
    const [short, long] = comebackGroups(breaks, 1000);
    expect(short).toMatchObject({ group: 0, observations: 6, enough: true, back: 5, notBack: 1, stillTracking: 0 });
    expect(short.breaks.map((b) => b.lifts.map((l) => l.exerciseId))).toEqual([['a', 'b'], ['a', 'b', 'c', 'd']]);
    // 0.8, 0.88, 0.9, 0.92, 0.94, 0.96.
    expect(short.restartMedian).toBeCloseTo(0.91, 10);
    // 1, 2, 3, 3, 4, never: the middle two are 3 and 3.
    expect(short.sessionsMedian).toBe(3);
    expect(comebackSentence(short)).toBe('After breaks of 10 to 20 days you restarted around 91% and were back where you were in a median of 3 sessions (2 breaks).');
    expect(long).toMatchObject({ group: 1, observations: 1, enough: false });
  });

  it("doesn't judge lifts still inside the tracked weeks, and says so when most never got back", () => {
    const breaks = [brk(12, 100, [lift('a', 0.9), lift('b', 0.9), lift('c', 0.9, 2)]), brk(12, 300, [lift('a', 0.9), lift('b', 0.9), lift('c', 0.9)])];
    // Today is inside the second break's tracking: its lifts aren't judged yet.
    const during = comebackGroups(breaks, 320)[0];
    expect(during).toMatchObject({ back: 1, notBack: 2, stillTracking: 3 });
    expect(during.sessionsMedian).toBe(Infinity);
    expect(comebackSentence(during)).toBe("After breaks of 10 to 20 days you restarted around 90%; most lifts weren't back where they were within 8 weeks (2 breaks).");
    const after = comebackGroups(breaks, 400)[0];
    expect(after).toMatchObject({ back: 1, notBack: 5, stillTracking: 0 });
  });

  it('words break lengths', () => {
    expect([0, 1, 2].map(breakLengthWords)).toEqual(['10 to 20 days', '3 to 6 weeks', '6 weeks or more']);
  });
});
