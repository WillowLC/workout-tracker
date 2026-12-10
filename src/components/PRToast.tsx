import { IconClose, IconTrophy } from './icons';

export interface PRToastData {
  exercise: string;
  /** One line per record, e.g. "100 kg × 5 (was 97.5 kg × 5)". */
  lines: string[];
}

/** "New PR · Bench Press (Barbell)", then each record with the old value. One toast per set, listing every record it set. */
export function PRToast({ exercise, lines, onDismiss }: PRToastData & { onDismiss?: () => void }) {
  return (
    <div role="status" className="min-h-[68px] rounded-[18px] bg-accent-fill border-[1.5px] border-accent px-3.5 py-2.5 flex items-center gap-3 shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
      <span className="flex-none w-9 h-9 rounded-full bg-accent text-accent-contrast flex items-center justify-center"><IconTrophy size={20} /></span>
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <p className="text-[13px] font-bold truncate">New PR{lines.length > 1 ? 's' : ''} · {exercise}</p>
        {lines.map((l) => {
          // "102.5 kg × 5 (was 100 kg × 5)": the new value stands out.
          const at = l.indexOf(' (');
          return (
            <p key={l} className="text-xs text-secondary tabular">
              {at > 0 ? <><b className="font-bold text-accent">{l.slice(0, at)}</b>{l.slice(at)}</> : l}
            </p>
          );
        })}
      </div>
      {onDismiss && <button type="button" aria-label="Dismiss" className="min-h-[36px] px-1 flex items-center text-muted" onClick={onDismiss}><IconClose size={18} /></button>}
    </div>
  );
}
