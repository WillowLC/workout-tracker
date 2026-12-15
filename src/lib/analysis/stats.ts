// Statistics toolkit for the v2 analysis (docs/feature-plan.md, "Statistics
// toolkit"). Pure TypeScript, no dependencies, deterministic: anything random
// takes a seed. Empty or degenerate input gives NaN, never a throw, so callers
// check their sample sizes first and the invariant checks catch any slip.
import { BOOTSTRAP_N, CI_LEVEL, PERMUTATION_N } from './config';
import { mulberry32, randInt, shuffleInPlace } from './random';

const sortedCopy = (xs: readonly number[]) => Float64Array.from(xs).sort();

/** Median of an already sorted array. */
function medianSorted(s: ArrayLike<number>): number {
  const n = s.length;
  if (!n) return NaN;
  const m = n >> 1;
  return n % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function median(xs: readonly number[]): number {
  return medianSorted(sortedCopy(xs));
}

/** Quantile of an already sorted array, linear interpolation between order statistics (R type 7, NumPy default). */
function quantileSorted(s: ArrayLike<number>, p: number): number {
  const n = s.length;
  if (!n || !(p >= 0 && p <= 1)) return NaN;
  const h = (n - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.min(lo + 1, n - 1);
  return s[lo] + (h - lo) * (s[hi] - s[lo]);
}

/** Quantile `p` in [0, 1] (R type 7, NumPy default). */
export function quantile(xs: readonly number[], p: number): number {
  return quantileSorted(sortedCopy(xs), p);
}

/** Several quantiles with one sort. */
export function quantiles(xs: readonly number[], ps: readonly number[]): number[] {
  const s = sortedCopy(xs);
  return ps.map((p) => quantileSorted(s, p));
}

/** Scale that makes the MAD estimate the standard deviation for normal data. */
export const MAD_SCALE = 1.4826;

/** Median absolute deviation from the median, scaled by 1.4826 unless `scaled` is false. */
export function mad(xs: readonly number[], scaled = true): number {
  const m = median(xs);
  const d = median(xs.map((x) => Math.abs(x - m)));
  return scaled ? d * MAD_SCALE : d;
}

export interface Line {
  slope: number;
  intercept: number;
}

/**
 * Theil–Sen line: the slope is the median of the slopes between every pair of
 * points with different x; the intercept is the median of y − slope·x.
 * Needs at least two distinct x values, otherwise NaN. O(n²) pairs, which is
 * fine for the window and session counts the analysis uses.
 */
export function theilSen(xs: readonly number[], ys: readonly number[]): Line {
  const n = Math.min(xs.length, ys.length);
  const slopes: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = xs[j] - xs[i];
      if (dx !== 0) slopes.push((ys[j] - ys[i]) / dx);
    }
  }
  if (!slopes.length) return { slope: NaN, intercept: NaN };
  const slope = median(slopes);
  const intercept = median(Array.from({ length: n }, (_, i) => ys[i] - slope * xs[i]));
  return { slope, intercept };
}

/** Ranks from 1, ties get the average of the ranks they span. */
export function ranks(xs: readonly number[]): number[] {
  const idx = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
  const out = new Array<number>(xs.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && xs[idx[j + 1]] === xs[idx[i]]) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[idx[k]] = r;
    i = j + 1;
  }
  return out;
}

function pearson(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  if (n < 2 || ys.length !== n) return NaN;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return NaN;
  return Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
}

/** Spearman rank correlation (Pearson on average ranks). NaN when either side is constant. */
export function spearman(xs: readonly number[], ys: readonly number[]): number {
  if (xs.length !== ys.length) return NaN;
  return pearson(ranks(xs), ranks(ys));
}

export interface Interval {
  /** The statistic on the real data. */
  estimate: number;
  lo: number;
  hi: number;
}

export interface BootstrapOptions {
  seed: number;
  /** Resamples (default BOOTSTRAP_N). */
  n?: number;
  /** Central coverage (default CI_LEVEL, 0.90). */
  level?: number;
}

/**
 * Bootstrap distribution of median(a) − median(b), sorted: each group is
 * resampled with replacement on its own, `n` times (default BOOTSTRAP_N).
 */
export function bootstrapMedianDiffDistribution(a: readonly number[], b: readonly number[], seed: number, n = BOOTSTRAP_N): Float64Array {
  const diffs = new Float64Array(a.length && b.length ? n : 0);
  if (!diffs.length) return diffs;
  const rng = mulberry32(seed);
  const ra = new Float64Array(a.length);
  const rb = new Float64Array(b.length);
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < a.length; i++) ra[i] = a[randInt(rng, a.length)];
    for (let i = 0; i < b.length; i++) rb[i] = b[randInt(rng, b.length)];
    diffs[k] = medianSorted(ra.sort()) - medianSorted(rb.sort());
  }
  return diffs.sort();
}

/** Percentile bootstrap interval for median(a) − median(b). */
export function bootstrapMedianDiff(a: readonly number[], b: readonly number[], opts: BootstrapOptions): Interval {
  if (!a.length || !b.length) return { estimate: NaN, lo: NaN, hi: NaN };
  const diffs = bootstrapMedianDiffDistribution(a, b, opts.seed, opts.n);
  const tail = (1 - (opts.level ?? CI_LEVEL)) / 2;
  return { estimate: median(a) - median(b), lo: quantileSorted(diffs, tail), hi: quantileSorted(diffs, 1 - tail) };
}

export interface PermutationOptions {
  seed: number;
  /** Permutations (default PERMUTATION_N). */
  n?: number;
  /** Labels are shuffled only among units with the same stratum (e.g. the same lift). */
  strata?: readonly (string | number)[];
  /** 'greater' (default): large statistics are evidence. 'two-sided': large |statistic|. */
  alternative?: 'greater' | 'two-sided';
}

export interface PermutationResult {
  observed: number;
  /** (1 + permutations at least as extreme) / (1 + permutations); never 0. */
  p: number;
}

/** Group unit indices by stratum, in first-seen order. */
function strataGroups(count: number, strata: readonly (string | number)[] | undefined): number[][] {
  if (!strata) return [Array.from({ length: count }, (_, i) => i)];
  const groups = new Map<string | number, number[]>();
  for (let i = 0; i < count; i++) {
    const g = groups.get(strata[i]);
    if (g) g.push(i);
    else groups.set(strata[i], [i]);
  }
  return [...groups.values()];
}

/**
 * Permutation test. `statistic(values, labels)` is recomputed for every
 * shuffle of the labels (within strata), so a statistic that picks the best
 * of several bins is judged against the best of the shuffled bins too.
 */
export function permutationTest<L>(
  values: readonly number[],
  labels: readonly L[],
  statistic: (values: readonly number[], labels: readonly L[]) => number,
  opts: PermutationOptions,
): PermutationResult {
  const extreme = opts.alternative === 'two-sided' ? Math.abs : (x: number) => x;
  const observed = statistic(values, labels);
  if (!Number.isFinite(observed)) return { observed, p: NaN };
  const target = extreme(observed) - 1e-12;
  const n = opts.n ?? PERMUTATION_N;
  const rng = mulberry32(opts.seed);
  const groups = strataGroups(labels.length, opts.strata);
  const perm = [...labels];
  const pool: L[] = [];
  let hits = 0;
  for (let k = 0; k < n; k++) {
    for (const g of groups) {
      pool.length = 0;
      for (const i of g) pool.push(labels[i]);
      shuffleInPlace(pool, rng);
      g.forEach((i, j) => (perm[i] = pool[j]));
    }
    const s = statistic(values, perm);
    if (extreme(s) >= target) hits++;
  }
  return { observed, p: (1 + hits) / (1 + n) };
}

export interface BestBin {
  /** Index of the bin with the largest difference. */
  bin: number;
  /** median(that bin) − median(all other units). */
  diff: number;
}

/**
 * "Best of bins" statistic: for each bin with members (and members outside
 * it), median of the bin minus median of the rest; returns the largest.
 */
export function bestBinDifference(values: readonly number[], bins: readonly number[], binCount: number): BestBin {
  let best: BestBin = { bin: -1, diff: NaN };
  const inBin: number[] = [];
  const rest: number[] = [];
  for (let b = 0; b < binCount; b++) {
    inBin.length = 0;
    rest.length = 0;
    for (let i = 0; i < values.length; i++) (bins[i] === b ? inBin : rest).push(values[i]);
    if (!inBin.length || !rest.length) continue;
    const diff = median(inBin) - median(rest);
    if (best.bin < 0 || diff > best.diff) best = { bin: b, diff };
  }
  return best;
}

/**
 * Best-of-bins permutation test: is the best bin better than the rest by more
 * than the best bin of shuffled data usually is? Accounts for having chosen
 * the best bin after looking.
 */
export function bestOfBinsTest(
  values: readonly number[],
  bins: readonly number[],
  binCount: number,
  opts: Omit<PermutationOptions, 'alternative'>,
): BestBin & { p: number } {
  const best = bestBinDifference(values, bins, binCount);
  const { p } = permutationTest(values, bins, (v, l) => bestBinDifference(v, l, binCount).diff, { ...opts, alternative: 'greater' });
  return { ...best, p };
}

/**
 * Benjamini–Hochberg adjusted p-values (q-values), in the input order. A test
 * is a discovery at FDR level q exactly when its adjusted value is ≤ q.
 * A missing (NaN) p-value counts as 1: never a discovery.
 */
export function benjaminiHochberg(raw: readonly number[]): number[] {
  const ps = raw.map((p) => (Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 1));
  const m = ps.length;
  const order = ps.map((_, i) => i).sort((a, b) => ps[a] - ps[b]);
  const out = new Array<number>(m);
  let running = 1;
  for (let r = m - 1; r >= 0; r--) {
    const i = order[r];
    running = Math.min(running, (ps[i] * m) / (r + 1));
    out[i] = running;
  }
  return out;
}

/**
 * Rank version of bestBinDifference: for each bin with members (and members
 * outside it), the mean rank of the bin minus the mean rank of the rest
 * (average ranks for ties); returns the largest. Unlike a difference of
 * medians it uses every value, so a permutation test built on it isn't stuck
 * at a floor when bins are small.
 */
export function bestBinRankDifference(ranksOfValues: readonly number[], bins: readonly number[], binCount: number): BestBin {
  const n = ranksOfValues.length;
  const sum = new Float64Array(binCount);
  const count = new Int32Array(binCount);
  let total = 0;
  for (let i = 0; i < n; i++) {
    total += ranksOfValues[i];
    const b = bins[i];
    if (b >= 0 && b < binCount) {
      sum[b] += ranksOfValues[i];
      count[b]++;
    }
  }
  let best: BestBin = { bin: -1, diff: NaN };
  for (let b = 0; b < binCount; b++) {
    if (!count[b] || count[b] === n) continue;
    const diff = sum[b] / count[b] - (total - sum[b]) / (n - count[b]);
    if (best.bin < 0 || diff > best.diff) best = { bin: b, diff };
  }
  return best;
}

/**
 * Best-of-bins permutation test on ranks: p for "the best bin's mean rank is
 * above the rest's by more than the best bin of shuffled data usually is".
 * The best bin is chosen again inside every permutation.
 */
export function bestOfBinsRankTest(
  values: readonly number[],
  bins: readonly number[],
  binCount: number,
  opts: Omit<PermutationOptions, 'alternative'>,
): BestBin & { p: number } {
  const r = ranks(values);
  const best = bestBinRankDifference(r, bins, binCount);
  const { p } = permutationTest(r, bins, (v, l) => bestBinRankDifference(v, l, binCount).diff, { ...opts, alternative: 'greater' });
  return { ...best, p };
}
