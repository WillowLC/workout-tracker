// "Add warm-up sets": a ramp of W sets before the first working set.
import type { SetType, Workout, WorkoutSet, WarmupScheme } from './types';
import { newSet } from './workoutOps';

/** One step of a scheme: the empty bar, or a share of the working weight. */
export type WarmupStep = { bar: true; reps: number } | { pct: number; reps: number };

/** The schemes (tunable here). Settings → Workout picks the default. */
export const WARMUP_SCHEMES: Record<WarmupScheme, { label: string; steps: WarmupStep[] }> = {
  standard: { label: 'Standard', steps: [{ bar: true, reps: 10 }, { pct: 0.4, reps: 5 }, { pct: 0.6, reps: 3 }, { pct: 0.8, reps: 2 }] },
  short: { label: 'Short', steps: [{ pct: 0.5, reps: 5 }, { pct: 0.75, reps: 3 }] },
};

/** "bar × 10, 40% × 5, …" for settings. */
export function describeScheme(scheme: WarmupScheme): string {
  return WARMUP_SCHEMES[scheme].steps.map((s) => ('bar' in s ? `bar × ${s.reps}` : `${Math.round(s.pct * 100)}% × ${s.reps}`)).join(', ');
}

export interface WarmupInput {
  /** Weight of the first working set (kg). */
  workingKg: number;
  scheme: WarmupScheme;
  /** Bar weight (kg) for barbell lifts; undefined for dumbbells, machines and the rest (bar steps are skipped). */
  barKg?: number;
  /** Rounds a weight (kg) to one that can be loaded: plates for a barbell, the weight step otherwise. */
  round: (kg: number) => number;
}

export interface WarmupSet {
  weightKg: number;
  reps: number;
}

const EPS = 1e-6;

/**
 * The warm-up sets for a working weight, lightest first. Weights are rounded
 * to loadable ones; anything at or below the bar becomes a single bar set,
 * anything at or above the working weight is dropped, and so are duplicates
 * left by rounding (the earlier, higher-rep set is kept).
 */
export function planWarmups({ workingKg, scheme, barKg, round }: WarmupInput): WarmupSet[] {
  if (!(workingKg > 0)) return [];
  const out: WarmupSet[] = [];
  let barSet: WarmupSet | undefined;
  for (const step of WARMUP_SCHEMES[scheme].steps) {
    if ('bar' in step) {
      if (barKg === undefined) continue;
      barSet ??= { weightKg: barKg, reps: step.reps };
      continue;
    }
    const w = round(step.pct * workingKg);
    if (!(w > EPS) || w >= workingKg - EPS) continue;
    if (barKg !== undefined && w <= barKg + EPS) {
      barSet ??= { weightKg: barKg, reps: step.reps };
      continue;
    }
    if (out.some((s) => Math.abs(s.weightKg - w) < EPS)) continue;
    out.push({ weightKg: w, reps: step.reps });
  }
  if (barSet && barSet.weightKg > EPS && barSet.weightKg < workingKg - EPS) out.unshift(barSet);
  return out.sort((a, b) => a.weightKg - b.weightKg);
}

const isWorking = (t: SetType) => t === 'normal' || t === 'failure';

/** The exercise's first working set (normal or failure), if any. */
export function firstWorkingSet(sets: WorkoutSet[]): WorkoutSet | undefined {
  return sets.find((s) => isWorking(s.type));
}

/**
 * Insert warm-up sets before the first working set (or at the end if there is
 * none). With `replace`, the exercise's existing warm-up sets are removed first.
 */
export function insertWarmups(w: Workout, weId: string, warmups: WarmupSet[], replace: boolean): Workout {
  return {
    ...w,
    exercises: w.exercises.map((we) => {
      if (we.id !== weId) return we;
      const kept = replace ? we.sets.filter((s) => s.type !== 'warmup') : we.sets;
      const at = kept.findIndex((s) => isWorking(s.type));
      const pos = at < 0 ? kept.length : at;
      const added = warmups.map((s) => newSet('warmup', { weight: s.weightKg, reps: s.reps }));
      return { ...we, sets: [...kept.slice(0, pos), ...added, ...kept.slice(pos)] };
    }),
  };
}
