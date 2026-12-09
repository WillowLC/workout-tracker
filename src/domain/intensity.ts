// How hard a workout felt: a 1-10 rating asked on the finish summary.
import type { Workout } from './types';

export const INTENSITY_MIN = 1;
export const INTENSITY_MAX = 10;

/** A valid rating, or undefined (unrated, or junk from an old backup). */
export function intensityOf(w: Pick<Workout, 'intensity'>): number | undefined {
  const v = w.intensity;
  return typeof v === 'number' && Number.isInteger(v) && v >= INTENSITY_MIN && v <= INTENSITY_MAX ? v : undefined;
}

/** One word for a rating (rounded), e.g. 7.4 -> "Hard". */
export function intensityLabel(v: number): string {
  const r = Math.round(v);
  if (r <= 2) return 'Very easy';
  if (r <= 4) return 'Easy';
  if (r <= 6) return 'Moderate';
  if (r <= 8) return 'Hard';
  if (r === 9) return 'Very hard';
  return 'All out';
}

/** Easy 1-4, moderate 5-7, hard 8-10: the three bands of the recap's spread bar. */
export type IntensityBand = 'easy' | 'moderate' | 'hard';
export const intensityBand = (v: number): IntensityBand => (v <= 4 ? 'easy' : v <= 7 ? 'moderate' : 'hard');

/** Average rating of the rated workouts in a list, with how many were rated. */
export function averageIntensity(ws: Workout[]): { avg?: number; n: number } {
  let sum = 0;
  let n = 0;
  for (const w of ws) {
    const v = intensityOf(w);
    if (v === undefined) continue;
    sum += v;
    n++;
  }
  return { avg: n ? sum / n : undefined, n };
}

/** "7.4" or "8": one decimal, dropped when whole. */
export const formatIntensity = (v: number) => (Math.round(v * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 });
