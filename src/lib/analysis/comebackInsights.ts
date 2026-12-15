// Comeback history for "What works for you" (docs/feature-plan.md, Phase 10B,
// insight kind 4): descriptive, from the Phase 8 break history. Not a
// hypothesis test, so only gates G1 (sample minimums), G2 (invariants) and G8
// (plausibility) apply, and the wording always says how many breaks it is
// based on.
import { COMEBACK_LENGTH_GROUPS, COMEBACK_MIN_BREAKS, COMEBACK_MIN_OBSERVATIONS, COMEBACK_TRACK_WEEKS } from './config';
import { lengthGroup, type ComebackBreak } from './comeback';
import { median } from './stats';

export interface ComebackGroupLift {
  exerciseId: string;
  restartRatio: number;
  /** Sessions until back to BACK_TO_BASELINE of the baseline; undefined = not back (yet). */
  sessionsToReturn?: number;
  /** Not back and the break's tracking period isn't over: left out of the sessions median. */
  stillTracking: boolean;
}

export interface ComebackGroupBreak {
  lastWorkoutId: string;
  returnWorkoutId: string;
  returnAt: number;
  gapDays: number;
  reason?: ComebackBreak['reason'];
  lifts: ComebackGroupLift[];
}

export interface ComebackGroup {
  /** Length group (see lengthGroup): 0 = 10–20 days, 1 = 21–41, 2 = 42+. */
  group: number;
  /** Breaks in the group with at least one lift restart. */
  breaks: ComebackGroupBreak[];
  /** Lift restarts (lifts with a first session after the break). */
  observations: number;
  /** G1: at least COMEBACK_MIN_BREAKS breaks and COMEBACK_MIN_OBSERVATIONS restarts. */
  enough: boolean;
  /** Median restart ratio (first session after ÷ baseline). */
  restartMedian: number;
  /**
   * Median sessions to get back, over restarts that are back or whose tracking
   * is over (those count as never back). Infinity = most never got back within
   * COMEBACK_TRACK_WEEKS; NaN = nothing to judge yet.
   */
  sessionsMedian: number;
  back: number;
  notBack: number;
  stillTracking: number;
}

/** Breaks grouped by length, with what happened after each. `today` is a local day number. */
export function comebackGroups(breaks: readonly ComebackBreak[], today: number): ComebackGroup[] {
  const out: ComebackGroup[] = [];
  COMEBACK_LENGTH_GROUPS.forEach((_, group) => {
    const items: ComebackGroupBreak[] = [];
    for (const b of breaks) {
      if (lengthGroup(b.gapDays) !== group) continue;
      const lifts: ComebackGroupLift[] = b.lifts
        .filter((l) => l.restartRatio !== undefined)
        .map((l) => ({
          exerciseId: l.exerciseId,
          restartRatio: l.restartRatio!,
          ...(l.sessionsToReturn !== undefined ? { sessionsToReturn: l.sessionsToReturn } : {}),
          stillTracking: l.sessionsToReturn === undefined && today < b.trackUntilDay,
        }));
      if (!lifts.length) continue;
      items.push({
        lastWorkoutId: b.lastWorkoutId,
        returnWorkoutId: b.returnWorkoutId,
        returnAt: b.returnAt,
        gapDays: b.gapDays,
        ...(b.reason ? { reason: b.reason } : {}),
        lifts,
      });
    }
    if (!items.length) return;
    const all = items.flatMap((b) => b.lifts);
    const judged = all.filter((l) => !l.stillTracking).map((l) => l.sessionsToReturn ?? Infinity);
    out.push({
      group,
      breaks: items,
      observations: all.length,
      enough: items.length >= COMEBACK_MIN_BREAKS && all.length >= COMEBACK_MIN_OBSERVATIONS,
      restartMedian: median(all.map((l) => l.restartRatio)),
      sessionsMedian: judged.length ? medianWithInfinity(judged) : NaN,
      back: all.filter((l) => l.sessionsToReturn !== undefined).length,
      notBack: all.filter((l) => l.sessionsToReturn === undefined && !l.stillTracking).length,
      stillTracking: all.filter((l) => l.stillTracking).length,
    });
  });
  return out;
}

/** Median that allows Infinity (never back): Infinity when the middle value is. */
function medianWithInfinity(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (n % 2) return s[(n - 1) >> 1];
  const a = s[n / 2 - 1];
  const b = s[n / 2];
  return a === Infinity || b === Infinity ? Infinity : (a + b) / 2;
}

/** "10 to 20 days", "3 to 6 weeks", "6 weeks or more". */
export function breakLengthWords(group: number): string {
  const lo = COMEBACK_LENGTH_GROUPS[group];
  const next = COMEBACK_LENGTH_GROUPS[group + 1];
  if (next === undefined) return lo % 7 === 0 ? `${lo / 7} weeks or more` : `${lo} days or more`;
  if (lo % 7 === 0 && next % 7 === 0) return `${lo / 7} to ${next / 7} weeks`;
  return `${lo} to ${next - 1} days`;
}

/** "1 session", "2.5 sessions". */
const sessionsWord = (n: number) => `${Math.round(n * 10) / 10} session${n === 1 ? '' : 's'}`;

/**
 * "After breaks of 10 to 20 days you restarted around 92% and were back where
 * you were in a median of 3 sessions (4 breaks)."
 */
export function comebackSentence(g: ComebackGroup): string {
  const start = `After breaks of ${breakLengthWords(g.group)} you restarted around ${Math.round(g.restartMedian * 100)}%`;
  const count = `(${g.breaks.length} breaks)`;
  if (Number.isFinite(g.sessionsMedian)) return `${start} and were back where you were in a median of ${sessionsWord(g.sessionsMedian)} ${count}.`;
  if (g.sessionsMedian === Infinity) return `${start}; most lifts weren't back where they were within ${COMEBACK_TRACK_WEEKS} weeks ${count}.`;
  return `${start} ${count}.`;
}
