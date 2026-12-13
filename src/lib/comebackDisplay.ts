// Words for comeback cues (Phase 8). Pure, so the gallery and tests use the
// same text as the workout. Worded as what you did, never what you can do.
import type { DayNoteCategory } from '../domain/types';
import { categoryLabel } from '../domain/dayNotes';
import { COMEBACK_DEFAULTS } from './analysis/config';
import { reasonGroup, type ComebackFactor, type ComebackProgress } from './analysis/comeback';

export const percentOf = (factor: number) => `${Math.round(factor * 100)}%`;

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** "First workout in 16 days · Sick" */
export function breakHeadline(gapDays: number, reason?: DayNoteCategory): string {
  return `First workout in ${days(gapDays)}${reason ? ` · ${categoryLabel(reason)}` : ''}`;
}

/** False when the factor is 100%: nothing to scale. */
export const canScale = (f: Pick<ComebackFactor, 'factor'>) => Math.round(f.factor * 100) < 100;

/** "Start around 90% of your last weights?" */
export function bannerQuestion(f: Pick<ComebackFactor, 'factor'>): string {
  return canScale(f) ? `Start around ${percentOf(f.factor)} of your last weights?` : 'Your usual weights should be fine.';
}

/** "10–20" days, from the cautious default table. */
export function defaultRowLabel(gapDays: number): string {
  let i = -1;
  COMEBACK_DEFAULTS.forEach((r, k) => {
    if (gapDays >= r.minDays) i = k;
  });
  if (i < 0) return '';
  const next = COMEBACK_DEFAULTS[i + 1];
  return next ? `${COMEBACK_DEFAULTS[i].minDays}–${next.minDays - 1}` : `${COMEBACK_DEFAULTS[i].minDays}+`;
}

/** Where the number comes from: your own past breaks, or the cautious default (labelled as such). */
export function factorNote(f: ComebackFactor): string {
  if (f.source === 'personal') {
    return canScale(f)
      ? `After breaks like this you've usually restarted around ${percentOf(f.factor)}.`
      : `After breaks like this you've usually picked up where you left off.`;
  }
  const illness = reasonGroup(f.reason) === 'illness' ? ', 5 points lower after illness or injury' : '';
  return `A cautious default for a break of ${defaultRowLabel(f.gapDays)} days${illness}.`;
}

export const INJURY_LINE = "If you're coming back from an injury, go by what your physio or doctor says.";

/** The injury line shows only when the break was noted as an injury. */
export const showInjuryLine = (reason?: DayNoteCategory) => reason === 'injured';

/** Chip text: "Comeback: try 72.5 kg" (the weight already formatted, with its sign). */
export const comebackHintText = (weight: string) => `Comeback: try ${weight}`;

/** Screen-reader label for the chip. */
export function comebackHintLabel(weight: string, gapDays: number, f: Pick<ComebackFactor, 'factor'>): string {
  return `Comeback after ${days(gapDays)}: try ${weight}, about ${percentOf(f.factor)} of last time. Tap to use this weight for the remaining sets`;
}

/** Toast after Apply. */
export const appliedToast = (f: Pick<ComebackFactor, 'factor'>) => `Last weights scaled to about ${percentOf(f.factor)}`;

/** "Comeback: 3 of 5 lifts back to where you were." */
export function progressText(p: Pick<ComebackProgress, 'back' | 'total'>): string {
  if (p.back >= p.total) return p.total === 1 ? 'Comeback: your lift is back to where it was.' : `Comeback: all ${p.total} lifts back to where you were.`;
  return `Comeback: ${p.back} of ${p.total} ${p.total === 1 ? 'lift' : 'lifts'} back to where you were.`;
}
