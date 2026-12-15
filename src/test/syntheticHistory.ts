// Synthetic training histories for the "What works for you" validation
// harness (docs/feature-plan.md, Phase 10A). Test support only: nothing in the
// app imports it.
//
// An upper/lower split four days a week on real seed exercises. Each lift has
// a true 1RM that climbs at a monthly rate which slows over time; every
// session's top set is that 1RM times session noise (3–5% per lift), worked
// back to a weight for the block's reps and rounded to 2.5 kg. Volume (sets
// per exercise) and rep ranges change in 4-week blocks; the history has a
// break, a few sick days, skipped sessions, short weeks and two weeks at a
// second gym whose machines read 15% heavier.
//
// Workouts start in the morning (07:00), around midday (13:00) or in the
// evening (18:00); the times come from their own random stream, so adding them
// (Phase 10B) left every other value of a seed's history unchanged.
//
// Planted effects:
// - dose: a muscle group's lifts progress faster at one volume level;
// - heavy: one lift progresses faster in blocks of heavy sets;
// - morning: every session in a morning workout performs this many percent
//   better than the lift's true strength (a good-day effect).
// With no plant the data has no effect at all (a null dataset).
import type { DayNote, Exercise, SetType, Workout, WorkoutExercise, WorkoutSet } from '../domain/types';
import { estimate1RM } from '../domain/records';
import { SEED_BY_ID } from '../db/seed';
import { mulberry32, shuffleInPlace, type Rng } from '../lib/analysis/random';

export type VolumeGroup = 'chest' | 'back' | 'shoulders' | 'arms' | 'quads' | 'hams';
export type SynthRange = 'heavy' | 'moderate' | 'light';

export interface SyntheticOptions {
  seed: number;
  /** History length (default 14). */
  months?: number;
  /** Default 13 Dec 2026, 12:00 local. */
  now?: number;
  /** Session noise (sd of ln) is drawn per lift from this range (default 3–5%). */
  noise?: [number, number];
  /** Volume levels are sets per exercise per session (default 2, 3, 5). */
  setsPerLevel?: [number, number, number];
  plant?: {
    dose?: { group: VolumeGroup; level: 0 | 1 | 2; bonus: number };
    heavy?: { exercise: string; bonus: number };
    /** Percent better in workouts started before 12:00. */
    morning?: number;
  };
  /** Gym ID prefix etc. are fixed; set to false for a history without a second gym. */
  travel?: boolean;
}

export interface SyntheticHistory {
  workouts: Workout[];
  exercises: Map<string, Exercise>;
  dayNotes: DayNote[];
  now: number;
  /** Seed exercise ID by name, for the lifts used. */
  idOf: (name: string) => string;
  /** Per 28-day block: volume level per group and rep range per lift name. */
  blocks: { levels: Record<VolumeGroup, number>; ranges: Record<string, SynthRange> }[];
}

interface Lift {
  name: string;
  group: VolumeGroup;
  /** Starting 1RM (kg). */
  start: number;
  /** 'compound' cycles heavy / moderate blocks; 'accessory' moderate, moderate, light; 'light' is always 15–25 reps. */
  style: 'compound' | 'accessory' | 'light';
  barbell?: boolean;
}

const LIFTS: Lift[] = [
  { name: 'Bench Press (Barbell)', group: 'chest', start: 80, style: 'compound', barbell: true },
  { name: 'Incline Bench Press (Dumbbell)', group: 'chest', start: 30, style: 'compound' },
  { name: 'Chest Press (Machine)', group: 'chest', start: 75, style: 'accessory' },
  { name: 'Bent Over Row (Barbell)', group: 'back', start: 75, style: 'compound', barbell: true },
  { name: 'Lat Pulldown (Cable)', group: 'back', start: 70, style: 'accessory' },
  { name: 'Overhead Press (Barbell)', group: 'shoulders', start: 50, style: 'compound', barbell: true },
  { name: 'Lateral Raise (Dumbbell)', group: 'shoulders', start: 14, style: 'light' },
  { name: 'Bicep Curl (Barbell)', group: 'arms', start: 40, style: 'accessory' },
  { name: 'Triceps Pushdown (Cable - Straight Bar)', group: 'arms', start: 40, style: 'accessory' },
  { name: 'Squat (Barbell)', group: 'quads', start: 110, style: 'compound', barbell: true },
  { name: 'Leg Press', group: 'quads', start: 180, style: 'compound' },
  { name: 'Leg Extension (Machine)', group: 'quads', start: 70, style: 'accessory' },
  { name: 'Romanian Deadlift (Barbell)', group: 'hams', start: 110, style: 'compound', barbell: true },
  { name: 'Seated Leg Curl (Machine)', group: 'hams', start: 60, style: 'accessory' },
];

/** Weekday (Monday = 0) → the lifts of that day. */
const DAYS: [number, string, string[]][] = [
  [0, 'Upper A', ['Bench Press (Barbell)', 'Bent Over Row (Barbell)', 'Overhead Press (Barbell)', 'Bicep Curl (Barbell)', 'Lateral Raise (Dumbbell)']],
  [1, 'Lower A', ['Squat (Barbell)', 'Leg Press', 'Leg Extension (Machine)', 'Romanian Deadlift (Barbell)']],
  [3, 'Upper B', ['Incline Bench Press (Dumbbell)', 'Lat Pulldown (Cable)', 'Chest Press (Machine)', 'Triceps Pushdown (Cable - Straight Bar)', 'Lateral Raise (Dumbbell)']],
  [4, 'Lower B', ['Squat (Barbell)', 'Leg Press', 'Leg Extension (Machine)', 'Seated Leg Curl (Machine)']],
];

const GROUPS: VolumeGroup[] = ['chest', 'back', 'shoulders', 'arms', 'quads', 'hams'];
const GYM_SPECIFIC = new Set(['Machine', 'Cable', 'Smith Machine']);
export const SYNTH_HOME_GYM = 'syn-gym-home';
export const SYNTH_TRAVEL_GYM = 'syn-gym-travel';
/** The travel gym's machines read this much heavier (you lift a smaller number there). */
export const SYNTH_TRAVEL_FACTOR = 1.15;
export const SYNTH_NOW = new Date(2026, 11, 13, 12).getTime();
/** Shares of workouts started at 07:00 and 13:00; the rest start at 18:00. */
export const SYNTH_MORNING_SHARE = 0.3;
export const SYNTH_MIDDAY_SHARE = 0.15;
const DAY = 86_400_000;

function normal(rng: Rng): number {
  const u = Math.max(rng(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** Balanced sequence: shuffled cycles of `items`, cut to `n`. */
function cycles<T>(items: readonly T[], n: number, rng: Rng): T[] {
  const out: T[] = [];
  while (out.length < n) out.push(...shuffleInPlace([...items], rng));
  return out.slice(0, n);
}

const roundTo = (x: number, step: number) => Math.max(step, Math.round(x / step) * step);

function repsFor(range: SynthRange, style: Lift['style'], rng: Rng): number {
  if (range === 'heavy') return 3 + Math.floor(rng() * 3);
  if (range === 'light') return style === 'light' ? 15 + Math.floor(rng() * 11) : 15 + Math.floor(rng() * 4);
  return style === 'compound' ? 6 + Math.floor(rng() * 5) : 8 + Math.floor(rng() * 5);
}

export function syntheticHistory(opts: SyntheticOptions): SyntheticHistory {
  const rng = mulberry32(opts.seed);
  // Start times have their own stream, so they don't shift any other draw.
  const timeRng = mulberry32(opts.seed ^ 0x5bd1e995);
  const now = opts.now ?? SYNTH_NOW;
  const months = opts.months ?? 14;
  const [nLo, nHi] = opts.noise ?? [0.03, 0.05];
  const setsPerLevel = opts.setsPerLevel ?? [2, 3, 5];
  let idn = 0;
  const newId = (p: string) => `syn${opts.seed}-${p}${++idn}`;

  const byName = new Map([...SEED_BY_ID.values()].map((e) => [e.name, e]));
  const idOf = (name: string) => {
    const e = byName.get(name);
    if (!e) throw new Error(`No seed exercise named ${name}`);
    return e.id;
  };
  const exercises = new Map<string, Exercise>();
  for (const l of LIFTS) exercises.set(idOf(l.name), byName.get(l.name)!);

  // Start on a Monday about `months` before now.
  const start = new Date(now - Math.round(months * 30.44) * DAY);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const dateOf = (offset: number) => {
    const d = new Date(start);
    d.setDate(d.getDate() + offset);
    return d;
  };
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  let totalDays = 0;
  while (dateOf(totalDays + 1).getTime() < today.getTime()) totalDays++;

  // Blocks: volume level per group, rep range per lift.
  const blockCount = Math.ceil((totalDays + 1) / 28);
  const levelSeq = Object.fromEntries(GROUPS.map((g) => [g, cycles([0, 1, 2], blockCount, rng)])) as Record<VolumeGroup, number[]>;
  const rangeSeq = new Map<string, SynthRange[]>();
  for (const l of LIFTS) {
    const items: SynthRange[] = l.style === 'compound' ? ['heavy', 'moderate'] : l.style === 'accessory' ? ['moderate', 'moderate', 'light'] : ['light'];
    rangeSeq.set(l.name, cycles(items, blockCount, rng));
  }
  const blocks = Array.from({ length: blockCount }, (_, b) => ({
    levels: Object.fromEntries(GROUPS.map((g) => [g, levelSeq[g][b]])) as Record<VolumeGroup, number>,
    ranges: Object.fromEntries(LIFTS.map((l) => [l.name, rangeSeq.get(l.name)![b]])),
  }));

  // Disruptions: one break of 12–20 days, 3 sick days, two travel weeks, a few short weeks.
  const breakStart = 90 + Math.floor(rng() * (totalDays - 200));
  const breakLen = 12 + Math.floor(rng() * 9);
  let sickStart = 60 + Math.floor(rng() * (totalDays - 120));
  if (Math.abs(sickStart - breakStart) < 40) sickStart = (breakStart + 120) % (totalDays - 30) + 15;
  const travelWeeks = new Set(opts.travel === false ? [] : [Math.floor(totalDays / 7 / 3), Math.floor((2 * totalDays) / 7 / 3)]);
  const shortWeeks = new Set<number>();
  for (let w = 1; w * 7 < totalDays; w++) if (rng() < 0.06) shortWeeks.add(w);

  // True strength per lift, in ln kg.
  const lifts = LIFTS.map((l) => ({
    ...l,
    id: idOf(l.name),
    lnS: Math.log(l.start),
    noise: nLo + rng() * (nHi - nLo),
    r0: 2.5 + rng() * 1.5,
    rEnd: 0.3 + rng() * 0.5,
    tau: 150 + rng() * 100,
  }));

  const workouts: Workout[] = [];
  for (let day = 0; day <= totalDays; day++) {
    const b = Math.floor(day / 28);
    const block = blocks[b];
    const inBreak = day >= breakStart && day < breakStart + breakLen;
    // Strength moves every day; it slips a little during the break.
    for (const l of lifts) {
      let r = l.rEnd + (l.r0 - l.rEnd) * Math.exp(-day / l.tau);
      const dose = opts.plant?.dose;
      if (dose && dose.group === l.group && block.levels[l.group] === dose.level) r += dose.bonus;
      const heavy = opts.plant?.heavy;
      if (heavy && heavy.exercise === l.name && block.ranges[l.name] === 'heavy') r += heavy.bonus;
      l.lnS += inBreak ? Math.log(0.9975) : Math.log(1 + r / 100) / 30.44;
    }
    const weekday = day % 7;
    const plan = DAYS.find(([d]) => d === weekday);
    if (!plan || inBreak) continue;
    if (day >= sickStart && day < sickStart + 3) continue;
    const week = Math.floor(day / 7);
    if (day > 0 && shortWeeks.has(week) && weekday >= 3) continue;
    if (day > 0 && rng() < 0.07) continue;

    const date = dateOf(day);
    date.setHours(18, Math.floor(rng() * 40), 0, 0);
    const slot = timeRng();
    if (slot < SYNTH_MORNING_SHARE) date.setHours(7);
    else if (slot < SYNTH_MORNING_SHARE + SYNTH_MIDDAY_SHARE) date.setHours(13);
    const morningBonus = date.getHours() < 12 ? 1 + (opts.plant?.morning ?? 0) / 100 : 1;
    const gymId = travelWeeks.has(week) ? SYNTH_TRAVEL_GYM : SYNTH_HOME_GYM;
    let t = date.getTime();
    const wes: WorkoutExercise[] = [];
    for (const name of plan[2]) {
      const l = lifts.find((x) => x.name === name)!;
      const ex = exercises.get(l.id)!;
      const range = block.ranges[name];
      const reps = repsFor(range, l.style, rng);
      const top = Math.exp(l.lnS + normal(rng) * l.noise) * morningBonus;
      const readFactor = gymId === SYNTH_TRAVEL_GYM && GYM_SPECIFIC.has(ex.equipment) ? 1 / SYNTH_TRAVEL_FACTOR : 1;
      const weightFor = (r: number) => roundTo((top / estimate1RM(1, r)!) * readFactor, 2.5);
      const sets: WorkoutSet[] = [];
      const add = (type: SetType, weight: number, r: number) => sets.push({ id: newId('s'), type, weight, reps: r, completed: true, completedAt: (t += 120_000) });
      if (l.barbell) {
        add('warmup', roundTo(weightFor(reps) * 0.5, 2.5), 8);
        add('warmup', roundTo(weightFor(reps) * 0.75, 2.5), 4);
      }
      const count = l.style === 'light' ? 3 : setsPerLevel[block.levels[l.group]];
      for (let i = 0; i < count; i++) {
        // Light blocks of an accessory keep one 12-rep set, so the window still has a performance set.
        const r = range === 'light' && l.style !== 'light' && i === 0 ? 12 : Math.max(1, reps - (i === count - 1 && rng() < 0.4 ? 1 : 0));
        add('normal', weightFor(r), r);
      }
      wes.push({ id: newId('we'), exerciseId: l.id, order: wes.length, sets });
    }
    workouts.push({ id: newId('w'), name: plan[1], startedAt: date.getTime(), finishedAt: t + 60_000, exercises: wes, gymId });
  }

  const iso = (offset: number) => {
    const d = dateOf(offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const dayNotes: DayNote[] = [
    { id: newId('n'), from: iso(sickStart), to: iso(sickStart + 2), text: '', category: 'sick', createdAt: now, updatedAt: now },
  ];
  return { workouts, exercises, dayNotes, now, idOf, blocks };
}
