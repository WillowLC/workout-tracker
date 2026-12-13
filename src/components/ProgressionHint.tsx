import type { Suggestion } from '../domain/progression';
import { IconComeback } from './icons';

/** The normal hints, plus "comeback" (after a break, Phase 8), which replaces them for that exercise. */
export type HintKind = Suggestion['kind'] | 'comeback';

const TONE: Record<HintKind, string> = {
  increase: 'text-hint-up bg-hint-up-soft',
  hold: 'text-hint-hold bg-row-done',
  decrease: 'text-hint-down bg-hint-down-soft',
  comeback: 'text-text bg-accent-fill',
};
const ARROW: Record<Exclude<HintKind, 'comeback'>, string> = { increase: '↑', hold: '→', decrease: '↓' };

/**
 * Small chip under the BEST line: "↑ Try 82.5 kg × 8", or "Comeback: try 72.5
 * kg". Tapping applies the suggested weight to the exercise's remaining working sets.
 */
export function ProgressionHint({ kind, text, label, onApply }: { kind: HintKind; text: string; label?: string; onApply?: () => void }) {
  return (
    <button
      type="button"
      onClick={onApply}
      disabled={!onApply}
      aria-label={label ?? `${text}. Tap to use this weight for the remaining sets`}
      className={`self-start inline-flex items-center gap-1 rounded-full px-2.5 h-7 text-xs font-semibold tabular ${TONE[kind]}`}
    >
      {kind === 'comeback' ? <IconComeback size={14} className="text-accent" /> : <span aria-hidden>{ARROW[kind]}</span>}
      {text}
    </button>
  );
}
