import { describe, expect, it } from 'vitest';
import { PLATES_KG, PLATES_LB, solvePlates, usablePlates } from './plates';
import type { PlateStock } from './types';
import { mulberry32 } from '../lib/analysis/random';

const unlimited = (ws: number[]): PlateStock[] => ws.map((weight) => ({ weight, pairs: null }));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Every per-side loading with at most `cap` of each size, by brute force. */
function allLoadings(stock: PlateStock[], cap: number): number[][] {
  const plates = usablePlates(stock);
  const out: number[][] = [];
  const walk = (i: number, acc: number[]) => {
    if (i === plates.length) return void out.push(acc);
    const max = Math.min(plates[i].pairs ?? cap, cap);
    for (let c = 0; c <= max; c++) walk(i + 1, [...acc, ...Array(c).fill(plates[i].weight)]);
  };
  walk(0, []);
  return out;
}

/** Fewest plates, then heaviest first: compare the per-side lists. */
function better(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return a.length < b.length;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

describe('solvePlates', () => {
  it('loads standard kg plates exactly, heaviest inside', () => {
    expect(solvePlates(100, 20, unlimited(PLATES_KG)).exact).toEqual({ perSide: [25, 15], total: 100 });
    expect(solvePlates(102.5, 20, unlimited(PLATES_KG)).exact?.perSide).toEqual([25, 15, 1.25]);
    expect(solvePlates(60, 20, unlimited(PLATES_KG)).exact?.perSide).toEqual([20]);
  });

  it('prefers fewer plates over greedy (greedy 25+5+5 per side vs 20+15)', () => {
    // 90 kg on a 20 kg bar: 35 per side. Greedy would take 25, 10; both are two plates, heaviest wins.
    expect(solvePlates(90, 20, unlimited(PLATES_KG)).exact?.perSide).toEqual([25, 10]);
    // Without 10s: greedy takes 25, 5, 5 (three); 20 + 15 is two.
    expect(solvePlates(90, 20, unlimited([25, 20, 15, 5])).exact?.perSide).toEqual([20, 15]);
  });

  it('respects limited pairs', () => {
    const stock: PlateStock[] = [{ weight: 25, pairs: 1 }, { weight: 10, pairs: 2 }, { weight: 5, pairs: null }];
    // 140 kg = 60 per side: one 25, two 10s, then 5s.
    expect(solvePlates(140, 20, stock).exact?.perSide).toEqual([25, 10, 10, 5, 5, 5]);
    // A size with no pairs is not used.
    expect(solvePlates(70, 20, [{ weight: 25, pairs: 0 }, { weight: 5, pairs: null }]).exact?.perSide).toEqual([5, 5, 5, 5, 5]);
  });

  it('gives the nearest makeable weights when the target is impossible', () => {
    const r = solvePlates(61, 20, unlimited(PLATES_KG));
    expect(r.exact).toBeNull();
    expect(r.below).toEqual({ perSide: [20], total: 60 });
    expect(r.above).toEqual({ perSide: [20, 1.25], total: 62.5 });
  });

  it('has nothing above when the plates run out', () => {
    const r = solvePlates(200, 20, [{ weight: 20, pairs: 2 }]);
    expect(r.exact).toBeNull();
    expect(r.below?.total).toBe(100);
    expect(r.above).toBeNull();
  });

  it('handles the bar alone and weights below the bar', () => {
    expect(solvePlates(20, 20, unlimited(PLATES_KG)).exact).toEqual({ perSide: [], total: 20 });
    const r = solvePlates(15, 20, unlimited(PLATES_KG));
    expect(r.exact).toBeNull();
    expect(r.below).toBeNull();
    expect(r.above).toEqual({ perSide: [], total: 20 });
    // No plates at all: only the bar.
    expect(solvePlates(20, 20, []).exact?.total).toBe(20);
    expect(solvePlates(40, 20, []).below?.total).toBe(20);
  });

  it('loads heavy weights (6+ plates per side)', () => {
    const r = solvePlates(320, 20, unlimited(PLATES_KG));
    expect(r.exact?.perSide).toEqual([25, 25, 25, 25, 25, 25]);
    expect(solvePlates(340, 20, unlimited(PLATES_KG)).exact?.perSide).toEqual([25, 25, 25, 25, 25, 25, 10]);
    const lb = solvePlates(675, 45, unlimited(PLATES_LB));
    expect(lb.exact?.perSide).toEqual([45, 45, 45, 45, 45, 45, 45]);
  });

  it('tolerates float noise from unit conversion', () => {
    // 225 lb converted to kg and back.
    expect(solvePlates(225.0013, 45, unlimited(PLATES_LB)).exact?.perSide).toEqual([45, 45]);
    expect(solvePlates(185.0013, 45, unlimited(PLATES_LB)).exact?.perSide).toEqual([45, 25]);
    expect(solvePlates(224.9, 45, unlimited(PLATES_LB)).exact).toBeNull();
  });

  it('merges a size listed twice', () => {
    expect(usablePlates([{ weight: 20, pairs: 1 }, { weight: 20, pairs: 2 }, { weight: 5, pairs: 0 }])).toEqual([{ weight: 20, pairs: 3 }]);
    expect(usablePlates([{ weight: 20, pairs: 1 }, { weight: 20, pairs: null }])).toEqual([{ weight: 20, pairs: null }]);
  });

  it('matches a brute-force search over random inventories and targets', () => {
    const rnd = mulberry32(4);
    const sizes = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5];
    let checked = 0;
    let impossible = 0;
    for (let run = 0; run < 150; run++) {
      const stock: PlateStock[] = sizes.filter(() => rnd() < 0.6).map((weight) => ({ weight, pairs: rnd() < 0.3 ? null : Math.floor(rnd() * 4) }));
      const bar = rnd() < 0.5 ? 20 : 15;
      let target = bar + Math.round(rnd() * 120 * 4) / 4;
      const cap = 8; // brute force caps unlimited sizes; runs where that could miss a loading are skipped below
      const all = allLoadings(stock, cap);
      const reachable = new Map<number, number[]>();
      for (const l of all) {
        const t = Math.round((bar + 2 * sum(l)) * 100) / 100;
        const sorted = [...l].sort((a, b) => b - a);
        const have = reachable.get(t);
        if (!have || better(sorted, have)) reachable.set(t, sorted);
      }
      // Half the time, aim at something makeable.
      if (rnd() < 0.5) {
        const totals = [...reachable.keys()];
        target = totals[Math.floor(rnd() * totals.length)];
      }
      const r = solvePlates(target, bar, stock);
      const smallestUnlimited = Math.min(...stock.filter((p) => p.pairs === null).map((p) => p.weight));
      // Brute force is complete when no unlimited size would need more than `cap` plates.
      const complete = !Number.isFinite(smallestUnlimited) || (target - bar) / 2 + 25 < cap * smallestUnlimited;
      if (!complete) continue;
      checked++;
      const exact = reachable.get(target);
      if (exact) {
        expect(r.exact?.perSide, `run ${run}`).toEqual(exact);
      } else {
        impossible++;
        expect(r.exact, `run ${run}`).toBeNull();
        const totals = [...reachable.keys()].sort((a, b) => a - b);
        const below = totals.filter((t) => t < target).pop();
        const above = totals.find((t) => t > target);
        expect(r.below?.total, `run ${run}`).toBe(below);
        expect(r.above?.total, `run ${run}`).toBe(above);
        if (below !== undefined) expect(r.below?.perSide).toEqual(reachable.get(below));
        if (above !== undefined) expect(r.above?.perSide).toEqual(reachable.get(above));
      }
    }
    // Enough runs are fully checked, both makeable and not.
    expect(checked).toBeGreaterThan(60);
    expect(impossible).toBeGreaterThan(15);
    expect(checked - impossible).toBeGreaterThan(15);
  });
});
