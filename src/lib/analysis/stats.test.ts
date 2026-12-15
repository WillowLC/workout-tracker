// The statistics toolkit against hand-computed examples, brute-force
// reference implementations written independently here, and randomised
// property loops (seeded, so every run is the same).
import { describe, expect, it } from 'vitest';
import {
  benjaminiHochberg,
  bestBinDifference,
  bestBinRankDifference,
  bestOfBinsRankTest,
  bestOfBinsTest,
  bootstrapMedianDiff,
  bootstrapMedianDiffDistribution,
  mad,
  median,
  permutationTest,
  quantile,
  quantiles,
  ranks,
  spearman,
  theilSen,
} from './stats';
import { mulberry32, seedFrom, shuffleInPlace } from './random';

const rand = mulberry32(20261213);
const randomArray = (n: number, scale = 100) => Array.from({ length: n }, () => Math.round(rand() * scale * 4) / 4);

// ---------- brute-force references ----------
const refSorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
function refMedian(xs: number[]): number {
  // A median m has at least half the values on each side of it (inclusive).
  const s = refSorted(xs);
  const cands = s.length % 2 ? [s[(s.length - 1) / 2]] : [s[s.length / 2 - 1], s[s.length / 2]];
  for (const c of cands) {
    expect(xs.filter((x) => x <= c).length * 2).toBeGreaterThanOrEqual(xs.length);
    expect(xs.filter((x) => x >= c).length * 2).toBeGreaterThanOrEqual(xs.length);
  }
  return cands.reduce((a, b) => a + b) / cands.length;
}
function refQuantile(xs: number[], p: number): number {
  const s = refSorted(xs);
  const pos = p * (s.length - 1);
  const i = Math.floor(pos);
  return i + 1 < s.length ? s[i] * (1 - (pos - i)) + s[i + 1] * (pos - i) : s[i];
}
function refTheilSenSlope(xs: number[], ys: number[]): number {
  const slopes: number[] = [];
  xs.forEach((x, i) => xs.forEach((x2, j) => { if (j > i && x2 !== x) slopes.push((ys[j] - ys[i]) / (x2 - x)); }));
  return refMedian(slopes);
}
/** Spearman without ties: 1 − 6Σd² / (n(n² − 1)). */
function refSpearmanNoTies(xs: number[], ys: number[]): number {
  const rank = (v: number[]) => v.map((x) => refSorted(v).indexOf(x) + 1);
  const rx = rank(xs);
  const ry = rank(ys);
  const n = xs.length;
  const d2 = rx.reduce((a, r, i) => a + (r - ry[i]) ** 2, 0);
  return 1 - (6 * d2) / (n * (n * n - 1));
}
/** Every distinct arrangement of a multiset of labels. */
function arrangements(labels: number[]): number[][] {
  if (labels.length <= 1) return [labels];
  const out: number[][] = [];
  for (const l of new Set(labels)) {
    const rest = [...labels];
    rest.splice(rest.indexOf(l), 1);
    for (const r of arrangements(rest)) out.push([l, ...r]);
  }
  return out;
}
/** Exact permutation p-value (share of arrangements at least as extreme), optionally within strata. */
function exactPermutationP(values: number[], labels: number[], stat: (v: readonly number[], l: readonly number[]) => number, strata?: number[]): number {
  const obs = stat(values, labels);
  const groups = strata ? [...new Set(strata)].map((s) => strata.map((x, i) => (x === s ? i : -1)).filter((i) => i >= 0)) : [labels.map((_, i) => i)];
  let all: number[][] = [[...labels]];
  for (const g of groups) {
    const next: number[][] = [];
    for (const base of all) for (const arr of arrangements(g.map((i) => labels[i]))) {
      const l = [...base];
      g.forEach((i, k) => (l[i] = arr[k]));
      next.push(l);
    }
    all = next;
  }
  return all.filter((l) => stat(values, l) >= obs - 1e-12).length / all.length;
}
/** BH step-up: reject the k smallest p where k is the largest with p(k) ≤ k·q/m. */
function refBHReject(ps: number[], q: number): boolean[] {
  const order = ps.map((_, i) => i).sort((a, b) => ps[a] - ps[b]);
  let k = 0;
  order.forEach((i, r) => { if (ps[i] <= ((r + 1) * q) / ps.length) k = r + 1; });
  const rej = ps.map(() => false);
  order.slice(0, k).forEach((i) => (rej[i] = true));
  return rej;
}

const meanDiff = (v: readonly number[], l: readonly number[]) => {
  const g1 = v.filter((_, i) => l[i] === 1);
  const g0 = v.filter((_, i) => l[i] === 0);
  return g1.reduce((a, b) => a + b, 0) / g1.length - g0.reduce((a, b) => a + b, 0) / g0.length;
};

describe('median, quantiles, MAD', () => {
  it('hand-computed examples', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([7])).toBe(7);
    expect(median([])).toBeNaN();
    // NumPy: np.quantile([1, 2, 3, 4], [0, .25, .5, .9, 1]) = [1, 1.75, 2.5, 3.7, 4]
    expect(quantiles([4, 2, 1, 3], [0, 0.25, 0.5, 0.9, 1]).map((x) => +x.toFixed(10))).toEqual([1, 1.75, 2.5, 3.7, 4]);
    expect(quantile([1, 2], 1.5)).toBeNaN();
    expect(quantile([], 0.5)).toBeNaN();
    // Deviations from 3 are 2, 1, 0, 1, 97: median 1.
    expect(mad([1, 2, 3, 4, 100], false)).toBe(1);
    expect(mad([1, 2, 3, 4, 100])).toBeCloseTo(1.4826, 10);
    expect(mad([5, 5, 5])).toBe(0);
  });

  it('match the references on random data', () => {
    for (let k = 0; k < 300; k++) {
      const xs = randomArray(1 + Math.floor(rand() * 30));
      expect(median(xs)).toBeCloseTo(refMedian(xs), 10);
      const p = rand();
      expect(quantile(xs, p)).toBeCloseTo(refQuantile(xs, p), 10);
      const m = refMedian(xs);
      expect(mad(xs, false)).toBeCloseTo(refMedian(xs.map((x) => Math.abs(x - m))), 10);
      // Quantiles are monotone in p and bracketed by min and max.
      const qs = quantiles(xs, [0, 0.1, 0.5, 0.9, 1]);
      for (let i = 1; i < qs.length; i++) expect(qs[i]).toBeGreaterThanOrEqual(qs[i - 1]);
      expect(qs[0]).toBe(Math.min(...xs));
      expect(qs[4]).toBe(Math.max(...xs));
    }
  });

  it('does not reorder its input', () => {
    const xs = [3, 1, 2];
    median(xs);
    quantile(xs, 0.3);
    mad(xs);
    expect(xs).toEqual([3, 1, 2]);
  });
});

describe('Theil–Sen', () => {
  it('ignores an outlier that would drag least squares', () => {
    // Pair slopes: six of 1, then 10, 13, 19, 37 → median 1. Intercept: median(0, 0, 0, 0, 36) = 0.
    expect(theilSen([0, 1, 2, 3, 4], [0, 1, 2, 3, 40])).toEqual({ slope: 1, intercept: 0 });
  });

  it('recovers an exact line and is NaN without two distinct x', () => {
    const l = theilSen([1, 5, 2, 9], [1, 5, 2, 9].map((x) => 3 - 0.5 * x));
    expect(l.slope).toBeCloseTo(-0.5, 12);
    expect(l.intercept).toBeCloseTo(3, 12);
    expect(theilSen([2, 2, 2], [1, 2, 3]).slope).toBeNaN();
    expect(theilSen([1], [1]).slope).toBeNaN();
    expect(theilSen([], []).slope).toBeNaN();
  });

  it('matches the every-pair reference, with repeated x, and is order-free', () => {
    for (let k = 0; k < 200; k++) {
      const n = 2 + Math.floor(rand() * 15);
      const xs = Array.from({ length: n }, () => Math.floor(rand() * 10));
      if (new Set(xs).size < 2) continue;
      const ys = randomArray(n);
      expect(theilSen(xs, ys).slope).toBeCloseTo(refTheilSenSlope(xs, ys), 10);
      const idx = shuffleInPlace(xs.map((_, i) => i), rand);
      expect(theilSen(idx.map((i) => xs[i]), idx.map((i) => ys[i])).slope).toBeCloseTo(theilSen(xs, ys).slope, 10);
    }
  });
});

describe('Spearman', () => {
  it('hand-computed with ties (scipy.stats.spearmanr gives 0.8207826816681233)', () => {
    expect(ranks([5, 6, 7, 8, 7])).toEqual([1, 2, 3.5, 5, 3.5]);
    expect(spearman([1, 2, 3, 4, 5], [5, 6, 7, 8, 7])).toBeCloseTo(0.8207826816681233, 12);
  });

  it('is 1 / −1 for monotone data and NaN for constant data', () => {
    expect(spearman([1, 2, 3, 4], [1, 10, 100, 1000])).toBe(1);
    expect(spearman([1, 2, 3, 4], [9, 7, 3, 1])).toBe(-1);
    expect(spearman([1, 2, 3], [4, 4, 4])).toBeNaN();
    expect(spearman([1, 2], [1, 2, 3])).toBeNaN();
  });

  it('matches the no-ties formula on random distinct data', () => {
    for (let k = 0; k < 200; k++) {
      const n = 3 + Math.floor(rand() * 20);
      const xs = [...new Set(randomArray(n * 2, 1000))].slice(0, n);
      const ys = [...new Set(randomArray(n * 2, 1000))].slice(0, xs.length);
      if (ys.length !== xs.length || xs.length < 3) continue;
      expect(spearman(xs, ys)).toBeCloseTo(refSpearmanNoTies(xs, ys), 10);
    }
  });
});

describe('bootstrap CI for a difference of medians', () => {
  it('resamples each group like the exact bootstrap distribution', () => {
    // Exact: every ordered resample of a (3^3) and of b (2^2) is equally likely.
    const a = [1, 2, 4];
    const b = [0, 3];
    const exact: number[] = [];
    for (const i of [0, 1, 2]) for (const j of [0, 1, 2]) for (const k of [0, 1, 2])
      for (const u of [0, 1]) for (const v of [0, 1]) exact.push(median([a[i], a[j], a[k]]) - median([b[u], b[v]]));
    const mc = bootstrapMedianDiffDistribution(a, b, 7, 40_000);
    for (const t of [-2, -1, 0, 0.5, 1, 2.5, 4]) {
      const exactCdf = exact.filter((d) => d <= t).length / exact.length;
      const mcCdf = mc.filter((d) => d <= t).length / mc.length;
      expect(Math.abs(mcCdf - exactCdf)).toBeLessThan(0.01);
    }
  });

  it('constant groups give a zero-width interval at the true difference', () => {
    expect(bootstrapMedianDiff([5, 5, 5], [2, 2], { seed: 1 })).toEqual({ estimate: 3, lo: 3, hi: 3 });
    expect(bootstrapMedianDiff([], [2], { seed: 1 }).estimate).toBeNaN();
  });

  it('covers a planted difference, widens with the level, and is deterministic', () => {
    const r = mulberry32(3);
    const a = Array.from({ length: 30 }, () => 10 + r() * 4);
    const b = Array.from({ length: 30 }, () => 5 + r() * 4);
    const ci = bootstrapMedianDiff(a, b, { seed: 11 });
    expect(ci.lo).toBeLessThanOrEqual(ci.estimate);
    expect(ci.hi).toBeGreaterThanOrEqual(ci.estimate);
    expect(ci.lo).toBeGreaterThan(3);
    expect(ci.hi).toBeLessThan(7);
    const wide = bootstrapMedianDiff(a, b, { seed: 11, level: 0.99 });
    expect(wide.hi - wide.lo).toBeGreaterThan(ci.hi - ci.lo);
    expect(bootstrapMedianDiff(a, b, { seed: 11 })).toEqual(ci);
  });
});

describe('permutation test', () => {
  it('matches the exact p-value from every arrangement', () => {
    for (let k = 0; k < 6; k++) {
      const values = randomArray(8);
      const labels = shuffleInPlace([0, 0, 0, 0, 1, 1, 1, 1], rand);
      const exact = exactPermutationP(values, labels, meanDiff);
      const mc = permutationTest(values, labels, meanDiff, { seed: k, n: 20_000 });
      expect(Math.abs(mc.p - exact)).toBeLessThan(0.015);
      expect(mc.observed).toBeCloseTo(meanDiff(values, labels), 12);
    }
  });

  it('hand case: the three largest values all labelled 1 is 1 arrangement in 20', () => {
    const exact = exactPermutationP([1, 2, 3, 4, 5, 6], [0, 0, 0, 1, 1, 1], meanDiff);
    expect(exact).toBeCloseTo(1 / 20, 12);
    const mc = permutationTest([1, 2, 3, 4, 5, 6], [0, 0, 0, 1, 1, 1], meanDiff, { seed: 1, n: 20_000 });
    expect(mc.p).toBeGreaterThan(0.04);
    expect(mc.p).toBeLessThan(0.06);
  });

  it('two-sided uses the size of the statistic', () => {
    const one = permutationTest([1, 2, 3, 4, 5, 6], [1, 1, 1, 0, 0, 0], meanDiff, { seed: 2, n: 5000 });
    const two = permutationTest([1, 2, 3, 4, 5, 6], [1, 1, 1, 0, 0, 0], meanDiff, { seed: 2, n: 5000, alternative: 'two-sided' });
    expect(one.p).toBeGreaterThan(0.9);
    expect(two.p).toBeLessThan(0.15);
  });

  it('never returns 0, is deterministic, and is NaN for a non-finite statistic', () => {
    const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const l = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1];
    const r = permutationTest(v, l, meanDiff, { seed: 4, n: 99 });
    expect(r.p).toBeGreaterThanOrEqual(1 / 100);
    expect(permutationTest(v, l, meanDiff, { seed: 4, n: 99 })).toEqual(r);
    expect(permutationTest(v, l, () => NaN, { seed: 4, n: 99 }).p).toBeNaN();
  });

  it('shuffles only within strata', () => {
    // Stratum B sits 100 higher, and label 1 is mostly in B. Within each stratum labels say nothing.
    const values = [1, 2, 3, 4, 101, 102, 103, 104];
    const labels = [0, 0, 0, 1, 1, 1, 1, 0];
    const strata = [0, 0, 0, 0, 1, 1, 1, 1];
    // Labels per stratum never change under a stratified shuffle, so this statistic is constant.
    const onesInB = (_: readonly number[], l: readonly number[]) => l.filter((x, i) => x === 1 && strata[i] === 1).length;
    expect(permutationTest(values, labels, onesInB, { seed: 5, n: 500, strata }).p).toBe(1);
    const exact = exactPermutationP(values, labels, meanDiff, strata);
    const strat = permutationTest(values, labels, meanDiff, { seed: 5, n: 20_000, strata });
    expect(Math.abs(strat.p - exact)).toBeLessThan(0.015);
    // Without strata the between-stratum gap looks like an effect.
    const plain = permutationTest(values, labels, meanDiff, { seed: 5, n: 5000 });
    expect(plain.p).toBeLessThan(strat.p);
  });
});

describe('best-of-bins permutation test', () => {
  it('picks the bin with the largest median gap', () => {
    // Bin 2 median 10 vs rest median 2 → 8; bin 0: 1 vs 3.5; bin 1: 3 vs 2.
    expect(bestBinDifference([1, 1, 3, 3, 10, 10], [0, 0, 1, 1, 2, 2], 3)).toEqual({ bin: 2, diff: 8 });
    expect(bestBinDifference([1, 2], [0, 0], 2).bin).toBe(-1);
  });

  it('matches the exact best-of p-value', () => {
    const values = [3, 9, 4, 8, 1, 7, 2, 6, 5];
    const bins = [0, 1, 2, 0, 1, 2, 0, 1, 2];
    const stat = (v: readonly number[], l: readonly number[]) => bestBinDifference(v, l, 3).diff;
    const exact = exactPermutationP(values, bins, stat);
    const mc = bestOfBinsTest(values, bins, 3, { seed: 9, n: 20_000 });
    expect(Math.abs(mc.p - exact)).toBeLessThan(0.015);
  });

  it('keeps the false-positive rate near the nominal level on null data, unlike a fixed-bin test', () => {
    let corrected = 0;
    let naive = 0;
    const seeds = 300;
    for (let s = 0; s < seeds; s++) {
      const r = mulberry32(1000 + s);
      const values = Array.from({ length: 18 }, () => r());
      const bins = values.map((_, i) => i % 3);
      const best = bestOfBinsTest(values, bins, 3, { seed: s, n: 199 });
      if (best.p <= 0.1) corrected++;
      // Naive: choose the best bin after looking, then test only that bin.
      const fixed = permutationTest(values, bins, (v, l) => {
        const inB = v.filter((_, i) => l[i] === best.bin);
        const rest = v.filter((_, i) => l[i] !== best.bin);
        return median(inB) - median(rest);
      }, { seed: s, n: 199 });
      if (fixed.p <= 0.1) naive++;
    }
    expect(corrected / seeds).toBeGreaterThan(0.04);
    expect(corrected / seeds).toBeLessThan(0.17);
    expect(naive).toBeGreaterThan(corrected * 1.5);
  });

  it('finds a planted best bin', () => {
    const r = mulberry32(77);
    const bins = Array.from({ length: 30 }, (_, i) => i % 3);
    const values = bins.map((b) => r() + (b === 1 ? 1.5 : 0));
    const t = bestOfBinsTest(values, bins, 3, { seed: 1, n: 999 });
    expect(t.bin).toBe(1);
    expect(t.p).toBeLessThan(0.01);
  });
});

describe('best-of-bins rank test', () => {
  /** Reference: mean rank of each bin minus the mean rank of the rest, by brute force over ranks from sorting. */
  function refRankDiff(values: number[], bins: number[], k: number): number {
    const sorted = refSorted(values);
    const rank = (x: number) => {
      const first = sorted.indexOf(x) + 1;
      const last = sorted.lastIndexOf(x) + 1;
      return (first + last) / 2;
    };
    let best = -Infinity;
    for (let b = 0; b < k; b++) {
      const inB = values.filter((_, i) => bins[i] === b).map(rank);
      const rest = values.filter((_, i) => bins[i] !== b).map(rank);
      if (!inB.length || !rest.length) continue;
      best = Math.max(best, inB.reduce((a, x) => a + x, 0) / inB.length - rest.reduce((a, x) => a + x, 0) / rest.length);
    }
    return best;
  }

  it('computes the best bin by mean rank, with ties averaged', () => {
    // Ranks 1..6; bin 2 holds 5 and 6 (mean 5.5) vs the rest (mean 2.5) → 3.
    expect(bestBinRankDifference([1, 2, 3, 4, 5, 6], [0, 0, 1, 1, 2, 2], 3)).toEqual({ bin: 2, diff: 3 });
    expect(bestBinRankDifference([1, 2], [0, 0], 2).bin).toBe(-1);
    for (let k = 0; k < 50; k++) {
      const values = randomArray(4 + (k % 9), 3);
      const bins = values.map(() => Math.floor(rand() * 3));
      const got = bestBinRankDifference(ranks(values), bins, 3).diff;
      const ref = refRankDiff(values, bins, 3);
      if (ref === -Infinity) expect(got).toBeNaN();
      else expect(got).toBeCloseTo(ref, 10);
    }
  });

  it('matches the exact best-of p-value, also within strata', () => {
    const values = [3, 9, 4, 8, 1, 7, 2, 6, 5];
    const bins = [0, 1, 2, 0, 1, 2, 0, 1, 2];
    const stat = (v: readonly number[], l: readonly number[]) => bestBinRankDifference(ranks(v), l, 3).diff;
    expect(Math.abs(bestOfBinsRankTest(values, bins, 3, { seed: 9, n: 20_000 }).p - exactPermutationP(values, bins, stat))).toBeLessThan(0.015);
    const v2 = [1, 5, 2, 6, 3, 7, 4, 8];
    const b2 = [0, 1, 0, 1, 1, 0, 1, 0];
    const strata = [0, 0, 0, 0, 1, 1, 1, 1];
    const exact = exactPermutationP(v2, b2, (v, l) => bestBinRankDifference(ranks(v), l, 2).diff, strata);
    expect(Math.abs(bestOfBinsRankTest(v2, b2, 2, { seed: 3, n: 20_000, strata }).p - exact)).toBeLessThan(0.015);
  });

  it('holds its level on null data and has no floor when bins are small', () => {
    let hits = 0;
    const seeds = 300;
    for (let s = 0; s < seeds; s++) {
      const r = mulberry32(5000 + s);
      const values = Array.from({ length: 12 }, () => r());
      if (bestOfBinsRankTest(values, values.map((_, i) => i % 3), 3, { seed: s, n: 199 }).p <= 0.1) hits++;
    }
    expect(hits / seeds).toBeGreaterThan(0.04);
    expect(hits / seeds).toBeLessThan(0.17);
    // One bin far ahead. With 4/4/4 both tests sit at the combinatorial floor, 3 / C(12, 4) ≈ 0.006.
    const small = [10, 11, 12, 13, 0.1, 0.4, 0.2, 0.3, 0.5, 0.8, 0.6, 0.7];
    const smallBins = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2];
    const r12 = bestOfBinsRankTest(small, smallBins, 3, { seed: 1, n: 9999 });
    expect(r12.bin).toBe(0);
    expect(Math.abs(r12.p - 3 / 495)).toBeLessThan(0.003);
    // With 8 per bin the floor is far lower.
    const big = [...Array.from({ length: 8 }, (_, i) => 10 + i), ...Array.from({ length: 16 }, (_, i) => i / 10)];
    const bigBins = big.map((_, i) => (i < 8 ? 0 : i < 16 ? 1 : 2));
    const rank = bestOfBinsRankTest(big, bigBins, 3, { seed: 1, n: 9999 });
    expect(rank.p).toBeLessThan(0.001);
  });
});

describe('Benjamini–Hochberg', () => {
  it('hand-computed example', () => {
    // Sorted 0.005, 0.01, 0.03, 0.04 → raw 0.02, 0.02, 0.04, 0.04 → step-down minimum keeps them.
    const q = benjaminiHochberg([0.01, 0.04, 0.03, 0.005]);
    expect(q.map((x) => +x.toFixed(12))).toEqual([0.02, 0.04, 0.04, 0.02]);
    expect(benjaminiHochberg([])).toEqual([]);
    expect(benjaminiHochberg([NaN, 0.01])).toEqual([1, 0.02]);
  });

  it('adjusted ≤ q is exactly the step-up rejection set, values are capped at 1 and order-preserving', () => {
    for (let k = 0; k < 300; k++) {
      const m = 1 + Math.floor(rand() * 25);
      const ps = Array.from({ length: m }, () => (rand() < 0.3 ? rand() * 0.02 : rand()));
      const adj = benjaminiHochberg(ps);
      for (const q of [0.01, 0.05, 0.1, 0.2]) expect(adj.map((x) => x <= q)).toEqual(refBHReject(ps, q));
      adj.forEach((a, i) => {
        expect(a).toBeGreaterThanOrEqual(ps[i] - 1e-15);
        expect(a).toBeLessThanOrEqual(1);
      });
      const order = ps.map((_, i) => i).sort((a, b) => ps[a] - ps[b]);
      for (let i = 1; i < order.length; i++) expect(adj[order[i]]).toBeGreaterThanOrEqual(adj[order[i - 1]] - 1e-15);
    }
  });
});

describe('seeded PRNG', () => {
  it('is deterministic per seed and spreads over [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 10_000 }, () => a());
    expect(Array.from({ length: 10_000 }, () => b())).toEqual(xs);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.02);
    expect(seedFrom('dose:chest')).toBe(seedFrom('dose:chest'));
    expect(seedFrom('dose:chest')).not.toBe(seedFrom('dose:back'));
  });
});
