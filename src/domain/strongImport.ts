// Import from Strong: its "Export data" CSV, one row per set. Pure functions;
// the Settings sheet (components/StrongImport.tsx) asks the questions and the
// store saves the result. Imports only add: workouts already in Jim are never
// changed, and importing the same file twice adds nothing the second time.
import type { Exercise, SetType, Settings, Workout, WorkoutExercise, WorkoutSet } from './types';
import { equipmentFromName } from '../db/seed';
import { KG_PER_LB } from './units';
import { STALE_AFTER_MS } from './duration';

type Unit = Settings['unit'];

export interface StrongSet {
  type: SetType;
  /** In the file's weight unit. */
  weight: number;
  reps: number;
  /** In the file's distance unit. */
  distance: number;
  seconds: number;
  rpe?: number;
}

/** Consecutive rows of one exercise in one workout. */
export interface StrongBlock {
  name: string;
  sets: StrongSet[];
  notes: string[];
}

export interface StrongWorkout {
  /** Local start time (ms). */
  startedAt: number;
  durationMs: number;
  name: string;
  note?: string;
  blocks: StrongBlock[];
}

export interface StrongFile {
  workouts: StrongWorkout[];
  /** Set in the header, e.g. "Weight (lb)"; undefined = not stated (Strong's own export). */
  weightUnit?: Unit;
  distanceUnit?: 'km' | 'mi' | 'm';
  /** Sets with nothing done (no reps, seconds or distance): left out. */
  emptySets: number;
  /** Exercise names in the file with how many sets each, most sets first. */
  exercises: { name: string; sets: number }[];
}

export type ParseResult = { ok: true; file: StrongFile } | { ok: false; error: string };

/** RFC 4180-style CSV: quoted fields, doubled quotes, newlines inside quotes, CRLF. */
export function parseCsv(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.length > 1 || row[0] !== '') rows.push(row);
  return rows;
}

/**
 * Strong's dates are local time, "2022-11-15 5:09:30 PM", with a narrow
 * no-break space before AM/PM in recent exports. 24-hour times work too.
 */
export function parseStrongDate(s: string): number | undefined {
  const t = s.replace(/[\u00a0\u202f\u2009]/g, ' ').trim();
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/.exec(t);
  if (!m) return undefined;
  let h = Number(m[4]);
  const ampm = m[7]?.toUpperCase();
  if (ampm) {
    if (h < 1 || h > 12) return undefined;
    h = (h % 12) + (ampm === 'PM' ? 12 : 0);
  }
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), h, Number(m[5]), Number(m[6] ?? 0));
  return Number.isNaN(d.getTime()) ? undefined : d.getTime();
}

/** "1h 42m", "45m", "1h", "50s", "1h 2m 3s" -> ms. Unknown -> 0. */
export function parseStrongDuration(s: string): number {
  let sec = 0;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*([hms])/gi)) {
    const n = Number(m[1]);
    const u = m[2].toLowerCase();
    sec += u === 'h' ? n * 3600 : u === 'm' ? n * 60 : n;
  }
  return Math.round(sec * 1000);
}

const num = (s: string | undefined) => {
  const n = Number((s ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const SET_TYPE_LABELS: Record<string, SetType> = { 'warm up': 'warmup', warmup: 'warmup', 'drop set': 'drop', drop: 'drop', failure: 'failure', normal: 'normal' };

/** Strong's Set Order: a number, W (warm-up), D (drop set) or F (failure). */
function setTypeOf(order: string, typeLabel: string | undefined): SetType {
  const label = typeLabel?.trim().toLowerCase();
  if (label && SET_TYPE_LABELS[label]) return SET_TYPE_LABELS[label];
  const o = order.trim().toUpperCase();
  return o === 'W' ? 'warmup' : o === 'D' ? 'drop' : o === 'F' ? 'failure' : 'normal';
}

function unitIn(header: string): string | undefined {
  return /\(([^)]+)\)/.exec(header)?.[1].trim().toLowerCase();
}

const clean = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

export function parseStrongCsv(text: string): ParseResult {
  const body = text.replace(/^\ufeff/, '');
  const firstLine = body.slice(0, body.search(/\r?\n|$/));
  const delimiter = firstLine.includes(',') ? ',' : firstLine.includes(';') ? ';' : firstLine.includes('\t') ? '\t' : ',';
  const rows = parseCsv(body, delimiter);
  if (rows.length < 2) return { ok: false, error: 'the file has no sets in it.' };
  const header = rows[0].map((h) => h.trim());
  const col = (name: string) => header.findIndex((h) => h.toLowerCase() === name || h.toLowerCase().startsWith(name + ' ('));
  const c = {
    date: col('date'), workout: col('workout name'), duration: col('duration'), exercise: col('exercise name'),
    order: col('set order'), type: col('set type'), weight: col('weight'), reps: col('reps'), distance: col('distance'),
    seconds: col('seconds'), notes: col('notes'), workoutNotes: col('workout notes'), rpe: col('rpe'),
  };
  if (c.date < 0 || c.exercise < 0 || c.reps < 0) {
    return { ok: false, error: 'this doesn’t look like a Strong export (it needs Date, Exercise Name and Reps columns).' };
  }
  const wu = c.weight >= 0 ? unitIn(header[c.weight]) : undefined;
  const weightUnit: Unit | undefined = wu === 'kg' || wu === 'kgs' ? 'kg' : wu === 'lb' || wu === 'lbs' ? 'lb' : undefined;
  const du = c.distance >= 0 ? unitIn(header[c.distance]) : undefined;
  const distanceUnit = du === 'km' ? 'km' : du === 'mi' || du === 'miles' ? 'mi' : du === 'm' || du === 'meters' || du === 'metres' ? 'm' : undefined;

  const byKey = new Map<string, StrongWorkout>();
  const counts = new Map<string, number>();
  let emptySets = 0;
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const get = (i: number) => (i >= 0 ? row[i] ?? '' : '');
    const startedAt = parseStrongDate(get(c.date));
    if (startedAt === undefined) return { ok: false, error: `row ${r + 1} has a date Jim can’t read: “${clean(get(c.date)).slice(0, 40)}”.` };
    const name = clean(get(c.exercise));
    if (!name) continue;
    const workoutName = clean(get(c.workout)) || 'Workout';
    const key = `${startedAt}|${workoutName}`;
    let w = byKey.get(key);
    if (!w) {
      w = { startedAt, durationMs: parseStrongDuration(get(c.duration)), name: workoutName, blocks: [] };
      byKey.set(key, w);
    }
    const wNote = clean(get(c.workoutNotes));
    if (wNote && !w.note) w.note = wNote;
    const set: StrongSet = {
      type: setTypeOf(get(c.order), c.type >= 0 ? get(c.type) : undefined),
      weight: num(get(c.weight)), reps: num(get(c.reps)), distance: num(get(c.distance)), seconds: num(get(c.seconds)),
    };
    const rpe = num(get(c.rpe));
    if (rpe > 0) set.rpe = rpe;
    let block = w.blocks[w.blocks.length - 1];
    if (!block || block.name !== name) {
      block = { name, sets: [], notes: [] };
      w.blocks.push(block);
    }
    const note = clean(get(c.notes));
    if (note && !block.notes.includes(note)) block.notes.push(note);
    if (set.reps <= 0 && set.seconds <= 0 && set.distance <= 0) { emptySets++; continue; }
    block.sets.push(set);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const workouts = [...byKey.values()]
    .map((w) => ({ ...w, blocks: w.blocks.filter((b) => b.sets.length) }))
    .filter((w) => w.blocks.length)
    .sort((a, b) => a.startedAt - b.startedAt);
  if (!workouts.length) return { ok: false, error: 'the file has no completed sets in it.' };
  const exercises = [...counts].map(([name, sets]) => ({ name, sets })).sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name));
  return { ok: true, file: { workouts, weightUnit, distanceUnit, emptySets, exercises } };
}

// ---------------------------------------------------------------- exercises

const key = (s: string) => clean(s).toLowerCase();

/** The exercise with exactly this name (case and spacing ignored), archived ones last. */
export function findByName(name: string, exercises: Exercise[]): Exercise | undefined {
  const k = key(name);
  const hits = exercises.filter((e) => key(e.name) === k);
  return hits.find((e) => !e.archived) ?? hits[0];
}

const STOP = new Set(['the', 'a', 'with', 'and', 'on']);
function tokens(name: string): Set<string> {
  return new Set(
    name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
      .filter((t) => t && !STOP.has(t))
      .map((t) => (t === 'tricep' ? 'triceps' : t === 'bicep' ? 'biceps' : t.length > 3 && t.endsWith('s') && !t.endsWith('ss') && t !== 'triceps' && t !== 'biceps' ? t.slice(0, -1) : t)),
  );
}

/**
 * A likely Jim exercise for a name Jim doesn't have, or undefined. Only a
 * clear winner counts: "Dumbbell Kickback" -> Triceps Kickback (Dumbbell),
 * but "Cable Kickback" (triceps or glutes?) gets no suggestion.
 */
export function suggestExercise(name: string, exercises: Exercise[]): Exercise | undefined {
  const a = tokens(name);
  let best: Exercise | undefined;
  let bestScore = 0;
  let tie = false;
  for (const e of exercises) {
    if (e.archived) continue;
    const b = tokens(e.name);
    let common = 0;
    for (const t of a) if (b.has(t)) common++;
    const score = common / (a.size + b.size - common);
    if (score > bestScore + 1e-9) { best = e; bestScore = score; tie = false; }
    else if (Math.abs(score - bestScore) < 1e-9) tie = true;
  }
  return best && !tie && bestScore >= 0.6 ? best : undefined;
}

const movement = (name: string) => key(name.replace(/\([^)]*\)\s*$/, ''));

/**
 * A new custom exercise for a name. Body part, tracking and muscles come from
 * a built-in exercise with the same movement in another variant, e.g. "Wrist
 * Curl (Dumbbell)" from Wrist Curl (Barbell); otherwise Other, weight & reps.
 */
export function newExerciseFor(name: string, exercises: Exercise[]): Omit<Exercise, 'id' | 'isCustom'> {
  const mv = movement(name);
  const twin = exercises.find((e) => !e.isCustom && movement(e.name) === mv);
  return {
    name: clean(name),
    bodyPart: twin?.bodyPart ?? 'Other',
    equipment: equipmentFromName(name),
    trackingType: twin?.trackingType ?? 'weight_reps',
    primaryMuscles: twin?.primaryMuscles ? [...twin.primaryMuscles] : [],
    secondaryMuscles: twin?.secondaryMuscles ? [...twin.secondaryMuscles] : [],
  };
}

/** What a Strong exercise name becomes: an exercise already in Jim, or a new one with this name. */
export type ExerciseChoice = { kind: 'existing'; exerciseId: string } | { kind: 'new'; name: string };

/** Starting choices: exact name matches, then clear suggestions, else a new exercise with Strong's name. */
export function defaultChoices(file: StrongFile, exercises: Exercise[]): Map<string, ExerciseChoice> {
  const out = new Map<string, ExerciseChoice>();
  for (const { name } of file.exercises) {
    const hit = findByName(name, exercises) ?? suggestExercise(name, exercises);
    out.set(name, hit ? { kind: 'existing', exerciseId: hit.id } : { kind: 'new', name });
  }
  return out;
}

// ---------------------------------------------------------------- weights

export function toKg(value: number, unit: Unit): number {
  return unit === 'lb' ? Math.round(value * KG_PER_LB * 1000) / 1000 : value;
}

function distanceToM(value: number, fileUnit: StrongFile['distanceUnit'], weightUnit: Unit): number {
  // Strong doesn't name the distance unit: assume the one that goes with the weight unit.
  const u = fileUnit ?? (weightUnit === 'lb' ? 'mi' : 'km');
  return Math.round(u === 'm' ? value : u === 'mi' ? value * 1609.344 : value * 1000);
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export type UnitCheck = { ok: true } | { ok: false; likely: Unit; reason: string };

const fmt = (n: number) => String(Math.round(n * 10) / 10);
const BIG_LIFTS = ['seed-bench-press-barbell', 'seed-squat-barbell', 'seed-deadlift-barbell', 'seed-overhead-press-barbell'];

/**
 * Do the file's weights make sense read as `unit`? First compares exercises
 * that are both in the file and in Jim's history (about 2.2 times off = the
 * other unit); with no overlap, falls back to what's humanly plausible for
 * the big barbell lifts.
 */
export function checkWeightUnit(
  file: StrongFile, choices: Map<string, ExerciseChoice>, unit: Unit, history: Workout[], exercises: Exercise[],
): UnitCheck {
  const other: Unit = unit === 'kg' ? 'lb' : 'kg';
  const nameOf = (id: string) => exercises.find((e) => e.id === id)?.name ?? 'an exercise';
  const fileSets = new Map<string, number[]>();
  for (const w of file.workouts) for (const b of w.blocks) {
    const ch = choices.get(b.name);
    if (ch?.kind !== 'existing') continue;
    for (const s of b.sets) if (s.weight > 0 && s.type !== 'warmup') {
      const list = fileSets.get(ch.exerciseId) ?? [];
      list.push(s.weight);
      fileSets.set(ch.exerciseId, list);
    }
  }
  const jimSets = new Map<string, number[]>();
  for (const w of history) for (const we of w.exercises) {
    if (!fileSets.has(we.exerciseId)) continue;
    for (const s of we.sets) if (s.completed && s.type !== 'warmup' && (s.weight ?? 0) > 0) {
      const list = jimSets.get(we.exerciseId) ?? [];
      list.push(s.weight!);
      jimSets.set(we.exerciseId, list);
    }
  }
  const pairs = [...jimSets]
    .filter(([id, js]) => js.length >= 3 && (fileSets.get(id)?.length ?? 0) >= 3)
    .map(([id, js]) => ({ id, n: js.length + fileSets.get(id)!.length, file: median(fileSets.get(id)!), jimKg: median(js) }));
  if (pairs.length) {
    const ratio = median(pairs.map((p) => toKg(p.file, unit) / p.jimKg));
    // Read as kg but really lb: about 2.2 times too heavy. Read as lb but really kg: about 0.45.
    const off = unit === 'kg' ? ratio > 1.8 && ratio < 2.8 : ratio > 0.36 && ratio < 0.56;
    if (!off) return { ok: true };
    const p = pairs.sort((a, b) => b.n - a.n)[0];
    const jimShown = unit === 'kg' ? p.jimKg : p.jimKg / KG_PER_LB;
    return {
      ok: false, likely: other,
      reason: `Read as ${unit}, your ${nameOf(p.id)} sets in this file are around ${fmt(p.file)} ${unit}, but in Jim they’re around ${fmt(jimShown)} ${unit}. That’s about ${fmt(unit === 'kg' ? ratio : 1 / ratio)} times off, the difference between kg and lb.`,
    };
  }
  for (const id of BIG_LIFTS) {
    const ws = fileSets.get(id);
    if (!ws || ws.length < 3) continue;
    const m = median(ws);
    if (unit === 'kg' && m > 200) {
      return { ok: false, likely: 'lb', reason: `Read as kg, your typical ${nameOf(id)} set in this file is ${fmt(m)} kg. That would be elite strength, so the file may be in lb.` };
    }
    if (unit === 'lb' && m < 45) {
      return { ok: false, likely: 'kg', reason: `Read as lb, your typical ${nameOf(id)} set in this file is ${fmt(m)} lb, less than an empty 45 lb barbell, so the file may be in kg.` };
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------- building workouts

export interface ImportPlan {
  workouts: Workout[];
  newExercises: Exercise[];
  sets: number;
  /** Imported from this file before (same start time and name). */
  alreadyImported: number;
  /** Overlap a workout already logged in Jim: left out, so nothing is doubled. */
  overlapping: number;
  /** Strong's timer was left running (or there was none): length estimated from the sets. */
  estimatedLength: number;
}

const DEFAULT_MS_PER_SET = 3 * 60_000;
const setCount = (w: StrongWorkout) => w.blocks.reduce((n, b) => n + b.sets.length, 0);

/**
 * How long each workout took. Strong keeps running until "Finish", so a
 * workout left open reads 5 or 30 hours. Like Jim's own forgotten-workout
 * rule, 3 hours or more (or no time at all) doesn't count: such a workout
 * gets the person's usual time per set from the rest of the file instead.
 */
export function strongDurations(file: StrongFile): { ms: number; estimated: boolean }[] {
  const ok = (w: StrongWorkout) => w.durationMs > 0 && w.durationMs < STALE_AFTER_MS;
  const paces = file.workouts.filter(ok).map((w) => w.durationMs / setCount(w));
  const pace = paces.length >= 3 ? median(paces) : DEFAULT_MS_PER_SET;
  return file.workouts.map((w) =>
    ok(w) ? { ms: w.durationMs, estimated: false } : { ms: Math.round((setCount(w) * pace) / 60_000) * 60_000 || 60_000, estimated: true },
  );
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** Stable ID, so importing the same file again finds the workout already there. */
export function strongWorkoutId(w: Pick<StrongWorkout, 'startedAt' | 'name'>): string {
  return `strong-${w.startedAt}-${slug(w.name) || 'workout'}`;
}

/**
 * Turn the file into Jim workouts, given what each exercise name becomes and
 * the file's weight unit. Exercises chosen as new are created once each (or
 * reuse a Jim exercise that already has that name). Consecutive blocks that
 * land on the same Jim exercise become one, sets in file order.
 */
export function buildImport(
  file: StrongFile, choices: Map<string, ExerciseChoice>, unit: Unit, existing: { workouts: Workout[]; exercises: Exercise[] }, newId: () => string,
): ImportPlan {
  const newExercises: Exercise[] = [];
  const all = [...existing.exercises];
  const idFor = new Map<string, string>();
  for (const { name } of file.exercises) {
    const ch = choices.get(name) ?? { kind: 'new' as const, name };
    if (ch.kind === 'existing' && all.some((e) => e.id === ch.exerciseId)) { idFor.set(name, ch.exerciseId); continue; }
    const newName = ch.kind === 'new' && clean(ch.name) ? ch.name : name;
    let ex = findByName(newName, all);
    if (!ex) {
      ex = { ...newExerciseFor(newName, existing.exercises), id: newId(), isCustom: true };
      newExercises.push(ex);
      all.push(ex);
    }
    idFor.set(name, ex.id);
  }
  const tracking = new Map(all.map((e) => [e.id, e.trackingType]));
  const ids = new Set(existing.workouts.map((w) => w.id));
  const spans = existing.workouts.filter((w) => !w.id.startsWith('strong-')).map((w) => [w.startedAt, w.finishedAt ?? w.startedAt] as const);
  const workouts: Workout[] = [];
  let alreadyImported = 0;
  let overlapping = 0;
  let estimatedLength = 0;
  let sets = 0;
  const durations = strongDurations(file);
  file.workouts.forEach((sw, wi) => {
    const id = strongWorkoutId(sw);
    if (ids.has(id)) { alreadyImported++; return; }
    const durationMs = durations[wi].ms;
    const end = sw.startedAt + Math.max(durationMs, 60_000);
    if (spans.some(([s, e]) => s < end && sw.startedAt < Math.max(e, s + 60_000))) { overlapping++; return; }
    ids.add(id);
    if (durations[wi].estimated) estimatedLength++;
    const total = sw.blocks.reduce((n, b) => n + b.sets.length, 0);
    let done = 0;
    const exercises: WorkoutExercise[] = [];
    for (const b of sw.blocks) {
      const exerciseId = idFor.get(b.name)!;
      let we = exercises[exercises.length - 1];
      if (!we || we.exerciseId !== exerciseId) {
        we = { id: `${id}-e${exercises.length}`, exerciseId, order: exercises.length, sets: [] };
        exercises.push(we);
      }
      if (b.notes.length) we.sessionNote = [we.sessionNote, ...b.notes].filter(Boolean).join('\n');
      const t = tracking.get(exerciseId);
      for (const s of b.sets) {
        done++;
        const set: WorkoutSet = {
          id: `${we.id}-s${we.sets.length}`, type: s.type, completed: true,
          // Spread over the workout, in order: PRs and "previous" read sets by completion time.
          completedAt: sw.startedAt + Math.round((durationMs * done) / (total + 1)),
        };
        const kg = toKg(Math.abs(s.weight), unit);
        if (kg > 0 || t === 'weight_reps' || t === 'weighted_bodyweight' || t === 'assisted_bodyweight') set.weight = kg;
        if (s.reps > 0) set.reps = Math.round(s.reps);
        if (s.seconds > 0) set.durationSec = Math.round(s.seconds);
        if (s.distance > 0) set.distanceM = distanceToM(s.distance, file.distanceUnit, unit);
        if (s.rpe !== undefined) set.rpe = s.rpe;
        we.sets.push(set);
        sets++;
      }
    }
    workouts.push({
      id, name: sw.name, startedAt: sw.startedAt, finishedAt: sw.startedAt + durationMs, exercises,
      ...(sw.note ? { note: sw.note } : {}),
    });
  });
  return { workouts, newExercises, sets, alreadyImported, overlapping, estimatedLength };
}
