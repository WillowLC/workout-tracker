// Wiring for "Race your last session" (Phase 9). The comparison is a single
// scan of the history plus one pass over the sets, memoised, so it is cheap
// enough for the active workout. Gym factors are only looked up here (passed
// in from lib/calibrationCache), never computed.
import { useMemo, useRef } from 'react';
import type { Workout } from '../../domain/types';
import { comparedWorkout, raceAgainst, type RaceResult } from '../../domain/race';
import { effectiveStepKg } from '../../domain/weightSteps';
import { isCalibrationEligible, type CalibrationResult } from '../../lib/analysis/calibration';
import { raceLine, raceVisible } from '../../lib/raceDisplay';
import { useKeepScroll } from '../../lib/useKeepScroll';
import { useAppStore } from '../../store/appStore';
import { useExerciseMap } from '../../store/selectors';
import { RaceLine } from '../../components/Race';

/**
 * The race for this workout, or undefined (setting off, or nothing to compare
 * with). `calibration` undefined: machines last done at another gym are left
 * out until it is ready.
 */
export function useRace(w: Workout | undefined, enabled: boolean, calibration: CalibrationResult | undefined): RaceResult | undefined {
  const workouts = useAppStore((s) => s.workouts);
  const settings = useAppStore((s) => s.settings);
  const exMap = useExerciseMap();
  const id = w?.id;
  const startedAt = w?.startedAt;
  const templateId = w?.templateId;
  const repeatOf = w?.repeatOf;
  const compared = useMemo(
    () => (enabled && id !== undefined && startedAt !== undefined ? comparedWorkout({ id, startedAt, templateId, repeatOf }, workouts) : undefined),
    [enabled, id, startedAt, templateId, repeatOf, workouts],
  );
  const infoOf = useMemo(() => (exerciseId: string) => {
    const ex = exMap.get(exerciseId);
    return ex ? { tracking: ex.trackingType, eligible: isCalibrationEligible(ex), stepKg: effectiveStepKg(ex, settings) } : undefined;
  }, [exMap, settings]);
  const countWarmups = settings.countWarmupsInStats;
  const exercises = w?.exercises;
  const gymId = w?.gymId;
  return useMemo(() => {
    if (!compared || !exercises || id === undefined || startedAt === undefined) return undefined;
    return raceAgainst({
      workout: { id, name: '', startedAt, exercises, gymId },
      compared,
      infoOf,
      countWarmups,
      factor: calibration ? (exerciseId, from, to) => calibration.factor(exerciseId, from, to) : undefined,
    });
  }, [compared, exercises, id, startedAt, gymId, infoOf, countWarmups, calibration]);
}

/** The line under the workout header, once a comparable set is done. */
export function RaceHeaderLine({ race }: { race: RaceResult | undefined }) {
  if (!raceVisible(race)) return null;
  return <ShownRaceLine race={race} />;
}

function ShownRaceLine({ race }: { race: RaceResult }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // It appears with the first matched set: keep the sets where they were.
  useKeepScroll(true, ref);
  const words = raceLine(race);
  return <RaceLine ref={ref} standing={words.standing} text={words.text} extra={words.extra} />;
}
