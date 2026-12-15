// Gym calibration engine (docs/feature-plan.md, Phase 7A). Learns, per
// exercise, how the number on a machine at one gym compares with the same
// effort at another, so ghost weights and analysis can be converted.
//
// Model for an exercise: ln(perf(s)) = f(t(s)) + o[gym(s)], where perf is the
// session performance (best e1RM from sets of up to CAL_MAX_REPS reps), f is
// the lifter's strength at the time and o is the gym's offset. The reference
// gym (most sessions) has o = 0. Nothing is stored: like the PR table, it is
// derived from history each time. Only manual overrides are stored
// (domain/calibrationOverrides.ts), and they always win.
//
// Fitting (robust, deterministic, no randomness):
//  1. Neighbours of a session: sessions at other gyms within ±CAL_WINDOW_DAYS
//     whose median working reps is within ±CAL_NEIGHBOUR_REPS. A session is
//     compared only with at least CAL_MIN_NEIGHBOURS of them.
//  2. Seed: gyms are resolved outwards from the reference gym. In each round,
//     a gym with sessions compared against already-resolved gyms gets
//     o = median(ln perf(s) − f_s), f_s = median of the neighbours'
//     offset-adjusted log performance. This is how three or more gyms that
//     never meet directly are linked through a gym they share.
//  3. Refine: recompute every non-reference offset against all resolved gyms
//     until nothing moves more than CAL_CONVERGENCE, or CAL_MAX_ITERATIONS.
//     The reference stays at 0. (Re-estimating the reference from its own
//     residuals and re-centring, as the plan first described, double-counts
//     the difference: with two gyms it bounces between 0 and twice the true
//     offset. See the decisions log.)
//
// A gym's factor is used only when it is confident: at least CAL_MIN_PAIRS
// compared sessions, standard error 1.253 × MAD / √n ≤ CAL_MAX_SE, factor
// within the calibration bounds (else "might be a different machine"), and
// stable when any single session is left out. A confident factor within
// CAL_SAME_BAND of 1 is "about the same" and isn't applied.
import type { Equipment, Exercise, GymCalibrationOverride, TrackingType, Workout } from '../../domain/types';
import { overrideFactor } from '../../domain/calibrationOverrides';
import {
  CAL_CONVERGENCE,
  CAL_EQUIPMENT,
  CAL_LOO_MAX_SHIFT,
  CAL_MAX_ITERATIONS,
  CAL_MAX_REPS,
  CAL_MAX_SE,
  CAL_MIN_NEIGHBOURS,
  CAL_MIN_PAIRS,
  CAL_NEIGHBOUR_REPS,
  CAL_PRIOR_SD,
  CAL_SAME_BAND,
  CAL_VISIT_SD,
  CAL_WINDOW_DAYS,
} from './config';
import { checkRate } from './invariants';
import { splitSuspects } from './quality';
import { referenceGym, selectAnalysisWorkouts, sessionPerformance, type AnalysisSource, type GymFactor, type SessionPerformance } from './sessions';
import { mad, median } from './stats';

/** Exercises gym calibration learns: weight & reps on machines, cables and Smith machines. */
export const isCalibrationEligible = (ex: { trackingType: TrackingType; equipment: Equipment }) =>
  ex.trackingType === 'weight_reps' && CAL_EQUIPMENT.includes(ex.equipment);

/** One session as calibration sees it. */
export interface CalibrationSession {
  workoutId: string;
  gymKey: string;
  day: number;
  at: number;
  /** Session performance (kg) at that gym, as lifted. */
  e1rmKg: number;
  /** Median reps of the session's working sets. */
  reps: number;
}

/** What history says about a gym, ignoring overrides. */
export type LearnedCalibration =
  | { kind: 'reference' }
  /** Not usable yet. `needMore`: about how many more sessions compared with another gym it needs. */
  | { kind: 'learning'; needMore: number; reason: 'few' | 'noisy' | 'unstable' }
  /** Factor outside the bounds: most likely a different machine. Never converted. */
  | { kind: 'different'; factor: number }
  /** Confident and within CAL_SAME_BAND of 1: treated as 1. */
  | { kind: 'same'; factor: number }
  | { kind: 'calibrated'; factor: number };

export interface GymEstimate {
  /** exp(−offset): a weight at this gym times this is the same effort at the reference gym. */
  factor: number;
  /** Log offset against the reference gym. */
  offset: number;
  /** Standard error of the offset (≈ relative error of the factor). */
  se: number;
  /** Scaled MAD of the residuals. */
  mad: number;
  /** Largest share a factor moved when one session was left out (undefined when not checked). */
  looMaxShift?: number;
}

export interface GymCalibration {
  gymKey: string;
  /** Calibration sessions at this gym (after the typo filter). */
  sessions: number;
  /** Of those, sessions compared with another gym. */
  pairs: number;
  learned: LearnedCalibration;
  estimate?: GymEstimate;
  /** The user's override for this exercise at this gym, if any. */
  override?: GymCalibrationOverride;
  /**
   * What conversion uses: weight here × toReference = the same effort at the
   * reference gym. Undefined: don't convert (still learning, different
   * machine, or an override that says so).
   */
  toReference?: number;
  source: 'reference' | 'learned' | 'override' | 'none';
  /**
   * Still learning, but with an estimate (decision D7): the part of the
   * measured difference ghosts use until it is confident. `toReference` as
   * above; `sessions`: how many sessions the estimate rests on. Set only when
   * `toReference` is undefined, there is no override, and the estimate is
   * within the calibration bounds.
   */
  provisional?: { toReference: number; sessions: number };
}

/** A factor for ghosts: confident, or provisional (from `sessions` compared sessions). */
export interface GhostFactor {
  factor: number;
  /** Set when either gym's part is provisional: the fewest sessions behind it. */
  provisionalFrom?: number;
}

export interface ExerciseCalibration {
  exerciseId: string;
  /** Gym with the most calibration sessions; undefined with none. */
  referenceGym?: string;
  /** Reference first, then by sessions (most first), then key. Includes gyms named only by an override. */
  gyms: GymCalibration[];
  /** Calibration for any gym key, including gyms with no sessions yet. */
  gym(gymKey: string): GymCalibration;
  /** Factor that converts a weight at `from` to the same effort at `to`; undefined when it can't be converted. */
  factor(from: string, to: string): number | undefined;
  /** Like factor, but also uses provisional estimates (ghosts and hints only, D7). */
  ghostFactor(from: string, to: string): GhostFactor | undefined;
}

export interface CalibrationInput {
  workouts: readonly Workout[];
  exercises: ReadonlyMap<string, Pick<Exercise, 'id' | 'trackingType' | 'equipment'>>;
  /** The "count warm-ups in stats" setting (what a working set is). */
  countWarmups: boolean;
  overrides?: readonly GymCalibrationOverride[];
}

export interface CalibrationResult {
  source: AnalysisSource;
  /** Eligible exercises with at least one calibration session or override. */
  exercises: Map<string, ExerciseCalibration>;
  /** Factor for an exercise from gym `from` to gym `to` (1 for the same gym); undefined when not convertible. */
  factor(exerciseId: string, from: string, to: string): number | undefined;
  /** For prepareAnalysis: converts other-gym sessions where a usable factor exists. */
  gymFactor: GymFactor;
  /** For ghosts and hints: confident or provisional factor (D7); undefined when not convertible. */
  ghostFactor(exerciseId: string, from: string, to: string): GhostFactor | undefined;
}

/** Learn every eligible exercise's gym factors from history (finished workouts; real or demo, as analysis does). */
export function calibrateGyms(input: CalibrationInput): CalibrationResult {
  const { source, workouts } = selectAnalysisWorkouts(input.workouts);
  const overridesBy = new Map<string, GymCalibrationOverride[]>();
  for (const o of input.overrides ?? []) {
    const list = overridesBy.get(o.exerciseId);
    if (list) list.push(o);
    else overridesBy.set(o.exerciseId, [o]);
  }
  const sessionsBy = new Map<string, CalibrationSession[]>();
  for (const w of workouts) {
    const seen = new Set<string>();
    for (const we of w.exercises) {
      if (seen.has(we.exerciseId)) continue;
      seen.add(we.exerciseId);
      const ex = input.exercises.get(we.exerciseId);
      if (!ex || !isCalibrationEligible(ex)) continue;
      const sp = sessionPerformance(w, we.exerciseId, ex.trackingType, { countWarmups: input.countWarmups, maxReps: CAL_MAX_REPS });
      if (!sp) continue;
      const list = sessionsBy.get(we.exerciseId);
      const cs = toCalibrationSession(sp);
      if (list) list.push(cs);
      else sessionsBy.set(we.exerciseId, [cs]);
    }
  }
  const exercises = new Map<string, ExerciseCalibration>();
  for (const id of new Set([...sessionsBy.keys(), ...overridesBy.keys()])) {
    const ex = input.exercises.get(id);
    if (!ex || !isCalibrationEligible(ex)) continue;
    exercises.set(id, calibrateExercise(id, sessionsBy.get(id) ?? [], overridesBy.get(id) ?? []));
  }
  const factor = (exerciseId: string, from: string, to: string) => {
    if (from === to) return 1;
    return exercises.get(exerciseId)?.factor(from, to);
  };
  const ghostFactor = (exerciseId: string, from: string, to: string): GhostFactor | undefined => {
    if (from === to) return { factor: 1 };
    return exercises.get(exerciseId)?.ghostFactor(from, to);
  };
  return { source, exercises, factor, gymFactor: (exerciseId, gymKey, ref) => factor(exerciseId, gymKey, ref), ghostFactor };
}

const toCalibrationSession = (s: SessionPerformance): CalibrationSession => ({
  workoutId: s.workoutId,
  gymKey: s.gymKey,
  day: s.day,
  at: s.at,
  e1rmKg: s.e1rmKg,
  reps: s.medianWorkingReps,
});

/**
 * Calibrate one exercise from its sessions (any order) and the user's
 * overrides for it. Exposed for tests with synthetic data.
 */
export function calibrateExercise(exerciseId: string, sessions: readonly CalibrationSession[], overrides: readonly GymCalibrationOverride[] = []): ExerciseCalibration {
  const clean = cleanSessions(sessions);
  const ref = referenceGym(clean);
  const counts = new Map<string, number>();
  for (const s of clean) counts.set(s.gymKey, (counts.get(s.gymKey) ?? 0) + 1);

  const fitted = ref === undefined ? undefined : fitOffsets(clean, ref);
  const learned = new Map<string, { learned: LearnedCalibration; estimate?: GymEstimate; pairs: number }>();
  if (ref !== undefined && fitted) {
    const needsLoo: string[] = [];
    for (const g of counts.keys()) {
      if (g === ref) {
        learned.set(g, { learned: { kind: 'reference' }, pairs: fitted.residuals.get(g)?.length ?? 0 });
        continue;
      }
      const r = judgeGym(fitted, g);
      learned.set(g, r);
      if (r.estimate && r.learned.kind !== 'learning' && r.learned.kind !== 'different') needsLoo.push(g);
    }
    if (needsLoo.length) applyLeaveOneOut(clean, ref, fitted, needsLoo, learned);
  }

  const resolved = resolveOverrides(ref, learned, overrides);
  const provisionalOf = (g: string) => {
    const l = learned.get(g);
    const r = resolved.get(g);
    if (!l || r?.offset !== undefined || r?.override || l.learned.kind !== 'learning') return undefined;
    return provisionalOffset(l.estimate, l.pairs);
  };
  const build = (g: string): GymCalibration => {
    const l = learned.get(g);
    const r = resolved.get(g);
    const p = provisionalOf(g);
    return {
      gymKey: g,
      sessions: counts.get(g) ?? 0,
      pairs: l?.pairs ?? 0,
      learned: l?.learned ?? (g === ref ? { kind: 'reference' } : { kind: 'learning', needMore: CAL_MIN_PAIRS, reason: 'few' }),
      ...(l?.estimate ? { estimate: l.estimate } : {}),
      ...(r?.override ? { override: r.override } : {}),
      ...(r?.offset !== undefined ? { toReference: Math.exp(-r.offset) } : {}),
      source: r?.source ?? 'none',
      ...(p ? { provisional: { toReference: Math.exp(-p.offset), sessions: p.sessions } } : {}),
    };
  };
  const keys = new Set([...counts.keys(), ...overrides.map((o) => o.gymId)]);
  if (ref !== undefined) keys.add(ref);
  const gyms = [...keys].map(build).sort((a, b) => {
    if (a.gymKey === ref) return -1;
    if (b.gymKey === ref) return 1;
    return b.sessions - a.sessions || (a.gymKey < b.gymKey ? -1 : a.gymKey > b.gymKey ? 1 : 0);
  });
  const byKey = new Map(gyms.map((g) => [g.gymKey, g]));
  const offsetOf = (g: string) => resolved.get(g)?.offset;
  return {
    exerciseId,
    referenceGym: ref,
    gyms,
    gym: (g) => byKey.get(g) ?? build(g),
    factor(from, to) {
      if (from === to) return 1;
      const a = offsetOf(from);
      const b = offsetOf(to);
      if (a === undefined || b === undefined) return undefined;
      const f = Math.exp(b - a);
      // Two gyms each within bounds can still be far apart from each other: don't convert then.
      return checkRate('calibrationFactor', f).length ? undefined : f;
    },
    ghostFactor(from, to) {
      if (from === to) return { factor: 1 };
      const side = (g: string) => {
        const o = offsetOf(g);
        if (o !== undefined) return { offset: o };
        const p = provisionalOf(g);
        return p ? { offset: p.offset, sessions: p.sessions } : undefined;
      };
      const a = side(from);
      const b = side(to);
      if (!a || !b) return undefined;
      const f = Math.exp(b.offset - a.offset);
      if (checkRate('calibrationFactor', f).length) return undefined;
      const fewest = Math.min(a.sessions ?? Infinity, b.sessions ?? Infinity);
      return { factor: f, ...(Number.isFinite(fewest) ? { provisionalFrom: fewest } : {}) };
    },
  };
}

/**
 * The part of a still-learning gym's measured offset that ghosts use (D7):
 * shrunk towards "no difference" by PRIOR² / (PRIOR² + se²), with
 * se = max(CAL_VISIT_SD / √n, measured se). Undefined without an estimate,
 * or when the measured factor is outside the bounds (likely a different machine).
 */
export function provisionalOffset(estimate: GymEstimate | undefined, sessions: number): { offset: number; sessions: number; weight: number } | undefined {
  if (!estimate || sessions < 1 || !Number.isFinite(estimate.offset)) return undefined;
  if (checkRate('calibrationFactor', estimate.factor).length) return undefined;
  const se = Math.max(CAL_VISIT_SD / Math.sqrt(sessions), Number.isFinite(estimate.se) ? estimate.se : 0);
  const weight = CAL_PRIOR_SD ** 2 / (CAL_PRIOR_SD ** 2 + se ** 2);
  return { offset: estimate.offset * weight, sessions, weight };
}

/** Drop unusable values and likely typos, judged within each gym's own sessions; oldest first. */
function cleanSessions(sessions: readonly CalibrationSession[]): CalibrationSession[] {
  const sorted = [...sessions].sort((a, b) => a.at - b.at || (a.workoutId < b.workoutId ? -1 : a.workoutId > b.workoutId ? 1 : 0));
  const byGym = new Map<string, CalibrationSession[]>();
  for (const s of sorted) {
    if (!Number.isFinite(s.e1rmKg) || s.e1rmKg <= 0 || !Number.isFinite(s.day)) continue;
    const list = byGym.get(s.gymKey);
    if (list) list.push(s);
    else byGym.set(s.gymKey, [s]);
  }
  const kept = new Set<CalibrationSession>();
  for (const list of byGym.values()) for (const s of splitSuspects(list, (x) => x.e1rmKg).kept) kept.add(s);
  return sorted.filter((s) => kept.has(s));
}

interface Fit {
  /** Log offset per resolved gym (reference = 0). */
  offsets: Map<string, number>;
  /** Residuals per resolved gym against the final offsets (compared sessions only). */
  residuals: Map<string, number[]>;
}

/** Neighbour lists: for each session, the indices of comparable sessions at other gyms. */
function neighbourLists(s: readonly CalibrationSession[]): number[][] {
  const out: number[][] = s.map(() => []);
  // Sessions are sorted by time, so days are non-decreasing: a sliding window.
  let lo = 0;
  for (let i = 0; i < s.length; i++) {
    while (s[lo].day < s[i].day - CAL_WINDOW_DAYS) lo++;
    for (let j = lo; j < s.length && s[j].day <= s[i].day + CAL_WINDOW_DAYS; j++) {
      if (j === i || s[j].gymKey === s[i].gymKey) continue;
      if (!(Math.abs(s[j].reps - s[i].reps) <= CAL_NEIGHBOUR_REPS)) continue;
      out[i].push(j);
    }
  }
  return out;
}

/**
 * Fit gym offsets against `ref`. `drop` leaves one session out (the
 * leave-one-out check). Gyms not linked to the reference get no offset.
 */
function fitOffsets(sessions: readonly CalibrationSession[], ref: string, drop = -1, nbrs = neighbourLists(sessions)): Fit {
  const logs = sessions.map((s) => Math.log(s.e1rmKg));
  const byGym = new Map<string, number[]>();
  sessions.forEach((s, i) => {
    if (i === drop) return;
    const list = byGym.get(s.gymKey);
    if (list) list.push(i);
    else byGym.set(s.gymKey, [i]);
  });
  const gymKeys = [...byGym.keys()].filter((g) => g !== ref).sort();

  const residualsOf = (g: string, offsets: ReadonlyMap<string, number>): number[] => {
    const res: number[] = [];
    for (const i of byGym.get(g) ?? []) {
      const vals: number[] = [];
      for (const j of nbrs[i]) {
        if (j === drop) continue;
        const o = offsets.get(sessions[j].gymKey);
        if (o !== undefined) vals.push(logs[j] - o);
      }
      if (vals.length >= CAL_MIN_NEIGHBOURS) res.push(logs[i] - median(vals));
    }
    return res;
  };

  // Seed outwards from the reference gym, one round at a time (deterministic).
  const offsets = new Map<string, number>([[ref, 0]]);
  for (;;) {
    const round: [string, number][] = [];
    for (const g of gymKeys) {
      if (offsets.has(g)) continue;
      const res = residualsOf(g, offsets);
      if (res.length) round.push([g, median(res)]);
    }
    if (!round.length) break;
    for (const [g, o] of round) offsets.set(g, o);
  }

  // Refine every resolved gym against all the others (Jacobi steps; the reference stays at 0).
  for (let it = 0; it < CAL_MAX_ITERATIONS; it++) {
    const next = new Map<string, number>([[ref, 0]]);
    let change = 0;
    for (const g of gymKeys) {
      const cur = offsets.get(g);
      if (cur === undefined) continue;
      const res = residualsOf(g, offsets);
      const o = res.length ? median(res) : cur;
      next.set(g, o);
      change = Math.max(change, Math.abs(o - cur));
    }
    for (const [g, o] of next) offsets.set(g, o);
    if (change < CAL_CONVERGENCE) break;
  }

  const residuals = new Map<string, number[]>();
  for (const g of offsets.keys()) residuals.set(g, residualsOf(g, offsets));
  return { offsets, residuals };
}

/** Confidence checks for one gym, except leave-one-out (done for all gyms together afterwards). */
function judgeGym(fit: Fit, g: string): { learned: LearnedCalibration; estimate?: GymEstimate; pairs: number } {
  const offset = fit.offsets.get(g);
  const res = fit.residuals.get(g) ?? [];
  const n = res.length;
  if (offset === undefined || n === 0) return { learned: { kind: 'learning', needMore: CAL_MIN_PAIRS, reason: 'few' }, pairs: 0 };
  const spread = n > 1 ? mad(res) : 0;
  const se = (1.253 * spread) / Math.sqrt(n);
  const estimate: GymEstimate = { factor: Math.exp(-offset), offset, se, mad: spread };
  if (!Number.isFinite(estimate.factor) || !Number.isFinite(se)) return { learned: { kind: 'learning', needMore: CAL_MIN_PAIRS, reason: 'few' }, pairs: n };
  if (n < CAL_MIN_PAIRS) return { learned: { kind: 'learning', needMore: CAL_MIN_PAIRS - n, reason: 'few' }, estimate, pairs: n };
  if (checkRate('calibrationFactor', estimate.factor).length) return { learned: { kind: 'different', factor: estimate.factor }, estimate, pairs: n };
  if (se > CAL_MAX_SE) {
    const needed = Math.ceil(((1.253 * spread) / CAL_MAX_SE) ** 2);
    return { learned: { kind: 'learning', needMore: Math.max(1, needed - n), reason: 'noisy' }, estimate, pairs: n };
  }
  const kind = Math.abs(estimate.factor - 1) <= CAL_SAME_BAND ? 'same' : 'calibrated';
  return { learned: { kind, factor: estimate.factor }, estimate, pairs: n };
}

/**
 * Leave each session out in turn and refit; a gym whose factor moves by
 * CAL_LOO_MAX_SHIFT or more (or can no longer be fitted) is still learning.
 */
function applyLeaveOneOut(
  sessions: readonly CalibrationSession[],
  ref: string,
  full: Fit,
  gyms: readonly string[],
  out: Map<string, { learned: LearnedCalibration; estimate?: GymEstimate; pairs: number }>,
) {
  const nbrs = neighbourLists(sessions);
  const worst = new Map<string, number>(gyms.map((g) => [g, 0]));
  for (let i = 0; i < sessions.length; i++) {
    const fit = fitOffsets(sessions, ref, i, nbrs);
    for (const g of gyms) {
      const o = fit.offsets.get(g);
      const base = full.offsets.get(g)!;
      const shift = o === undefined || !(fit.residuals.get(g)?.length) ? Infinity : Math.abs(Math.exp(base - o) - 1);
      worst.set(g, Math.max(worst.get(g)!, shift));
    }
  }
  for (const g of gyms) {
    const cur = out.get(g)!;
    const shift = worst.get(g)!;
    const estimate = { ...cur.estimate!, looMaxShift: shift };
    out.set(g, shift < CAL_LOO_MAX_SHIFT ? { ...cur, estimate } : { learned: { kind: 'learning', needMore: 1, reason: 'unstable' }, estimate, pairs: cur.pairs });
  }
}

/** Log offset a learned result gives for conversion (undefined: don't convert). */
function learnedOffset(l: LearnedCalibration, estimate?: GymEstimate): number | undefined {
  if (l.kind === 'reference' || l.kind === 'same') return 0;
  if (l.kind === 'calibrated') return estimate?.offset;
  return undefined;
}

/**
 * Combine what was learned with the user's overrides. An override is a
 * statement about a pair of gyms (its gym and the gym it was compared with)
 * and always wins for its gym:
 *  - compared with today's reference gym: used as it is;
 *  - set on today's reference gym, compared with gym g (the reference has
 *    changed since): read backwards for g;
 *  - compared with another gym h: chained through h's offset, when h has one
 *    from what was learned or from a direct override. Otherwise the gym isn't
 *    converted (never falls back to what was learned against the user's word).
 */
function resolveOverrides(
  ref: string | undefined,
  learned: ReadonlyMap<string, { learned: LearnedCalibration; estimate?: GymEstimate }>,
  overrides: readonly GymCalibrationOverride[],
): Map<string, { offset?: number; source: GymCalibration['source']; override?: GymCalibrationOverride }> {
  const out = new Map<string, { offset?: number; source: GymCalibration['source']; override?: GymCalibrationOverride }>();
  const own = new Map(overrides.map((o) => [o.gymId, o]));
  if (ref === undefined) {
    for (const o of overrides) out.set(o.gymId, { source: 'override', override: o });
    return out;
  }
  out.set(ref, { offset: 0, source: 'reference', ...(own.has(ref) ? { override: own.get(ref) } : {}) });
  const offsetFromFactor = (f: number | undefined) => (f === undefined ? undefined : -Math.log(f));

  // Direct statements against today's reference gym.
  const direct = new Map<string, number | undefined>();
  for (const o of overrides) {
    if (o.gymId !== ref && o.relativeToGymId === ref) direct.set(o.gymId, offsetFromFactor(overrideFactor(o)));
  }
  const refOwn = own.get(ref);
  if (refOwn && !direct.has(refOwn.relativeToGymId) && !own.has(refOwn.relativeToGymId)) {
    // Reference R said: weight at R × f = effort at g, so o_g = ln f.
    const f = overrideFactor(refOwn);
    direct.set(refOwn.relativeToGymId, f === undefined ? undefined : Math.log(f));
  }
  const fromLearned = (g: string) => {
    const l = learned.get(g);
    return l ? learnedOffset(l.learned, l.estimate) : undefined;
  };
  const known = (g: string) => (g === ref ? 0 : direct.has(g) ? direct.get(g) : own.has(g) ? undefined : fromLearned(g));

  for (const g of new Set([...learned.keys(), ...overrides.map((o) => o.gymId), ...direct.keys()])) {
    if (g === ref) continue;
    const o = own.get(g);
    if (direct.has(g)) {
      const offset = direct.get(g);
      out.set(g, { ...(offset !== undefined ? { offset } : {}), source: 'override', ...(o ? { override: o } : {}) });
      continue;
    }
    if (o) {
      const base = known(o.relativeToGymId);
      const f = overrideFactor(o);
      const offset = base === undefined || f === undefined ? undefined : base - Math.log(f);
      out.set(g, { ...(offset !== undefined && !checkRate('calibrationFactor', Math.exp(-offset)).length ? { offset } : {}), source: 'override', override: o });
      continue;
    }
    const offset = fromLearned(g);
    out.set(g, offset === undefined ? { source: 'none' } : { offset, source: 'learned' });
  }
  return out;
}
