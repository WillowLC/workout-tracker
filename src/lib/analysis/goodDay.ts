// Good-day conditions for "What works for you" (docs/feature-plan.md, Phase
// 10B, insight kind 3): which conditions went with sessions that were better
// or worse than expected.
//
// The unit is one session of a reliable lift. Its expected value comes only
// from earlier sessions: a Theil–Sen line through the lift's previous
// GOOD_DAY_BASIS_SESSIONS sessions within GOOD_DAY_BASIS_DAYS (at least
// GOOD_DAY_MIN_BASIS), evaluated at the session's day. Sessions more than
// GOOD_DAY_MAX_GAP_DAYS after the previous one are skipped: breaks belong to
// comebacks. The residual is ln(actual / expected).
//
// This module computes the units, their condition values and the bins, and
// words the result. Testing and the gates are shared with the other kinds
// (insights.ts).
import type { Exercise, Muscle, Workout } from '../../domain/types';
import { statSets } from '../../domain/records';
import {
  GOOD_DAY_BASIS_DAYS, GOOD_DAY_BASIS_SESSIONS, GOOD_DAY_DAYS_OFF_TOP, GOOD_DAY_EVENING_HOUR, GOOD_DAY_MAX_GAP_DAYS,
  GOOD_DAY_MIDDAY_HOUR, GOOD_DAY_MIN_BASIS,
} from './config';
import { validReps } from './loads';
import { localDay, type SessionPerformance } from './sessions';
import { theilSen } from './stats';

export type GoodDayCondition = 'daysOff' | 'timeOfDay' | 'dayBefore' | 'order' | 'gym';
export const GOOD_DAY_CONDITIONS: readonly GoodDayCondition[] = ['daysOff', 'timeOfDay', 'dayBefore', 'order', 'gym'];

/** Conditions whose values have an order (bins are merged with a neighbour). */
export const ORDERED_CONDITIONS: readonly GoodDayCondition[] = ['daysOff', 'timeOfDay'];

/**
 * Values ("atoms") of each condition before merging:
 * - daysOff: 0 = 1 day, 1 = 2 days, 2 = 3 days, 3 = GOOD_DAY_DAYS_OFF_TOP or more;
 * - timeOfDay: 0 = before 12:00, 1 = 12:00–17:00, 2 = from 17:00;
 * - dayBefore: 0 = trained the day before, 1 = didn't;
 * - order: 0 = first exercise of the workout, 1 = later;
 * - gym: the gym key ('' = no gym).
 */
export const ATOM_COUNT: Record<Exclude<GoodDayCondition, 'gym'>, number> = { daysOff: GOOD_DAY_DAYS_OFF_TOP, timeOfDay: 3, dayBefore: 2, order: 2 };

export interface GoodDaySession {
  session: SessionPerformance;
  /** The earlier sessions the expected value came from, oldest first. */
  basis: SessionPerformance[];
  expectedKg: number;
  /** ln(actual / expected). */
  residual: number;
  /** The residual as a percentage: (e^residual − 1) × 100. */
  residualPct: number;
  /** Value of each condition; missing = doesn't apply (e.g. gym for machines, days off with no earlier training). */
  atoms: Partial<Record<GoodDayCondition, number | string>>;
}

export interface GoodDayLift {
  exerciseId: string;
  /** Oldest first, suspects removed, gym-adjusted (valueKg). */
  sessions: SessionPerformance[];
  /** Machines and cables: no gym condition. */
  gymSpecific: boolean;
}

/** Expected ln value at `day` from the earlier sessions, or undefined when there aren't enough. */
export function expectedAt(earlier: readonly SessionPerformance[], day: number): { ln: number; basis: SessionPerformance[] } | undefined {
  const prior = earlier.filter((p) => p.day < day && day - p.day <= GOOD_DAY_BASIS_DAYS);
  if (!prior.length || day - prior[prior.length - 1].day > GOOD_DAY_MAX_GAP_DAYS) return undefined;
  const basis = prior.slice(-GOOD_DAY_BASIS_SESSIONS);
  if (basis.length < GOOD_DAY_MIN_BASIS) return undefined;
  const line = theilSen(
    basis.map((p) => p.day),
    basis.map((p) => Math.log(p.valueKg)),
  );
  const ln = line.intercept + line.slope * day;
  return Number.isFinite(ln) ? { ln, basis } : undefined;
}

/** Last index in an ascending array with value < x, or -1. */
function lastBelow(xs: readonly number[], x: number): number {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

const timeAtom = (at: number) => {
  const h = new Date(at).getHours();
  return h < GOOD_DAY_MIDDAY_HOUR ? 0 : h < GOOD_DAY_EVENING_HOUR ? 1 : 2;
};

/**
 * Every session of the given lifts that has an expected value, with its
 * residual and condition values. `skipped` counts the sessions without one.
 */
export function goodDaySessions(opts: {
  lifts: readonly GoodDayLift[];
  /** The analysed workouts, oldest first. */
  workouts: readonly Workout[];
  exercises: ReadonlyMap<string, Exercise>;
  countWarmups: boolean;
}): { units: GoodDaySession[]; skipped: number } {
  const { workouts, exercises, countWarmups } = opts;
  const byId = new Map(workouts.map((w) => [w.id, w]));
  const workoutDays = new Set(workouts.map((w) => localDay(w.startedAt)));
  // When each muscle was trained (primary or secondary, at least one working set), and each workout's first exercise.
  const trained = new Map<Muscle, { at: number[]; day: number[] }>();
  const firstOf = new Map<string, string>();
  for (const w of workouts) {
    const day = localDay(w.startedAt);
    const muscles = new Set<Muscle>();
    const ordered = w.exercises.map((we, i) => ({ we, i })).sort((a, b) => a.we.order - b.we.order || a.i - b.i);
    for (const { we } of ordered) {
      if (!statSets(we, countWarmups).some((s) => validReps(s.reps))) continue;
      if (!firstOf.has(w.id)) firstOf.set(w.id, we.exerciseId);
      const ex = exercises.get(we.exerciseId);
      for (const m of [...(ex?.primaryMuscles ?? []), ...(ex?.secondaryMuscles ?? [])]) muscles.add(m);
    }
    for (const m of muscles) {
      const t = trained.get(m) ?? { at: [], day: [] };
      t.at.push(w.startedAt);
      t.day.push(day);
      trained.set(m, t);
    }
  }

  const units: GoodDaySession[] = [];
  let skipped = 0;
  for (const lift of opts.lifts) {
    const primary = exercises.get(lift.exerciseId)?.primaryMuscles ?? [];
    lift.sessions.forEach((s, i) => {
      const exp = expectedAt(lift.sessions.slice(0, i), s.day);
      const w = byId.get(s.workoutId);
      if (!exp || !w) {
        skipped++;
        return;
      }
      const residual = Math.log(s.valueKg) - exp.ln;
      const atoms: GoodDaySession['atoms'] = {
        timeOfDay: timeAtom(s.at),
        dayBefore: workoutDays.has(s.day - 1) ? 0 : 1,
        order: firstOf.get(s.workoutId) === s.exerciseId ? 0 : 1,
      };
      // Days since any of the lift's primary muscles was last trained, in an earlier workout on an earlier day.
      let lastDay: number | undefined;
      for (const m of primary) {
        const t = trained.get(m);
        if (!t) continue;
        let k = lastBelow(t.at, s.at);
        while (k >= 0 && t.day[k] >= s.day) k--;
        if (k >= 0 && (lastDay === undefined || t.day[k] > lastDay)) lastDay = t.day[k];
      }
      if (lastDay !== undefined) atoms.daysOff = Math.min(s.day - lastDay, GOOD_DAY_DAYS_OFF_TOP) - 1;
      if (!lift.gymSpecific) atoms.gym = s.gymKey;
      units.push({ session: s, basis: exp.basis, expectedKg: Math.exp(exp.ln), residual, residualPct: (Math.exp(residual) - 1) * 100, atoms });
    });
  }
  return { units, skipped };
}

/**
 * Merge ordered bins until each has at least `min` units: values nobody has
 * are dropped (so labels only name what happened), then the smallest bin (the
 * first on a tie) joins its smaller neighbour (the earlier one on a tie),
 * until every bin is big enough or one is left. Returns the atoms of each
 * bin, in order.
 */
export function mergeOrderedBins(counts: readonly number[], min: number): number[][] {
  const groups: { atoms: number[]; n: number }[] = [];
  counts.forEach((n, a) => {
    if (n > 0) groups.push({ atoms: [a], n });
  });
  while (groups.length > 1) {
    let k = -1;
    groups.forEach((g, i) => {
      if (g.n < min && (k < 0 || g.n < groups[k].n)) k = i;
    });
    if (k < 0) break;
    const left = groups[k - 1];
    const right = groups[k + 1];
    const j = !right || (left && left.n <= right.n) ? k - 1 : k + 1;
    const [a, b] = j < k ? [j, k] : [k, j];
    groups.splice(a, 2, { atoms: [...groups[a].atoms, ...groups[b].atoms], n: groups[a].n + groups[b].n });
  }
  return groups.map((g) => g.atoms);
}

// ---------------------------------------------------------------------------
// Wording (never causal; whole percent, "about")

const hour = (h: number) => `${h}:00`;

/** "1 day", "2–3 days", "4 or more days". Atoms are 0-based (0 = 1 day). */
export function daysOffRange(lo: number, hi: number): string {
  const top = GOOD_DAY_DAYS_OFF_TOP - 1;
  if (hi >= top) return `${lo + 1} or more days`;
  if (lo === hi) return lo === 0 ? '1 day' : `${lo + 1} days`;
  return `${lo + 1}–${hi + 1} days`;
}

/** "before 12:00", "between 12:00 and 17:00", "after 17:00", "before 17:00", "after 12:00". */
export function timeRange(lo: number, hi: number): string {
  if (lo === 0 && hi === 0) return `before ${hour(GOOD_DAY_MIDDAY_HOUR)}`;
  if (lo === 1 && hi === 1) return `between ${hour(GOOD_DAY_MIDDAY_HOUR)} and ${hour(GOOD_DAY_EVENING_HOUR)}`;
  if (lo === 2) return `after ${hour(GOOD_DAY_EVENING_HOUR)}`;
  if (lo === 0 && hi === 1) return `before ${hour(GOOD_DAY_EVENING_HOUR)}`;
  if (lo === 1 && hi === 2) return `after ${hour(GOOD_DAY_MIDDAY_HOUR)}`;
  return 'at any time';
}

/** Contiguous runs of the given atoms (sorted, ascending). */
function runs(atoms: readonly number[]): [number, number][] {
  const s = [...atoms].sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (const a of s) {
    const last = out[out.length - 1];
    if (last && a === last[1] + 1) last[1] = a;
    else out.push([a, a]);
  }
  return out;
}

const orJoin = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`);

/** How a gym reads in a sentence: "at Demo Gym Downtown", "with no gym chosen". */
export function atGym(key: string, names: ReadonlyMap<string, string> | undefined): string {
  if (key === '') return 'with no gym chosen';
  const name = names?.get(key)?.trim();
  return name ? `at ${name}` : 'at another gym';
}

/** Label of one bin (its atoms), for the evidence. */
export function goodDayBinLabel(condition: GoodDayCondition, atoms: readonly (number | string)[], gymNames?: ReadonlyMap<string, string>): string {
  if (condition === 'gym') return orJoin(atoms.map((a) => atGym(String(a), gymNames).replace(/^at /, '')));
  const nums = atoms as number[];
  switch (condition) {
    case 'daysOff':
      return `${orJoin(runs(nums).map(([lo, hi]) => daysOffRange(lo, hi)))} off`;
    case 'timeOfDay':
      return `started ${orJoin(runs(nums).map(([lo, hi]) => timeRange(lo, hi)))}`;
    case 'dayBefore':
      return nums[0] === 0 ? 'trained the day before' : 'rested the day before';
    case 'order':
      return nums[0] === 0 ? 'first exercise' : 'later in the workout';
  }
}

export const GOOD_DAY_TITLES: Record<GoodDayCondition, string> = {
  daysOff: 'days off',
  timeOfDay: 'time of day',
  dayBefore: 'the day before',
  order: 'exercise order',
  gym: 'gym',
};

/**
 * "Your lifts went about 3% better when the muscle had 3 or more days off
 * (41 sessions) than after 1–2 days (57 sessions)."
 */
export function goodDaySentence(opts: {
  condition: GoodDayCondition;
  /** "Your lifts", "Your Squat (Barbell)". */
  who: string;
  effectPct: number;
  best: readonly (number | string)[];
  rest: readonly (number | string)[];
  nBest: number;
  nRest: number;
  gymNames?: ReadonlyMap<string, string>;
}): string {
  const { condition, who, best, rest } = opts;
  const about = `${who} went about ${Math.max(0, Math.round(opts.effectPct))}% better`;
  const nb = `(${opts.nBest} sessions)`;
  const nr = `(${opts.nRest} sessions)`;
  const nums = (xs: readonly (number | string)[]) => xs.map(Number);
  switch (condition) {
    case 'daysOff': {
      const days = (xs: readonly (number | string)[]) => orJoin(runs(nums(xs)).map(([a, b]) => daysOffRange(a, b)));
      return `${about} when the muscle had ${days(best)} off ${nb} than after ${days(rest)} ${nr}.`;
    }
    case 'timeOfDay': {
      const times = (xs: readonly (number | string)[]) => orJoin(runs(nums(xs)).map(([a, b]) => timeRange(a, b)));
      return `${about} in workouts started ${times(best)} ${nb} than in those started ${times(rest)} ${nr}.`;
    }
    case 'dayBefore':
      return best[0] === 0
        ? `${about} when you had trained the day before ${nb} than when you hadn't ${nr}.`
        : `${about} when you hadn't trained the day before ${nb} than when you had ${nr}.`;
    case 'order':
      return best[0] === 0
        ? `${about} as the first exercise of the workout ${nb} than later in it ${nr}.`
        : `${about} later in the workout ${nb} than as its first exercise ${nr}.`;
    case 'gym':
      return `${about} ${orJoin(best.map((g) => atGym(String(g), opts.gymNames)))} ${nb} than ${orJoin(rest.map((g) => atGym(String(g), opts.gymNames)))} ${nr}.`;
  }
}
