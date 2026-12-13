// Runtime invariant failures from display code. A failing item is never
// shown; the caller falls back to something safe and reports it here.
//
// In development the failure is logged loudly. The error log (Phase 2 of
// docs/feature-plan.md) plugs in with setInvariantReporter, so production
// failures end up in the shareable report. Reports must never carry workout
// data the user typed (exercise names, notes): only IDs and numbers.

export interface InvariantFailure {
  /** Which check failed, e.g. "e1rm.below-heaviest". */
  check: string;
  /** Where it was caught, e.g. "BestLine" or "ExerciseDetail.records". */
  where: string;
  /** Numbers and IDs needed to debug it. */
  detail: Record<string, string | number | boolean | undefined>;
}

type Reporter = (f: InvariantFailure) => void;

let reporter: Reporter | undefined;
/** Display code re-renders often: report each distinct failure once per page load. */
const seen = new Set<string>();

/** Phase 2 (error log) registers here. Returns a function that unregisters it. */
export function setInvariantReporter(r: Reporter | undefined): () => void {
  reporter = r;
  return () => {
    if (reporter === r) reporter = undefined;
  };
}

export function reportInvariant(f: InvariantFailure): void {
  const key = `${f.check}|${f.where}|${JSON.stringify(f.detail)}`;
  if (seen.has(key)) return;
  seen.add(key);
  if (import.meta.env.DEV) console.error(`[Jim invariant failed] ${f.check} in ${f.where}`, f.detail);
  try {
    reporter?.(f);
  } catch {
    // Reporting must never break rendering.
  }
}
