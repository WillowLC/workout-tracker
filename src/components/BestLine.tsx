/**
 * "BEST" line under an exercise name: best set ever + estimated 1RM. A best
 * estimate that comes from a set of more than 12 reps carries a quiet
 * "high reps" marker, since those estimates are rougher.
 */
export function BestLine({ best, e1rm, e1rmHighRep }: { best?: string; e1rm?: string; e1rmHighRep?: boolean }) {
  if (!best) return <p className="text-[13px] text-muted">No records yet</p>;
  return (
    <p className="text-[13px] text-secondary tabular">
      <span className="text-[11px] font-extrabold tracking-[.08em] text-pr">BEST</span> {best}
      {e1rm && <span> · e1RM {e1rm}{e1rmHighRep && <span className="text-muted"> (high reps<span className="sr-only">, a rougher estimate</span>)</span>}</span>}
    </p>
  );
}
