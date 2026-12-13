// Rest timer visuals (Phase 6): the compact strip in the active-workout header,
// the header's start button, and the default-rest stepper in Settings. Plain
// props only; wiring lives in screens/workout/RestTimerControls.tsx.
import { formatRest, REST_ADJUST_SEC, spokenRest, type RestPhase } from '../domain/restTimer';
import { IconCheck, IconMinus, IconPlus, IconTimer } from './icons';

export interface RestStripProps {
  phase: Exclude<RestPhase, 'expired'>;
  remainingSec: number;
  overrunSec: number;
  /** Share still to go, 1 → 0. */
  progress: number;
  canShorten: boolean;
  onMinus: () => void;
  onPlus: () => void;
  onSkip: () => void;
  onDismiss: () => void;
}

const stripBtn = 'h-11 min-w-[48px] px-2 rounded-[10px] text-[13px] font-semibold tabular flex items-center justify-center shrink-0 disabled:opacity-40';

/** One quiet row under the header. Never blocks logging: it only takes the height of one button. */
export function RestTimerStrip({ phase, remainingSec, overrunSec, progress, canShorten, onMinus, onPlus, onSkip, onDismiss }: RestStripProps) {
  const over = phase === 'overrun';
  const ending = phase === 'ending';
  return (
    <div role="group" aria-label="Rest timer" className="rounded-[14px] bg-surface overflow-hidden">
      <div className="flex items-center gap-1 px-1 h-11">
        {over ? (
          <>
            <p role="timer" aria-label={`Rest ended ${spokenRest(overrunSec)} ago`} className="flex-1 min-w-0 flex items-center gap-2 pl-2 text-sm">
              <IconCheck size={18} className="text-accent" />
              <span className="truncate"><span className="font-semibold">Rest ended</span> <span className="tabular text-secondary">{formatRest(overrunSec)} ago</span></span>
            </p>
            <button type="button" className={`${stripBtn} text-accent`} onClick={onDismiss}>Done</button>
          </>
        ) : (
          <>
            <button type="button" className={stripBtn} onClick={onMinus} disabled={!canShorten} aria-label={`${REST_ADJUST_SEC} seconds less rest`}>−{REST_ADJUST_SEC} s</button>
            <p role="timer" aria-label={`Rest, ${spokenRest(remainingSec)} left`} className="flex-1 min-w-0 flex items-baseline justify-center gap-1.5">
              <span className={`text-xs ${ending ? 'font-semibold text-accent' : 'text-muted'}`}>{ending ? 'Almost' : 'Rest'}</span>
              <span className={`font-display tabular text-[22px] font-bold leading-none tracking-[-.02em] ${ending ? 'text-accent' : ''}`}>{formatRest(remainingSec)}</span>
            </p>
            <button type="button" className={stripBtn} onClick={onPlus} aria-label={`${REST_ADJUST_SEC} seconds more rest`}>+{REST_ADJUST_SEC} s</button>
            <button type="button" className={`${stripBtn} text-accent`} onClick={onSkip}>Skip</button>
          </>
        )}
      </div>
      {!over && (
        <span aria-hidden className="block h-[3px] bg-row-done">
          <span className="block h-full bg-accent motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-linear" style={{ width: `${progress * 100}%` }} />
        </span>
      )}
      {/* Announced once when rest ends; silent otherwise (the timer itself is not live). */}
      <p aria-live="polite" className="sr-only">{over ? 'Rest over' : ''}</p>
    </div>
  );
}

/** Header button: start a rest by hand (also when auto-start is off). */
export function RestStartButton({ sec, onClick }: { sec: number; onClick: () => void }) {
  return (
    <button type="button" aria-label={`Start rest timer, ${spokenRest(sec)}`} title="Start rest timer" onClick={onClick}
      className="w-11 h-11 rounded-full bg-surface flex items-center justify-center shrink-0">
      <IconTimer size={20} />
    </button>
  );
}

/** "Rest 1:32" / "Rest ended 0:40 ago", for the ResumeBar on other tabs. */
export function restStatusText(phase: RestPhase, remainingSec: number, overrunSec: number): string | undefined {
  if (phase === 'expired') return undefined;
  return phase === 'overrun' ? `Rest ended ${formatRest(overrunSec)} ago` : `Rest ${formatRest(remainingSec)}`;
}

/** − 2:00 + in Settings. */
export function RestStepper({ sec, step, min, max, onChange }: { sec: number; step: number; min: number; max: number; onChange: (sec: number) => void }) {
  const btn = 'w-11 h-11 rounded-full bg-surface-2 flex items-center justify-center disabled:opacity-40';
  const down = Math.max(min, Math.ceil(sec / step) * step - step);
  const up = Math.min(max, Math.floor(sec / step) * step + step);
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Default rest">
      <button type="button" className={btn} aria-label={`Shorter, ${spokenRest(down)}`} disabled={sec <= min} onClick={() => onChange(down)}><IconMinus size={18} /></button>
      <output aria-live="polite" aria-label={`Default rest ${spokenRest(sec)}`} className="w-12 text-center font-semibold tabular">{formatRest(sec)}</output>
      <button type="button" className={btn} aria-label={`Longer, ${spokenRest(up)}`} disabled={sec >= max} onClick={() => onChange(up)}><IconPlus size={18} /></button>
    </div>
  );
}
