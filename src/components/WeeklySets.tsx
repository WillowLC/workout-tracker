import { useState } from 'react';
import type { Muscle, RepRange } from '../domain/types';
import type { MuscleStatus } from '../domain/muscles';
import { MUSCLE_LABELS } from '../domain/muscles';

export interface WeeklySetsRow {
  muscle: Muscle;
  sets: number;
  target: RepRange;
  status: MuscleStatus;
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const STATUS_TEXT: Record<MuscleStatus, string> = { none: 'not trained', under: 'under target', in: 'in range', over: 'over target' };
const STATUS_WORD: Record<MuscleStatus, string> = { none: 'None', under: 'Under', in: 'In range', over: 'Over' };
const BAR: Record<MuscleStatus, string> = { none: 'transparent', under: 'var(--color-under)', in: 'var(--color-accent)', over: 'var(--heat-4)' };
const onTarget = (s: MuscleStatus) => s === 'in' || s === 'over';

/** One muscle: name and status, a bar against the shaded target range, the set count. */
export function WeeklySetsBar({ row, onClick }: { row: WeeklySetsRow; onClick?: () => void }) {
  const scale = Math.max(row.target.max * 1.2, row.sets);
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;
  const good = onTarget(row.status);
  const content = (
    <>
      <span className="flex flex-col gap-px min-w-0">
        <span className="text-sm font-medium truncate">{MUSCLE_LABELS[row.muscle]}</span>
        <span className={`text-[11px] ${good ? 'font-semibold text-accent' : 'text-muted'}`}>{STATUS_WORD[row.status]}</span>
      </span>
      <span aria-hidden className="relative block h-2 rounded-[4px] bg-border">
        {/* Target band */}
        <span className="absolute inset-y-0 bg-band" style={{ left: pct(row.target.min), width: `calc(${pct(row.target.max)} - ${pct(row.target.min)})` }} />
        {row.sets > 0 && <span className="absolute inset-y-0 left-0 rounded-[4px]" style={{ width: pct(row.sets), background: BAR[row.status] }} />}
      </span>
      <span className={`font-display text-base font-semibold text-right tabular ${good ? '' : 'text-muted'}`}>
        {fmt(row.sets)}
        <span className="sr-only"> sets, target {row.target.min} to {row.target.max}, {STATUS_TEXT[row.status]}</span>
      </span>
    </>
  );
  const cls = 'grid grid-cols-[104px_minmax(0,1fr)_32px] items-center gap-3 min-h-[44px] w-full text-left';
  return onClick ? (
    <button type="button" onClick={onClick} data-status={row.status} className={cls}>{content}</button>
  ) : (
    <div data-status={row.status} className={cls}>{content}</div>
  );
}

/** Muscles sorted by sets, the first `limit` shown, then "Show all 24 muscles". */
export function WeeklySetsList({ rows, onSelect, limit = 8 }: { rows: WeeklySetsRow[]; onSelect?: (m: Muscle) => void; limit?: number }) {
  const [showAll, setShowAll] = useState(false);
  const trained = rows.filter((r) => r.sets > 0).length;
  const visible = trained === 0 && !showAll ? [] : showAll ? rows : rows.slice(0, limit);
  return (
    <div className="flex flex-col">
      {trained === 0 && <p className="text-sm text-muted py-2">No sets logged this week yet.</p>}
      <div className="flex flex-col gap-1">
        {visible.map((r) => <WeeklySetsBar key={r.muscle} row={r} onClick={onSelect && (() => onSelect(r.muscle))} />)}
      </div>
      {rows.length > limit && (
        <button type="button" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)} className="mt-2 h-11 border-t border-border text-[13px] font-semibold text-accent">
          {showAll ? 'Show fewer' : `Show all ${rows.length} muscles`}
        </button>
      )}
    </div>
  );
}

/** 12-week trend of weekly sets for one muscle, as simple bars. */
export function MuscleTrend({ weeks, target }: { weeks: { label: string; sets: number }[]; target: RepRange }) {
  const max = Math.max(target.max * 1.2, ...weeks.map((w) => w.sets), 1);
  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-28 flex items-end gap-1" role="img" aria-label={`Weekly sets, last ${weeks.length} weeks: ${weeks.map((w) => fmt(w.sets)).join(', ')}`}>
        <span aria-hidden className="absolute inset-x-0 border-y border-dashed border-border-strong" style={{ bottom: `${(target.min / max) * 100}%`, height: `${((target.max - target.min) / max) * 100}%` }} />
        {weeks.map((w, i) => (
          <span key={i} className="relative flex-1 rounded-t-sm" style={{ height: `${(w.sets / max) * 100}%`, background: w.sets ? 'var(--heat-3)' : 'transparent', minHeight: w.sets ? 2 : 0 }} />
        ))}
      </div>
      <div className="flex gap-1 text-[10px] text-muted tabular" aria-hidden>
        {weeks.map((w, i) => <span key={i} className="flex-1 text-center truncate">{i % 3 === 0 || i === weeks.length - 1 ? w.label : ''}</span>)}
      </div>
    </div>
  );
}
