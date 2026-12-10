import type { ReactNode } from 'react';
import { IconChevronRight, IconGauge, IconTimer, IconTrophy, IconWeight } from './icons';

export interface HistoryCardProps {
  name: string;
  /** Short weekday and day of the month for the date block: "TUE", "8". */
  weekday: string;
  day: string;
  /** Full date for screen readers: "Tuesday 8 December". */
  dateLabel: string;
  /** Start time and gym: "18:30 · Demo Gym Downtown". */
  meta: string;
  duration: string;
  volume: string;
  prCount: number;
  /** How hard it felt, e.g. "7/10". */
  intensity?: string;
  /** Demo workouts are labelled so they're easy to tell apart. */
  demo?: boolean;
  exercises: { sets: number; name: string; best: string; pr?: boolean }[];
  onClick?: () => void;
}

function Stat({ icon, children, label, pr }: { icon: ReactNode; children: ReactNode; label?: string; pr?: boolean }) {
  return (
    <span aria-label={label} className={`inline-flex items-center gap-[5px] h-7 px-2 rounded-full text-xs tabular ${pr ? 'bg-accent-fill text-accent font-bold' : 'bg-surface-2 font-semibold'}`}>
      <span className={pr ? '' : 'text-muted'}>{icon}</span>
      {children}
    </span>
  );
}

/** Summary card for a finished workout in the History list. */
export function HistoryCard(p: HistoryCardProps) {
  return (
    <button type="button" onClick={p.onClick} className="w-full text-left bg-surface rounded-tile p-4 flex flex-col gap-3">
      <span className="flex items-center gap-3.5 min-h-[52px]">
        <span aria-label={p.dateLabel} className="flex-none w-[52px] h-[52px] rounded-[14px] bg-surface-2 flex flex-col items-center justify-center gap-0.5">
          <span aria-hidden className="text-[10px] font-bold tracking-[.1em] text-muted uppercase">{p.weekday}</span>
          <span aria-hidden className="font-display text-[22px] font-bold leading-none tabular">{p.day}</span>
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="font-display text-xl leading-6 font-semibold tracking-[-.02em] truncate">
            {p.name}
            {p.demo && <span className="ml-2 align-middle font-sans text-[11px] font-semibold tracking-normal text-muted border border-border rounded px-1">DEMO</span>}
          </span>
          <span className="text-xs text-muted truncate">{p.meta}</span>
        </span>
        <IconChevronRight size={18} className="text-muted" />
      </span>
      <span className="flex flex-wrap gap-1">
        <Stat icon={<IconTimer size={14} />} label={`Duration ${p.duration}`}>{p.duration}</Stat>
        <Stat icon={<IconWeight size={14} />} label={`Volume ${p.volume}`}>{p.volume}</Stat>
        {p.intensity && <Stat icon={<IconGauge size={14} />} label={`Intensity ${p.intensity}`}>{p.intensity}</Stat>}
        {p.prCount > 0 && <Stat icon={<IconTrophy size={14} />} pr>{p.prCount} PR{p.prCount > 1 ? 's' : ''}</Stat>}
      </span>
      {p.exercises.length > 0 && (
        <span className="flex flex-col border-t border-border">
          {p.exercises.map((e, i) => (
            <span key={i} className="flex items-center gap-2 min-h-[30px] text-[13px]">
              <span className="flex-1 min-w-0 truncate"><span className="text-muted tabular">{e.sets} ×</span> {e.name}</span>
              {e.pr && <span className="flex-none text-[10px] font-bold tracking-[.06em] px-1.5 py-0.5 rounded-full bg-accent text-accent-contrast leading-none">PR</span>}
              <span className="flex-none font-semibold tabular">{e.best}</span>
            </span>
          ))}
        </span>
      )}
    </button>
  );
}
