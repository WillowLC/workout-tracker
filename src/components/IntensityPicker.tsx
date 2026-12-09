// "How hard was it?": a 1-10 row of buttons. Tapping the chosen one again clears it.
import { INTENSITY_MAX, intensityLabel } from '../domain/intensity';
import { IconGauge } from './icons';

export function IntensityPicker({ value, onChange, title = 'How hard was it?', compact = false }: {
  value?: number;
  onChange: (v: number | undefined) => void;
  title?: string;
  /** Smaller, without the card frame (workout detail). */
  compact?: boolean;
}) {
  const scale = Array.from({ length: INTENSITY_MAX }, (_, i) => i + 1);
  return (
    <section
      aria-label={title}
      className={compact ? 'flex flex-col gap-2' : 'rounded-lg border border-border bg-surface p-4 flex flex-col gap-3'}
    >
      <div className="flex items-center gap-2">
        <IconGauge size={16} className="text-muted" />
        <h3 className="flex-1 text-xs font-bold uppercase tracking-[.08em] text-muted">{title}</h3>
        <p className="text-sm font-semibold tabular" aria-live="polite">
          {value !== undefined ? <><span className="text-accent">{value}</span><span className="text-muted">/10 · </span>{intensityLabel(value)}</> : <span className="text-muted font-normal">Not rated</span>}
        </p>
      </div>
      <div className="grid grid-cols-10 gap-1" role="radiogroup" aria-label="Intensity, 1 to 10">
        {scale.map((n) => {
          const on = value === n;
          // Filled up to the chosen value, so the row reads like a meter.
          const lit = value !== undefined && n <= value;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${n}, ${intensityLabel(n)}`}
              onClick={() => onChange(on ? undefined : n)}
              className={`${compact ? 'h-9' : 'h-11'} rounded text-[15px] font-bold tabular transition-colors ${
                on ? 'bg-accent text-accent-contrast' : lit ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-secondary'
              }`}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="flex justify-between text-[11px] text-muted" aria-hidden>
        <span>Easy</span>
        <span>All out</span>
      </div>
    </section>
  );
}
