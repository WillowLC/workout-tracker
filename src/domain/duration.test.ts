import { describe, expect, it } from 'vitest';
import { FINISH_GRACE_MS, STALE_AFTER_MS, lastActivityAt, staleWorkout, workoutDurationMs } from './duration';
import { set, we, workout } from '../test/fixtures';

const H = 3600_000;
const start = new Date(2026, 10, 2, 18).getTime();
const done = (at: number) => set(80, 8, 'normal', { completedAt: at });

describe('workout duration', () => {
  it('is finish minus start when the workout was closed promptly', () => {
    const w = workout(start, [we('bench', [done(start + 10 * 60_000), done(start + 50 * 60_000)])], { finishedAt: start + 55 * 60_000 });
    expect(workoutDurationMs(w)).toBe(55 * 60_000);
  });
  it('ignores a long idle tail: a workout left open overnight ends just after its last set', () => {
    const w = workout(start, [we('bench', [done(start + 70 * 60_000)])], { finishedAt: start + 26 * H });
    expect(workoutDurationMs(w)).toBe(70 * 60_000 + FINISH_GRACE_MS);
  });
  it('keeps the raw duration without usable set times', () => {
    const w = workout(start, [we('bench', [set(80, 8, 'normal', { completedAt: undefined })])], { finishedAt: start + 5 * H });
    expect(lastActivityAt(w)).toBeUndefined();
    expect(workoutDurationMs(w)).toBe(5 * H);
  });
});

describe('forgotten workouts', () => {
  const open = (sets: ReturnType<typeof done>[]) => workout(start, [we('bench', sets)], { finishedAt: undefined });
  it('an open workout with recent sets is not stale', () => {
    expect(staleWorkout(open([done(start + H)]), start + 2 * H)).toBeUndefined();
  });
  it('3 hours after the last set it is, and suggests finishing just after that set', () => {
    const s = staleWorkout(open([done(start + 40 * 60_000), done(start + H)]), start + H + STALE_AFTER_MS);
    expect(s).toEqual({ idleMs: STALE_AFTER_MS, lastActivityAt: start + H, finishAt: start + H + FINISH_GRACE_MS });
  });
  it('without checked-off sets it counts from the start and offers no finish time', () => {
    const s = staleWorkout(open([set(80, 8, 'normal', { completed: false, completedAt: undefined })]), start + 24 * H);
    expect(s).toEqual({ idleMs: 24 * H, lastActivityAt: undefined, finishAt: undefined });
  });
  it('finished workouts are never stale', () => {
    expect(staleWorkout(workout(start, []), start + 48 * H)).toBeUndefined();
  });
});
