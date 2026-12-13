// Every tunable threshold of the v2 analysis (docs/feature-plan.md, "Config
// defaults"), in one place so it can be tuned without touching the logic.
// Later phases read their own values from here; nothing else hard-codes them.
import type { Equipment } from '../../domain/types';
import { EPLEY_MAX_REPS } from '../../domain/records';

/** Performance sets have 1 to this many reps. Matches where the e1RM formula stops being plain Epley. */
export const E1RM_MAX_REPS = EPLEY_MAX_REPS;
/** Gym calibration (Phase 7A) accepts sets up to this many reps. */
export const CAL_MAX_REPS = 15;
/** A bodyweight entry counts for a set within this many calendar days (Phase 3). */
export const BW_MAX_GAP_DAYS = 14;

/** Data-quality filter: a session above / below this multiple of its neighbours' median is suspect. */
export const SUSPECT_HIGH = 1.4;
export const SUSPECT_LOW = 0.6;
/** Neighbours used on each side of a session, and the fewest in total before anything is judged. */
export const SUSPECT_NEIGHBOURS_EACH_SIDE = 5;
export const SUSPECT_MIN_NEIGHBOURS = 4;

export const BOOTSTRAP_N = 2000;
export const PERMUTATION_N = 2000;
export const CI_LEVEL = 0.9;
export const FDR_Q = 0.1;

export const MIN_WINDOWS_PER_BIN = 4;
export const MIN_WINDOWS_TOTAL = 12;
export const MIN_SESSIONS_PER_BIN = 8;
/** Minimum effects: percentage points per month (dose, reps) and percent (good day). */
export const MIN_EFFECT_DOSE = 1.0;
export const MIN_EFFECT_REPS = 1.0;
export const MIN_EFFECT_DAY = 2.0;

export const CAL_WINDOW_DAYS = 28;
export const CAL_MIN_PAIRS = 3;
export const CAL_MAX_SE = 0.04;
export const CAL_SAME_BAND = 0.03;

export const BREAK_MIN_DAYS = 10;
export const LIFT_BREAK_MIN_DAYS = 21;
export const BACK_TO_BASELINE = 0.97;
export const COMEBACK_TRACK_WEEKS = 8;

/** Cautious comeback factors by break length in days (Phase 8). `minDays` inclusive. */
export const COMEBACK_DEFAULTS: { minDays: number; factor: number }[] = [
  { minDays: 10, factor: 0.95 },
  { minDays: 21, factor: 0.9 },
  { minDays: 42, factor: 0.8 },
  { minDays: 84, factor: 0.7 },
];
/** Added to the factor after illness or injury. */
export const COMEBACK_ILLNESS_OR_INJURY = -0.05;

/**
 * Plausibility bounds every shown rate must sit within (Shared definitions,
 * "Invariants"). A value outside is suppressed and logged, never shown.
 */
export const BOUNDS = {
  /** Progress rate, percent per month. */
  progressPctPerMonth: [-15, 15] as const,
  /** Good-day residual, percent. */
  goodDayResidualPct: [-25, 25] as const,
  /** Gym calibration factor. */
  calibrationFactor: [0.5, 2.0] as const,
};

/**
 * Equipment whose numbers differ from gym to gym. Without a confident gym
 * calibration, these exercises are analysed using their reference gym's
 * sessions only. Free weights (barbell, dumbbell, kettlebell) are standard.
 * Assisted machines are included here even though calibration skips them.
 */
export const GYM_SPECIFIC_EQUIPMENT: readonly Equipment[] = ['Machine', 'Cable', 'Smith Machine', 'Assisted'];

/** Days in an average month, for converting slopes per day to rates per month. */
export const DAYS_PER_MONTH = 30.44;
