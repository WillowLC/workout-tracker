// Finishing the active workout: shared by the Finish button and the
// "forgot to finish?" prompt, which finishes it at the time of the last set.
import { useAppStore } from '../../store/appStore';
import { useTrackingOf } from '../../store/selectors';
import { finalizeWorkout } from '../../domain/workoutOps';
import { workoutVolume } from '../../domain/records';
import { pickComparison } from '../../domain/volumeComparison';
import type { SetValues, Workout } from '../../domain/types';

export interface FinishOptions {
  mode: 'complete' | 'discard';
  /** Finish time; defaults to now. */
  at?: number;
  placeholderOf?: (weId: string, setId: string) => SetValues | undefined;
}

/** Returns the saved workout, or null if it had no completed sets (nothing is saved). */
export function useFinishWorkout() {
  const finishActive = useAppStore((s) => s.finishActive);
  const settings = useAppStore((s) => s.settings);
  const recentComparisons = useAppStore((s) => s.meta.recentComparisons);
  const noteComparison = useAppStore((s) => s.noteComparison);
  const trackingOf = useTrackingOf();

  return async (w: Workout, { mode, at = Date.now(), placeholderOf = () => undefined }: FinishOptions): Promise<Workout | null> => {
    const finalized = finalizeWorkout(w, mode, trackingOf, placeholderOf, at);
    if (finalized.exercises.length === 0) return null;
    // Pick the silly volume comparison once and store it, so it never changes when re-opened.
    const pick = pickComparison(workoutVolume(finalized, trackingOf, settings.countWarmupsInStats), recentComparisons);
    const finished = pick ? { ...finalized, volumeComparisonId: pick.item.id } : finalized;
    if (pick) void noteComparison(pick.item.id);
    await finishActive(finished);
    return finished;
  };
}
