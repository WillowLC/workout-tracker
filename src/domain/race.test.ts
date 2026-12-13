import { describe, expect, it } from 'vitest';
import { beatsLast, comparedWorkout, raceAgainst, racePercent, raceStanding, sanitizeRepeatOf, type RaceExerciseInfo, type RaceInput } from './race';
import { workoutVolume } from './records';
import { repeatWorkout } from './workoutOps';
import { fromDisplayWeight } from './units';
import type { TrackingType, Workout, WorkoutSet } from './types';
import { set, we, workout } from '../test/fixtures';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 2, 9);

const INFO: Record<string, RaceExerciseInfo> = {
  bench: { tracking: 'weight_reps', eligible: false, stepKg: 2.5 },
  row: { tracking: 'weight_reps', eligible: false, stepKg: 2.5 },
  press: { tracking: 'weight_reps', eligible: true, stepKg: 5 },
  pushup: { tracking: 'reps_only', eligible: false, stepKg: 2.5 },
  dip: { tracking: 'weighted_bodyweight', eligible: false, stepKg: 2.5 },
  pullup: { tracking: 'assisted_bodyweight', eligible: false, stepKg: 5 },
  plank: { tracking: 'duration', eligible: false, stepKg: 2.5 },
};
const trackingOf = (id: string): TrackingType | undefined => INFO[id]?.tracking;

const live = (exercises: ReturnType<typeof we>[], extra: Partial<Workout> = {}) => {
  const w = workout(T0 + 7 * DAY, exercises, extra);
  delete w.finishedAt;
  return w;
};
const todo = (weight?: number, reps?: number, type: WorkoutSet['type'] = 'normal') => set(weight, reps, type, { completed: false, completedAt: undefined });

const race = (w: Workout, compared: Workout, extra: Partial<RaceInput> = {}) =>
  raceAgainst({ workout: w, compared, infoOf: (id) => INFO[id], countWarmups: false, ...extra });

describe('comparedWorkout', () => {
  const a = workout(T0, [], { templateId: 'push', name: 'Push A' });
  const b = workout(T0 + DAY, [], { templateId: 'push', name: 'Push B' });
  const other = workout(T0 + 2 * DAY, [], { templateId: 'pull' });
  const unfinished = { ...workout(T0 + 3 * DAY, [], { templateId: 'push' }), finishedAt: undefined };
  const later = workout(T0 + 9 * DAY, [], { templateId: 'push' });
  const all = [later, a, other, unfinished, b];

  it('is the most recent finished workout from the same template, before this one', () => {
    expect(comparedWorkout(live([], { templateId: 'push' }), all)?.id).toBe(b.id);
  });

  it('ignores the workout itself (the summary of a finished workout)', () => {
    const done = workout(T0 + 5 * DAY, [], { templateId: 'push' });
    expect(comparedWorkout(done, [...all, done])?.id).toBe(b.id);
  });

  it('falls back to the repeated workout only when the template has no earlier workout', () => {
    const plain = workout(T0 + DAY, [], { name: 'Arms' });
    expect(comparedWorkout(live([], { repeatOf: plain.id }), [plain, b])?.id).toBe(plain.id);
    expect(comparedWorkout(live([], { templateId: 'push', repeatOf: plain.id }), [plain, b])?.id).toBe(b.id);
    expect(comparedWorkout(live([], { templateId: 'legs', repeatOf: plain.id }), [plain, b])?.id).toBe(plain.id);
  });

  it('is undefined for a free workout, a first template run or a deleted repeat source', () => {
    expect(comparedWorkout(live([]), all)).toBeUndefined();
    expect(comparedWorkout(live([], { templateId: 'legs' }), all)).toBeUndefined();
    expect(comparedWorkout(live([], { repeatOf: 'gone' }), all)).toBeUndefined();
  });

  it('Repeat workout records which workout it repeats', () => {
    const r = repeatWorkout(a, T0 + 8 * DAY);
    expect(r.repeatOf).toBe(a.id);
    expect(r.templateId).toBe('push');
  });
});

describe('raceAgainst: matching', () => {
  it('compares matched sets by position; the volume agrees with the summary function', () => {
    const last = workout(T0, [we('bench', [set(80, 8), set(80, 8), set(80, 7)])], { name: 'Push Day' });
    const w = live([we('bench', [set(80, 9), set(80, 8), set(82.5, 6)])]);
    const r = race(w, last);
    expect(r.matched).toBe(3);
    expect(r.extra).toBe(0);
    expect(r.beat).toBe(1); // only the first set (more reps at the same weight); 82.5 × 6 vs 80 × 7 is not a clear beat
    expect(r.todayKg).toBe(workoutVolume({ ...w, finishedAt: 1 }, trackingOf, false));
    expect(r.lastKg).toBe(workoutVolume(last, trackingOf, false));
    expect(r.change).toBeCloseTo((80 * 9 + 80 * 8 + 82.5 * 6 - 80 * 23) / (80 * 23));
    expect(r.comparedName).toBe('Push Day');
    expect([...r.beaten]).toEqual([w.exercises[0].sets[0].id]);
  });

  it('counts only completed working sets, keeping row positions for unchecked rows', () => {
    const last = workout(T0, [we('bench', [set(80, 8), set(80, 8), set(80, 8)])]);
    const w = live([we('bench', [set(80, 8), todo(80, 8), set(85, 8)])]);
    const r = race(w, last);
    expect(r.matched).toBe(2);
    expect(r.beaten.has(w.exercises[0].sets[2].id)).toBe(true);
    expect(r.todayKg).toBe(80 * 8 + 85 * 8);
    expect(r.lastKg).toBe(80 * 8 * 2);
  });

  it('nothing to compare before the first set', () => {
    const last = workout(T0, [we('bench', [set(80, 8)])]);
    const r = race(live([we('bench', [todo(), todo()])]), last);
    expect(r).toMatchObject({ matched: 0, extra: 0, beat: 0, todayKg: 0, lastKg: 0 });
    expect(r.change).toBeUndefined();
  });

  it('shows extra sets separately and keeps them out of the percentage', () => {
    const last = workout(T0, [we('bench', [set(80, 8), set(80, 8)])]);
    const w = live([we('bench', [set(80, 8), set(80, 8), set(80, 8), set(80, 8)]), we('row', [set(60, 10)])]);
    const r = race(w, last);
    expect(r.matched).toBe(2);
    expect(r.extra).toBe(3);
    expect(r.change).toBe(0);
    expect(r.beat).toBe(0);
  });

  it('matches by exercise whatever the order', () => {
    const last = workout(T0, [we('bench', [set(80, 8)]), we('row', [set(60, 10)])]);
    const w = live([we('row', [set(60, 12)]), we('bench', [set(80, 8)])]);
    const r = race(w, last);
    expect(r.matched).toBe(2);
    expect(r.beaten.has(w.exercises[0].sets[0].id)).toBe(true);
    expect(r.change).toBeCloseTo(120 / (640 + 600));
  });

  it('leaves out exercises removed since last time (no penalty for skipping one)', () => {
    const last = workout(T0, [we('bench', [set(80, 8)]), we('row', [set(60, 10), set(60, 10)])]);
    const r = race(live([we('bench', [set(80, 8)])]), last);
    expect(r).toMatchObject({ matched: 1, extra: 0, lastKg: 640, todayKg: 640, change: 0 });
  });

  it('supersets: matched by exercise and position, not by the round order', () => {
    const last = workout(T0, [we('bench', [set(80, 8), set(80, 8)], { supersetGroupId: 'g' }), we('row', [set(60, 10), set(60, 10)], { supersetGroupId: 'g' })]);
    // Today the pair is the other way round and in a new superset group.
    const w = live([we('row', [set(60, 10), set(62.5, 10)], { supersetGroupId: 'h' }), we('bench', [set(80, 8), todo()], { supersetGroupId: 'h' })]);
    const r = race(w, last);
    expect(r.matched).toBe(3);
    expect(r.beat).toBe(1);
    expect(r.beaten.has(w.exercises[0].sets[1].id)).toBe(true);
  });

  it('an exercise added twice continues down last time\'s sets instead of starting again', () => {
    const last = workout(T0, [we('bench', [set(80, 8), set(70, 10)])]);
    const w = live([we('bench', [set(80, 8)]), we('row', [set(60, 10)]), we('bench', [set(70, 11)])]);
    const r = race(w, last);
    expect(r.matched).toBe(2);
    expect(r.extra).toBe(1); // the row
    expect(r.beaten.has(w.exercises[2].sets[0].id)).toBe(true);
  });

  it('warm-ups match warm-ups and count only with the setting; drop sets are working sets', () => {
    const last = workout(T0, [we('bench', [set(40, 10, 'warmup'), set(80, 8), set(60, 10, 'drop')])]);
    const w = live([we('bench', [set(40, 12, 'warmup'), set(80, 8), set(60, 12, 'drop')])]);
    const off = race(w, last);
    expect(off.matched).toBe(2);
    expect(off.beat).toBe(1);
    expect(off.lastKg).toBe(640 + 600);
    const on = race(w, last, { countWarmups: true });
    expect(on.matched).toBe(3);
    expect(on.beat).toBe(2);
    expect(on.lastKg).toBe(400 + 640 + 600);
  });

  it('an extra warm-up today is extra, never matched with a working set', () => {
    const last = workout(T0, [we('bench', [set(80, 8)])]);
    const r = race(live([we('bench', [set(40, 10, 'warmup'), set(80, 8)])]), last, { countWarmups: true });
    expect(r).toMatchObject({ matched: 1, extra: 1, change: 0 });
  });

  it('sets without weight volume are matched and can be beaten, but stay out of the percentage', () => {
    const last = workout(T0, [we('pushup', [set(undefined, 20)]), we('plank', [set(undefined, undefined, 'normal', { durationSec: 60 })])]);
    const w = live([we('pushup', [set(undefined, 22)]), we('plank', [set(undefined, undefined, 'normal', { durationSec: 60 })])]);
    const r = race(w, last);
    expect(r).toMatchObject({ matched: 2, beat: 1, todayKg: 0, lastKg: 0 });
    expect(r.change).toBeUndefined();
  });
});

describe('raceAgainst: other gym and units', () => {
  const lastAt = (gymId: string) => workout(T0, [we('press', [set(100, 10), set(100, 10)]), we('bench', [set(80, 8)])], { gymId });
  const today = (weight: number) => live([we('press', [set(weight, 10), set(weight, 10)]), we('bench', [set(80, 8)])], { gymId: 'hotel' });

  it('converts a machine done at another gym with a confident factor (rounded to the step, like the ghosts)', () => {
    // The hotel reads heavier: 100 kg downtown ≈ 87 kg here, rounded to the 5 kg step = 85.
    const factor = (id: string, from: string, to: string) => (id === 'press' && from === 'downtown' && to === 'hotel' ? 0.87 : undefined);
    const r = race(today(85), lastAt('downtown'), { factor });
    expect(r.lastKg).toBe(85 * 20 + 640);
    expect(r.change).toBe(0);
    expect(r.beat).toBe(0);
    expect(race(today(90), lastAt('downtown'), { factor }).beat).toBe(2);
  });

  it('leaves the machine out without a confident factor; free weights are compared as they are', () => {
    const r = race(today(85), lastAt('downtown'), { factor: () => undefined });
    expect(r.notConverted).toEqual(['press']);
    expect(r).toMatchObject({ matched: 1, extra: 0, todayKg: 640, lastKg: 640 });
    expect(race(today(85), lastAt('downtown')).notConverted).toEqual(['press']);
  });

  it('does nothing at the same gym, a gym-less workout, or with a factor of 1', () => {
    for (const r of [
      race(today(100), lastAt('hotel'), { factor: () => undefined }),
      race(live(today(100).exercises), lastAt('downtown'), { factor: () => undefined }),
      race(today(100), lastAt('downtown'), { factor: () => 1 }),
    ]) {
      expect(r.notConverted).toEqual([]);
      expect(r.change).toBe(0);
    }
  });

  it('weights logged in lb compare exactly (stored in kg either way)', () => {
    const lb = (v: number) => fromDisplayWeight(v, 'lb');
    const last = workout(T0, [we('bench', [set(lb(185), 8), set(lb(185), 8)])]);
    const w = live([we('bench', [set(lb(185), 8), set(lb(190), 8)])]);
    const r = race(w, last);
    expect(r.beat).toBe(1);
    expect(r.beaten.has(w.exercises[0].sets[1].id)).toBe(true);
    expect(r.change).toBeCloseTo(5 / 370);
  });

  it('tiny float differences are not a beat', () => {
    const last = workout(T0, [we('bench', [set(102.05828, 5)])]);
    expect(race(live([we('bench', [set(102.058, 5)])]), last).beat).toBe(0);
  });
});

describe('beatsLast', () => {
  const s = (weight: number | undefined, reps: number | undefined, extra: Partial<WorkoutSet> = {}) => set(weight, reps, 'normal', extra);
  it('weight & reps: more weight at the same or more reps, or more reps at the same or more weight', () => {
    expect(beatsLast(s(82.5, 8), s(80, 8), 'weight_reps')).toBe(true);
    expect(beatsLast(s(80, 9), s(80, 8), 'weight_reps')).toBe(true);
    expect(beatsLast(s(82.5, 9), s(80, 8), 'weight_reps')).toBe(true);
    expect(beatsLast(s(80, 8), s(80, 8), 'weight_reps')).toBe(false);
    expect(beatsLast(s(82.5, 7), s(80, 8), 'weight_reps')).toBe(false);
    expect(beatsLast(s(77.5, 12), s(80, 8), 'weight_reps')).toBe(false);
  });
  it('weighted bodyweight: added weight; none counts as 0', () => {
    expect(beatsLast(s(5, 8), s(undefined, 8), 'weighted_bodyweight')).toBe(true);
    expect(beatsLast(s(0, 8), s(undefined, 8), 'weighted_bodyweight')).toBe(false);
  });
  it('assisted: less assistance is the heavier set', () => {
    expect(beatsLast(s(20, 8), s(25, 8), 'assisted_bodyweight')).toBe(true);
    expect(beatsLast(s(25, 9), s(25, 8), 'assisted_bodyweight')).toBe(true);
    expect(beatsLast(s(30, 9), s(25, 8), 'assisted_bodyweight')).toBe(false);
  });
  it('reps only, time, distance', () => {
    expect(beatsLast(s(undefined, 21), s(undefined, 20), 'reps_only')).toBe(true);
    expect(beatsLast(s(undefined, 20), s(undefined, 20), 'reps_only')).toBe(false);
    expect(beatsLast(s(undefined, undefined, { durationSec: 65 }), s(undefined, undefined, { durationSec: 60 }), 'duration')).toBe(true);
    const run = (m: number, sec?: number) => s(undefined, undefined, { distanceM: m, durationSec: sec });
    expect(beatsLast(run(5000, 1500), run(5000, 1550), 'distance_duration')).toBe(true);
    expect(beatsLast(run(5200, 1500), run(5000, 1500), 'distance_duration')).toBe(true);
    expect(beatsLast(run(5200, 1700), run(5000, 1500), 'distance_duration')).toBe(false);
    expect(beatsLast(run(5200), run(5000, 1500), 'distance_duration')).toBe(true);
    expect(beatsLast(run(0, 10), run(0, 20), 'distance_duration')).toBe(false);
  });
});

describe('standing', () => {
  it('follows the shown whole percent', () => {
    expect(raceStanding(0.004)).toBe('level');
    expect(raceStanding(-0.004)).toBe('level');
    expect(raceStanding(0.006)).toBe('ahead');
    expect(raceStanding(-0.051)).toBe('behind');
    expect(raceStanding(undefined)).toBe('level');
    expect(racePercent(0.0449)).toBe(4);
  });
});

describe('sanitizeRepeatOf', () => {
  it('keeps a workout ID and drops anything else', () => {
    const w = workout(T0, []);
    expect(sanitizeRepeatOf({ ...w, repeatOf: 'w1' }).repeatOf).toBe('w1');
    expect('repeatOf' in sanitizeRepeatOf({ ...w, repeatOf: 3 as unknown as string })).toBe(false);
    expect('repeatOf' in sanitizeRepeatOf({ ...w, repeatOf: '' })).toBe(false);
    expect(sanitizeRepeatOf(w)).toBe(w);
  });
});
