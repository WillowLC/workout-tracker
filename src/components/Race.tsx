// Race your last session (Phase 9): the slim header line, the per-set mark and
// the summary line. Plain props; the words come from lib/raceDisplay.
import { forwardRef } from 'react';
import { IconArrowDown, IconArrowUp, IconBeat, IconLevel } from './icons';

const STANDING_ICON = { ahead: IconArrowUp, behind: IconArrowDown, level: IconLevel, sets: IconBeat } as const;
// Words carry the meaning; the colour only echoes it.
const STANDING_TONE = { ahead: 'text-success', behind: 'text-muted', level: 'text-muted', sets: 'text-muted' } as const;
type LineStanding = keyof typeof STANDING_ICON;

/** One line under the workout header (24 px): "4% ahead of last Push Day · +2 extra sets". */
export const RaceLine = forwardRef<HTMLParagraphElement, { standing: LineStanding; text: string; extra?: string }>(function RaceLine({ standing, text, extra }, ref) {
  const Icon = STANDING_ICON[standing];
  return (
    <p ref={ref} role="status" className="h-6 px-4 max-w-2xl mx-auto flex items-center justify-center gap-1.5 text-xs text-secondary">
      <Icon size={14} className={STANDING_TONE[standing]} />
      <span className="truncate font-semibold">{text}</span>
      {extra && <span className="shrink-0 text-muted">· {extra}</span>}
    </p>
  );
});

/** Small mark on a completed set that beat its match last time. */
export function BeatMark() {
  return (
    <span role="img" aria-label="Beat last time" title="Beat last time" className="race-fade shrink-0 inline-flex text-success">
      <IconBeat size={14} />
    </span>
  );
}

/** "Beat last Push Day by 6% (8,450 vs 7,970 kg) · 11 of 17 sets beat last time." on the summary. */
export function RaceSummaryLine({ standing, text }: { standing: LineStanding; text: string }) {
  const Icon = STANDING_ICON[standing];
  return (
    <section aria-label="Race your last session" className="rounded-lg border border-border bg-surface p-3 flex items-center gap-2.5">
      <Icon size={22} className={STANDING_TONE[standing]} />
      <p className="min-w-0 text-sm font-semibold">{text}</p>
    </section>
  );
}
