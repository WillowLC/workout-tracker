// Every tunable threshold of the v2 analysis (docs/feature-plan.md, "Config
// defaults"), in one place so it can be tuned without touching the logic.
// Later phases read their own values from here; nothing else hard-codes them.
import type { Equipment } from '../../domain/types';

/**
 * Performance sets have 1 to this many reps, and a lift whose median working
 * reps is above it is left out of e1RM-based insights. Raised from 12 to 15
 * (decision D12) so most isolation work comes in; sets of 13 to 15 reps use
 * the gentler high-rep curve (domain/records estimate1RM) and are sense-checked
 * against the lift's own heavier sets (HIGH_REP_*, sessions.highRepAgreement).
 */
export const E1RM_MAX_REPS = 15;
/** High-rep sense check: a session whose best set has more reps than this is "high-rep". */
export const HIGH_REP_FROM = 12;
/** ...and is compared with the same lift's lower-rep sessions at the same gym within this many days. */
export const HIGH_REP_WINDOW_DAYS = 28;
/** Fewest high-rep sessions with such neighbours before the check can judge a lift. */
export const HIGH_REP_MIN_PAIRS = 3;
/** Typical high-rep estimate more than this far (as a share) from the lower-rep ones: its high-rep sessions are left out. */
export const HIGH_REP_MAX_DISAGREEMENT = 0.1;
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

/** Gym calibration (Phase 7A): neighbours at other gyms within this many days of a session. */
export const CAL_WINDOW_DAYS = 28;
/** Fewest sessions at a gym compared with other gyms before its factor is used. */
export const CAL_MIN_PAIRS = 3;
/** Largest standard error of a gym's log offset (1.253 × MAD / √n), about 4%. */
export const CAL_MAX_SE = 0.04;
/**
 * Ghosts before a gym's factor is confident (decision D7): the measured
 * difference is used in part, trusting it more as sessions agree. Weight given
 * to it = PRIOR² / (PRIOR² + se²), se = max(VISIT_SD / √n, the measured
 * standard error): gyms usually differ by about ±10%, one session is off by
 * about ±5%. A 15% gap is used as about 12% after one session, 13% after two.
 * Only ghosts and hints use these; analysis, race and Records wait for a
 * confident factor.
 */
export const CAL_PRIOR_SD = 0.1;
export const CAL_VISIT_SD = 0.05;
/** A confident factor within this of 1 is "about the same" and isn't applied. */
export const CAL_SAME_BAND = 0.03;
/** A neighbour counts only if its median working reps is within this many of the session's. */
export const CAL_NEIGHBOUR_REPS = 4;
/** Fewest neighbours a session needs before it is compared. */
export const CAL_MIN_NEIGHBOURS = 2;
/** Refinement stops when no offset moves more than this (log scale), or after CAL_MAX_ITERATIONS. */
export const CAL_CONVERGENCE = 0.001;
export const CAL_MAX_ITERATIONS = 6;
/** Leave-one-out: dropping any single session must move a factor by less than this share. */
export const CAL_LOO_MAX_SHIFT = 0.05;
/**
 * Equipment that gym calibration learns (weight & reps exercises only). The
 * app has no separate plate-loaded / lever value; those are "Machine".
 * Assisted machines are left out: assistance runs the other way.
 */
export const CAL_EQUIPMENT: readonly Equipment[] = ['Machine', 'Cable', 'Smith Machine'];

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
/** Personal factor: break-length groups (days, lower bounds): 10–20, 21–41, 42+. */
export const COMEBACK_LENGTH_GROUPS: readonly number[] = [10, 21, 42];
/** Personal factor: a matching group needs this many past breaks and lift observations. */
export const COMEBACK_MIN_BREAKS = 2;
export const COMEBACK_MIN_OBSERVATIONS = 6;
/** Baseline = median of a lift's last this-many sessions within COMEBACK_BEFORE_DAYS before the break. */
export const COMEBACK_BASELINE_SESSIONS = 3;
export const COMEBACK_BEFORE_DAYS = 42;
/** A restart counts when the lift's first session after the break is within this many days of the return. */
export const COMEBACK_AFTER_DAYS = 21;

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
  /** Personal comeback factor (median restart ratio) before it is capped at 1. */
  comebackFactor: [0.5, 1.5] as const,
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

// What works for you (Phase 10A).
/** Insight windows: consecutive blocks of this many days, starting on the Monday on or before the first workout. */
export const WINDOW_DAYS = 28;
/** A window with fewer workouts than this is dropped. */
export const WINDOW_MIN_WORKOUTS = 4;
/** A lift's progress rate in a window needs at least this many sessions in it. */
export const WINDOW_MIN_SESSIONS = 3;
/** Rep ranges of working sets (inclusive upper bounds): heavy 1–5, moderate 6–12, light 13+. */
export const HEAVY_MAX_REPS = 5;
export const MODERATE_MAX_REPS = 12;
/** A window's dominant rep range needs at least this share of the lift's working sets; otherwise it is "mixed". */
export const REP_RANGE_DOMINANT_SHARE = 0.6;
/** G6 replication: each chronological half must show at least this share of the kind's minimum effect. */
export const REPLICATION_SHARE = 1 / 3;
/** G7 stability: leaving out any one window must keep at least this share of the minimum effect. */
export const LOO_SHARE = 1 / 2;
/** Strength label: "strong" needs q at most this and every bin at least STRONG_BIN_FACTOR times its minimum. */
export const STRONG_Q = 0.05;
export const STRONG_BIN_FACTOR = 1.5;

// What works for you, part 2 (Phase 10B).
/** Good days: a session's expected value comes from the lift's previous this-many sessions within GOOD_DAY_BASIS_DAYS. */
export const GOOD_DAY_BASIS_SESSIONS = 6;
export const GOOD_DAY_BASIS_DAYS = 70;
/** Fewest earlier sessions for an expected value. */
export const GOOD_DAY_MIN_BASIS = 4;
/** No expected value when the last earlier session is more than this many days back (breaks belong to comebacks). */
export const GOOD_DAY_MAX_GAP_DAYS = 21;
/** Per-lift good-day candidates need at least this many sessions with an expected value. */
export const GOOD_DAY_PER_LIFT_MIN_SESSIONS = 30;
/** Workout start time bins: before 12:00, 12:00–17:00, from 17:00. */
export const GOOD_DAY_MIDDAY_HOUR = 12;
export const GOOD_DAY_EVENING_HOUR = 17;
/** Days since the muscle was last trained: 1, 2, 3, then this many or more. */
export const GOOD_DAY_DAYS_OFF_TOP = 4;
