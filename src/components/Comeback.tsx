// Comeback cues (Phase 8): the banner at the top of the active workout and the
// summary line. Plain props; the words come from lib/comebackDisplay.
import { Button } from './ui';
import { IconComeback } from './icons';

/**
 * Calm, dismissible banner: "First workout in 16 days · Sick. Start around 90%
 * of your last weights?" with Apply and Not today. Never applied by itself.
 */
export function ComebackBanner({ headline, question, note, injuryLine, onApply, onDismiss }: {
  headline: string;
  question: string;
  /** Where the number comes from (personal, or the cautious default). */
  note: string;
  injuryLine?: string;
  /** Undefined: nothing to scale (100%); only the dismiss button shows. */
  onApply?: () => void;
  onDismiss: () => void;
}) {
  return (
    <section aria-label="Comeback" className="mb-3 rounded-lg border border-border bg-surface p-3 flex flex-col gap-2">
      <div className="flex gap-2.5">
        <IconComeback size={22} className="text-accent mt-0.5" />
        <div className="min-w-0 flex flex-col gap-1">
          <p className="text-sm font-semibold">{headline}</p>
          <p className="text-sm">{question}</p>
          <p className="text-xs text-muted">{note}</p>
          {injuryLine && <p className="text-xs text-secondary">{injuryLine}</p>}
        </div>
      </div>
      <div className="flex gap-2 justify-end">
        <Button variant="ghost" onClick={onDismiss}>{onApply ? 'Not today' : 'OK'}</Button>
        {onApply && <Button variant="primary" onClick={onApply}>Apply</Button>}
      </div>
    </section>
  );
}

/** "Comeback: 3 of 5 lifts back to where you were." on the workout summary. */
export function ComebackSummaryLine({ text, back, total }: { text: string; back: number; total: number }) {
  return (
    <section aria-label="Comeback" className="rounded-lg border border-border bg-surface p-3 flex items-center gap-2.5">
      <IconComeback size={22} className="text-accent" />
      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
        <p className="text-sm font-semibold">{text}</p>
        <div className="flex gap-1" aria-hidden>
          {Array.from({ length: Math.min(total, 24) }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i < Math.round((back / total) * Math.min(total, 24)) ? 'bg-accent' : 'bg-surface-2'}`} />
          ))}
        </div>
      </div>
    </section>
  );
}
