import type { PRKind } from '../domain/prs';
import { PR_LABELS } from '../domain/prs';

/** Filled "PR" pill on a set that beat a record. */
export function PRBadge({ kinds, compact }: { kinds: PRKind[]; compact?: boolean }) {
  return (
    <span
      className="shrink-0 inline-flex items-center rounded-full bg-pr px-[5px] py-0.5 text-[10px] font-extrabold leading-none tracking-[.04em] text-accent-contrast"
      title={kinds.map((k) => PR_LABELS[k]).join(', ')}
      aria-label={`Personal record: ${kinds.map((k) => PR_LABELS[k]).join(', ')}`}
    >
      PR{!compact && kinds.length > 1 ? ` ×${kinds.length}` : ''}
    </span>
  );
}
