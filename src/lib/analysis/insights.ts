// "What works for you" (docs/feature-plan.md, Phases 10A and 10B): personal
// training insights. One pipeline for every kind:
//
//   clean data → compute candidates → run the gates → word the survivors
//
// Phase 10A: kind 1 (set ranges per muscle) and kind 2 (rep-range payoff),
// plus the gate runner they need (G1–G8), because the validation harness
// judges the engine by what it would show. Phase 10B adds kinds 3 and 4, the
// "not enough data" report and more harness tests on the same runner.
//
// Nothing is stored: like the PR table, insights are derived from history.
// Everything random is seeded from the candidate's ID, so the same data always
// gives the same insights.
import type { BodyweightEntry, DayNote, Exercise, Muscle, Workout } from '../../domain/types';
import { MUSCLES } from '../../domain/types';
import { MUSCLE_LABELS, muscleSets } from '../../domain/muscles';
import { statSets } from '../../domain/records';
import {
  FDR_Q, HEAVY_MAX_REPS, LOO_SHARE, MIN_EFFECT_DOSE, MIN_EFFECT_REPS, MIN_WINDOWS_PER_BIN, MIN_WINDOWS_TOTAL,
  MODERATE_MAX_REPS, REP_RANGE_DOMINANT_SHARE, REPLICATION_SHARE, STRONG_BIN_FACTOR, STRONG_Q, WINDOW_DAYS,
} from './config';
import { checkCount, checkEvidence, checkFinite, checkRate, checkSessionPerformances, checkShare, guardItem, type Citation, type Violation } from './invariants';
import { validReps, type BodyweightLookup } from './loads';
import { seedFrom } from './random';
import {
  analysisBodyweight, prepareAnalysis, selectAnalysisWorkouts, type AnalysisSource, type Excluded, type GymFactor, type SessionPerformance, type Suspect,
} from './sessions';
import { benjaminiHochberg, bestBinDifference, bestOfBinsRankTest, bootstrapMedianDiff, median } from './stats';
import { dayStartMs, progressRate, trainingWindows, type TrainingWindow, type WindowDropReason } from './windows';

export type InsightKind = 'setRange' | 'repRange';
export type InsightStrength = 'strong' | 'moderate';
export type GateId = 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6' | 'G7' | 'G8';

export interface EvidenceBin {
  label: string;
  /** Windows (or lift-windows when pooled) in the bin. */
  n: number;
  /** Median progress rate, % a month. */
  median: number;
}

/** One measured unit: a window (set ranges, one lift's rep ranges) or a lift in a window (pooled rep ranges). */
export interface EvidenceUnit {
  /** Window index and its local days (see localDay). */
  window: number;
  startDay: number;
  endDay: number;
  bin: number;
  /** Progress rate, % a month. */
  y: number;
  /** Set ranges: average weekly sets of the muscle in the window. */
  x?: number;
  /** Pooled rep ranges: the lift. */
  exerciseId?: string;
}

export interface Evidence {
  /** Units measured (windows, or lift-windows when pooled). */
  n: number;
  /** Start (ms) of the first and last workout the rates came from. */
  dateRange: { from: number; to: number };
  bins: EvidenceBin[];
  /** Index of the best bin in `bins`. */
  best: number;
  /** Median of every unit outside the best bin. */
  restMedian: number;
  /** Best bin's median − the rest's, percentage points a month. */
  effect: number;
  unit: 'pctPerMonth';
  /** 90% percentile-bootstrap interval of the effect. */
  ci90: [number, number];
  pPerm: number;
  qFdr: number;
  /** The effect within the older and the newer half of the windows. */
  splitHalf: { first: number; second: number };
  looStable: boolean;
  /** Smallest effect left after leaving out any one window. */
  looMin: number;
  units: EvidenceUnit[];
  /** Sessions the rates were computed from (checked against the raw workouts). */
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
  windowsDropped: DroppedWindow[];
}

/** Set each muscle's weekly target to min–max (muscles that share the same lifts and sets come as one insight). */
export type InsightAction = { kind: 'adoptTarget'; muscles: Muscle[]; min: number; max: number };

export interface Insight {
  id: string;
  kind: InsightKind;
  title: string;
  sentence: string;
  strength: InsightStrength;
  evidence: Evidence;
  excluded: InsightExcluded;
  action?: InsightAction;
  /** What it is about. */
  muscles?: Muscle[];
  exerciseId?: string;
}

/** How one candidate fared, shown or not (for the harness, and Phase 10B's "not enough data"). */
export interface CandidateReport {
  id: string;
  kind: InsightKind;
  /** False: failed G1 (sample minimums), so no test was run or counted. */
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
  /** Resample counts (defaults from config); the harness may lower them. */
  permutations?: number;
  bootstraps?: number;
}

export interface WhatWorksResult {
  source: AnalysisSource;
  insights: Insight[];
  candidates: CandidateReport[];
  windows: TrainingWindow[];
  excluded: Excluded;
}

// ---------------------------------------------------------------------------
// Candidates

interface Unit extends EvidenceUnit {
  sessions: SessionPerformance[];
}

interface Candidate {
  id: string;
  kind: InsightKind;
  binLabels: string[];
  /** Rep ranges: the range of each bin (for wording). */
  binRanges?: RepBand[];
  units: Unit[];
  minEffect: number;
  minPerBin: number;
  /** G1 passed. */
  enough: boolean;
  /** Permutation within lifts (pooled rep ranges). */
  stratified: boolean;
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
      units.push({ window: w.index, startDay: w.startDay, endDay: w.endDay, bin: 0, y: median(rates), x: setsOf(w)[muscle].total / weeks, sessions });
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
      minEffect: MIN_EFFECT_DOSE,
      minPerBin: MIN_WINDOWS_PER_BIN,
      enough: units.length >= MIN_WINDOWS_TOTAL && sizes.every((n) => n >= MIN_WINDOWS_PER_BIN),
      stratified: false,
      muscles: [muscle],
      excluded: {
        suspects: ctx.excluded.suspects.filter((s) => liftIds.has(s.exerciseId)),
        unreliableLifts: ctx.excluded.unreliableLifts.filter((u) => ctx.exercises.get(u.exerciseId)?.primaryMuscles?.includes(muscle)),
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
      units.push({ window: w.index, startDay: w.startDay, endDay: w.endDay, bin: REP_RANGES.indexOf(range), y, exerciseId: id, sessions: inW });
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
        windowsDropped,
      }, id),
    );
  }
  if (pooledLifts.size >= 2) {
    out.push(
      repRangeCandidate('repRange:all', pooled, true, MIN_WINDOWS_TOTAL, {
        suspects: ctx.excluded.suspects.filter((s) => pooledLifts.has(s.exerciseId)),
        unreliableLifts: ctx.excluded.unreliableLifts,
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
    minEffect: MIN_EFFECT_REPS,
    minPerBin: MIN_WINDOWS_PER_BIN,
    enough: enoughRanges && units.length >= minTotal,
    stratified,
    exerciseId,
    excluded,
  };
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
  looMin: number;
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

  // G6: older and newer half of the windows these units come from.
  const windows = [...new Set(c.units.map((u) => u.window))].sort((a, b) => a - b);
  const cut = windows[windows.length >> 1];
  const first = binDiff(c.units.filter((u) => u.window < cut), t.bin);
  const second = binDiff(c.units.filter((u) => u.window >= cut), t.bin);
  // G7: leave out each window in turn.
  let looMin = Infinity;
  for (const w of windows) {
    const d = binDiff(c.units.filter((u) => u.window !== w), t.bin);
    looMin = Number.isFinite(d) ? Math.min(looMin, d) : -Infinity;
  }
  return { c, best: t.bin, effect: t.diff, restMedian, binMedians, p, split: { first, second }, looMin };
}

/** G3–G7 for a tested candidate (G1 passed, q known). */
function statisticalGates(t: Tested): GateId[] {
  const min = t.c.minEffect;
  const failed: GateId[] = [];
  if (!(t.effect >= min)) failed.push('G3');
  if (!(t.ci && t.ci[0] > 0)) failed.push('G4');
  if (!(t.q <= FDR_Q)) failed.push('G5');
  if (!(t.split.first >= min * REPLICATION_SHARE && t.split.second >= min * REPLICATION_SHARE)) failed.push('G6');
  if (!(t.looMin >= min * LOO_SHARE)) failed.push('G7');
  return failed;
}

/** G8: every shown rate is plausible. */
function plausibilityViolations(t: Tested): Violation[] {
  return [...t.binMedians, t.restMedian].flatMap((v) => checkRate('progressPctPerMonth', v));
}

/** G2: every number and cited item passes the shared invariants. */
function invariantViolations(t: Tested, e: Evidence, ctx: Context): Violation[] {
  const sessions = t.c.units.flatMap((u) => u.sessions);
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
    ...e.units.flatMap((u, i) => [...checkFinite(`units.${i}.y`, u.y), ...(u.x === undefined ? [] : checkFinite(`units.${i}.x`, u.x))]),
    ...checkSessionPerformances(sessions),
    ...checkEvidence(e.citations, {
      workouts: ctx.workouts,
      exercises: ctx.exercises,
      countWarmups: ctx.countWarmups,
      bodyweight: ctx.bodyweight,
    }),
  ];
}

function evidenceOf(t: Tested): Evidence {
  const { c } = t;
  const sessions = c.units.flatMap((u) => u.sessions);
  const ats = sessions.map((s) => s.at);
  return {
    n: c.units.length,
    dateRange: { from: Math.min(...ats), to: Math.max(...ats) },
    bins: c.binLabels.map((label, b) => ({ label, n: c.units.filter((u) => u.bin === b).length, median: t.binMedians[b] })),
    best: t.best,
    restMedian: t.restMedian,
    effect: t.effect,
    unit: 'pctPerMonth',
    ci90: t.ci ?? [NaN, NaN],
    pPerm: t.p,
    qFdr: t.q,
    splitHalf: t.split,
    looStable: t.looMin >= c.minEffect * LOO_SHARE,
    looMin: t.looMin,
    units: c.units.map(({ sessions: _s, ...u }) => u),
    citations: sessions.map((s) => ({ kind: 'session', workoutId: s.workoutId, exerciseId: s.exerciseId, at: s.at, e1rmKg: s.e1rmKg })),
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

function word(t: Tested, ctx: Context): Pick<Insight, 'title' | 'sentence' | 'action'> {
  const { c } = t;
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
  reliable: { exerciseId: string; sessions: SessionPerformance[] }[];
  excluded: Excluded;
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
    reliable: [...data.lifts.values()].filter((l) => l.reliable && l.sessions.length).map((l) => ({ exerciseId: l.exerciseId, sessions: l.sessions })),
    excluded: data.excluded,
  };

  const candidates = [...setRangeCandidates(ctx), ...repRangeCandidates(ctx)];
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

  insights.sort((a, b) => (a.strength === b.strength ? 0 : a.strength === 'strong' ? -1 : 1) || a.evidence.qFdr - b.evidence.qFdr || (a.id < b.id ? -1 : 1));
  reports.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { source: data.source, insights, candidates: reports, windows, excluded: data.excluded };
}

const binSizes = (c: Candidate) => c.binLabels.map((_, b) => c.units.filter((u) => u.bin === b).length);
