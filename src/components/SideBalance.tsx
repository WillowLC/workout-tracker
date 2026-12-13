import type { TrackingType } from '../domain/types';
import { SIDE_BALANCE_MIN_SESSIONS, sideBalanceText, type SideBalance } from '../domain/sideBalance';
import { formatClock } from '../domain/units';

/**
 * "Left vs right" rows for the Records card (inside its <dl>): which side does
 * less, from total reps (or time) per side over the latest side-tracked
 * sessions. Before there are enough sessions it says how many more to log.
 */
export function SideBalanceLine({ balance, tracking }: { balance: SideBalance | undefined; tracking: TrackingType }) {
  const unitWord = tracking === 'duration' ? 'time' : 'reps';
  if (!balance || !balance.ready) {
    const have = balance?.sessions ?? 0;
    const left = SIDE_BALANCE_MIN_SESSIONS - have;
    return (
      <>
        <dt className="text-muted">Left vs right</dt>
        <dd className="text-right text-muted tabular">{have} of {SIDE_BALANCE_MIN_SESSIONS} sessions</dd>
        <dd className="col-span-2 text-xs text-muted -mt-1">
          Log {left} more {left === 1 ? 'session' : 'sessions'} with left and right {unitWord} to compare your sides.
        </dd>
      </>
    );
  }
  const total = (v: number) => (tracking === 'duration' ? formatClock(v) : v.toLocaleString('en-US'));
  const weighted = tracking === 'weight_reps' || tracking === 'weighted_bodyweight' || tracking === 'assisted_bodyweight';
  const short = !balance.weaker ? 'Even' : `${balance.weaker === 'left' ? 'Left' : 'Right'} −${balance.pct}%`;
  return (
    <>
      <dt className="text-muted">Left vs right</dt>
      <dd className="text-right font-semibold tabular" aria-hidden>{short}</dd>
      <dd className="col-span-2 text-xs text-muted -mt-1">
        {sideBalanceText(balance, tracking)}. Total {unitWord} per side{weighted ? ' at the same weights' : ''}: left {total(balance.left)}, right {total(balance.right)}.
      </dd>
    </>
  );
}
