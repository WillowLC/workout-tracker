// "What works for you" (docs/feature-plan.md, Phases 10A and 10B): personal
// training insights. One pipeline for every kind:
//
//   clean data → compute candidates → run the gates → word the survivors
//
// Kind 1 (set ranges per muscle) and kind 2 (rep-range payoff) measure
// progress rates in 28-day windows (Phase 10A); kind 3 (good-day conditions,
// goodDay.ts) measures each session against what earlier sessions predicted,
// and kind 4 (comeback history, comebackInsights.ts) describes past breaks
// (Phase 10B). Kinds 1–3 go through every gate (G1–G8) with one
// Benjamini–Hochberg pass across all of them; kind 4 is descriptive, so only
// G1, G2 and G8 apply. notEnoughData() says what each kind still needs.
//
// Nothing is stored: like the PR table, insights are derived from history.
// Everything random is seeded from the candidate's ID, so the same data always
// gives the same insights.
import type { BodyweightEntry, DayNote, Exercise, Muscle, Workout } from '../../domain/types';
import { MUSCLES } from '../../domain/types';
import { MUSCLE_LABELS, muscleSets } from '../../domain/muscles';
import { statSets } from '../../domain/records';
import {
  COMEBACK_LENGTH_GROUPS, COMEBACK_MIN_BREAKS, COMEBACK_MIN_OBSERVATIONS, FDR_Q, GOOD_DAY_PER_LIFT_MIN_SESSIONS, HEAVY_MAX_REPS, LOO_SHARE,
  MIN_EFFECT_DAY, MIN_EFFECT_DOSE, MIN_EFFECT_REPS, MIN_SESSIONS_PER_BIN, MIN_WINDOWS_PER_BIN, MIN_WINDOWS_TOTAL, MODERATE_MAX_REPS,
  REP_RANGE_DOMINANT_SHARE, REPLICATION_SHARE, STRONG_BIN_FACTOR, STRONG_Q, WINDOW_DAYS,
} from './config';
import { comebackHistory } from './comeback';
import { breakLengthWords, comebackGroups, comebackSentence, type ComebackGroup, type ComebackGroupBreak } from './comebackInsights';
import {
  ATOM_COUNT, GOOD_DAY_CONDITIONS, GOOD_DAY_TITLES, goodDayBinLabel, goodDaySentence, goodDaySessions, mergeOrderedBins,
  type GoodDayCondition, type GoodDaySession,
} from './goodDay';
import { checkCount, checkEvidence, checkFinite, checkRate, checkSessionPerformances, checkShare, guardItem, type Citation, type Violation } from './invariants';
import { validReps, type BodyweightLookup } from './loads';
import { seedFrom } from './random';
import {
  analysisBodyweight, localDay, prepareAnalysis, selectAnalysisWorkouts, type AnalysisSource, type Excluded, type GymFactor, type SessionPerformance, type Suspect,
} from './sessions';
import { benjaminiHochberg, bestBinDifference, bestOfBinsRankTest, bootstrapMedianDiff, median } from './stats';
import { dayStartMs, progressRate, trainingWindows, type TrainingWindow, type WindowDropReason } from './windows';

export type InsightKind = 'setRange' | 'repRange' | 'goodDay' | 'comeback';
/** The kinds that are hypothesis tests (every gate, Benjamini–Hochberg together). */
export type TestedKind = Exclude<InsightKind, 'comeback'>;
export type InsightStrength = 'strong' | 'moderate';
export type GateId = 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6' | 'G7' | 'G8';

export interface EvidenceBin {
  label: string;
  /** Units in the bin: windows, lift-windows when pooled, sessions for good days. */
  n: number;
  /** Median value: progress rate (% a month), or good-day residual (%). */
  median: number;
}

/**
 * One measured unit: a window (set ranges, one lift's rep ranges), a lift in a
 * window (pooled rep ranges) or a session of a lift (good days).
 */
export interface EvidenceUnit {
  /** Window kinds: the window index and its local days (see localDay). */
  window?: number;
  startDay?: number;
  endDay?: number;
  /** Good days: the session's workout and local day. */
  workoutId?: string;
  day?: number;
  bin: number;
  /** Progress rate (% a month), or the session's residual against its expected value (%). */
  y: number;
  /** Set ranges: average weekly sets of the muscle in the window. */
  x?: number;
  /** Rep ranges and good days: the lift. */
  exerciseId?: string;
  /** Good days: the expected session performance (kg, gym-adjusted). */
  expectedKg?: number;
}

export interface Evidence {
  /** Units measured (windows, lift-windows when pooled, or sessions). */
  n: number;
  /** Start (ms) of the first and last workout the values came from. */
  dateRange: { from: number; to: number };
  bins: EvidenceBin[];
  /** Index of the best bin in `bins`. */
  best: number;
  /** Median of every unit outside the best bin. */
  restMedian: number;
  /** Best bin's median − the rest's: percentage points a month (window kinds) or percent (good days). */
  effect: number;
  unit: 'pctPerMonth' | 'pct';
  /** 90% percentile-bootstrap interval of the effect. */
  ci90: [number, number];
  pPerm: number;
  qFdr: number;
  /** The effect within the older and the newer half of the data (windows, or workout days). */
  splitHalf: { first: number; second: number };
  looStable: boolean;
  /** Smallest effect left after leaving out any one window (window kinds) or workout (good days). */
  looMin: number;
  units: EvidenceUnit[];
  /** Sessions the values were computed from, good days' earlier sessions included (checked against the raw workouts). */
  citations: Citation[];
}

/** Comeback history (kind 4): what happened after past breaks of one length. */
export interface ComebackEvidence {
  /** Lift restarts (a lift's first session after a break, compared with its baseline). */
  n: number;
  breaks: number;
  /** Start (ms) of the last workout before the first break, and of the last return. */
  dateRange: { from: number; to: number };
  /** Break lengths in the group (days), shortest and longest. */
  gapDays: [number, number];
  /** Median restart ratio (first session after ÷ baseline). */
  restartMedian: number;
  /** Median sessions to get back to 97% of the baseline; undefined when most never did within the tracked weeks, or none is judged yet. */
  sessionsToReturnMedian?: number;
  back: number;
  notBack: number;
  /** Not back yet, and still within the tracked weeks: left out of the sessions median. */
  stillTracking: number;
  items: ComebackGroupBreak[];
  /** The workouts before and after each break (checked against the raw workouts). */
  citations: Citation[];
}

export interface DroppedWindow {
  startDay: number;
  endDay: number;
  /** Local midnight (ms) of the first day. */
  from: number;
  reason: WindowDropReason;
  /** Set for a window left out for one lift only. */
  exerciseId?: string;
}

export interface InsightExcluded {
  suspects: Suspect[];
  unreliableLifts: Excluded['unreliableLifts'];
  /** Lifts whose high-rep sessions failed the sense check (optional: absent on items cached before it existed). */
  highRepMismatch?: Excluded['highRepMismatch'];
  windowsDropped: DroppedWindow[];
  /** Good days: sessions with no expected value (too few earlier sessions, or after a gap of more than 21 days). */
  sessionsSkipped?: number;
}

/** Set each muscle's weekly target to min–max (muscles that share the same lifts and sets come as one insight). */
export type InsightAction = { kind: 'adoptTarget'; muscles: Muscle[]; min: number; max: number };

interface InsightBase {
  id: string;
  title: string;
  sentence: string;
  /** Comeback history is descriptive: always 'moderate'. */
  strength: InsightStrength;
  excluded: InsightExcluded;
  /** What it is about. */
  muscles?: Muscle[];
  exerciseId?: string;
}

/** Kinds 1–3: passed every gate. */
export interface TestedInsight extends InsightBase {
  kind: TestedKind;
  evidence: Evidence;
  action?: InsightAction;
  /** Good days: the condition. */
  condition?: GoodDayCondition;
}

/** Kind 4: comeback history (descriptive; G1, G2 and G8). */
export interface ComebackInsight extends InsightBase {
  kind: 'comeback';
  evidence: ComebackEvidence;
}

export type Insight = TestedInsight | ComebackInsight;

export const isTestedInsight = (i: Insight): i is TestedInsight => i.kind !== 'comeback';

/** How one candidate fared, shown or not (for the harness and the "not enough data" report). */
export interface CandidateReport {
  id: string;
  kind: InsightKind;
  /**
   * False: failed G1 (sample minimums), so nothing else was checked. Tested
   * candidates of kinds 1–3 are counted in Benjamini–Hochberg; comeback
   * candidates never are (descriptive).
   */
  tested: boolean;
  shown: boolean;
  /** Every gate that failed (G2 and G8 are only checked once the others pass). */
  failed: GateId[];
  n: number;
  binSizes: number[];
  effect?: number;
  ci90?: [number, number];
  p?: number;
  q?: number;
  splitHalf?: { first: number; second: number };
  looMin?: number;
}

export interface WhatWorksInput {
  workouts: readonly Workout[];
  exercises: ReadonlyMap<string, Exercise>;
  /** The "count warm-ups in stats" setting. */
  countWarmups: boolean;
  dayNotes: readonly DayNote[];
  bodyweightEntries?: readonly BodyweightEntry[];
  /** From calibrateGyms(...).gymFactor: machine sessions at other gyms are converted, or left out. */
  gymFactor?: GymFactor;
  now: number;
  /** Gym names by ID, for good-day sentences about gyms. */
  gymNames?: ReadonlyMap<string, string>;
  /** Resample counts (defaults from config); the harness may lower them. */
  permutations?: number;
  bootstraps?: number;
}

/** What a kind still needs before anything of it can be shown. */
export interface NotEnoughData {
  kind: InsightKind;
  /** What is counted: usable 4-week windows, windows per rep range, sessions per group, or breaks. */
  measure: 'windows' | 'windowsPerRange' | 'sessionsPerGroup' | 'breaks';
  need: number;
  have: number;
  /** "Set ranges: needs 12 usable 4-week windows; you have 9." */
  text: string;
}

export interface WhatWorksResult {
  source: AnalysisSource;
  insights: Insight[];
  candidates: CandidateReport[];
  windows: TrainingWindow[];
  excluded: Excluded;
  /** One entry per kind with no candidate past G1 (empty when every kind could be tested). */
  notEnough: NotEnoughData[];
}

// ---------------------------------------------------------------------------
// Candidates

interface Unit extends EvidenceUnit {
  /** Sessions the value was measured on (date range, invariants, citations). */
  sessions: SessionPerformance[];
  /** More sessions it depends on (good days: the earlier sessions behind the expected value); cited and checked too. */
  cited?: SessionPerformance[];
  /** Chronological position for G6 (window index, or local day). */
  order: number;
  /** What G7 leaves out at a time (window index, or workout ID). */
  looKey: number | string;
}

interface Candidate {
  id: string;
  kind: TestedKind;
  binLabels: string[];
  /** Rep ranges: the range of each bin (for wording). */
  binRanges?: RepBand[];
  units: Unit[];
  /** Unit of y and the effect. */
  unit: Evidence['unit'];
  minEffect: number;
  minPerBin: number;
  /** G1 passed. */
  enough: boolean;
  /** Permutation within lifts (pooled rep ranges, pooled good days). */
  stratified: boolean;
  /** Good days: the condition and the atoms in each bin (see goodDay.ts). */
  goodDay?: { condition: GoodDayCondition; groups: (number | string)[][] };
  muscles?: Muscle[];
  exerciseId?: string;
  excluded: InsightExcluded;
}

const sessionsIn = (sessions: readonly SessionPerformance[], w: TrainingWindow) => sessions.filter((s) => s.day >= w.startDay && s.day < w.endDay);

const dropped = (w: TrainingWindow, reason: WindowDropReason, exerciseId?: string): DroppedWindow => ({
  startDay: w.startDay,
  endDay: w.endDay,
  from: dayStartMs(w.startDay),
  reason,
  ...(exerciseId ? { exerciseId } : {}),
});

/**
 * Tertiles of x from the person's own distribution: cut after the ⌈n/3⌉-th and
 * ⌈2n/3⌉-th smallest values. Equal values always share a bin (weekly sets are
 * often identical for weeks), so a run of ties at a cut goes wholly below or
 * above it, whichever leaves the smallest bin largest (below on a draw). A bin
 * can still come out small, and then fails G1.
 */
export function tertileBins(xs: readonly number[]): { bins: number[]; ranges: [number, number][] } {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (!n) return { bins: [], ranges: [] };
  // For a cut at position k (k values below), the two tie-respecting options.
  const options = (k: number): number[] => {
    if (k <= 0 || k >= n || s[k - 1] !== s[k]) return [k];
    let lo = k;
    while (lo > 0 && s[lo - 1] === s[k]) lo--;
    let hi = k;
    while (hi < n && s[hi] === s[k - 1]) hi++;
    return [hi, lo];
  };
  let best: [number, number] = [0, 0];
  let bestMin = -1;
  for (const a of options(Math.ceil(n / 3))) {
    for (const b of options(Math.ceil((2 * n) / 3))) {
      if (b < a) continue;
      const m = Math.min(a, b - a, n - b);
      if (m > bestMin) [best, bestMin] = [[a, b], m];
    }
  }
  const [a, b] = best;
  const c1 = a > 0 ? s[a - 1] : -Infinity;
  const c2 = b > 0 ? s[b - 1] : -Infinity;
  const bins = xs.map((x) => (x <= c1 ? 0 : x <= c2 ? 1 : 2));
  const ranges: [number, number][] = [0, 1, 2].map((bin) => {
    const members = xs.filter((_, i) => bins[i] === bin);
    return members.length ? [Math.min(...members), Math.max(...members)] : [NaN, NaN];
  });
  return { bins, ranges };
}

/** "12–16", or "12" when both ends round the same. */
export function setRangeLabel([lo, hi]: [number, number]): string {
  const a = Math.round(lo);
  const b = Math.round(hi);
  return a === b ? `${a}` : `${a}–${b}`;
}

/** Kind 1: set ranges per muscle (dose-response). */
function setRangeCandidates(ctx: Context): Candidate[] {
  const out: Candidate[] = [];
  const signatures = new Map<Candidate, string>();
  const weeks = WINDOW_DAYS / 7;
  const setsByWindow = new Map<number, ReturnType<typeof muscleSets>>();
  const setsOf = (w: TrainingWindow) => {
    let s = setsByWindow.get(w.index);
    if (!s) setsByWindow.set(w.index, (s = muscleSets(w.workouts, ctx.exMap, ctx.countWarmups)));
    return s;
  };
  for (const muscle of MUSCLES) {
    const primary = ctx.reliable.filter((l) => ctx.exercises.get(l.exerciseId)?.primaryMuscles?.includes(muscle));
    if (!primary.length) continue;
    const units: Unit[] = [];
    const windowsDropped: DroppedWindow[] = [...ctx.windowsDropped];
    for (const w of ctx.usable) {
      const rates: number[] = [];
      const sessions: SessionPerformance[] = [];
      for (const lift of primary) {
        const inW = sessionsIn(lift.sessions, w);
        const r = progressRate(inW);
        if (r === undefined) continue;
        rates.push(r);
        sessions.push(...inW);
      }
      if (!rates.length) {
        windowsDropped.push(dropped(w, 'few-sessions'));
        continue;
      }
      units.push({ window: w.index, startDay: w.startDay, endDay: w.endDay, bin: 0, y: median(rates), x: setsOf(w)[muscle].total / weeks, sessions, order: w.index, looKey: w.index });
    }
    const { bins, ranges } = tertileBins(units.map((u) => u.x!));
    units.forEach((u, i) => (u.bin = bins[i]));
    const sizes = [0, 1, 2].map((b) => bins.filter((x) => x === b).length);
    const liftIds = new Set(primary.map((l) => l.exerciseId));
    // Muscles trained by the same lifts with the same weekly sets (e.g. both biceps heads) are one test, not two.
    const signature = JSON.stringify(units.map((u) => [u.window, u.x, u.y]));
    const twin = out.find((c) => signatures.get(c) === signature);
    if (twin) {
      twin.muscles!.push(muscle);
      twin.id = `setRange:${twin.muscles!.join('+')}`;
      twin.excluded.unreliableLifts.push(
        ...ctx.excluded.unreliableLifts.filter((u) => ctx.exercises.get(u.exerciseId)?.primaryMuscles?.includes(muscle) && !twin.excluded.unreliableLifts.includes(u)),
      );
      continue;
    }
    const c: Candidate = {
      id: `setRange:${muscle}`,
      kind: 'setRange',
      binLabels: ranges.map(setRangeLabel),
      units,
      unit: 'pctPerMonth',
      minEffect: MIN_EFFECT_DOSE,
      minPerBin: MIN_WINDOWS_PER_BIN,
      enough: units.length >= MIN_WINDOWS_TOTAL && sizes.every((n) => n >= MIN_WINDOWS_PER_BIN),
      stratified: false,
      muscles: [muscle],
      excluded: {
        suspects: ctx.excluded.suspects.filter((s) => liftIds.has(s.exerciseId)),
        unreliableLifts: ctx.excluded.unreliableLifts.filter((u) => ctx.exercises.get(u.exerciseId)?.primaryMuscles?.includes(muscle)),
        highRepMismatch: ctx.excluded.highRepMismatch.filter((m) => liftIds.has(m.exerciseId)),
        windowsDropped,
      },
    };
    signatures.set(c, signature);
    out.push(c);
  }
  return out;
}

export type RepBand = 'heavy' | 'moderate' | 'light';
export const REP_RANGES: readonly RepBand[] = ['heavy', 'moderate', 'light'];

export const repRangeOf = (reps: number): RepBand => (reps <= HEAVY_MAX_REPS ? 'heavy' : reps <= MODERATE_MAX_REPS ? 'moderate' : 'light');

/** "1–5", "6–12", "13+". */
export const repRangeReps = (r: RepBand) => (r === 'heavy' ? `1–${HEAVY_MAX_REPS}` : r === 'moderate' ? `${HEAVY_MAX_REPS + 1}–${MODERATE_MAX_REPS}` : `${MODERATE_MAX_REPS + 1}+`);

/**
 * The rep range holding at least REP_RANGE_DOMINANT_SHARE of a lift's working
 * sets in some workouts, 'mixed' when none does, undefined with no sets.
 */
export function dominantRepRange(workouts: readonly Workout[], exerciseId: string, countWarmups: boolean): RepBand | 'mixed' | undefined {
  const counts: Record<RepBand, number> = { heavy: 0, moderate: 0, light: 0 };
  let total = 0;
  for (const w of workouts) {
    for (const we of w.exercises) {
      if (we.exerciseId !== exerciseId) continue;
      for (const s of statSets(we, countWarmups)) {
        if (!validReps(s.reps)) continue;
        counts[repRangeOf(s.reps)]++;
        total++;
      }
    }
  }
  if (!total) return undefined;
  return REP_RANGES.find((r) => counts[r] / total >= REP_RANGE_DOMINANT_SHARE - 1e-9) ?? 'mixed';
}

/** Kind 2: rep-range payoff, per lift and pooled across lifts (permutation within lifts). */
function repRangeCandidates(ctx: Context): Candidate[] {
  const out: Candidate[] = [];
  const pooled: Unit[] = [];
  const pooledDropped: DroppedWindow[] = [...ctx.windowsDropped];
  const pooledLifts = new Set<string>();
  for (const lift of ctx.reliable) {
    const id = lift.exerciseId;
    const units: Unit[] = [];
    const windowsDropped: DroppedWindow[] = [...ctx.windowsDropped];
    for (const w of ctx.usable) {
      const range = dominantRepRange(w.workouts, id, ctx.countWarmups);
      if (range === undefined) continue; // not trained in this window
      if (range === 'mixed') {
        windowsDropped.push(dropped(w, 'mixed-reps', id));
        continue;
      }
      const inW = sessionsIn(lift.sessions, w);
      const y = progressRate(inW);
      if (y === undefined) {
        windowsDropped.push(dropped(w, 'few-sessions', id));
        continue;
      }
      units.push({ window: w.index, startDay: w.startDay, endDay: w.endDay, bin: REP_RANGES.indexOf(range), y, exerciseId: id, sessions: inW, order: w.index, looKey: w.index });
    }
    const present = REP_RANGES.filter((_, b) => units.some((u) => u.bin === b));
    if (present.length < 2) continue; // never varied its rep range: nothing to compare
    pooled.push(...units);
    pooledLifts.add(id);
    pooledDropped.push(...windowsDropped.filter((d) => d.exerciseId === id));
    out.push(
      repRangeCandidate(`repRange:${id}`, units, false, MIN_WINDOWS_PER_BIN * 2, {
        suspects: ctx.excluded.suspects.filter((s) => s.exerciseId === id),
        unreliableLifts: [],
        highRepMismatch: ctx.excluded.highRepMismatch.filter((m) => m.exerciseId === id),
        windowsDropped,
      }, id),
    );
  }
  if (pooledLifts.size >= 2) {
    out.push(
      repRangeCandidate('repRange:all', pooled, true, MIN_WINDOWS_TOTAL, {
        suspects: ctx.excluded.suspects.filter((s) => pooledLifts.has(s.exerciseId)),
        unreliableLifts: ctx.excluded.unreliableLifts,
        highRepMismatch: ctx.excluded.highRepMismatch.filter((m) => pooledLifts.has(m.exerciseId)),
        windowsDropped: pooledDropped,
      }),
    );
  }
  return out;
}

/** Keep the ranges with at least MIN_WINDOWS_PER_BIN units; G1 needs two of them and `minTotal` units. */
function repRangeCandidate(id: string, all: Unit[], stratified: boolean, minTotal: number, excluded: InsightExcluded, exerciseId?: string): Candidate {
  const qualifying = REP_RANGES.filter((_, b) => all.filter((u) => u.bin === b).length >= MIN_WINDOWS_PER_BIN);
  const enoughRanges = qualifying.length >= 2;
  const keep = enoughRanges ? qualifying : REP_RANGES.filter((_, b) => all.some((u) => u.bin === b));
  const units = all
    .filter((u) => keep.includes(REP_RANGES[u.bin]))
    .map((u) => ({ ...u, bin: keep.indexOf(REP_RANGES[u.bin]) }));
  return {
    id,
    kind: 'repRange',
    binLabels: keep.map((r) => `${r} (${repRangeReps(r)})`),
    binRanges: keep,
    units,
    unit: 'pctPerMonth',
    minEffect: MIN_EFFECT_REPS,
    minPerBin: MIN_WINDOWS_PER_BIN,
    enough: enoughRanges && units.length >= minTotal,
    stratified,
    exerciseId,
    excluded,
  };
}

/**
 * Kind 3: good-day conditions. Pooled across reliable lifts (permutation
 * within lifts) and per lift for lifts with at least
 * GOOD_DAY_PER_LIFT_MIN_SESSIONS sessions; one candidate per condition. Bins
 * are merged until each has MIN_SESSIONS_PER_BIN sessions (ordered conditions
 * with a neighbour; gyms below the minimum are left out instead).
 */
function goodDayCandidates(ctx: Context): Candidate[] {
  const { units: all, skipped } = goodDaySessions({ lifts: ctx.reliable, workouts: ctx.workouts, exercises: ctx.exercises, countWarmups: ctx.countWarmups });
  const out: Candidate[] = [];
  const byLift = new Map<string, GoodDaySession[]>();
  for (const u of all) byLift.set(u.session.exerciseId, [...(byLift.get(u.session.exerciseId) ?? []), u]);
  const skippedOf = (id?: string) => (id ? ctx.reliable.find((l) => l.exerciseId === id)!.sessions.length - (byLift.get(id)?.length ?? 0) : skipped);
  const levels: { exerciseId?: string; units: GoodDaySession[] }[] = [];
  if (byLift.size >= 2) levels.push({ units: all });
  for (const [exerciseId, units] of byLift) if (units.length >= GOOD_DAY_PER_LIFT_MIN_SESSIONS) levels.push({ exerciseId, units });

  for (const level of levels) {
    for (const condition of GOOD_DAY_CONDITIONS) {
      const applicable = level.units.filter((u) => u.atoms[condition] !== undefined);
      if (!applicable.length) continue;
      let groups: (number | string)[][];
      if (condition === 'gym') {
        const counts = new Map<string, number>();
        for (const u of applicable) counts.set(String(u.atoms.gym), (counts.get(String(u.atoms.gym)) ?? 0) + 1);
        if (counts.size < 2) continue; // one gym: nothing to compare
        const big = [...counts].filter(([, n]) => n >= MIN_SESSIONS_PER_BIN).map(([g]) => g).sort();
        groups = big.length >= 2 ? big.map((g) => [g]) : [...counts.keys()].sort().map((g) => [g]);
      } else {
        const counts = Array.from({ length: ATOM_COUNT[condition] }, (_, a) => applicable.filter((u) => u.atoms[condition] === a).length);
        if (counts.filter((n) => n > 0).length < 2) continue; // never varied: nothing to compare
        groups = mergeOrderedBins(counts, MIN_SESSIONS_PER_BIN);
      }
      const binOf = (u: GoodDaySession) => groups.findIndex((g) => g.includes(u.atoms[condition]!));
      const units: Unit[] = applicable
        .filter((u) => binOf(u) >= 0)
        .map((u) => ({
          workoutId: u.session.workoutId,
          day: u.session.day,
          bin: binOf(u),
          y: u.residualPct,
          exerciseId: u.session.exerciseId,
          expectedKg: u.expectedKg,
          sessions: [u.session],
          cited: u.basis,
          order: u.session.day,
          looKey: u.session.workoutId,
        }));
      const sizes = groups.map((_, b) => units.filter((u) => u.bin === b).length);
      const liftIds = new Set(units.map((u) => u.exerciseId!));
      out.push({
        id: `goodDay:${condition}:${level.exerciseId ?? 'all'}`,
        kind: 'goodDay',
        binLabels: groups.map((g) => goodDayBinLabel(condition, g, ctx.gymNames)),
        units,
        unit: 'pct',
        minEffect: MIN_EFFECT_DAY,
        minPerBin: MIN_SESSIONS_PER_BIN,
        enough: groups.length >= 2 && sizes.every((n) => n >= MIN_SESSIONS_PER_BIN),
        stratified: !level.exerciseId,
        goodDay: { condition, groups },
        ...(level.exerciseId ? { exerciseId: level.exerciseId } : {}),
        excluded: {
          suspects: ctx.excluded.suspects.filter((s) => liftIds.has(s.exerciseId)),
          unreliableLifts: level.exerciseId ? [] : ctx.excluded.unreliableLifts,
          highRepMismatch: ctx.excluded.highRepMismatch.filter((m) => liftIds.has(m.exerciseId)),
          windowsDropped: [],
          sessionsSkipped: skippedOf(level.exerciseId),
        },
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Testing and the gates

/** median(bin) − median(rest); NaN when either side is empty. */
function binDiff(units: readonly Unit[], bin: number): number {
  const a: number[] = [];
  const b: number[] = [];
  for (const u of units) (u.bin === bin ? a : b).push(u.y);
  return a.length && b.length ? median(a) - median(b) : NaN;
}

interface Tested {
  c: Candidate;
  best: number;
  effect: number;
  restMedian: number;
  binMedians: number[];
  p: number;
  q: number;
  ci?: [number, number];
  split: { first: number; second: number };
  /** Computed only once G3 passes (it is the slow part with many sessions). */
  looMin?: number;
}

function testCandidate(c: Candidate, permutations: number | undefined): Omit<Tested, 'q' | 'ci'> {
  const values = c.units.map((u) => u.y);
  const bins = c.units.map((u) => u.bin);
  const k = c.binLabels.length;
  // The best bin and the effect are medians, as specified. The permutation p
  // (G5) scores each shuffle by mean ranks instead: with bins of 4 to 8
  // windows, a median difference gives p-values with a floor (a shuffle that
  // hands one bin a bare majority of the high windows matches it), so even a
  // huge effect could not pass Benjamini–Hochberg. Ranks keep the robustness.
  const t = bestBinDifference(values, bins, k);
  const { p } = bestOfBinsRankTest(values, bins, k, {
    seed: seedFrom(c.id),
    n: permutations,
    strata: c.stratified ? c.units.map((u) => u.exerciseId ?? '') : undefined,
  });
  const binMedians = Array.from({ length: k }, (_, b) => median(c.units.filter((u) => u.bin === b).map((u) => u.y)));
  const restMedian = median(c.units.filter((u) => u.bin !== t.bin).map((u) => u.y));

  // G6: older and newer half of the windows (or workout days) these units come from.
  const orders = [...new Set(c.units.map((u) => u.order))].sort((a, b) => a - b);
  const cut = orders[orders.length >> 1];
  const first = binDiff(c.units.filter((u) => u.order < cut), t.bin);
  const second = binDiff(c.units.filter((u) => u.order >= cut), t.bin);
  return { c, best: t.bin, effect: t.diff, restMedian, binMedians, p, split: { first, second } };
}

/** G7: the smallest effect left after leaving out each window (or workout) in turn. */
function leaveOneOutMin(c: Candidate, best: number): number {
  let looMin = Infinity;
  for (const key of new Set(c.units.map((u) => u.looKey))) {
    const d = binDiff(c.units.filter((u) => u.looKey !== key), best);
    looMin = Number.isFinite(d) ? Math.min(looMin, d) : -Infinity;
  }
  return looMin;
}

/** G3–G7 for a tested candidate (G1 passed, q known). */
function statisticalGates(t: Tested): GateId[] {
  const min = t.c.minEffect;
  const failed: GateId[] = [];
  if (!(t.effect >= min)) failed.push('G3');
  if (!(t.ci && t.ci[0] > 0)) failed.push('G4');
  if (!(t.q <= FDR_Q)) failed.push('G5');
  if (!(t.split.first >= min * REPLICATION_SHARE && t.split.second >= min * REPLICATION_SHARE)) failed.push('G6');
  if (!(t.looMin !== undefined && t.looMin >= min * LOO_SHARE)) failed.push('G7');
  return failed;
}

/** G8: every shown rate (progress % a month) or residual (good days, %) is plausible. */
function plausibilityViolations(t: Tested): Violation[] {
  const kind = t.c.kind === 'goodDay' ? 'goodDayResidualPct' : 'progressPctPerMonth';
  return [...t.binMedians, t.restMedian].flatMap((v) => checkRate(kind, v));
}

/** G2: every number and cited item passes the shared invariants. */
function invariantViolations(t: Tested, e: Evidence, ctx: Context): Violation[] {
  const sessions = t.c.units.flatMap((u) => [...u.sessions, ...(u.cited ?? [])]);
  return [
    ...checkFinite('effect', e.effect),
    ...checkFinite('restMedian', e.restMedian),
    ...e.ci90.flatMap((v, i) => checkFinite(`ci90.${i}`, v)),
    ...checkFinite('splitHalf.first', e.splitHalf.first),
    ...checkFinite('splitHalf.second', e.splitHalf.second),
    ...checkShare('pPerm', e.pPerm),
    ...checkShare('qFdr', e.qFdr),
    ...checkCount('n', e.n),
    ...e.bins.flatMap((b, i) => [...checkCount(`bins.${i}.n`, b.n), ...checkFinite(`bins.${i}.median`, b.median)]),
    ...e.units.flatMap((u, i) => [
      ...checkFinite(`units.${i}.y`, u.y),
      ...(u.x === undefined ? [] : checkFinite(`units.${i}.x`, u.x)),
      ...(u.expectedKg === undefined ? [] : checkFinite(`units.${i}.expectedKg`, u.expectedKg)),
    ]),
    ...checkSessionPerformances(sessions),
    ...checkEvidence(e.citations, {
      workouts: ctx.workouts,
      exercises: ctx.exercises,
      countWarmups: ctx.countWarmups,
      bodyweight: ctx.bodyweight,
    }),
  ];
}

/** Each cited session once (good days share earlier sessions). */
function citationsOf(sessions: readonly SessionPerformance[]): Citation[] {
  const seen = new Set<string>();
  const out: Citation[] = [];
  for (const s of sessions) {
    const key = `${s.workoutId}|${s.exerciseId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: 'session', workoutId: s.workoutId, exerciseId: s.exerciseId, at: s.at, e1rmKg: s.e1rmKg });
  }
  return out;
}

function evidenceOf(t: Tested): Evidence {
  const { c } = t;
  const sessions = c.units.flatMap((u) => u.sessions);
  const ats = sessions.map((s) => s.at);
  let from = Infinity;
  let to = -Infinity;
  for (const a of ats) [from, to] = [Math.min(from, a), Math.max(to, a)];
  return {
    n: c.units.length,
    dateRange: { from, to },
    bins: c.binLabels.map((label, b) => ({ label, n: c.units.filter((u) => u.bin === b).length, median: t.binMedians[b] })),
    best: t.best,
    restMedian: t.restMedian,
    effect: t.effect,
    unit: c.unit,
    ci90: t.ci ?? [NaN, NaN],
    pPerm: t.p,
    qFdr: t.q,
    splitHalf: t.split,
    looStable: t.looMin !== undefined && t.looMin >= c.minEffect * LOO_SHARE,
    looMin: t.looMin ?? NaN,
    units: c.units.map(({ sessions: _s, cited: _c, order: _o, looKey: _k, ...u }) => u),
    citations: citationsOf(c.units.flatMap((u) => [...u.sessions, ...(u.cited ?? [])])),
  };
}

// ---------------------------------------------------------------------------
// Wording (never causal; one decimal at most)

/** "+2.1%", "−0.4%", "0%". */
export function formatRate(pct: number): string {
  const r = Math.round(pct * 10) / 10;
  if (r === 0) return '0%';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(1)}%`;
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** "a", "a and b", "a, b and c". */
const joinWords = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

function word(t: Tested, ctx: Context): Pick<TestedInsight, 'title' | 'sentence' | 'action'> {
  const { c } = t;
  if (c.goodDay) {
    const { condition, groups } = c.goodDay;
    const name = c.exerciseId ? (ctx.exercises.get(c.exerciseId)?.name ?? 'lift') : undefined;
    const nBest = c.units.filter((u) => u.bin === t.best).length;
    return {
      title: `Good days: ${name ? `${name}, ` : ''}${GOOD_DAY_TITLES[condition]}`,
      sentence: goodDaySentence({
        condition,
        who: name ? `Your ${name}` : 'Your lifts',
        effectPct: t.effect,
        best: groups[t.best],
        rest: groups.filter((_, b) => b !== t.best).flat(),
        nBest,
        nRest: c.units.length - nBest,
        gymNames: ctx.gymNames,
      }),
    };
  }
  const best = formatRate(t.binMedians[t.best]);
  const rest = formatRate(t.restMedian);
  if (c.kind === 'setRange') {
    const label = joinWords(c.muscles!.map((m) => lowerFirst(MUSCLE_LABELS[m])));
    const xs = c.units.filter((u) => u.bin === t.best).map((u) => u.x!);
    const min = Math.round(Math.min(...xs));
    const max = Math.max(min, Math.round(Math.max(...xs)));
    return {
      title: `Set ranges: ${label}`,
      sentence: `Your ${label} lifts progressed fastest at about ${c.binLabels[t.best]} sets a week (${best} a month), compared with ${rest} at other amounts.`,
      action: { kind: 'adoptTarget', muscles: [...c.muscles!], min, max },
    };
  }
  const ranges = c.binRanges!;
  const others = ranges.filter((_, i) => i !== t.best);
  const restWord = others.length === 1 ? others[0] : 'other';
  const range = ranges[t.best];
  const who = c.exerciseId ? (ctx.exercises.get(c.exerciseId)?.name ?? 'lift') : 'lifts';
  return {
    title: `Rep ranges: ${c.exerciseId ? who : 'all lifts'}`,
    sentence: `Your ${who} progressed faster in blocks of mostly ${range} sets (${repRangeReps(range)} reps): ${best} a month, against ${rest} in ${restWord} blocks.`,
  };
}

// ---------------------------------------------------------------------------
// The run

interface Context {
  workouts: Workout[];
  exercises: ReadonlyMap<string, Exercise>;
  exMap: Map<string, Exercise>;
  countWarmups: boolean;
  bodyweight: BodyweightLookup;
  usable: TrainingWindow[];
  windowsDropped: DroppedWindow[];
  reliable: { exerciseId: string; sessions: SessionPerformance[]; gymSpecific: boolean }[];
  excluded: Excluded;
  gymNames?: ReadonlyMap<string, string>;
}

/** Compute every candidate, test them, run the gates and word what survives. */
export function whatWorksForYou(input: WhatWorksInput): WhatWorksResult {
  const { source } = selectAnalysisWorkouts(input.workouts);
  const bodyweight = analysisBodyweight(input.bodyweightEntries ?? [], source);
  const data = prepareAnalysis({
    workouts: input.workouts,
    exercises: input.exercises,
    countWarmups: input.countWarmups,
    bodyweight,
    gymFactor: input.gymFactor,
  });
  const windows = trainingWindows({ workouts: data.workouts, dayNotes: input.dayNotes, now: input.now });
  const ctx: Context = {
    workouts: data.workouts,
    exercises: input.exercises,
    exMap: input.exercises as Map<string, Exercise>,
    countWarmups: input.countWarmups,
    bodyweight,
    usable: windows.filter((w) => !w.dropped),
    windowsDropped: windows.filter((w) => w.dropped && w.dropped !== 'in-progress').map((w) => dropped(w, w.dropped!)),
    reliable: [...data.lifts.values()]
      .filter((l) => l.reliable && l.sessions.length)
      .map((l) => ({ exerciseId: l.exerciseId, sessions: l.sessions, gymSpecific: l.gymSpecific })),
    excluded: data.excluded,
    gymNames: input.gymNames,
  };

  const candidates = [...setRangeCandidates(ctx), ...repRangeCandidates(ctx), ...goodDayCandidates(ctx)];
  const tested = candidates.filter((c) => c.enough).map((c) => testCandidate(c, input.permutations));
  // G5 across every candidate tested in this run, all kinds together.
  const qs = benjaminiHochberg(tested.map((t) => t.p));
  const results: Tested[] = tested.map((t, i) => ({ ...t, q: qs[i] }));

  const insights: Insight[] = [];
  const reports: CandidateReport[] = candidates
    .filter((c) => !c.enough)
    .map((c) => ({ id: c.id, kind: c.kind, tested: false, shown: false, failed: ['G1'], n: c.units.length, binSizes: binSizes(c) }));

  for (const t of results) {
    // G4 needs the interval; only worth computing once the effect is big enough.
    if (t.effect >= t.c.minEffect) {
      const inBin = t.c.units.filter((u) => u.bin === t.best).map((u) => u.y);
      const rest = t.c.units.filter((u) => u.bin !== t.best).map((u) => u.y);
      const ci = bootstrapMedianDiff(inBin, rest, { seed: seedFrom(`${t.c.id}:ci`), n: input.bootstraps });
      t.ci = [ci.lo, ci.hi];
      t.looMin = leaveOneOutMin(t.c, t.best);
    }
    const failed = statisticalGates(t);
    let shown = false;
    if (!failed.length) {
      const evidence = evidenceOf(t);
      if (!guardItem(`insight:${t.c.id}`, plausibilityViolations(t))) failed.push('G8');
      else if (!guardItem(`insight:${t.c.id}`, invariantViolations(t, evidence, ctx))) failed.push('G2');
      else {
        shown = true;
        const strong = t.q <= STRONG_Q && evidence.bins.every((b) => b.n >= t.c.minPerBin * STRONG_BIN_FACTOR);
        insights.push({
          id: t.c.id,
          kind: t.c.kind,
          ...word(t, ctx),
          strength: strong ? 'strong' : 'moderate',
          evidence,
          excluded: t.c.excluded,
          ...(t.c.muscles ? { muscles: [...t.c.muscles] } : {}),
          ...(t.c.exerciseId ? { exerciseId: t.c.exerciseId } : {}),
          ...(t.c.goodDay ? { condition: t.c.goodDay.condition } : {}),
        });
      }
    }
    reports.push({
      id: t.c.id,
      kind: t.c.kind,
      tested: true,
      shown,
      failed,
      n: t.c.units.length,
      binSizes: binSizes(t.c),
      effect: t.effect,
      ci90: t.ci,
      p: t.p,
      q: t.q,
      splitHalf: t.split,
      looMin: t.looMin,
    });
  }

  // Kind 4: comeback history (descriptive: G1, G2, G8; never in Benjamini–Hochberg).
  const history = comebackHistory({
    workouts: input.workouts,
    exercises: input.exercises,
    countWarmups: input.countWarmups,
    dayNotes: input.dayNotes,
    bodyweightEntries: input.bodyweightEntries,
    gymFactor: input.gymFactor,
  });
  const groups = comebackGroups(history.breaks, localDay(input.now));
  for (const g of groups) {
    const id = `comeback:${COMEBACK_LENGTH_GROUPS[g.group]}`;
    const report: CandidateReport = { id, kind: 'comeback', tested: g.enough, shown: false, failed: [], n: g.observations, binSizes: [g.breaks.length] };
    reports.push(report);
    if (!g.enough) {
      report.failed.push('G1');
      continue;
    }
    const evidence = comebackEvidence(g, ctx);
    if (!guardItem(id, [...checkRate('comebackFactor', g.restartMedian), ...g.breaks.flatMap((b) => b.lifts.flatMap((l) => checkRate('comebackFactor', l.restartRatio)))])) {
      report.failed.push('G8');
    } else if (!guardItem(id, comebackInvariantViolations(evidence, ctx))) {
      report.failed.push('G2');
    } else {
      report.shown = true;
      insights.push({
        id,
        kind: 'comeback',
        title: `Comebacks: breaks of ${breakLengthWords(g.group)}`,
        sentence: comebackSentence(g),
        strength: 'moderate',
        evidence,
        excluded: { suspects: ctx.excluded.suspects, unreliableLifts: ctx.excluded.unreliableLifts, highRepMismatch: ctx.excluded.highRepMismatch, windowsDropped: [] },
      });
    }
  }

  // Tested kinds first (strong before moderate, then by q), comeback history last.
  const rank = (i: Insight) => (i.kind === 'comeback' ? 2 : i.strength === 'strong' ? 0 : 1);
  const q = (i: Insight) => (isTestedInsight(i) ? i.evidence.qFdr : 0);
  insights.sort((a, b) => rank(a) - rank(b) || q(a) - q(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  reports.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return {
    source: data.source,
    insights,
    candidates: reports,
    windows,
    excluded: data.excluded,
    notEnough: notEnoughData({ candidates, reports, usableWindows: ctx.usable.length, groups, breaks: history.breaks.length }),
  };
}

function comebackEvidence(g: ComebackGroup, ctx: Context): ComebackEvidence {
  const startOf = new Map(ctx.workouts.map((w) => [w.id, w.startedAt]));
  const lastAts = g.breaks.map((b) => startOf.get(b.lastWorkoutId) ?? NaN);
  const gaps = g.breaks.map((b) => b.gapDays);
  return {
    n: g.observations,
    breaks: g.breaks.length,
    dateRange: { from: Math.min(...lastAts), to: Math.max(...g.breaks.map((b) => b.returnAt)) },
    gapDays: [Math.min(...gaps), Math.max(...gaps)],
    restartMedian: g.restartMedian,
    ...(Number.isFinite(g.sessionsMedian) ? { sessionsToReturnMedian: g.sessionsMedian } : {}),
    back: g.back,
    notBack: g.notBack,
    stillTracking: g.stillTracking,
    items: g.breaks,
    citations: g.breaks.flatMap((b): Citation[] => [
      { kind: 'workout', workoutId: b.lastWorkoutId },
      { kind: 'workout', workoutId: b.returnWorkoutId, at: b.returnAt },
    ]),
  };
}

/** G2 for comeback history: finite numbers, counts, and every cited workout exists with the cited date. */
function comebackInvariantViolations(e: ComebackEvidence, ctx: Context): Violation[] {
  return [
    ...checkCount('n', e.n),
    ...checkCount('breaks', e.breaks),
    ...checkCount('back', e.back),
    ...checkCount('notBack', e.notBack),
    ...checkCount('stillTracking', e.stillTracking),
    ...checkFinite('restartMedian', e.restartMedian),
    ...checkFinite('dateRange.from', e.dateRange.from),
    ...checkFinite('dateRange.to', e.dateRange.to),
    ...(e.sessionsToReturnMedian === undefined ? [] : checkFinite('sessionsToReturnMedian', e.sessionsToReturnMedian)),
    ...e.items.flatMap((b) => [...checkCount('gapDays', b.gapDays), ...b.lifts.flatMap((l) => (l.sessionsToReturn === undefined ? [] : checkCount('sessionsToReturn', l.sessionsToReturn)))]),
    ...checkEvidence(e.citations, { workouts: ctx.workouts, exercises: ctx.exercises, countWarmups: ctx.countWarmups, bodyweight: ctx.bodyweight }),
  ];
}

// ---------------------------------------------------------------------------
// Not enough data

const KIND_NAMES: Record<InsightKind, string> = { setRange: 'Set ranges', repRange: 'Rep ranges', goodDay: 'Good days', comeback: 'Comeback history' };

/**
 * For each kind with no candidate past G1, what it still needs, measured on
 * the candidate closest to it. A kind that was tested but found nothing isn't
 * listed: that is a result, not missing data.
 */
function notEnoughData(r: { candidates: Candidate[]; reports: CandidateReport[]; usableWindows: number; groups: ComebackGroup[]; breaks: number }): NotEnoughData[] {
  const out: NotEnoughData[] = [];
  const passed = (kind: InsightKind) => r.reports.some((c) => c.kind === kind && c.tested);
  const of = (kind: TestedKind) => r.candidates.filter((c) => c.kind === kind);
  const sizes = (c: Candidate) => c.binLabels.map((_, b) => c.units.filter((u) => u.bin === b).length);
  const add = (kind: InsightKind, measure: NotEnoughData['measure'], need: number, have: number, text: string) =>
    out.push({ kind, measure, need, have, text: `${KIND_NAMES[kind]}: ${text}` });

  if (!passed('setRange')) {
    const have = Math.max(0, ...of('setRange').map((c) => c.units.length));
    if (have < MIN_WINDOWS_TOTAL || !of('setRange').length) {
      const n = of('setRange').length ? have : r.usableWindows;
      add('setRange', 'windows', MIN_WINDOWS_TOTAL, n, `needs ${MIN_WINDOWS_TOTAL} usable 4-week windows; you have ${n}.`);
    } else {
      const best = Math.max(...of('setRange').map((c) => Math.min(...sizes(c))));
      add('setRange', 'windowsPerRange', MIN_WINDOWS_PER_BIN, best,
        `needs ${MIN_WINDOWS_PER_BIN} usable 4-week windows at each of a low, middle and high number of weekly sets; your weekly sets haven't varied enough yet.`);
    }
  }
  if (!passed('repRange')) {
    // Per lift: the second-largest rep range is what limits it.
    const second = (c: Candidate) => [...sizes(c)].sort((a, b) => b - a)[1] ?? 0;
    const lifts = of('repRange').filter((c) => c.exerciseId);
    const have = Math.max(0, ...lifts.map(second));
    add('repRange', 'windowsPerRange', MIN_WINDOWS_PER_BIN, have, lifts.length
      ? `needs ${MIN_WINDOWS_PER_BIN} usable 4-week windows in each of two rep ranges for a lift; your closest has ${have}.`
      : `needs a lift trained in 4-week blocks of different rep ranges (heavy 1–5, moderate 6–12, light 13+); so far each lift has stayed in one.`);
  }
  if (!passed('goodDay')) {
    const second = (c: Candidate) => [...sizes(c)].sort((a, b) => b - a)[1] ?? 0;
    const have = Math.max(0, ...of('goodDay').map(second));
    add('goodDay', 'sessionsPerGroup', MIN_SESSIONS_PER_BIN, have,
      `needs ${MIN_SESSIONS_PER_BIN} comparable sessions in each of two groups (for example, mornings and evenings); your closest has ${have}.`);
  }
  if (!passed('comeback')) {
    const have = Math.max(0, ...r.groups.map((g) => g.breaks.length));
    add('comeback', 'breaks', COMEBACK_MIN_BREAKS, have, r.breaks
      ? `needs ${COMEBACK_MIN_BREAKS} breaks of similar length with ${COMEBACK_MIN_OBSERVATIONS} lifts restarted after them; you have ${have}.`
      : `needs ${COMEBACK_MIN_BREAKS} past breaks of 10 days or more; you have none.`);
  }
  return out;
}

const binSizes = (c: Candidate) => c.binLabels.map((_, b) => c.units.filter((u) => u.bin === b).length);
