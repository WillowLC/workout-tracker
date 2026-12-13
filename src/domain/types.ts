export type TrackingType =
  | 'weight_reps'
  | 'weighted_bodyweight'
  | 'assisted_bodyweight'
  | 'reps_only'
  | 'duration'
  | 'distance_duration';

export const BODY_PARTS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Olympic', 'Full Body', 'Cardio', 'Other'] as const;
export type BodyPart = (typeof BODY_PARTS)[number];

export const EQUIPMENT = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Kettlebell', 'Smith Machine', 'Band', 'Bodyweight', 'Assisted', 'Other'] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const TRACKING_TYPES: { value: TrackingType; label: string }[] = [
  { value: 'weight_reps', label: 'Weight & reps' },
  { value: 'weighted_bodyweight', label: 'Weighted bodyweight (+kg & reps)' },
  { value: 'assisted_bodyweight', label: 'Assisted bodyweight (−kg & reps)' },
  { value: 'reps_only', label: 'Reps only' },
  { value: 'duration', label: 'Duration' },
  { value: 'distance_duration', label: 'Distance & duration' },
];

export const MUSCLES = [
  'chest_upper', 'chest_mid', 'chest_lower', 'front_delts', 'side_delts', 'rear_delts', 'lats', 'upper_back', 'traps', 'lower_back',
  'biceps_long', 'biceps_short', 'brachialis', 'triceps_long', 'triceps_lateral',
  'forearms', 'abs', 'obliques', 'quads', 'hamstrings', 'glutes', 'adductors', 'abductors', 'calves',
] as const;
export type Muscle = (typeof MUSCLES)[number];

/** Muscles from before chest, biceps and triceps were split into heads, and what each became. */
export const LEGACY_MUSCLES: Record<string, Muscle[]> = {
  chest: ['chest_upper', 'chest_mid', 'chest_lower'],
  biceps: ['biceps_long', 'biceps_short', 'brachialis'],
  triceps: ['triceps_long', 'triceps_lateral'],
};

/** Inclusive target rep range for double progression. */
export interface RepRange {
  min: number;
  max: number;
}

export interface Exercise {
  id: string;
  name: string;
  bodyPart: BodyPart;
  equipment: Equipment;
  trackingType: TrackingType;
  isCustom: boolean;
  notes?: string;
  archived?: boolean;
  /** Muscles trained. Undefined = never tagged (custom exercises made before tagging existed). */
  primaryMuscles?: Muscle[];
  secondaryMuscles?: Muscle[];
  /** Default rep range. Undefined = use the rule-based default; null = explicitly none. */
  repRange?: RepRange | null;
  /** Overrides the equipment's weight step (kg). */
  weightStepKg?: number;
  /** Pulley height per gym ID ('' = no gym), free text like "12" or "low". Cable exercises only. */
  cableHeights?: Record<string, string>;
  /** Bar picked in the plate calculator, per gym ID ('' = no gym): a bar ID from that gym's inventory. */
  barIds?: Record<string, string>;
  /**
   * Log left and right separately (see domain/unilateral.ts). Off unless the
   * user turns it on. Not offered for distance & duration.
   */
  unilateral?: boolean;
  /**
   * Rest timer length for this exercise in seconds, 0 = no timer (see
   * domain/restTimer.ts). Undefined = the default from Settings. The name is
   * the one the removed v1 timer used, so values saved back then still apply.
   */
  defaultRestSeconds?: number;
}

/** One plate size a gym has. `weight` is in the gym's plate unit; `pairs` null = unlimited. */
export interface PlateStock {
  weight: number;
  pairs: number | null;
}

export interface Bar {
  id: string;
  name: string;
  weightKg: number;
}

/** What a gym has to load a barbell with (see domain/inventory.ts). */
export interface GymInventory {
  plateUnit: 'kg' | 'lb';
  plates: PlateStock[];
  bars: Bar[];
  defaultBarId: string;
}

export interface Gym {
  id: string;
  name: string;
  /** Plates and bars. Undefined = the standard set (see inventoryFor); filled in by the v5 migration. */
  inventory?: GymInventory;
  /** Created by "Load demo data"; removed by "Clear demo data". */
  demo?: boolean;
}

/**
 * One bodyweight measurement. At most one entry per local day; logging a day
 * that already has one replaces it (see domain/bodyweight.ts).
 */
export interface BodyweightEntry {
  id: string;
  /** Local calendar day, YYYY-MM-DD (like day notes). */
  date: string;
  weightKg: number;
  note?: string;
  /** Created by "Load demo data"; removed by "Clear demo data". */
  demo?: boolean;
}

/**
 * The user's own word on how an exercise's machine at one gym compares with
 * another (see domain/calibrationOverrides.ts). Wins over what gym calibration
 * learns. The only calibration data that is stored; the rest is derived.
 */
export interface GymCalibrationOverride {
  /** calibrationOverrideId(exerciseId, gymId): one per exercise and gym. */
  id: string;
  exerciseId: string;
  /** Gym ID, '' = workouts with no gym. */
  gymId: string;
  /** same: no conversion. custom: `percent`. different: a different machine, never convert. */
  kind: 'same' | 'custom' | 'different';
  /**
   * custom only: how much heavier this gym reads than `relativeToGymId`.
   * +15 means 40 kg here is about 46 kg there; −10 means it reads lighter.
   */
  percent?: number;
  /** The gym it is compared with: the exercise's reference gym when it was set. */
  relativeToGymId: string;
  updatedAt: number;
}

export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';

export interface WorkoutSet {
  id: string;
  type: SetType;
  weight?: number; // kg
  reps?: number;
  durationSec?: number;
  distanceM?: number;
  rpe?: number;
  /**
   * Per side, for exercises tracked left and right. The weight is shared (per
   * side or per hand). When both sides are set, `reps` (or `durationSec`) is
   * the weaker side, min(left, right), so every existing rule keeps working.
   */
  repsLeft?: number;
  repsRight?: number;
  durationLeft?: number;
  durationRight?: number;
  completed: boolean;
  completedAt?: number;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  order: number;
  supersetGroupId?: string;
  sets: WorkoutSet[];
  sessionNote?: string;
}

export interface Workout {
  id: string;
  name: string;
  startedAt: number;
  finishedAt?: number;
  exercises: WorkoutExercise[];
  note?: string;
  templateId?: string;
  /**
   * Started with "Repeat workout" from this workout. "Race your last session"
   * compares with it when there's no earlier workout from the same template.
   */
  repeatOf?: string;
  /** Gym the workout was done at. Undefined = no gym ("anywhere"). */
  gymId?: string;
  /** Silly volume comparison picked when the workout was finished (see data/volumeComparisons.ts). */
  volumeComparisonId?: string;
  /** How hard the whole workout felt, 1 (easy) to 10 (all out). Asked on the finish summary; undefined = not rated. */
  intensity?: number;
  /**
   * Set while catching up a forgotten workout (see domain/duration.ts): the
   * time of the last set checked off live. Sets checked off from then on are
   * stamped 2 minutes apart after it, and Finish ends the workout just after
   * the last one. Removed when the workout is finished.
   */
  backfillFrom?: number;
  /**
   * The answer to the comeback banner in this (unfinished) workout: applied
   * with the factor shown, so ghost weights are scaled, or dismissed ("Not
   * today"). Removed when the workout is finished (see domain/comebackWeights.ts).
   */
  comeback?: WorkoutComebackChoice;
  /** Created by "Load demo data"; removed by "Clear demo data". */
  demo?: boolean;
}

export type WorkoutComebackChoice = { state: 'applied'; factor: number } | { state: 'dismissed' };

export interface TemplateSet {
  type: SetType;
  targetReps?: number;
}

export interface TemplateExercise {
  exerciseId: string;
  order: number;
  supersetGroupId?: string;
  sets: TemplateSet[];
  /** Overrides the exercise's rep range for this template. */
  repRange?: RepRange;
}

export interface Template {
  id: string;
  name: string;
  folder?: string;
  /** Position on the Workout screen within its folder (lower first). Unset sorts last, by name. */
  order?: number;
  exercises: TemplateExercise[];
}

/** Monday-first week: each day is a template ID or null for a rest day. */
export type WeekPlan = (string | null)[];

/** How a folder schedules its workouts: by weekday, or as a repeating cycle (e.g. Push, Pull, Legs, Rest). */
export type FolderMode = 'weekly' | 'cycle';

/** Per-folder settings. Folders themselves are implicit (Template.folder); this only adds order and a schedule. */
/**
 * A note on a range of calendar days, e.g. why you missed them. Days are local
 * dates as YYYY-MM-DD; `from` <= `to`, and both ends are included.
 */
export type DayNoteCategory = 'sick' | 'injured' | 'travel' | 'holiday' | 'work' | 'rest' | 'other';

export interface DayNote {
  id: string;
  from: string;
  to: string;
  /** What the user wrote. May be empty when a category says enough. */
  text: string;
  /** Why the days were missed. Older notes have none (their text may be a category label). */
  category?: DayNoteCategory;
  createdAt: number;
  updatedAt: number;
  /** Created by "Load demo data"; removed by "Clear demo data". */
  demo?: boolean;
}

export interface FolderInfo {
  name: string;
  order?: number;
  /** Unset = weekly if a weekly plan has any workout day, otherwise cycle (see domain/schedule.ts). */
  mode?: FolderMode;
  plan?: WeekPlan;
  /** Cycle order: template IDs, null = rest day. Unset = the folder's templates in order. */
  cycle?: (string | null)[];
  /** Templates hidden on the Workout screen (the header and schedule stay visible). */
  collapsed?: boolean;
}

export type WeightSteps = Record<Equipment, number>;

export interface Settings {
  unit: 'kg' | 'lb';
  countWarmupsInStats: boolean;
  showRpe: boolean;
  /** ± step per equipment, in kg (see domain/weightSteps.ts). */
  weightStepsKg: WeightSteps;
  barWeightKg: number;
  /** Weekly working-set target per muscle. */
  weeklySetTarget: RepRange;
  muscleTargets?: Partial<Record<Muscle, RepRange>>;
  progressionHints: boolean;
  celebrations: boolean;
  /** Gym new workouts are tagged with. */
  currentGymId?: string;
  /** Default scheme for "Add warm-up sets" (see domain/warmup.ts). */
  warmupScheme: WarmupScheme;
  /** Rest timer (Phase 6). Off by default: when off, nothing of it shows anywhere. */
  restTimer: boolean;
  /** Default rest in seconds. Same key as the removed v1 timer, so an old value still applies. */
  defaultRestSeconds: number;
  /** Start the rest timer when a set is checked off. */
  autoStartRestTimer: boolean;
  /** A short beep at zero (Web Audio). */
  restSound: boolean;
  /** Comeback cues after a break (Phase 8): the banner, Comeback hints and the summary line. On by default. */
  comebackSuggestions: boolean;
  /** Race your last session (Phase 9): a running comparison with the last time you did this workout. Off by default. */
  raceLastSession: boolean;
}

export type WarmupScheme = 'standard' | 'short';

export const DEFAULT_WEIGHT_STEPS_KG: WeightSteps = {
  Dumbbell: 2,
  Barbell: 2.5,
  'Smith Machine': 2.5,
  Machine: 5,
  Cable: 5,
  Kettlebell: 4,
  Band: 2.5,
  Bodyweight: 2.5,
  Assisted: 2.5,
  Other: 2.5,
};

export const DEFAULT_SETTINGS: Settings = {
  unit: 'kg',
  countWarmupsInStats: false,
  showRpe: false,
  weightStepsKg: DEFAULT_WEIGHT_STEPS_KG,
  barWeightKg: 20,
  weeklySetTarget: { min: 10, max: 20 },
  progressionHints: true,
  celebrations: true,
  warmupScheme: 'standard',
  restTimer: false,
  defaultRestSeconds: 120,
  autoStartRestTimer: true,
  restSound: false,
  comebackSuggestions: true,
  raceLastSession: false,
};

export type PRKind = 'weight' | 'e1rm' | 'volume';

/**
 * One personal record broken in a workout: the best value reached for that
 * exercise and kind in that workout, and the record it beat. Derived from
 * history (rebuilt whenever past workouts change) and stored for fast lookup.
 */
export interface PersonalRecord {
  id: string;
  exerciseId: string;
  workoutId: string;
  /** The set that reached `value`. */
  setId: string;
  kind: PRKind;
  /** weight: the set's main metric (see prMetric); e1rm: kg; volume: session volume. */
  value: number;
  /** Undefined = first ever. */
  previous?: number;
  /** Snapshot of the record set, and of the set it beat (best-set PRs). */
  set: SetValues;
  previousSet?: SetValues;
  /** Workout start time. */
  date: number;
}

/** The numeric fields of a set that the user can enter. */
export type SetValues = Pick<WorkoutSet, 'weight' | 'reps' | 'durationSec' | 'distanceM' | 'rpe' | 'repsLeft' | 'repsRight' | 'durationLeft' | 'durationRight'>;
