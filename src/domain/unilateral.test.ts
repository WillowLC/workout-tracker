// Left/right tracking (Phase 5): the canonical reps are the weaker side, so
// every existing rule (PREVIOUS, BEST, PRs, e1RM, volume, progression) reads
// one value as before.
import { describe, expect, it } from 'vitest';
import type { Exercise, WorkoutSet } from './types';
import { canTrackSides, commitSides, hasSides, patchSet, sanitizeSetSides, sideEdit, sidesOf, tracksSides } from './unilateral';
import { SIDE_BALANCE_MIN_SESSIONS, sideBalance, sideBalanceText } from './sideBalance';
import { commitSet, pickValues } from './sets';
import { toggleSetComplete, updateSet, addSet } from './workoutOps';
import { computeRecords, setE1RM, setVolume } from './records';
import { estimate1RM } from './records';
import { findPreviousPerformance, placeholderFrom, previousForRows } from './previous';
import { suggestProgression } from './progression';
import { detectPRs } from './prs';
import { workoutsToCsv } from './csv';
import { validateBackup, BACKUP_FORMAT, BACKUP_VERSION } from './backup';
import { columnsFor, formatSet } from '../lib/format';
import { set, we, workout } from '../test/fixtures';
import { DEMO_SIDES_FROM_DAYS, generateDemoData } from './demo';
import { DAY_MS } from './muscles';

const side = (weight: number | undefined, left: number, right: number, extra: Partial<WorkoutSet> = {}) =>
  set(weight, Math.min(left, right), 'normal', { repsLeft: left, repsRight: right, ...extra });

describe('which exercises track sides', () => {
  it('is off unless turned on, and never for distance & duration', () => {
    expect(tracksSides({ trackingType: 'weight_reps' })).toBe(false);
    expect(tracksSides({ trackingType: 'weight_reps', unilateral: true })).toBe(true);
    expect(tracksSides({ trackingType: 'duration', unilateral: true })).toBe(true);
    expect(tracksSides({ trackingType: 'distance_duration', unilateral: true })).toBe(false);
    expect(tracksSides(undefined)).toBe(false);
    for (const t of ['weight_reps', 'weighted_bodyweight', 'assisted_bodyweight', 'reps_only', 'duration'] as const) expect(canTrackSides(t)).toBe(true);
  });
  it('columns: L and R replace REPS (or TIME); weight stays', () => {
    expect(columnsFor('weight_reps', 'kg', true).map((c) => c.key)).toEqual(['weight', 'repsLeft', 'repsRight']);
    expect(columnsFor('assisted_bodyweight', 'lb', true).map((c) => c.label)).toEqual(['-LB', 'L', 'R']);
    expect(columnsFor('reps_only', 'kg', true).map((c) => c.key)).toEqual(['repsLeft', 'repsRight']);
    expect(columnsFor('duration', 'kg', true).map((c) => c.key)).toEqual(['durationLeft', 'durationRight']);
    expect(columnsFor('distance_duration', 'kg', true)).toEqual(columnsFor('distance_duration', 'kg'));
    expect(columnsFor('weight_reps', 'kg', false).map((c) => c.key)).toEqual(['weight', 'reps']);
  });
});

describe('editing a set keeps reps = the weaker side', () => {
  it('both sides typed → reps = min', () => {
    expect(patchSet({ weight: 20 }, { repsLeft: 8, repsRight: 9 })).toEqual({ weight: 20, repsLeft: 8, repsRight: 9, reps: 8 });
    expect(patchSet({ repsLeft: 8, repsRight: 9, reps: 8 }, { repsRight: 6 })).toEqual({ repsLeft: 8, repsRight: 6, reps: 6 });
  });
  it('one side only → no reps yet; clearing a side clears reps', () => {
    expect(patchSet({ weight: 20 }, { repsLeft: 8 })).toEqual({ weight: 20, repsLeft: 8 });
    expect(patchSet({ repsLeft: 8, repsRight: 9, reps: 8 }, { repsLeft: undefined })).toEqual({ repsRight: 9 });
  });
  it('editing reps alone (a row without sides) drops stale sides', () => {
    expect(patchSet({ repsLeft: 8, repsRight: 9, reps: 8, weight: 20 }, { reps: 10 })).toEqual({ reps: 10, weight: 20 });
    expect(patchSet({ durationLeft: 40, durationRight: 45, durationSec: 40 }, { durationSec: 60 })).toEqual({ durationSec: 60 });
  });
  it('other edits leave sides alone', () => {
    expect(patchSet({ repsLeft: 8, repsRight: 9, reps: 8 }, { weight: 22, rpe: 8 })).toEqual({ repsLeft: 8, repsRight: 9, reps: 8, weight: 22, rpe: 8 });
  });
  it('duration sides', () => {
    expect(patchSet({}, { durationLeft: 45, durationRight: 50 })).toEqual({ durationLeft: 45, durationRight: 50, durationSec: 45 });
  });
  it('typing one side of a set logged before side tracking keeps the other side', () => {
    expect(sideEdit({ weight: 20, reps: 8 }, 'weight_reps', 'left', 7)).toEqual({ repsLeft: 7, repsRight: 8 });
    expect(patchSet({ weight: 20, reps: 8 }, sideEdit({ weight: 20, reps: 8 }, 'weight_reps', 'left', 7))).toEqual({ weight: 20, repsLeft: 7, repsRight: 8, reps: 7 });
    expect(sideEdit({}, 'duration', 'right', 30)).toEqual({ durationLeft: undefined, durationRight: 30 });
  });
  it('updateSet goes through the same rule', () => {
    const w = workout(0, [we('a', [{ id: 's1', type: 'normal', completed: false }])]);
    const next = updateSet(w, w.exercises[0].id, 's1', { repsLeft: 10, repsRight: 9 });
    expect(next.exercises[0].sets[0]).toMatchObject({ repsLeft: 10, repsRight: 9, reps: 9 });
  });
  it('sidesOf falls back to the reps for each side', () => {
    expect(sidesOf({ reps: 8 }, 'weight_reps')).toEqual({ left: 8, right: 8 });
    expect(sidesOf({ repsLeft: 7, reps: 8 }, 'weight_reps')).toEqual({ left: 7, right: 8 });
    expect(sidesOf(undefined, 'weight_reps')).toEqual({});
    expect(hasSides({ repsLeft: 7, repsRight: 8 }, 'weight_reps')).toBe(true);
    expect(hasSides({ reps: 8 }, 'weight_reps')).toBe(false);
  });
});

describe('checking off a side-tracked set', () => {
  const blank: WorkoutSet = { id: 's', type: 'normal', completed: false };
  it('fills missing sides from last time’s sides', () => {
    const out = commitSet(blank, { weight: 20, reps: 8, repsLeft: 8, repsRight: 9 }, 'weight_reps', 5, true)!;
    expect(out).toMatchObject({ weight: 20, repsLeft: 8, repsRight: 9, reps: 8, completed: true, completedAt: 5 });
  });
  it('last time not tracked by side → both sides get the old reps', () => {
    const out = commitSet(blank, { weight: 20, reps: 10 }, 'weight_reps', 5, true)!;
    expect(out).toMatchObject({ repsLeft: 10, repsRight: 10, reps: 10 });
  });
  it('a typed side wins over its ghost; reps is the weaker of what was logged, not the ghost', () => {
    const out = commitSet({ ...blank, repsLeft: 6 }, { weight: 20, reps: 8, repsLeft: 8, repsRight: 9 }, 'weight_reps', 5, true)!;
    expect(out).toMatchObject({ repsLeft: 6, repsRight: 9, reps: 6 });
  });
  it('no ghost for a missing side → not completed', () => {
    expect(commitSet({ ...blank, weight: 20, repsLeft: 8 }, undefined, 'weight_reps', 5, true)).toBeNull();
    expect(commitSet(blank, undefined, 'reps_only', 5, true)).toBeNull();
  });
  it('a set typed before side tracking was turned on counts on both sides', () => {
    expect(commitSet({ ...blank, weight: 20, reps: 7 }, undefined, 'weight_reps', 5, true)).toMatchObject({ repsLeft: 7, repsRight: 7, reps: 7 });
  });
  it('duration, and weighted bodyweight still defaults the weight to 0', () => {
    expect(commitSet(blank, { durationSec: 40, durationLeft: 40, durationRight: 50 }, 'duration', 5, true)).toMatchObject({ durationLeft: 40, durationRight: 50, durationSec: 40 });
    expect(commitSet({ ...blank, repsLeft: 5, repsRight: 6 }, undefined, 'weighted_bodyweight', 5, true)).toMatchObject({ weight: 0, reps: 5 });
  });
  it('without side tracking a side-tracked ghost gives plain reps (no sides copied)', () => {
    const out = commitSet(blank, { weight: 20, reps: 8, repsLeft: 8, repsRight: 9 }, 'weight_reps', 5, false)!;
    expect(out.reps).toBe(8);
    expect(out.repsLeft).toBeUndefined();
  });
  it('commitSides: a stored reps value fills the side the row shows it on; nothing at all leaves reps unset', () => {
    expect(commitSides({ ...blank, repsLeft: 8, reps: 3 }, undefined, 'weight_reps')).toMatchObject({ repsLeft: 8, repsRight: 3, reps: 3 });
    expect(commitSides({ ...blank, repsLeft: 8 }, { weight: 20 }, 'weight_reps').reps).toBeUndefined();
  });
  it('toggleSetComplete passes the flag through', () => {
    const w = workout(0, [we('a', [{ ...blank, id: 's1' }])], { finishedAt: undefined });
    const next = toggleSetComplete(w, w.exercises[0].id, 's1', { weight: 20, reps: 8 }, 'weight_reps', 9, true)!;
    expect(next.exercises[0].sets[0]).toMatchObject({ repsLeft: 8, repsRight: 8, reps: 8, completed: true });
  });
  it('a new set copies the last set’s sides', () => {
    const w = workout(0, [we('a', [side(20, 8, 9, { id: 's1', completed: false })])], { finishedAt: undefined });
    const next = addSet(w, w.exercises[0].id);
    expect(next.exercises[0].sets[1]).toMatchObject({ weight: 20, repsLeft: 8, repsRight: 9, reps: 8, completed: false });
  });
});

describe('existing rules read the weaker side', () => {
  const t = 'weight_reps' as const;
  const old = workout(1000, [we('row', [side(20, 8, 12), side(20, 9, 9)])]);
  it('e1RM, volume and best set use reps = min(left, right)', () => {
    const s = old.exercises[0].sets[0];
    expect(setE1RM(s, t)).toBeCloseTo(estimate1RM(20, 8)!);
    expect(setVolume(s, t)).toBe(160);
    const rec = computeRecords('row', t, [old], false);
    expect(rec.bestSet?.reps).toBe(9);
    expect(rec.bestE1RM).toBeCloseTo(estimate1RM(20, 9)!);
  });
  it('PREVIOUS matching is unchanged and the ghost carries the sides', () => {
    const prev = findPreviousPerformance('row', [old]);
    const rows = previousForRows([{ type: 'normal' }, { type: 'normal' }, { type: 'normal' }], prev?.sets);
    expect(rows.map((r) => r?.id)).toEqual([old.exercises[0].sets[0].id, old.exercises[0].sets[1].id, old.exercises[0].sets[1].id]);
    expect(placeholderFrom(rows[0])).toEqual({ weight: 20, reps: 8, repsLeft: 8, repsRight: 12 });
    expect(pickValues(rows[0]!)).toMatchObject({ repsLeft: 8, repsRight: 12 });
  });
  it('PRs: a stronger side alone is no record', () => {
    const next = workout(2000, [we('row', [side(20, 9, 15)])]);
    expect(detectPRs(next, [old], () => t, false).size).toBe(0);
    const better = workout(3000, [we('row', [side(20, 10, 10)])]);
    expect(detectPRs(better, [old], () => t, false).size).toBe(1);
  });
  it('progression hints use the weaker side', () => {
    const sessions = [[side(20, 12, 12), side(20, 12, 11)]];
    expect(suggestProgression({ sessions, range: { min: 8, max: 12 }, stepKg: 2, tracking: t })?.kind).not.toBe('increase');
    expect(suggestProgression({ sessions: [[side(20, 12, 13), side(20, 12, 12)]], range: { min: 8, max: 12 }, stepKg: 2, tracking: t })?.kind).toBe('increase');
  });
});

describe('set text', () => {
  it('shows both sides, left first', () => {
    expect(formatSet({ weight: 20, reps: 8, repsLeft: 8, repsRight: 9 }, 'weight_reps', 'kg')).toBe('20 kg × 8 / 9');
    expect(formatSet({ weight: 10, reps: 8, repsLeft: 9, repsRight: 8 }, 'weighted_bodyweight', 'kg')).toBe('+10 kg × 9 / 8');
    expect(formatSet({ reps: 8, repsLeft: 8, repsRight: 9 }, 'reps_only', 'kg')).toBe('8 / 9 reps');
    expect(formatSet({ durationSec: 45, durationLeft: 45, durationRight: 50 }, 'duration', 'kg')).toBe('0:45 / 0:50');
    expect(formatSet({ weight: 20, reps: 8 }, 'weight_reps', 'kg')).toBe('20 kg × 8');
    // An unfinished one-sided row has no reps yet.
    expect(formatSet({ weight: 20, repsLeft: 8 }, 'weight_reps', 'kg')).toBe('—');
  });
});

describe('Left vs right', () => {
  const day = (i: number) => i * DAY_MS;
  const sessions = (n: number, left: number, right: number) =>
    Array.from({ length: n }, (_, i) => workout(day(i + 1), [we('row', [side(20, left, right), side(20, left, right)])]));

  it('needs 4 side-tracked sessions; says how many so far', () => {
    expect(sideBalance('row', 'weight_reps', [], false)).toBeUndefined();
    expect(sideBalance('row', 'weight_reps', [workout(1, [we('row', [set(20, 8)])])], false)).toBeUndefined();
    expect(sideBalance('row', 'weight_reps', sessions(3, 8, 9), false)).toEqual({ ready: false, sessions: 3, needed: SIDE_BALANCE_MIN_SESSIONS });
  });
  it('compares total reps per side over the last 8 sessions', () => {
    // 2 older sessions with a big gap, then 8 recent ones at 93 vs 100.
    const old = sessions(2, 5, 10);
    const recent = Array.from({ length: 8 }, (_, i) => workout(day(100 + i), [we('row', [side(20, i < 7 ? 12 : 9, 12.5)])]));
    const b = sideBalance('row', 'weight_reps', [...old, ...recent], false);
    expect(b).toMatchObject({ ready: true, sessions: 8, left: 93, right: 100, weaker: 'left', pct: 7 });
    if (b?.ready) expect(sideBalanceText(b, 'weight_reps')).toBe('Left 7% fewer reps over the last 8 sessions');
  });
  it('right weaker, even, and duration wording', () => {
    const r = sideBalance('row', 'weight_reps', sessions(5, 10, 9), false);
    expect(r).toMatchObject({ weaker: 'right', pct: 10, sessions: 5 });
    const even = sideBalance('row', 'weight_reps', sessions(4, 100, 100).map((w, i) => (i === 0 ? workout(w.startedAt, [we('row', [side(20, 100, 99)])]) : w)), false);
    expect(even).toMatchObject({ ready: true, weaker: undefined, pct: 0 });
    if (even?.ready) expect(sideBalanceText(even, 'weight_reps')).toBe('Left and right even over the last 4 sessions');
    const plank = Array.from({ length: 4 }, (_, i) => workout(day(i), [we('row', [set(undefined, undefined, 'normal', { durationSec: 45, durationLeft: 45, durationRight: 50 })])]));
    const d = sideBalance('row', 'duration', plank, false);
    if (d?.ready) expect(sideBalanceText(d, 'duration')).toBe('Left 10% less time over the last 4 sessions');
    else throw new Error('expected a duration balance');
  });
  it('counts only completed working sets with both sides, in finished workouts', () => {
    const ws = sessions(4, 10, 10);
    ws[0].exercises[0].sets.push(side(20, 1, 10, { type: 'warmup' }), side(20, 1, 10, { completed: false }), set(20, 3));
    ws.push({ ...workout(day(50), [we('row', [side(20, 1, 10)])]), finishedAt: undefined });
    expect(sideBalance('row', 'weight_reps', ws, false)).toMatchObject({ left: 80, right: 80, sessions: 4 });
    // With "count warm-ups" on, the warm-up counts too.
    expect(sideBalance('row', 'weight_reps', ws, true)).toMatchObject({ left: 81, right: 90 });
  });
  it('none for distance & duration', () => {
    expect(sideBalance('row', 'distance_duration', sessions(5, 8, 9), false)).toBeUndefined();
  });
});

describe('backup and CSV', () => {
  it('CSV: side columns at the end, Strong order kept', () => {
    const w = workout(Date.UTC(2026, 0, 5, 10), [we('row', [side(20, 8, 9), set(undefined, undefined, 'normal', { durationSec: 40, durationLeft: 40, durationRight: 45 })])]);
    const ex = new Map<string, Exercise>([['row', { id: 'row', name: 'One Arm Row', bodyPart: 'Back', equipment: 'Dumbbell', trackingType: 'weight_reps', isCustom: false, unilateral: true }]]);
    const [header, a, b] = workoutsToCsv([w], ex, 'kg').trim().split('\n');
    const cols = header.split(',');
    expect(cols.slice(0, 13)).toEqual(['Date', 'Workout Name', 'Duration', 'Exercise Name', 'Set Order', 'Set Type', 'Weight (kg)', 'Reps', 'Distance (m)', 'Seconds', 'RPE', 'Notes', 'Workout Intensity']);
    expect(cols.slice(13)).toEqual(['Reps Left', 'Reps Right', 'Seconds Left', 'Seconds Right']);
    expect(a.split(',').slice(6, 8)).toEqual(['20', '8']);
    expect(a.split(',').slice(13)).toEqual(['8', '9', '', '']);
    expect(b.split(',').slice(13)).toEqual(['', '', '40', '45']);
  });
  it('import drops broken side values, keeps reps the weaker side, and drops a non-boolean flag', () => {
    const raw = {
      format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: 1, templates: [], settings: {},
      exercises: [{ id: 'a', name: 'A', trackingType: 'weight_reps', unilateral: 'yes' }, { id: 'b', name: 'B', trackingType: 'weight_reps', unilateral: true }],
      workouts: [{ id: 'w', startedAt: 1, exercises: [{ id: 'we', exerciseId: 'a', sets: [
        { id: 's1', type: 'normal', completed: true, weight: 20, reps: 9, repsLeft: 8, repsRight: 9 },
        { id: 's2', type: 'normal', completed: true, weight: 20, reps: 7, repsLeft: 'x', repsRight: -1 },
        { id: 's3', type: 'normal', completed: true, weight: 20, reps: 7 },
      ] }] }],
    };
    const v = validateBackup(raw);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const sets = v.backup.workouts[0].exercises[0].sets;
    expect(sets[0]).toMatchObject({ reps: 8, repsLeft: 8, repsRight: 9 });
    expect(sets[1]).toEqual({ id: 's2', type: 'normal', completed: true, weight: 20, reps: 7 });
    expect(sets[2]).toBe(raw.workouts[0].exercises[0].sets[2]);
    expect('unilateral' in v.backup.exercises[0]).toBe(false);
    expect(v.backup.exercises[1].unilateral).toBe(true);
    // An untouched workout is passed through as is.
    expect(sanitizeSetSides(raw.workouts[0].exercises[0].sets[2])).toBe(raw.workouts[0].exercises[0].sets[2]);
  });
});

describe('demo', () => {
  const now = new Date(2026, 8, 25, 20).getTime();
  let n = 0;
  const { workouts } = generateDemoData(now, () => `d${++n}`);
  const ids = ['seed-bent-over-one-arm-row-dumbbell', 'seed-bulgarian-split-squat-dumbbell'];
  it('two single-limb lifts are logged by side recently, with reps = the weaker side', () => {
    for (const id of ids) {
      const sets = workouts.flatMap((w) => w.exercises.filter((x) => x.exerciseId === id).map((x) => ({ w, sets: x.sets }))).flatMap(({ w, sets }) => sets.map((s) => ({ s, ago: (now - w.startedAt) / DAY_MS })));
      const withSides = sets.filter(({ s }) => s.repsLeft !== undefined);
      expect(withSides.length).toBeGreaterThan(20);
      expect(withSides.every(({ ago }) => ago <= DEMO_SIDES_FROM_DAYS)).toBe(true);
      expect(sets.some(({ s, ago }) => ago > DEMO_SIDES_FROM_DAYS && s.repsLeft === undefined)).toBe(true);
      expect(withSides.every(({ s }) => s.reps === Math.min(s.repsLeft!, s.repsRight!))).toBe(true);
    }
  });
  it('a mild imbalance: left weaker on the row, right on the split squat', () => {
    const row = sideBalance(ids[0], 'weight_reps', workouts, false);
    const bss = sideBalance(ids[1], 'weight_reps', workouts, false);
    expect(row).toMatchObject({ ready: true, weaker: 'left' });
    expect(bss).toMatchObject({ ready: true, weaker: 'right' });
    for (const b of [row, bss]) if (b?.ready) expect(b.pct).toBeGreaterThanOrEqual(1), expect(b.pct).toBeLessThanOrEqual(10);
  });
});
