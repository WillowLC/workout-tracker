// Data-quality filter (docs/feature-plan.md, "Data-quality filter"): runs on
// a lift's session performances before any analysis. A session far above or
// below its neighbours is most likely a typo (1000 kg for 100 kg), so it is
// left out and listed for the author to fix, not silently analysed.
import { SUSPECT_HIGH, SUSPECT_LOW, SUSPECT_MIN_NEIGHBOURS, SUSPECT_NEIGHBOURS_EACH_SIDE } from './config';
import { median } from './stats';

export interface SuspectCheck {
  index: number;
  /** 'invalid': not a finite positive number. */
  direction: 'high' | 'low' | 'invalid';
  /** Median of the surrounding sessions (undefined for invalid values). */
  neighbourMedian?: number;
  /** value ÷ neighbourMedian. */
  ratio?: number;
}

export interface SuspectOptions {
  high?: number;
  low?: number;
  eachSide?: number;
  minNeighbours?: number;
}

/**
 * Check a lift's values in date order. Each value is compared with the median
 * of up to `eachSide` valid values before it and after it (itself excluded);
 * with fewer than `minNeighbours` in total it is not judged. Returns the
 * suspect positions, in order.
 */
export function findSuspects(values: readonly number[], opts: SuspectOptions = {}): SuspectCheck[] {
  const high = opts.high ?? SUSPECT_HIGH;
  const low = opts.low ?? SUSPECT_LOW;
  const side = opts.eachSide ?? SUSPECT_NEIGHBOURS_EACH_SIDE;
  const minN = opts.minNeighbours ?? SUSPECT_MIN_NEIGHBOURS;
  const ok = (x: number) => Number.isFinite(x) && x > 0;
  const valid: number[] = [];
  const out: SuspectCheck[] = [];
  values.forEach((v, i) => (ok(v) ? valid.push(i) : out.push({ index: i, direction: 'invalid' })));
  valid.forEach((i, k) => {
    const near = [...valid.slice(Math.max(0, k - side), k), ...valid.slice(k + 1, k + 1 + side)].map((j) => values[j]);
    if (near.length < minN) return;
    const m = median(near);
    const ratio = values[i] / m;
    if (ratio > high) out.push({ index: i, direction: 'high', neighbourMedian: m, ratio });
    else if (ratio < low) out.push({ index: i, direction: 'low', neighbourMedian: m, ratio });
  });
  return out.sort((a, b) => a.index - b.index);
}

/** Split items into kept and suspect by `valueOf`, in their given (date) order. */
export function splitSuspects<T>(
  items: readonly T[],
  valueOf: (t: T) => number,
  opts?: SuspectOptions,
): { kept: T[]; suspects: { item: T; check: SuspectCheck }[] } {
  const checks = findSuspects(items.map(valueOf), opts);
  const flagged = new Map(checks.map((c) => [c.index, c]));
  const kept: T[] = [];
  const suspects: { item: T; check: SuspectCheck }[] = [];
  items.forEach((item, i) => {
    const c = flagged.get(i);
    if (c) suspects.push({ item, check: c });
    else kept.push(item);
  });
  return { kept, suspects };
}
