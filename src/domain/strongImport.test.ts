import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES } from '../db/seed';
import type { Workout } from './types';
import {
  buildImport, checkWeightUnit, defaultChoices, newExerciseFor, parseCsv, parseStrongCsv, parseStrongDate, parseStrongDuration,
  strongDurations, strongWorkoutId, suggestExercise, type ExerciseChoice, type StrongFile,
} from './strongImport';

const NNBSP = '\u202f';
const HEADER = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE';
const row = (date: string, workout: string, dur: string, ex: string, order: string, w: number, reps: number, notes = '') =>
  `${date},"${workout}",${dur},"${ex}",${order},${w.toFixed(1)},${reps.toFixed(1)},0,0.0,"${notes}","",`;

/** The shape of a real Strong export: narrow spaces before PM, set numbers restarting, D and W sets, empty sets. */
const SAMPLE = [
  HEADER,
  row(`2022-11-15 5:09:30${NNBSP}PM`, 'Push', '1h 42m', 'Bench Press (Barbell)', 'W', 20, 10),
  row(`2022-11-15 5:09:30${NNBSP}PM`, 'Push', '1h 42m', 'Bench Press (Barbell)', '1', 50, 9, 'Felt strong'),
  row(`2022-11-15 5:09:30${NNBSP}PM`, 'Push', '1h 42m', 'Bench Press (Barbell)', '2', 50, 7),
  row(`2022-11-15 5:09:30${NNBSP}PM`, 'Push', '1h 42m', 'Bench Press (Barbell)', '3', 0, 0),
  row(`2022-11-15 5:09:30${NNBSP}PM`, 'Push', '1h 42m', 'Lateral Raise (Dumbbell)', '1', 5, 15),
  row(`2022-11-15 5:09:30${NNBSP}PM`, 'Push', '1h 42m', 'Lateral Raise (Dumbbell)', 'D', 4, 10),
  row(`2022-11-15 5:09:30${NNBSP}PM`, 'Push', '1h 42m', 'Incline Bench Press (Barbell)', '1', 0, 0),
  row(`2022-11-17 6:00:00${NNBSP}AM`, 'Arms', '45m', 'Dumbbell Kickback', '1', 8, 12),
  row(`2022-11-17 6:00:00${NNBSP}AM`, 'Arms', '45m', 'Dumbbell Kickback', '2', 8, 10),
  row(`2022-11-17 6:00:00${NNBSP}AM`, 'Arms', '45m', 'Dumbbell Kickback', '1', 6, 12),
  row(`2022-11-17 6:00:00${NNBSP}AM`, 'Arms', '45m', 'Trap Bar Shrugs', '1', 60, 12),
  row(`2022-11-17 6:00:00${NNBSP}AM`, 'Arms', '45m', 'Seated Palms Up Wrist Curl (Dumbbell)', '1', 10, 15),
  row(`2022-11-17 6:00:00${NNBSP}AM`, 'Arms', '45m', 'Front Raise (Plate)', '1', 10, 12),
].join('\n') + '\n';

let counter = 0;
const ids = () => `id-${++counter}`;
const parse = (text = SAMPLE): StrongFile => {
  const r = parseStrongCsv(text);
  if (!r.ok) throw new Error(r.error);
  return r.file;
};
const seed = (name: string) => SEED_EXERCISES.find((e) => e.name === name)!;

describe('reading the file', () => {
  it('reads dates with a narrow no-break space, AM/PM and 24-hour times as local time', () => {
    expect(parseStrongDate(`2022-11-15 5:09:30${NNBSP}PM`)).toBe(new Date(2022, 10, 15, 17, 9, 30).getTime());
    expect(parseStrongDate('2022-11-15 12:05:00 AM')).toBe(new Date(2022, 10, 15, 0, 5, 0).getTime());
    expect(parseStrongDate('2022-11-15 12:05:00 PM')).toBe(new Date(2022, 10, 15, 12, 5, 0).getTime());
    expect(parseStrongDate('2022-11-15 17:09:30')).toBe(new Date(2022, 10, 15, 17, 9, 30).getTime());
    expect(parseStrongDate('15/11/2022')).toBeUndefined();
  });

  it('reads durations', () => {
    expect(parseStrongDuration('1h 42m')).toBe(102 * 60_000);
    expect(parseStrongDuration('45m')).toBe(45 * 60_000);
    expect(parseStrongDuration('1h')).toBe(3_600_000);
    expect(parseStrongDuration('')).toBe(0);
  });

  it('parses quoted CSV fields with commas, quotes and newlines', () => {
    expect(parseCsv('a,"b, c","say ""hi""","two\nlines"\r\nx,y,z,w\n')).toEqual([['a', 'b, c', 'say "hi"', 'two\nlines'], ['x', 'y', 'z', 'w']]);
  });

  it('groups sets into workouts and exercises, keeps set types, skips empty sets', () => {
    const f = parse();
    expect(f.workouts).toHaveLength(2);
    const [push, arms] = f.workouts;
    expect(push.name).toBe('Push');
    expect(push.durationMs).toBe(102 * 60_000);
    expect(push.blocks.map((b) => b.name)).toEqual(['Bench Press (Barbell)', 'Lateral Raise (Dumbbell)']);
    expect(push.blocks[0].sets.map((s) => s.type)).toEqual(['warmup', 'normal', 'normal']);
    expect(push.blocks[0].notes).toEqual(['Felt strong']);
    expect(push.blocks[1].sets.map((s) => s.type)).toEqual(['normal', 'drop']);
    // Set numbers restarting (1, 2, 1) is still one run of the exercise: no set is lost.
    expect(arms.blocks[0].sets.map((s) => s.reps)).toEqual([12, 10, 12]);
    expect(f.emptySets).toBe(2);
    expect(f.weightUnit).toBeUndefined();
    expect(f.exercises.find((e) => e.name === 'Incline Bench Press (Barbell)')).toBeUndefined();
  });

  it('reads the unit from a header like "Weight (lb)", semicolons and a byte order mark', () => {
    const text = '\ufeffDate;Workout Name;Duration;Exercise Name;Set Order;Weight (lb);Reps\n2023-01-02 10:00:00;Legs;1h;Squat (Barbell);1;225;5\n';
    const f = parse(text);
    expect(f.weightUnit).toBe('lb');
    expect(f.workouts[0].blocks[0].sets[0].weight).toBe(225);
  });

  it('refuses files that are not Strong exports, or have a bad date', () => {
    expect(parseStrongCsv('{"format":"jim"}').ok).toBe(false);
    expect(parseStrongCsv('name,age\nbob,3\n').ok).toBe(false);
    const bad = parseStrongCsv(`${HEADER}\nyesterday,"Push",1h,"Bench Press (Barbell)",1,50,5,0,0,,,\n`);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/row 2/);
  });
});

describe('exercises', () => {
  it('matches exact names and suggests only clear winners', () => {
    expect(suggestExercise('Dumbbell Kickback', SEED_EXERCISES)?.name).toBe('Triceps Kickback (Dumbbell)');
    expect(suggestExercise('Lat Pulldown (Single Arm)', SEED_EXERCISES)?.name).toBe('Single Arm Lat Pulldown (Cable)');
    // Triceps or glutes? No guess.
    expect(suggestExercise('Cable Kickback', SEED_EXERCISES)).toBeUndefined();
    const choices = defaultChoices(parse(), SEED_EXERCISES);
    expect(choices.get('Bench Press (Barbell)')).toEqual({ kind: 'existing', exerciseId: seed('Bench Press (Barbell)').id });
    expect(choices.get('Front Raise (Plate)')).toEqual({ kind: 'new', name: 'Front Raise (Plate)' });
  });

  it('gives a new exercise the body part and muscles of the same movement', () => {
    const e = newExerciseFor('Wrist Curl (Dumbbell)', SEED_EXERCISES);
    const twin = seed('Wrist Curl (Barbell)');
    expect(e).toMatchObject({ name: 'Wrist Curl (Dumbbell)', bodyPart: twin.bodyPart, equipment: 'Dumbbell', trackingType: 'weight_reps', primaryMuscles: twin.primaryMuscles });
    expect(newExerciseFor('Zercher Carry Thing', SEED_EXERCISES)).toMatchObject({ bodyPart: 'Other', equipment: 'Other' });
  });
});

/** The choices from the first real import: kettlebell upright rows become barbell, plate raises dumbbell, and so on. */
function realChoices(f: StrongFile): Map<string, ExerciseChoice> {
  const c = defaultChoices(f, SEED_EXERCISES);
  c.set('Trap Bar Shrugs', { kind: 'existing', exerciseId: seed('Shrug (Barbell)').id });
  c.set('Front Raise (Plate)', { kind: 'existing', exerciseId: seed('Front Raise (Dumbbell)').id });
  c.set('Seated Palms Up Wrist Curl (Dumbbell)', { kind: 'new', name: 'Wrist Curl (Dumbbell)' });
  return c;
}

describe('building workouts', () => {
  it('makes finished Jim workouts in kg, with set types, notes and the chosen exercises', () => {
    const f = parse();
    const plan = buildImport(f, realChoices(f), 'kg', { workouts: [], exercises: SEED_EXERCISES }, ids);
    expect(plan.workouts).toHaveLength(2);
    expect(plan.sets).toBe(11);
    const push = plan.workouts[0];
    expect(push.id).toBe(strongWorkoutId(f.workouts[0]));
    expect(push.finishedAt! - push.startedAt).toBe(102 * 60_000);
    const bench = push.exercises[0];
    expect(bench.exerciseId).toBe(seed('Bench Press (Barbell)').id);
    expect(bench.sessionNote).toBe('Felt strong');
    expect(bench.sets.map((s) => [s.type, s.weight, s.reps, s.completed])).toEqual([['warmup', 20, 10, true], ['normal', 50, 9, true], ['normal', 50, 7, true]]);
    const times = push.exercises.flatMap((we) => we.sets.map((s) => s.completedAt!));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeGreaterThan(push.startedAt);
    expect(times[times.length - 1]).toBeLessThan(push.finishedAt!);
    const arms = plan.workouts[1];
    expect(arms.exercises.map((we) => we.exerciseId)).toEqual([
      seed('Triceps Kickback (Dumbbell)').id, seed('Shrug (Barbell)').id, plan.newExercises[0].id, seed('Front Raise (Dumbbell)').id,
    ]);
    expect(plan.newExercises.map((e) => e.name)).toEqual(['Wrist Curl (Dumbbell)']);
    expect(plan.newExercises[0].isCustom).toBe(true);
  });

  it('converts lb to kg', () => {
    const f = parse();
    const plan = buildImport(f, realChoices(f), 'lb', { workouts: [], exercises: SEED_EXERCISES }, ids);
    expect(plan.workouts[0].exercises[0].sets[1].weight).toBeCloseTo(22.68, 2);
  });

  it('adds nothing the second time, and never doubles a workout already logged in Jim', () => {
    const f = parse();
    const first = buildImport(f, realChoices(f), 'kg', { workouts: [], exercises: SEED_EXERCISES }, ids);
    const exercises = [...SEED_EXERCISES, ...first.newExercises];
    const again = buildImport(f, realChoices(f), 'kg', { workouts: first.workouts, exercises }, ids);
    expect(again).toMatchObject({ workouts: [], newExercises: [], alreadyImported: 2, overlapping: 0 });

    const logged: Workout = { id: 'mine', name: 'Arms', startedAt: f.workouts[1].startedAt + 10 * 60_000, finishedAt: f.workouts[1].startedAt + 70 * 60_000, exercises: [] };
    const withMine = buildImport(f, realChoices(f), 'kg', { workouts: [logged], exercises: SEED_EXERCISES }, ids);
    expect(withMine.workouts.map((w) => w.name)).toEqual(['Push']);
    expect(withMine.overlapping).toBe(1);
  });

  it('reuses a Jim exercise that already has the new name', () => {
    const f = parse();
    const mine = { ...newExerciseFor('Wrist Curl (Dumbbell)', SEED_EXERCISES), id: 'my-wrist-curl', isCustom: true };
    const plan = buildImport(f, realChoices(f), 'kg', { workouts: [], exercises: [...SEED_EXERCISES, mine] }, ids);
    expect(plan.newExercises).toEqual([]);
    expect(plan.workouts[1].exercises[2].exerciseId).toBe('my-wrist-curl');
  });
});

describe('workout length', () => {
  const lengths = (durs: string[]) =>
    strongDurations(parse([HEADER, ...durs.flatMap((d, i) => [1, 2, 3, 4].map((k) => row(`2023-04-${String(10 + i)} 6:00:00 PM`, 'Pull', d, 'Lat Pulldown (Cable)', String(k), 50, 10)))].join('\n')));

  it('keeps real lengths, and estimates a timer left running from the usual time per set', () => {
    // 4 sets each: 40, 48 and 60 minutes = 12 minutes a set; the 32-hour one gets 4 x 12.
    expect(lengths(['40m', '48m', '1h', '32h 53m', '0m'])).toEqual([
      { ms: 40 * 60_000, estimated: false }, { ms: 48 * 60_000, estimated: false }, { ms: 60 * 60_000, estimated: false },
      { ms: 48 * 60_000, estimated: true }, { ms: 48 * 60_000, estimated: true },
    ]);
  });

  it('falls back to 3 minutes a set when the file has too few real lengths', () => {
    expect(lengths(['5h', '2h'])).toEqual([{ ms: 12 * 60_000, estimated: true }, { ms: 120 * 60_000, estimated: false }]);
  });

  it('builds the estimated length into the workout, with sets spread inside it', () => {
    const f = parse([HEADER, ...[1, 2, 3].map((k) => row('2023-04-10 6:00:00 PM', 'Pull', '20h', 'Lat Pulldown (Cable)', String(k), 50, 10))].join('\n'));
    const plan = buildImport(f, defaultChoices(f, SEED_EXERCISES), 'kg', { workouts: [], exercises: SEED_EXERCISES }, ids);
    const w = plan.workouts[0];
    expect(plan.estimatedLength).toBe(1);
    expect(w.finishedAt! - w.startedAt).toBe(9 * 60_000);
    expect(Math.max(...w.exercises[0].sets.map((s) => s.completedAt!))).toBeLessThan(w.finishedAt!);
  });
});

describe('weight unit sense check', () => {
  const benchFile = (weights: number[]) =>
    parse([HEADER, ...weights.map((w, i) => row(`2023-03-0${1 + i} 6:00:00 PM`, 'Push', '1h', 'Bench Press (Barbell)', '1', w, 5))].join('\n'));
  const jimBench = (kg: number[]): Workout[] => kg.map((w, i) => ({
    id: `j${i}`, name: 'Push', startedAt: Date.UTC(2025, 0, 1 + i), finishedAt: Date.UTC(2025, 0, 1 + i) + 3_600_000,
    exercises: [{ id: `je${i}`, exerciseId: seed('Bench Press (Barbell)').id, order: 0, sets: [{ id: `js${i}`, type: 'normal', weight: w, reps: 5, completed: true }] }],
  }));
  const check = (f: StrongFile, unit: 'kg' | 'lb', history: Workout[] = []) => checkWeightUnit(f, defaultChoices(f, SEED_EXERCISES), unit, history, SEED_EXERCISES);

  it('is quiet when the numbers line up with Jim', () => {
    expect(check(benchFile([60, 62.5, 65]), 'kg', jimBench([70, 70, 72.5]))).toEqual({ ok: true });
  });

  it('asks when the file reads about 2.2 times heavier than Jim (lb read as kg)', () => {
    const r = check(benchFile([135, 140, 145]), 'kg', jimBench([62.5, 65, 65]));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.likely).toBe('lb');
      expect(r.reason).toMatch(/Bench Press \(Barbell\)/);
    }
  });

  it('asks when kg numbers are read as lb', () => {
    const r = check(benchFile([60, 62.5, 65]), 'lb', jimBench([60, 62.5, 65]));
    expect(r).toMatchObject({ ok: false, likely: 'kg' });
  });

  it('with no history, flags implausible big lifts only', () => {
    expect(check(benchFile([225, 230, 235]), 'kg')).toMatchObject({ ok: false, likely: 'lb' });
    expect(check(benchFile([30, 35, 40]), 'lb')).toMatchObject({ ok: false, likely: 'kg' });
    expect(check(benchFile([50, 50, 55]), 'kg')).toEqual({ ok: true });
    expect(check(benchFile([135, 140, 145]), 'lb')).toEqual({ ok: true });
  });
});
