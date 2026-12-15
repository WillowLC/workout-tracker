// From workouts to clean per-lift series of session performances
// (docs/feature-plan.md, "Shared definitions"). Every v2 analysis (insights,
// calibration, comebacks) starts from prepareAnalysis().
//
// Steps: pick the workouts (real or demo, finished, in the period) → session
// performance per lift and workout → gym handling → suspect filter → reliable
// lift check. Nothing is stored: like the PR table, it is all derived.
import type { BodyweightEntry, Equipment, Exercise, TrackingType, Workout } from '../../domain/types';
import { bodyweightLookupFrom } from '../../domain/bodyweight';
import { estimate1RM, statSets } from '../../domain/records';
import type { Period } from '../../domain/muscles';
import { DAY_MS } from '../../domain/muscles';
import { E1RM_MAX_REPS, GYM_SPECIFIC_EQUIPMENT, HIGH_REP_FROM, HIGH_REP_MAX_DISAGREEMENT, HIGH_REP_MIN_PAIRS, HIGH_REP_WINDOW_DAYS } from './config';
import { asPerformanceSet, hasEffectiveLoad, needsBodyweight, NO_BODYWEIGHT, validReps, type BodyweightLookup } from './loads';
import { splitSuspects } from './quality';
import { median } from './stats';

/** Local calendar day as a whole number (days since 1 Jan 1970, local time). Differences are calendar days, DST-safe. */
export function localDay(ts: number): number {
  const d = new Date(ts);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

/** Gym key used in analysis: the gym ID, or '' for a workout with no gym. */
export const gymKeyOf = (w: Pick<Workout, 'gymId'>) => w.gymId ?? '';

export type AnalysisSource = 'real' | 'demo' | 'none';

/**
 * Workouts analysis may use: finished ones only, and only real (non-demo)
 * workouts when at least one real finished workout exists, else only demo
 * ones (author's decision, 2026-12-13). Oldest first.
 */
export function selectAnalysisWorkouts(workouts: readonly Workout[]): { source: AnalysisSource; workouts: Workout[] } {
  const finished = workouts.filter((w) => w.finishedAt !== undefined);
  const real = finished.filter((w) => !w.demo);
  const source: AnalysisSource = real.length ? 'real' : finished.length ? 'demo' : 'none';
  const chosen = real.length ? real : finished;
  return { source, workouts: [...chosen].sort((a, b) => a.startedAt - b.startedAt) };
}

export interface SessionPerformance {
  exerciseId: string;
  workoutId: string;
  /** Workout start (ms). */
  at: number;
  /** Local calendar day (see localDay). */
  day: number;
  /** Gym ID, '' = no gym. */
  gymKey: string;
  /** Highest e1RM among the session's performance sets (kg), as lifted at this gym. */
  e1rmKg: number;
  /** e1rmKg converted to the exercise's reference gym; equal to it when no conversion applies. Analysis uses this. */
  valueKg: number;
  /** Factor applied to get valueKg (1 = none). */
  gymFactor: number;
  /** The set that gave e1rmKg. */
  setId: string;
  loadKg: number;
  reps: number;
  /** Heaviest effective load among the session's performance sets (for the invariant check). */
  heaviestLoadKg: number;
  performanceSets: number;
  /** Median reps of the session's working sets (all rep counts), for like-for-like comparisons. */
  medianWorkingReps: number;
}

export interface SessionOptions {
  /** The user's "count warm-ups in stats" setting: what the app counts as a working set. */
  countWarmups: boolean;
  bodyweight?: BodyweightLookup;
  /** Highest reps for a performance set (default E1RM_MAX_REPS; calibration uses CAL_MAX_REPS). */
  maxReps?: number;
}

/**
 * Session performance of a lift in a workout: the highest e1RM (the app's
 * estimate1RM, on the effective load) among its performance sets, across
 * every entry of the exercise in that workout. Undefined when it has none.
 */
export function sessionPerformance(workout: Workout, exerciseId: string, t: TrackingType, opts: SessionOptions): SessionPerformance | undefined {
  const bodyweight = opts.bodyweight ?? NO_BODYWEIGHT;
  const maxReps = opts.maxReps ?? E1RM_MAX_REPS;
  let best: { e1rm: number; setId: string; loadKg: number; reps: number } | undefined;
  let heaviest = 0;
  let count = 0;
  const workingReps: number[] = [];
  for (const we of workout.exercises) {
    if (we.exerciseId !== exerciseId) continue;
    for (const s of statSets(we, opts.countWarmups)) if (validReps(s.reps)) workingReps.push(s.reps);
    for (const s of we.sets) {
      const p = asPerformanceSet(s, t, workout.startedAt, bodyweight, maxReps);
      if (!p) continue;
      const e1rm = estimate1RM(p.loadKg, p.reps);
      if (e1rm === undefined || !Number.isFinite(e1rm)) continue;
      count++;
      heaviest = Math.max(heaviest, p.loadKg);
      if (!best || e1rm > best.e1rm) best = { e1rm, setId: s.id, loadKg: p.loadKg, reps: p.reps };
    }
  }
  if (!best) return undefined;
  return {
    exerciseId,
    workoutId: workout.id,
    at: workout.startedAt,
    day: localDay(workout.startedAt),
    gymKey: gymKeyOf(workout),
    e1rmKg: best.e1rm,
    valueKg: best.e1rm,
    gymFactor: 1,
    setId: best.setId,
    loadKg: best.loadKg,
    reps: best.reps,
    heaviestLoadKg: heaviest,
    performanceSets: count,
    medianWorkingReps: median(workingReps),
  };
}

/** A lift is reliable for e1RM-based analysis when its median working-set reps is at most E1RM_MAX_REPS. */
export function isReliableLift(medianWorkingReps: number, maxReps = E1RM_MAX_REPS): boolean {
  return Number.isFinite(medianWorkingReps) && medianWorkingReps <= maxReps;
}

/**
 * High-rep sense check (decision D12). Sessions whose best set has more than
 * HIGH_REP_FROM reps are compared with the same lift's lower-rep sessions at
 * the same gym within HIGH_REP_WINDOW_DAYS: each one's e1RM over the median of
 * its neighbours. Returns the median of those ratios and how many high-rep
 * sessions had neighbours, or undefined when fewer than HIGH_REP_MIN_PAIRS did
 * (nothing to check against: a lift only ever done at high reps).
 */
export function highRepAgreement(sessions: readonly Pick<SessionPerformance, 'at' | 'gymKey' | 'reps' | 'e1rmKg'>[]): { ratio: number; pairs: number } | undefined {
  const window = HIGH_REP_WINDOW_DAYS * DAY_MS;
  const low = sessions.filter((s) => s.reps <= HIGH_REP_FROM);
  const ratios: number[] = [];
  for (const h of sessions) {
    if (h.reps <= HIGH_REP_FROM) continue;
    const near = low.filter((l) => l.gymKey === h.gymKey && Math.abs(l.at - h.at) <= window).map((l) => l.e1rmKg);
    if (near.length) ratios.push(h.e1rmKg / median(near));
  }
  if (ratios.length < HIGH_REP_MIN_PAIRS) return undefined;
  return { ratio: median(ratios), pairs: ratios.length };
}

/** True when high-rep estimates disagree with the lift's heavier sets by more than HIGH_REP_MAX_DISAGREEMENT. */
export function highRepDisagrees(ratio: number): boolean {
  return Math.abs(Math.log(ratio)) > Math.log(1 + HIGH_REP_MAX_DISAGREEMENT);
}

/** Median reps of every working set of a lift in the given workouts; NaN when it has none. */
export function liftMedianWorkingReps(workouts: readonly Workout[], exerciseId: string, countWarmups: boolean): number {
  const reps: number[] = [];
  for (const w of workouts) {
    for (const we of w.exercises) {
      if (we.exerciseId !== exerciseId) continue;
      for (const s of statSets(we, countWarmups)) if (validReps(s.reps)) reps.push(s.reps);
    }
  }
  return median(reps);
}

/** Whether an exercise's numbers depend on the gym (machines, cables): see GYM_SPECIFIC_EQUIPMENT. */
export const isGymSpecific = (equipment: Equipment) => GYM_SPECIFIC_EQUIPMENT.includes(equipment);

/**
 * Reference gym of a lift: the gym with the most sessions; ties go to the gym
 * of the most recent of them, then to the lower key. Undefined with no sessions.
 */
export function referenceGym(sessions: readonly Pick<SessionPerformance, 'gymKey' | 'at'>[]): string | undefined {
  const stats = new Map<string, { n: number; last: number }>();
  for (const s of sessions) {
    const g = stats.get(s.gymKey) ?? { n: 0, last: -Infinity };
    g.n++;
    g.last = Math.max(g.last, s.at);
    stats.set(s.gymKey, g);
  }
  let best: [string, { n: number; last: number }] | undefined;
  for (const e of stats) {
    if (!best) best = e;
    else {
      const [k, v] = e;
      const [bk, bv] = best;
      if (v.n > bv.n || (v.n === bv.n && (v.last > bv.last || (v.last === bv.last && k < bk)))) best = e;
    }
  }
  return best?.[0];
}

/**
 * A confident factor that converts a performance at `gymKey` to the lift's
 * reference gym, or undefined when there is none. Phase 7A (gym calibration)
 * supplies it; until then no conversion happens.
 */
export type GymFactor = (exerciseId: string, gymKey: string, referenceGymKey: string) => number | undefined;

export interface Suspect {
  exerciseId: string;
  workoutId: string;
  at: number;
  setId: string;
  valueKg: number;
  direction: 'high' | 'low' | 'invalid';
  neighbourMedianKg?: number;
  ratio?: number;
}

export interface LiftSeries {
  exerciseId: string;
  trackingType: TrackingType;
  equipment: Equipment;
  gymSpecific: boolean;
  /** Undefined when the lift has no sessions. */
  referenceGym?: string;
  /** Median working-set reps over the analysis period (NaN with no working sets). */
  medianWorkingReps: number;
  /** False: left out of e1RM-based insights (mostly high reps). */
  reliable: boolean;
  /** Sessions used in analysis, oldest first: suspects and unconverted other-gym sessions removed. */
  sessions: SessionPerformance[];
}

export interface Excluded {
  /** "Left out: looks like a typo", with links to the workouts. */
  suspects: Suspect[];
  /** Lifts trained mostly above E1RM_MAX_REPS. */
  unreliableLifts: { exerciseId: string; medianWorkingReps: number }[];
  /**
   * Lifts whose high-rep sessions (best set above HIGH_REP_FROM reps) were left out because their
   * estimates disagreed with the lift's lower-rep sessions: ratio is high-rep e1RM over lower-rep e1RM.
   */
  highRepMismatch: { exerciseId: string; ratio: number; sessions: number }[];
  /** Gym-specific lifts at a gym other than their reference gym, with no confident conversion. */
  otherGymSessions: { exerciseId: string; workoutId: string; gymKey: string }[];
  /** Bodyweight-based lifts: sessions with working sets but no bodyweight known for the day. */
  noBodyweight: { exerciseId: string; sessions: number }[];
}

export interface AnalysisData {
  source: AnalysisSource;
  /** The workouts analysed (finished, in the period, real or demo), oldest first. */
  workouts: Workout[];
  /**
   * Every lift with an effective-load tracking type that has at least one session performance in the
   * period. Its `sessions` can still be empty when filtering removed them all.
   */
  lifts: Map<string, LiftSeries>;
  excluded: Excluded;
}

export interface AnalysisInput extends SessionOptions {
  workouts: readonly Workout[];
  exercises: ReadonlyMap<string, Pick<Exercise, 'id' | 'trackingType' | 'equipment'>>;
  gymFactor?: GymFactor;
  /** Only workouts starting in [start, end). Default: all. */
  period?: Period;
  /**
   * The bodyweight log. Used when `bodyweight` isn't given: real entries for
   * real workouts, demo entries for demo workouts (see analysisBodyweight).
   */
  bodyweightEntries?: readonly BodyweightEntry[];
}

/**
 * Bodyweight lookup for analysis, kept apart the same way as workouts: real
 * (non-demo) entries when real workouts are analysed, demo entries when demo
 * workouts are. Nearest entry within BW_MAX_GAP_DAYS.
 */
export function analysisBodyweight(entries: readonly BodyweightEntry[], source: AnalysisSource): BodyweightLookup {
  if (source === 'none') return NO_BODYWEIGHT;
  return bodyweightLookupFrom(entries.filter((e) => !!e.demo === (source === 'demo')));
}

/** Run the shared clean-up and return per-lift series ready for analysis. */
export function prepareAnalysis(input: AnalysisInput): AnalysisData {
  const picked = selectAnalysisWorkouts(input.workouts);
  const workouts = input.period
    ? picked.workouts.filter((w) => w.startedAt >= input.period!.start && w.startedAt < input.period!.end)
    : picked.workouts;
  const excluded: Excluded = { suspects: [], unreliableLifts: [], highRepMismatch: [], otherGymSessions: [], noBodyweight: [] };
  const lifts = new Map<string, LiftSeries>();
  const bodyweight = input.bodyweight ?? (input.bodyweightEntries ? analysisBodyweight(input.bodyweightEntries, picked.source) : NO_BODYWEIGHT);
  const opts: SessionOptions = { ...input, bodyweight };

  // Workouts per exercise, keeping the date order.
  const byExercise = new Map<string, Workout[]>();
  for (const w of workouts) {
    const seen = new Set<string>();
    for (const we of w.exercises) {
      if (seen.has(we.exerciseId)) continue;
      seen.add(we.exerciseId);
      const list = byExercise.get(we.exerciseId);
      if (list) list.push(w);
      else byExercise.set(we.exerciseId, [w]);
    }
  }

  for (const [exerciseId, ws] of byExercise) {
    const ex = input.exercises.get(exerciseId);
    if (!ex || !hasEffectiveLoad(ex.trackingType)) continue;
    const t = ex.trackingType;
    let raw: SessionPerformance[] = [];
    let missingBw = 0;
    for (const w of ws) {
      const sp = sessionPerformance(w, exerciseId, t, opts);
      if (sp) raw.push(sp);
      else if (needsBodyweight(t) && !bodyweight(w.startedAt) && hasWorkingSets(w, exerciseId, input.countWarmups)) missingBw++;
    }
    if (missingBw) excluded.noBodyweight.push({ exerciseId, sessions: missingBw });
    // Judged on every working set, so a lift done only at 30 reps is still listed as left out.
    const medianWorkingReps = liftMedianWorkingReps(ws, exerciseId, input.countWarmups);
    const reliable = isReliableLift(medianWorkingReps);
    if (!reliable && Number.isFinite(medianWorkingReps)) excluded.unreliableLifts.push({ exerciseId, medianWorkingReps });
    // Sense check: high-rep estimates must agree with the lift's own heavier sets, or they are left out.
    const agreement = highRepAgreement(raw);
    if (agreement && highRepDisagrees(agreement.ratio)) {
      const kept = raw.filter((s) => s.reps <= HIGH_REP_FROM);
      excluded.highRepMismatch.push({ exerciseId, ratio: agreement.ratio, sessions: raw.length - kept.length });
      raw = kept;
    }
    if (!raw.length) continue;

    const gymSpecific = isGymSpecific(ex.equipment);
    const ref = referenceGym(raw);
    let adjusted = raw;
    if (gymSpecific && ref !== undefined) {
      adjusted = [];
      for (const s of raw) {
        if (s.gymKey === ref) {
          adjusted.push(s);
          continue;
        }
        const f = input.gymFactor?.(exerciseId, s.gymKey, ref);
        if (f !== undefined && Number.isFinite(f) && f > 0) adjusted.push({ ...s, gymFactor: f, valueKg: s.e1rmKg * f });
        else excluded.otherGymSessions.push({ exerciseId, workoutId: s.workoutId, gymKey: s.gymKey });
      }
    }

    const { kept, suspects } = splitSuspects(adjusted, (s) => s.valueKg);
    for (const { item, check } of suspects) {
      excluded.suspects.push({
        exerciseId,
        workoutId: item.workoutId,
        at: item.at,
        setId: item.setId,
        valueKg: item.valueKg,
        direction: check.direction,
        neighbourMedianKg: check.neighbourMedian,
        ratio: check.ratio,
      });
    }

    lifts.set(exerciseId, {
      exerciseId,
      trackingType: t,
      equipment: ex.equipment,
      gymSpecific,
      referenceGym: ref,
      medianWorkingReps,
      reliable,
      sessions: kept,
    });
  }
  return { source: picked.source, workouts, lifts, excluded };
}

function hasWorkingSets(w: Workout, exerciseId: string, countWarmups: boolean): boolean {
  return w.exercises.some((we) => we.exerciseId === exerciseId && statSets(we, countWarmups).some((s) => validReps(s.reps)));
}
