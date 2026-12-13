// Words for "Race your last session" (Phase 9). Ahead and behind are always
// written, never shown by colour alone.
import type { Settings } from '../domain/types';
import { racePercent, raceStanding, type RaceResult, type RaceStanding } from '../domain/race';
import { toDisplayWeight } from '../domain/units';

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** "+2 extra sets": today's sets with nothing to match last time. */
export const extraSetsText = (n: number) => `+${n} extra ${plural(n, 'set', 'sets')}`;

/** Show the header line? Not until the first comparable set is done. */
export const raceVisible = (r: RaceResult | undefined): r is RaceResult => !!r && r.matched > 0;

export interface RaceLineWords {
  /** 'sets': nothing to compare by volume, so the line counts sets beaten. */
  standing: RaceStanding | 'sets';
  /** "4% ahead of last Push Day" */
  text: string;
  /** "+2 extra sets", shown apart from the percentage. */
  extra?: string;
}

/**
 * The slim header line. With matched weighted sets: "4% ahead of last Push
 * Day", "3% behind last Push Day" or "Level with last Push Day". When only
 * sets without a weight are matched (bodyweight, time), the count of sets
 * beaten instead: "2 of 3 sets beat last Push Day".
 */
export function raceLine(r: RaceResult): RaceLineWords {
  const name = r.comparedName;
  const standing = raceStanding(r.change);
  let text: string;
  if (r.change === undefined) text = `${r.beat} of ${r.matched} ${plural(r.matched, 'set', 'sets')} beat last ${name}`;
  else if (standing === 'level') text = `Level with last ${name}`;
  else text = `${Math.abs(racePercent(r.change))}% ${standing === 'ahead' ? 'ahead of' : 'behind'} last ${name}`;
  const extra = r.extra > 0 ? extraSetsText(r.extra) : undefined;
  return { standing: r.change === undefined ? 'sets' : standing, text, extra };
}

/** "8,450 vs 7,970 kg": the matched volumes, in the user's unit. */
export function volumePair(todayKg: number, lastKg: number, unit: Settings['unit']): string {
  const n = (kg: number) => Math.round(toDisplayWeight(kg, unit)).toLocaleString('en-US');
  return `${n(todayKg)} vs ${n(lastKg)} ${unit}`;
}

/**
 * The summary line, e.g. "Beat last Push Day by 6% (8,450 vs 7,970 kg) · 11 of
 * 17 sets beat last time." Undefined when nothing was comparable.
 */
export function raceSummaryText(r: RaceResult, unit: Settings['unit']): string | undefined {
  if (r.matched === 0) return undefined;
  const name = r.comparedName;
  const sets = `${r.beat} of ${r.matched} ${plural(r.matched, 'set', 'sets')}`;
  const extra = r.extra > 0 ? ` · ${r.extra} extra ${plural(r.extra, 'set', 'sets')}` : '';
  if (r.change === undefined) return `${sets} beat last ${name}${extra}.`;
  const pair = volumePair(r.todayKg, r.lastKg, unit);
  const standing = raceStanding(r.change);
  const pct = Math.abs(racePercent(r.change));
  const head =
    standing === 'ahead' ? `Beat last ${name} by ${pct}%` : standing === 'behind' ? `${pct}% behind last ${name}` : `Level with last ${name}`;
  return `${head} (${pair}) · ${sets} beat last time${extra}.`;
}
