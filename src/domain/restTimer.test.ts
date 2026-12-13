import { describe, expect, it } from 'vitest';
import {
  adjustRest, canShorten, formatRest, manualRestSeconds, overrunSec, remainingSec, restAfterSet, restLabel,
  restPhase, restProgress, restSecondsFor, sanitizeExerciseRest, sanitizeRestSec, sanitizeRestTimer,
  shouldAlarm, spokenRest, startRest, REST_ALARM_LATE_MS, REST_DEFAULT_SEC, REST_MAX_SEC, REST_OVERRUN_HIDE_SEC,
} from './restTimer';
import { afterSetCompleted } from './superset';
import { DEFAULT_SETTINGS, type Workout, type WorkoutSet } from './types';
import { migrateSettings } from './weightSteps';

const s = (id: string, completed = false, type: WorkoutSet['type'] = 'normal', completedAt?: number): WorkoutSet => ({ id, type, completed, weight: 50, reps: 5, completedAt });

function wk(): Workout {
  return {
    id: 'w', name: 'W', startedAt: 0,
    exercises: [
      { id: 'A', exerciseId: 'bench', order: 0, supersetGroupId: 'g', sets: [s('a1'), s('a2'), s('a3')] },
      { id: 'B', exerciseId: 'row', order: 1, supersetGroupId: 'g', sets: [s('b1'), s('b2'), s('b3')] },
      { id: 'C', exerciseId: 'curl', order: 2, sets: [s('c1'), s('c2', false, 'drop'), s('c3')] },
    ],
  };
}
const complete = (w: Workout, ...ids: string[]): Workout => ({
  ...w,
  exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => (ids.includes(x.id) ? { ...x, completed: true } : x)) })),
});

describe('when checking off a set starts rest', () => {
  it('a plain exercise rests after every set', () => {
    const w = wk();
    w.exercises[2].sets = [s('c1', true), s('c2'), s('c3')];
    expect(restAfterSet(w, 'C', 'c1')).toEqual({ start: true, weId: 'C' });
  });
  it('no rest before an open drop set; rest after the drop set', () => {
    const w = complete(wk(), 'c1');
    expect(restAfterSet(w, 'C', 'c1')).toEqual({ start: false });
    expect(restAfterSet(complete(w, 'c2'), 'C', 'c2')).toEqual({ start: true, weId: 'C' });
  });
  it('a drop set already done does not hold rest back', () => {
    const w = complete(wk(), 'c2', 'c1');
    expect(restAfterSet(w, 'C', 'c1').start).toBe(true);
  });
  it('superset: no rest after A1 (B1 is next); rest after B1, the last of the round', () => {
    const w1 = complete(wk(), 'a1');
    expect(restAfterSet(w1, 'A', 'a1')).toEqual({ start: false });
    const w2 = complete(w1, 'b1');
    expect(restAfterSet(w2, 'B', 'b1')).toEqual({ start: true, weId: 'B' });
  });
  it('superset done out of order: B1 first, then A1 closes the round', () => {
    const w1 = complete(wk(), 'b1');
    expect(restAfterSet(w1, 'B', 'b1').start).toBe(false);
    expect(restAfterSet(complete(w1, 'a1'), 'A', 'a1')).toEqual({ start: true, weId: 'A' });
  });
  it('superset with uneven rounds: the extra round of one member rests every time', () => {
    const w = wk();
    w.exercises[0].sets = [s('a1', true), s('a2', true), s('a3', true), s('a4', true)];
    w.exercises[1].sets = [s('b1', true), s('b2', true), s('b3', true)];
    expect(restAfterSet(w, 'A', 'a4').start).toBe(true);
  });
  it('superset: warm-ups are not rounds and rest on their own', () => {
    const w = wk();
    w.exercises[0].sets = [s('aw', true, 'warmup'), s('a1'), s('a2')];
    expect(restAfterSet(w, 'A', 'aw')).toEqual({ start: true, weId: 'A' });
  });
  it('agrees with the next-set rule: rest starts exactly when focus leaves the round', () => {
    // Walk a 3-member superset round by round; rest only after the third member.
    const w0: Workout = {
      id: 'w', name: 'W', startedAt: 0,
      exercises: ['A', 'B', 'D'].map((m, i) => ({ id: m, exerciseId: m, order: i, supersetGroupId: 'g', sets: [s(`${m}1`), s(`${m}2`)] })),
    };
    let w = w0;
    const order = ['A1', 'B1', 'D1', 'A2', 'B2', 'D2'];
    const starts: boolean[] = [];
    for (const id of order) {
      w = complete(w, id);
      const weId = id[0];
      starts.push(restAfterSet(w, weId, id).start);
      const next = afterSetCompleted(w, weId, id).nextSetId;
      // Within a round, focus goes to the next member's set of the same round.
      if (!starts[starts.length - 1]) expect(next?.[1]).toBe(id[1]);
    }
    expect(starts).toEqual([false, false, true, false, false, true]);
  });
  it('unknown exercise or set: no rest', () => {
    expect(restAfterSet(wk(), 'Z', 'a1').start).toBe(false);
    expect(restAfterSet(wk(), 'A', 'zz').start).toBe(false);
  });
});

describe('rest length', () => {
  const settings = { defaultRestSeconds: 90 };
  it('exercise override, then the default', () => {
    expect(restSecondsFor({ defaultRestSeconds: 180 }, settings)).toBe(180);
    expect(restSecondsFor({}, settings)).toBe(90);
    expect(restSecondsFor(undefined, settings)).toBe(90);
  });
  it('0 on the exercise means no timer', () => {
    expect(restSecondsFor({ defaultRestSeconds: 0 }, settings)).toBe(0);
  });
  it('broken values fall back (exercise to default, default to 2:00)', () => {
    for (const bad of [-5, 2, NaN, Infinity, REST_MAX_SEC + 1, '90' as unknown as number]) {
      expect(restSecondsFor({ defaultRestSeconds: bad }, settings)).toBe(90);
      expect(restSecondsFor(undefined, { defaultRestSeconds: bad })).toBe(REST_DEFAULT_SEC);
    }
    expect(sanitizeRestSec(90.4)).toBe(90);
    expect(sanitizeExerciseRest(0)).toBe(0);
    expect(sanitizeRestSec(0)).toBeUndefined();
  });
  it('manual start uses the last checked-off exercise, else the default', () => {
    const w = wk();
    const exMap = new Map([['bench', { defaultRestSeconds: 180 }], ['row', { defaultRestSeconds: 0 }]]);
    expect(manualRestSeconds(w, exMap, settings)).toEqual({ sec: 90 });
    w.exercises[0].sets[0] = s('a1', true, 'normal', 1000);
    expect(manualRestSeconds(w, exMap, settings)).toEqual({ sec: 180, exerciseId: 'bench' });
    // The latest set is of an exercise with no timer: the default applies.
    w.exercises[1].sets[0] = s('b1', true, 'normal', 2000);
    expect(manualRestSeconds(w, exMap, settings)).toEqual({ sec: 90 });
  });
});

describe('the timer is an end timestamp', () => {
  const t0 = 1_000_000;
  const t = startRest(t0, 120, { workoutId: 'w', setId: 's1', exerciseId: 'bench' });
  it('start', () => {
    expect(t).toEqual({ workoutId: 'w', setId: 's1', exerciseId: 'bench', startedAt: t0, endAt: t0 + 120_000, durationSec: 120 });
  });
  it('remaining rounds up, so 0:01 shows until the very end', () => {
    expect(remainingSec(t, t0)).toBe(120);
    expect(remainingSec(t, t0 + 1)).toBe(120);
    expect(remainingSec(t, t0 + 119_001)).toBe(1);
    expect(remainingSec(t, t0 + 120_000)).toBe(0);
    expect(remainingSec(t, t0 + 500_000)).toBe(0);
  });
  it('phases: running, ending (last 10 s), overrun, then expired', () => {
    expect(restPhase(t, t0)).toBe('running');
    expect(restPhase(t, t0 + 109_999)).toBe('running');
    expect(restPhase(t, t0 + 110_000)).toBe('ending');
    expect(restPhase(t, t0 + 119_999)).toBe('ending');
    expect(restPhase(t, t0 + 120_000)).toBe('overrun');
    expect(overrunSec(t, t0 + 160_400)).toBe(40);
    expect(restPhase(t, t0 + 120_000 + REST_OVERRUN_HIDE_SEC * 1000 - 1)).toBe('overrun');
    expect(restPhase(t, t0 + 120_000 + REST_OVERRUN_HIDE_SEC * 1000)).toBe('expired');
  });
  it('survives a reload: everything comes from (timer, now)', () => {
    const reloaded = sanitizeRestTimer(JSON.parse(JSON.stringify(t)));
    expect(reloaded).toEqual(t);
    expect(remainingSec(reloaded!, t0 + 30_000)).toBe(90);
  });
  it('progress runs from 1 to 0 and is clamped', () => {
    expect(restProgress(t, t0 - 5000)).toBe(1);
    expect(restProgress(t, t0 + 60_000)).toBeCloseTo(0.5);
    expect(restProgress(t, t0 + 999_999)).toBe(0);
  });
  it('+15 s and −15 s move the end and the total', () => {
    const plus = adjustRest(t, 15, t0 + 10_000);
    expect(plus.endAt).toBe(t0 + 135_000);
    expect(plus.durationSec).toBe(135);
    const minus = adjustRest(plus, -15, t0 + 10_000);
    expect(minus.endAt).toBe(t.endAt);
    expect(minus.durationSec).toBe(120);
  });
  it('−15 s is only offered above 15 s left and never moves the end into the past', () => {
    expect(canShorten(t, t0 + 104_000)).toBe(true);
    expect(canShorten(t, t0 + 105_000)).toBe(false);
    const late = adjustRest(t, -15, t0 + 110_000);
    expect(late.endAt).toBe(t0 + 111_000);
  });
  it('± does nothing once rest is over; + never passes the maximum', () => {
    expect(adjustRest(t, 15, t0 + 130_000)).toBe(t);
    let big = t;
    for (let i = 0; i < 200; i++) big = adjustRest(big, 15, t0);
    expect(big.endAt - t0).toBe(REST_MAX_SEC * 1000);
  });
  it('alarm: only when zero is noticed on time with the app in front', () => {
    expect(shouldAlarm(t, t0 + 119_999, true)).toBe(false);
    expect(shouldAlarm(t, t0 + 120_000, true)).toBe(true);
    expect(shouldAlarm(t, t0 + 120_000 + REST_ALARM_LATE_MS, true)).toBe(true);
    expect(shouldAlarm(t, t0 + 120_001 + REST_ALARM_LATE_MS, true)).toBe(false);
    expect(shouldAlarm(t, t0 + 120_000, false)).toBe(false);
  });
});

describe('stored timer', () => {
  it('drops anything malformed', () => {
    const ok = { workoutId: 'w', startedAt: 1, endAt: 2, durationSec: 1 };
    expect(sanitizeRestTimer(ok)).toEqual(ok);
    expect(sanitizeRestTimer({ ...ok, setId: 5, extra: 'x' })).toEqual(ok);
    for (const bad of [null, 'x', 3, [], {}, { ...ok, workoutId: '' }, { ...ok, endAt: 0 }, { ...ok, startedAt: NaN }, { ...ok, durationSec: 0 }, { ...ok, durationSec: REST_MAX_SEC + 1 }]) {
      expect(sanitizeRestTimer(bad)).toBeNull();
    }
  });
});

describe('text', () => {
  it('clock and spoken forms', () => {
    expect(formatRest(0)).toBe('0:00');
    expect(formatRest(92)).toBe('1:32');
    expect(formatRest(899)).toBe('14:59');
    expect(spokenRest(90)).toBe('1 minute 30 seconds');
    expect(spokenRest(60)).toBe('1 minute');
    expect(spokenRest(1)).toBe('1 second');
    expect(spokenRest(0)).toBe('0 seconds');
    expect(spokenRest(125)).toBe('2 minutes 5 seconds');
    expect(restLabel(0)).toBe('Off');
    expect(restLabel(150)).toBe('2:30');
  });
});

describe('settings', () => {
  it('off by default; new installs get 2:00, auto-start on, sound off', () => {
    const s = migrateSettings({});
    expect(s.restTimer).toBe(false);
    expect(s.defaultRestSeconds).toBe(120);
    expect(s.autoStartRestTimer).toBe(true);
    expect(s.restSound).toBe(false);
    expect(DEFAULT_SETTINGS.restTimer).toBe(false);
  });
  it('values left over from the removed v1 timer still apply, but the timer stays off', () => {
    const s = migrateSettings({ unit: 'kg', defaultRestSeconds: 90, autoStartRestTimer: false });
    expect(s.restTimer).toBe(false);
    expect(s.defaultRestSeconds).toBe(90);
    expect(s.autoStartRestTimer).toBe(false);
  });
  it('broken values fall back to the defaults', () => {
    const s = migrateSettings({ restTimer: 'yes', defaultRestSeconds: 0, autoStartRestTimer: 1, restSound: null });
    expect(s).toMatchObject({ restTimer: false, defaultRestSeconds: 120, autoStartRestTimer: true, restSound: false });
    expect(migrateSettings({ defaultRestSeconds: 1e9 }).defaultRestSeconds).toBe(120);
  });
});
