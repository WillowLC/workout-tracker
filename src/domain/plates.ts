// Plate maths for one barbell. Everything here is in the gym's plate unit
// (kg or lb); conversion to and from the app unit lives in inventory.ts.
import type { PlateStock } from './types';

export const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];
export const PLATES_LB = [45, 35, 25, 10, 5, 2.5];

/** One way to load the bar: plates on each side, heaviest (innermost) first. */
export interface Loading {
  perSide: number[];
  /** Bar plus both sides, in the plate unit. */
  total: number;
}

export interface PlateSolve {
  /** The target loaded exactly (within float noise), or null. */
  exact: Loading | null;
  /** Nearest makeable totals below and above the target, when it can't be made exactly. */
  below: Loading | null;
  above: Loading | null;
}

/** Weights are compared in hundredths of the plate unit. */
const SCALE = 100;
/** Biggest per-side search, in solver steps; beyond this the target is treated as out of reach. */
const MAX_STEPS = 200_000;
const INF = Number.MAX_SAFE_INTEGER;

const toHundredths = (x: number) => Math.round(x * SCALE);
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** Plate sizes with at least one pair, heaviest first, merged when listed twice. */
export function usablePlates(stock: PlateStock[]): { weight: number; pairs: number | null }[] {
  const byWeight = new Map<number, number | null>();
  for (const p of stock) {
    const w = toHundredths(p.weight);
    if (!(w > 0) || (p.pairs !== null && !(p.pairs > 0))) continue;
    const have = byWeight.get(w);
    const pairs = p.pairs === null || have === null ? null : (have ?? 0) + Math.floor(p.pairs);
    byWeight.set(w, pairs);
  }
  return [...byWeight.entries()].sort((a, b) => b[0] - a[0]).map(([w, pairs]) => ({ weight: w / SCALE, pairs }));
}

/**
 * Load `target` on a bar of weight `bar` from the plates a gym has.
 *
 * Exact search, not greedy: a dynamic programme over plate sizes and counts
 * (limited pairs respected) finds every makeable per-side weight up to the
 * target plus the biggest plate. Among the ways to make a weight it picks the
 * fewest plates, then the heaviest plates first (so they go on the inside).
 * When the target can't be made, the nearest makeable totals on either side
 * are returned instead.
 */
export function solvePlates(target: number, bar: number, stock: PlateStock[]): PlateSolve {
  const plates = usablePlates(stock);
  const none: PlateSolve = { exact: null, below: null, above: null };
  if (!Number.isFinite(target) || !Number.isFinite(bar) || bar < 0) return none;

  // Steps of the common divisor of all plate sizes keep the table small.
  const sizes = plates.map((p) => toHundredths(p.weight));
  const unit = sizes.reduce((g, w) => gcd(g, w), 0) || SCALE;
  const step = sizes.map((w) => w / unit);
  const totalGrid = (2 * unit) / SCALE;
  const tol = Math.min(0.05, totalGrid / 4);

  const sideTarget = (target - bar) / 2;
  const maxPlate = step[0] ?? 0;
  const limit = Math.max(0, Math.ceil((sideTarget * SCALE) / unit)) + maxPlate;
  if (limit > MAX_STEPS) return none;

  // best[i][a]: fewest plates making `a` steps per side using sizes i..n-1.
  const n = plates.length;
  const best: Float64Array[] = Array.from({ length: n + 1 }, () => new Float64Array(limit + 1).fill(INF));
  best[n][0] = 0;
  for (let i = n - 1; i >= 0; i--) {
    const w = step[i];
    const pairs = plates[i].pairs;
    const next = best[i + 1];
    const cur = best[i];
    for (let a = 0; a <= limit; a++) {
      let m = next[a];
      if (pairs === null) {
        if (a >= w && cur[a - w] + 1 < m) m = cur[a - w] + 1;
      } else {
        for (let c = 1; c <= pairs && c * w <= a; c++) if (next[a - c * w] + c < m) m = next[a - c * w] + c;
      }
      cur[a] = m;
    }
  }

  const loadingFor = (a: number): Loading => {
    const perSide: number[] = [];
    let left = a;
    for (let i = 0; i < n; i++) {
      const w = step[i];
      const want = best[i][left];
      const max = plates[i].pairs === null ? Math.floor(left / w) : Math.min(plates[i].pairs!, Math.floor(left / w));
      // The most of this (heavier) size that still allows the fewest plates overall.
      for (let c = max; c >= 0; c--) {
        if (best[i + 1][left - c * w] + c === want) {
          for (let k = 0; k < c; k++) perSide.push(plates[i].weight);
          left -= c * w;
          break;
        }
      }
    }
    return { perSide, total: roundTotal(bar + (2 * a * unit) / SCALE) };
  };

  const totalOf = (a: number) => bar + (2 * a * unit) / SCALE;
  let below = -1;
  let above = -1;
  for (let a = 0; a <= limit; a++) {
    if (best[0][a] >= INF) continue;
    const t = totalOf(a);
    if (Math.abs(t - target) <= tol) return { exact: loadingFor(a), below: null, above: null };
    if (t < target) below = a;
    else if (above < 0) above = a;
  }
  return { exact: null, below: below >= 0 ? loadingFor(below) : null, above: above >= 0 ? loadingFor(above) : null };
}

const roundTotal = (x: number) => Math.round(x * 1000) / 1000;
