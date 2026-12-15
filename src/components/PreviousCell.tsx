import { IconAdjusted } from './icons';

/** A set text with left and right reps ("30 kg × 12 / 13"), from `formatSet`. */
export const hasSides = (text: string) => / × \d+ \/ \d+$/.test(text);

/**
 * PREVIOUS column: last session's matching set. Tap to copy into the inputs.
 * `wrap`: a narrow column (rows with left and right inputs), where the text
 * may break after the weight: "20 kg" over "× 8 / 9". A set logged left and
 * right always may, even on an ordinary row (side tracking switched off
 * later, or the demo), or "30 kg × 12 / 13" is cut to "30 kg × …" at 360 px.
 * `adjusted`: the set was at another gym and the ghost weight was converted
 * for this one (gym calibration). The text still shows what was lifted, with a
 * small mark; tapping opens the explanation instead of copying.
 */
export function PreviousCell({ text, onClick, wrap, adjusted }: { text: string; onClick?: () => void; wrap?: boolean; adjusted?: boolean }) {
  const empty = text === '—';
  const cut = wrap || hasSides(text) ? text.indexOf(' × ') : -1;
  const mark = adjusted && !empty ? <IconAdjusted size={11} className="text-accent -mr-px" /> : null;
  const label = empty ? 'No previous' : adjusted ? `Previous, at another gym: ${text}. Adjusted for this gym. Tap for details` : `Previous: ${text}. Tap to copy`;
  return (
    <button
      type="button"
      disabled={empty}
      onClick={onClick}
      aria-label={label}
      className={`min-w-0 min-h-[36px] text-muted tabular text-center ${cut >= 0 ? 'text-[12px] leading-[15px] flex flex-wrap justify-center content-center gap-x-1' : 'text-[13px] flex items-center justify-center gap-[3px]'}`}
    >
      {cut >= 0 ? (
        <>
          <span className="max-w-full truncate whitespace-nowrap inline-flex items-center gap-[3px]">{mark}{text.slice(0, cut)}</span>
          <span className="max-w-full truncate whitespace-nowrap">{text.slice(cut + 1)}</span>
        </>
      ) : (
        <>
          {mark}
          <span className="min-w-0 truncate whitespace-nowrap">{text}</span>
        </>
      )}
    </button>
  );
}
