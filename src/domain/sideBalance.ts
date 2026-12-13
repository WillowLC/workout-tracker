// Left vs right on Exercise detail: how the two sides compare over the latest
// side-tracked sessions (see domain/unilateral.ts for the set fields).
import type { TrackingType, Workout } from './types';
import { statSets } from './records';
import { canTrackSides, isCount, sideKeys } from './unilateral';

/** Sessions needed before the Left vs right line shows, and how many recent ones it uses. */
export const SIDE_BALANCE_MIN_SESSIONS = 4;
export const SIDE_BALANCE_SESSIONS = 8;

export type SideBalance =
  | { ready: false; sessions: number; needed: number }
  | {
      ready: true;
      sessions: number;
      left: number;
      right: number;
      /** Undefined = even (rounds to 0%). */
      weaker?: 'left' | 'right';
      /** How much less the weaker side did, as a whole percent of the stronger side. */
      pct: number;
    };

/**
 * Left vs right over the latest side-tracked sessions: total reps (or time)
 * per side over the working sets that have both sides. The weight is shared
 * by both sides of a set, so every comparison is at matching weights.
 * Undefined when there is no side-tracked session at all.
 */
export function sideBalance(
  exerciseId: string,
  t: TrackingType,
  workouts: Workout[],
  countWarmups: boolean,
): SideBalance | undefined {
  if (!canTrackSides(t)) return undefined;
  const k = sideKeys(t);
  const sessions: { at: number; left: number; right: number }[] = [];
  for (const w of workouts) {
    if (w.finishedAt === undefined) continue;
    let left = 0;
    let right = 0;
    let any = false;
    for (const we of w.exercises) {
      if (we.exerciseId !== exerciseId) continue;
      for (const s of statSets(we, countWarmups)) {
        const l = s[k.left];
        const r = s[k.right];
        if (!isCount(l) || !isCount(r)) continue;
        left += l;
        right += r;
        any = true;
      }
    }
    if (any) sessions.push({ at: w.startedAt, left, right });
  }
  if (!sessions.length) return undefined;
  if (sessions.length < SIDE_BALANCE_MIN_SESSIONS) return { ready: false, sessions: sessions.length, needed: SIDE_BALANCE_MIN_SESSIONS };
  const used = sessions.sort((a, b) => b.at - a.at).slice(0, SIDE_BALANCE_SESSIONS);
  const left = used.reduce((a, s) => a + s.left, 0);
  const right = used.reduce((a, s) => a + s.right, 0);
  const stronger = Math.max(left, right);
  const pct = stronger > 0 ? Math.round((100 * Math.abs(left - right)) / stronger) : 0;
  return { ready: true, sessions: used.length, left, right, weaker: pct === 0 ? undefined : left < right ? 'left' : 'right', pct };
}

/** "Left 7% fewer reps over the last 8 sessions". */
export function sideBalanceText(b: Extract<SideBalance, { ready: true }>, t: TrackingType): string {
  const over = `over the last ${b.sessions} sessions`;
  if (!b.weaker) return `Left and right even ${over}`;
  const side = b.weaker === 'left' ? 'Left' : 'Right';
  return `${side} ${b.pct}% ${t === 'duration' ? 'less time' : 'fewer reps'} ${over}`;
}
