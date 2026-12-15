// Derived per-exercise data for a workout: PREVIOUS rows, placeholders, BEST,
// PRs, progression suggestion and plateau.
import { useMemo } from 'react';
import type { Settings, Template, Workout } from '../../domain/types';
import { allSessions, placeholderFrom, previousForRows, previousPool, type PreviousPerformance } from '../../domain/previous';
import { computeRecords, type ExerciseRecords } from '../../domain/records';
import { detectPRs } from '../../domain/prs';
import { templateTargetReps } from '../../domain/workoutOps';
import { effectiveRepRange, suggestProgression, type Suggestion } from '../../domain/progression';
import { effectiveStepKg } from '../../domain/weightSteps';
import { detectPlateau, type Plateau } from '../../domain/plateau';
import { useExerciseMap } from '../../store/selectors';
import { conversionFor, convertValues, hintSessions, isAdjusted, type GymConversion } from '../../domain/gymConversion';
import { isCalibrationEligible, type CalibrationResult } from '../../lib/analysis/calibration';
import { isGymSpecific } from '../../lib/analysis/sessions';
import { workoutComeback, type ComebackHistory, type LiftComebackCue, type WorkoutComeback } from '../../lib/analysis/comeback';
import { comebackScales, comebackWeightKg } from '../../domain/comebackWeights';
import { barFor, inventoryFor } from '../../domain/inventory';
import { useAppStore } from '../../store/appStore';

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
  /**
   * Comeback cue (Phase 8): the exercise comes back after a break, and the
   * suggested weight (last time's top working weight, gym-converted, times
   * the factor, rounded down). Replaces the normal hint in the active workout.
   */
  comeback?: LiftComebackCue & { weightKg: number };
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
 * `comebackHistory`: likewise looked up only (lib/comebackCache); undefined
 * until ready, or when comeback suggestions are off: no comeback cues.
 */
export function useWorkoutContext(w: Workout, history: Workout[], settings: Settings, template?: Template, calibration?: CalibrationResult, comebackHistory?: ComebackHistory) {
  const exMap = useExerciseMap();
  const dayNotes = useAppStore((s) => s.dayNotes);
  const gym = useAppStore((s) => s.gyms.find((g) => g.id === w.gymId));
  const trackingOf = useMemo(() => (id: string) => exMap.get(id)?.trackingType, [exMap]);

  // History strictly before this workout (so editing past workouts shows what was "previous" then).
  const prior = useMemo(() => history.filter((h) => h.id !== w.id && h.finishedAt !== undefined && h.startedAt < w.startedAt), [history, w.id, w.startedAt]);

  const exerciseIds = useMemo(() => [...new Set(w.exercises.map((e) => e.exerciseId))].sort().join('|'), [w.exercises]);

  const base = useMemo(() => {
    const map = new Map<string, { sessions: PreviousPerformance[]; records: ExerciseRecords; plateau: Plateau | null }>();
    // Plateaus are about "now" for the active workout, or the workout's own date when editing history.
    const asOf = w.finishedAt === undefined ? Date.now() : w.startedAt;
    for (const id of exerciseIds.split('|').filter(Boolean)) {
      const t = exMap.get(id)?.trackingType ?? 'weight_reps';
      map.set(id, {
        sessions: allSessions(id, prior, {}),
        records: computeRecords(id, t, prior, settings.countWarmupsInStats),
        plateau: detectPlateau(id, t, prior, settings.countWarmupsInStats, asOf),
      });
    }
    return map;
  }, [exerciseIds, prior, exMap, settings.countWarmupsInStats, w.gymId, w.finishedAt, w.startedAt]);

  // Comeback cues: only for a workout in progress, and only once the history is ready.
  const live = w.finishedAt === undefined;
  const cues = useMemo<WorkoutComeback | undefined>(() => {
    if (!live || !settings.comebackSuggestions || !comebackHistory) return undefined;
    const ids = exerciseIds.split('|').filter(Boolean);
    return workoutComeback({ startedAt: w.startedAt, workoutId: w.id, history, exerciseIds: ids, dayNotes, factorFor: comebackHistory.factorFor });
  }, [live, settings.comebackSuggestions, comebackHistory, exerciseIds, w.startedAt, w.id, history, dayNotes]);
  const inventory = useMemo(() => inventoryFor(gym, settings), [gym, settings]);

  // Cheap lookups only, so a calibration result arriving doesn't redo records and plateaus.
  const perExercise = useMemo(() => {
    const map = new Map<string, ExerciseContext>();
    for (const [id, { sessions, records, plateau }] of base) {
      const ex = exMap.get(id);
      const t = ex?.trackingType ?? 'weight_reps';
      const stepKg = effectiveStepKg(ex, settings);
      const eligible = !!ex && isCalibrationEligible(ex);
      // Ghosts and hints use confident or provisional gym factors (D7).
      const lookup = calibration ? (from: string, to: string) => calibration.ghostFactor(id, from, to) : undefined;
      // D7: PREVIOUS is the newest session from any gym it can stand in for: free weights
      // anywhere, calibrated machines where a factor converts them, other machines never.
      const here = w.gymId;
      const crossGym = !ex || here === undefined ? undefined
        : !isGymSpecific(ex.equipment) ? () => true
          : eligible && lookup ? (g: string) => lookup(g, here) !== undefined
            : undefined;
      const pool = previousPool(sessions, { gymId: here, crossGym });
      // A hint from another gym's session is converted, or left out when there's no usable factor.
      const hintFrom = hintSessions(pool, w.gymId, eligible, lookup, stepKg);
      const conversion = conversionFor(pool[0], w.gymId, eligible, lookup);
      // "Not today" on the banner turns off the cues that came with it.
      const cue = cues?.lifts.get(id);
      // A factor of 100% (you usually pick up where you left off) needs no cue.
      const cueOn = !!cue && cue.factor.factor < 1 && !(cue.kind === 'workout' && w.comeback?.state === 'dismissed');
      const wantCue = cueOn && comebackScales(t);
      // Last time's top working weight, at this gym (no suggestion without one, or without a usable gym factor).
      const top = wantCue && hintFrom ? Math.max(0, ...hintFrom[0].filter((s) => s.type === 'normal' || s.type === 'failure').map((s) => s.weight ?? 0)) : 0;
      const barbell = ex?.equipment === 'Barbell' && t === 'weight_reps' ? { inventory, bar: barFor(inventory, ex, w.gymId) } : undefined;
      const comeback = cue && wantCue && top > 0 ? { ...cue, weightKg: comebackWeightKg(top, cue.factor.factor, stepKg, barbell) } : undefined;
      map.set(id, {
        previous: pool[0],
        records,
        // After a break the normal hint ("↑ Try more") would mislead, even where there's no comeback weight to suggest.
        suggestion: hintFrom && !cueOn ? suggestProgression({ sessions: hintFrom, range: effectiveRepRange(ex, template), stepKg, tracking: t }) : null,
        plateau,
        stepKg,
        ...(conversion ? { conversion } : {}),
        ...(comeback ? { comeback } : {}),
      });
    }
    return map;
  }, [base, exMap, settings, template, w.gymId, calibration, cues, w.comeback?.state, inventory]);

  const prs = useMemo(() => detectPRs(w, prior, trackingOf, settings.countWarmupsInStats), [w, prior, trackingOf, settings.countWarmupsInStats]);

  /** PREVIOUS set + placeholder values for every set row, keyed by set id. */
  const applied = w.comeback?.state === 'applied';
  const rows = useMemo(() => {
    const out = new Map<string, RowContext>();
    for (const we of w.exercises) {
      const info = perExercise.get(we.exerciseId);
      const matched = previousForRows(we.sets, info?.previous?.sets);
      const adjusted = isAdjusted(info?.conversion);
      const ex = exMap.get(we.exerciseId);
      const scale = applied && info?.comeback?.kind === 'workout' ? info.comeback.factor.factor : undefined;
      const barbell = scale && ex?.equipment === 'Barbell' && ex.trackingType === 'weight_reps' ? { inventory, bar: barFor(inventory, ex, w.gymId) } : undefined;
      we.sets.forEach((s, i) => {
        let placeholder = placeholderFrom(matched[i], templateTargetReps(template, we, i));
        const conv = adjusted && matched[i]?.weight !== undefined;
        if (conv) placeholder = convertValues(placeholder, info!.conversion, info!.stepKg);
        // Comeback applied: working-set ghosts scaled and rounded down; typed values are never touched.
        if (scale && s.type !== 'warmup' && placeholder?.weight !== undefined) placeholder = { ...placeholder, weight: comebackWeightKg(placeholder.weight, scale, info!.stepKg, barbell) };
        out.set(s.id, { previous: matched[i], placeholder, ...(conv ? { adjusted: true } : {}) });
      });
    }
    return out;
  }, [w.exercises, perExercise, template, applied, exMap, inventory, w.gymId]);

  return { exMap, trackingOf, prior, perExercise, prs, rows, comeback: cues };
}
