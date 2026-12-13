/**
 * PREVIOUS column: last session's matching set. Tap to copy into the inputs.
 * `wrap`: a narrow column (rows with left and right inputs), where the text
 * may break after the weight: "20 kg" over "× 8 / 9".
 */
export function PreviousCell({ text, onClick, wrap }: { text: string; onClick?: () => void; wrap?: boolean }) {
  const empty = text === '—';
  const cut = wrap ? text.indexOf(' × ') : -1;
  return (
    <button
      type="button"
      disabled={empty}
      onClick={onClick}
      aria-label={empty ? 'No previous' : `Previous: ${text}. Tap to copy`}
      className={`min-w-0 min-h-[36px] text-muted tabular text-center ${cut >= 0 ? 'text-[12px] leading-[15px] flex flex-wrap justify-center content-center gap-x-1' : 'text-[13px] truncate whitespace-nowrap'}`}
    >
      {cut >= 0 ? (
        <>
          <span className="max-w-full truncate whitespace-nowrap">{text.slice(0, cut)}</span>
          <span className="max-w-full truncate whitespace-nowrap">{text.slice(cut + 1)}</span>
        </>
      ) : text}
    </button>
  );
}
