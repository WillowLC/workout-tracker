// "What works for you" (Phase 11): one run of the insights engine over the
// store's data, as plain data in and plain data out, so it can run in a Web
// Worker (lib/insights.worker.ts) or, where there is none, on the main thread
// at idle (lib/insightsCache.ts). Gym calibration is computed here too: its
// gymFactor is a function and can't cross into a worker.
import type { BodyweightEntry, DayNote, Exercise, Gym, GymCalibrationOverride, Workout } from '../domain/types';
import { calibrateGyms } from './analysis/calibration';
import { whatWorksForYou, type Insight, type NotEnoughData } from './analysis/insights';
import type { AnalysisSource, Excluded } from './analysis/sessions';
import { WINDOW_DAYS } from './analysis/config';

export interface InsightsInput {
  workouts: readonly Workout[];
  exercises: readonly Exercise[];
  overrides: readonly GymCalibrationOverride[];
  bodyweight: readonly BodyweightEntry[];
  dayNotes: readonly DayNote[];
  gyms: readonly Pick<Gym, 'id' | 'name'>[];
  countWarmups: boolean;
  now: number;
}

/** What the screen and the home tile need from one run (the windows' workouts stay behind). */
export interface InsightsView {
  source: AnalysisSource;
  insights: Insight[];
  notEnough: NotEnoughData[];
  excluded: Excluded;
  /** Analysed workouts (real or demo, finished). */
  workoutCount: number;
  /** Start (ms) of the first analysed workout. */
  firstWorkoutAt?: number;
  /** 4-week windows: usable, and all closed ones (the one in progress is not counted). */
  usableWindows: number;
  closedWindows: number;
  computedAt: number;
}

export const WINDOW_MS = WINDOW_DAYS * 86_400_000;

export function computeInsights(input: InsightsInput): InsightsView {
  const exercises = new Map(input.exercises.map((e) => [e.id, e]));
  const calibration = calibrateGyms({ workouts: input.workouts, exercises, countWarmups: input.countWarmups, overrides: input.overrides });
  const result = whatWorksForYou({
    workouts: input.workouts,
    exercises,
    countWarmups: input.countWarmups,
    dayNotes: input.dayNotes,
    bodyweightEntries: input.bodyweight,
    gymFactor: calibration.gymFactor,
    now: input.now,
    gymNames: new Map(input.gyms.map((g) => [g.id, g.name])),
  });
  const closed = result.windows.filter((w) => w.dropped !== 'in-progress');
  const analysed = result.windows.flatMap((w) => w.workouts);
  const first = analysed.length ? Math.min(...analysed.map((w) => w.startedAt)) : undefined;
  return {
    source: result.source,
    insights: result.insights,
    notEnough: result.notEnough,
    excluded: result.excluded,
    workoutCount: analysed.length,
    ...(first !== undefined ? { firstWorkoutAt: first } : {}),
    usableWindows: closed.filter((w) => !w.dropped).length,
    closedWindows: closed.length,
    computedAt: input.now,
  };
}
