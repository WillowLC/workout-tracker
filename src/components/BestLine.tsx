/** "BEST" line under an exercise name: best set ever + estimated 1RM. */
export function BestLine({ best, e1rm }: { best?: string; e1rm?: string }) {
  if (!best) return <p className="text-[13px] text-muted">No records yet</p>;
  return (
    <p className="text-[13px] text-secondary tabular">
      <span className="text-[11px] font-extrabold tracking-[.08em] text-pr">BEST</span> {best}
      {e1rm && <span> · e1RM {e1rm}</span>}
    </p>
  );
}
