// Derived per-exercise data for a workout: PREVIOUS rows, placeholders, BEST,
// PRs, progression suggestion and plateau.
import { useMemo } from 'react';
import type { Settings, Template, Workout } from '../../domain/types';
import { placeholderFrom, previousForRows, previousSessions, type PreviousPerformance } from '../../domain/previous';
import { computeRecords, type ExerciseRecords } from '../../domain/records';
import { detectPRs } from '../../domain/prs';
import { templateTargetReps } from '../../domain/workoutOps';
import { effectiveRepRange, suggestProgression, type Suggestion } from '../../domain/progression';
import { effectiveStepKg } from '../../domain/weightSteps';
import { detectPlateau, type Plateau } from '../../domain/plateau';
import { useExerciseMap } from '../../store/selectors';
import { conversionFor, convertValues, hintSessions, isAdjusted, type GymConversion } from '../../domain/gymConversion';
import { isCalibrationEligible, type CalibrationResult } from '../../lib/analysis/calibration';

export interface ExerciseContext {
  /** Session PREVIOUS comes from (gym-aware). */
  previous?: PreviousPerformance;
  records: ExerciseRecords;
  suggestion: Suggestion | null;
  plateau: Plateau | null;
  stepKg: number;
  /**
   * PREVIOUS is from another gym and the exercise is one gym calibration
   * applies to: the gyms and the factor (if usable). Ghost weights and the
   * hint are converted with it (Phase 7B).
   */
  conversion?: GymConversion;
}

export interface RowContext {
  previous?: ReturnType<typeof previousForRows>[number];
  placeholder?: ReturnType<typeof placeholderFrom>;
  /** The ghost weight was converted from another gym's. */
  adjusted?: boolean;
}

/**
 * `calibration`: gym factors, looked up only (computed off this render path,
 * see lib/calibrationCache). Undefined until ready: nothing is converted, and
 * hints that would need a factor wait.
 */
export function useWorkoutContext(w: Workout, history: Workout[], settings: Settings, template?: Template, calibration?: CalibrationResult) {
  const exMap = useExerciseMap();
  const trackingOf = useMemo(() => (id: string) => exMap.get(id)?.trackingType, [exMap]);

  // History strictly before this workout (so editing past workouts shows what was "previous" then).
  const prior = useMemo(() => history.filter((h) => h.id !== w.id && h.finishedAt !== undefined && h.startedAt < w.startedAt), [history, w.id, w.startedAt]);

  const exerciseIds = useMemo(() => [...new Set(w.exercises.map((e) => e.exerciseId))].sort().join('|'), [w.exercises]);

  const base = useMemo(() => {
    const map = new Map<string, { pool: PreviousPerformance[]; records: ExerciseRecords; plateau: Plateau | null }>();
    // Plateaus are about "now" for the active workout, or the workout's own date when editing history.
    const asOf = w.finishedAt === undefined ? Date.now() : w.startedAt;
    for (const id of exerciseIds.split('|').filter(Boolean)) {
      const t = exMap.get(id)?.trackingType ?? 'weight_reps';
      map.set(id, {
        pool: previousSessions(id, prior, { gymId: w.gymId }),
        records: computeRecords(id, t, prior, settings.countWarmupsInStats),
        plateau: detectPlateau(id, t, prior, settings.countWarmupsInStats, asOf),
      });
    }
    return map;
  }, [exerciseIds, prior, exMap, settings.countWarmupsInStats, w.gymId, w.finishedAt, w.startedAt]);

  // Cheap lookups only, so a calibration result arriving doesn't redo records and plateaus.
  const perExercise = useMemo(() => {
    const map = new Map<string, ExerciseContext>();
    for (const [id, { pool, records, plateau }] of base) {
      const ex = exMap.get(id);
      const t = ex?.trackingType ?? 'weight_reps';
      const stepKg = effectiveStepKg(ex, settings);
      const eligible = !!ex && isCalibrationEligible(ex);
      const lookup = calibration ? (from: string, to: string) => calibration.factor(id, from, to) : undefined;
      // A hint from another gym's session is converted, or left out when there's no usable factor.
      const hintFrom = hintSessions(pool, w.gymId, eligible, lookup, stepKg);
      const conversion = conversionFor(pool[0], w.gymId, eligible, lookup);
      map.set(id, {
        previous: pool[0],
        records,
        suggestion: hintFrom ? suggestProgression({ sessions: hintFrom, range: effectiveRepRange(ex, template), stepKg, tracking: t }) : null,
        plateau,
        stepKg,
        ...(conversion ? { conversion } : {}),
      });
    }
    return map;
  }, [base, exMap, settings, template, w.gymId, calibration]);

  const prs = useMemo(() => detectPRs(w, prior, trackingOf, settings.countWarmupsInStats), [w, prior, trackingOf, settings.countWarmupsInStats]);

  /** PREVIOUS set + placeholder values for every set row, keyed by set id. */
  const rows = useMemo(() => {
    const out = new Map<string, RowContext>();
    for (const we of w.exercises) {
      const info = perExercise.get(we.exerciseId);
      const matched = previousForRows(we.sets, info?.previous?.sets);
      const adjusted = isAdjusted(info?.conversion);
      we.sets.forEach((s, i) => {
        const placeholder = placeholderFrom(matched[i], templateTargetReps(template, we, i));
        const conv = adjusted && matched[i]?.weight !== undefined;
        out.set(s.id, { previous: matched[i], placeholder: conv ? convertValues(placeholder, info!.conversion, info!.stepKg) : placeholder, ...(conv ? { adjusted: true } : {}) });
      });
    }
    return out;
  }, [w.exercises, perExercise, template]);

  return { exMap, trackingOf, prior, perExercise, prs, rows };
}
