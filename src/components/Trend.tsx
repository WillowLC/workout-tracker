// Small 12-month trend charts: a line for a lift's best estimated 1RM per
// month, and bars for a muscle's average weekly sets per month against its
// target. Plain SVG (measured, not stretched) so they stay crisp and export
// cleanly in shared recap images.
import { useLayoutEffect, useRef, useState } from 'react';

export function useWidth<T extends HTMLElement>(fallback = 240) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setW(Math.max(40, Math.round(el.getBoundingClientRect().width)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export interface SparkProps {
  /** One value per month, oldest first; undefined = not trained. */
  values: (number | undefined)[];
  label: string;
  height?: number;
  /** Month labels under the chart (first and last are shown). */
  months?: string[];
}

/** A lift's monthly line. Gaps (untrained months) are bridged with a faint dashed line. */
export function Sparkline({ values, label, height = 40, months }: SparkProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const pad = 4;
  const defined = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== undefined);
  const lo = Math.min(...defined.map((p) => p.v));
  const hi = Math.max(...defined.map((p) => p.v));
  const x = (i: number) => pad + (i / Math.max(1, values.length - 1)) * (width - pad * 2);
  // A flat line sits in the middle.
  const y = (v: number) => (hi === lo ? height / 2 : pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2));
  const path = (pts: { v: number; i: number }[]) => pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  // Solid runs of consecutive months.
  const runs: { v: number; i: number }[][] = [];
  for (const p of defined) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1].i === p.i - 1) run.push(p);
    else runs.push([p]);
  }
  const last = defined[defined.length - 1];
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <div ref={ref} role="img" aria-label={label} style={{ height }}>
        {defined.length > 0 && (
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="block overflow-visible">
            <path d={`${path(defined)} L${x(last.i).toFixed(1)},${height} L${x(defined[0].i).toFixed(1)},${height} Z`} style={{ fill: 'var(--color-accent-soft)' }} />
            {defined.length > 1 && <path d={path(defined)} fill="none" strokeWidth={1.25} strokeDasharray="2 3" style={{ stroke: 'var(--color-text-muted)' }} />}
            {runs.filter((r) => r.length > 1).map((r, k) => (
              <path key={k} d={path(r)} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" style={{ stroke: 'var(--color-accent)' }} />
            ))}
            {defined.map((p) => (
              <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={p === last ? 3.5 : 1.75} style={{ fill: 'var(--color-accent)' }} />
            ))}
          </svg>
        )}
      </div>
      {months && <MonthAxis months={months} />}
    </div>
  );
}

function MonthAxis({ months }: { months: string[] }) {
  return (
    <div className="flex justify-between text-[10px] text-muted tabular leading-none" aria-hidden>
      <span>{months[0]}</span>
      <span>{months[months.length - 1]}</span>
    </div>
  );
}

export interface MonthBarsProps {
  values: (number | undefined)[];
  target: { min: number; max: number };
  label: string;
  height?: number;
  months?: string[];
  /** Label every bar (for the large version). */
  allLabels?: boolean;
}

const level = (v: number, t: { min: number; max: number }) => (v <= 0 ? 0 : v < t.min / 2 ? 1 : v < t.min ? 2 : v <= t.max ? 3 : 4);

/** A muscle's average weekly sets per month, with its target band. */
export function MonthBars({ values, target, label, height = 36, months, allLabels }: MonthBarsProps) {
  const max = Math.max(target.max * 1.15, ...values.map((v) => v ?? 0), 1);
  const pct = (n: number) => `${Math.min(100, (n / max) * 100)}%`;
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <div className="relative flex items-end gap-[2px]" style={{ height }} role="img" aria-label={label}>
        <span aria-hidden className="absolute inset-x-0 border-y border-dashed" style={{ bottom: pct(target.min), height: `calc(${pct(target.max)} - ${pct(target.min)})`, borderColor: 'var(--color-border-strong)', background: 'var(--color-accent-tint)' }} />
        {values.map((v, i) => (
          <span
            key={i}
            aria-hidden
            className="relative flex-1 rounded-t-[2px]"
            style={{ height: v ? pct(v) : v === 0 ? '2px' : '0', background: v ? `var(--heat-${level(v, target)})` : 'var(--heat-0)', opacity: v === undefined ? 0 : 1 }}
          />
        ))}
      </div>
      {months && (allLabels ? (
        <div className="flex gap-[2px] text-[10px] text-muted tabular leading-none" aria-hidden>
          {months.map((m, i) => <span key={i} className="flex-1 text-center">{m}</span>)}
        </div>
      ) : <MonthAxis months={months} />)}
    </div>
  );
}

const pctText = (p: number) => `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(Math.round(p))}%`;

export interface LiftTrendView {
  name: string;
  values: (number | undefined)[];
  /** Latest month's value, formatted. */
  latest: string;
  /** What the line measures, e.g. "e1RM" or "reps". */
  metric: string;
  /** First to last month with data. */
  pct?: number;
}

export function LiftTrendRow({ t, months, onClick }: { t: LiftTrendView; months?: string[]; onClick?: () => void }) {
  const body = (
    <>
      <div className="min-w-0 flex flex-col">
        <span className="text-sm font-semibold truncate">{t.name}</span>
        <span className="text-xs text-muted tabular">{t.metric} {t.latest}</span>
        {t.pct !== undefined && (
          <span className={`text-xs font-bold tabular ${t.pct > 1 ? 'text-success' : t.pct < -1 ? 'text-danger' : 'text-muted'}`}>{pctText(t.pct)}</span>
        )}
      </div>
      <Sparkline values={t.values} months={months} label={`${t.name}, ${t.metric} by month: ${t.values.map((v) => (v === undefined ? 'none' : Math.round(v))).join(', ')}`} />
    </>
  );
  const cls = 'grid grid-cols-[minmax(0,40%)_1fr] gap-3 items-center py-1.5';
  return onClick ? <button type="button" onClick={onClick} className={`${cls} text-left w-full`}>{body}</button> : <div className={cls}>{body}</div>;
}

export interface MuscleTrendView {
  name: string;
  values: (number | undefined)[];
  target: { min: number; max: number };
  /** e.g. "12.5 / wk" */
  avg: string;
}

export function MuscleTrendRow({ t, months, onClick }: { t: MuscleTrendView; months?: string[]; onClick?: () => void }) {
  const body = (
    <>
      <span className="min-w-0 flex flex-col">
        <span className="text-sm truncate">{t.name}</span>
        <span className="text-xs text-muted tabular">{t.avg}</span>
      </span>
      <MonthBars values={t.values} target={t.target} months={months} label={`${t.name}, average weekly sets by month: ${t.values.map((v) => (v === undefined ? 'none' : v.toFixed(1))).join(', ')}; target ${t.target.min} to ${t.target.max}`} />
    </>
  );
  const cls = 'grid grid-cols-[minmax(0,36%)_1fr] gap-3 items-center py-1';
  return onClick ? <button type="button" onClick={onClick} className={`${cls} text-left w-full`}>{body}</button> : <div className={cls}>{body}</div>;
}

/**
 * A muscle's last 12 months in one row (History → Muscles): small monthly bars
 * over the shaded weekly target, coloured by whether the month reached it, and
 * the average.
 */
export function MuscleYearRow({ t, avg, onClick }: { t: MuscleTrendView; avg: number; onClick?: () => void }) {
  const H = 24;
  const scale = Math.max(t.target.max * 1.2, ...t.values.map((v) => v ?? 0), 1);
  const px = (n: number) => Math.min(H, (n / scale) * H);
  const label = `${t.name}, average weekly sets by month: ${t.values.map((v) => (v === undefined ? 'none' : v.toFixed(1))).join(', ')}; target ${t.target.min} to ${t.target.max}`;
  const body = (
    <>
      <span className="text-[13px] truncate">{t.name}</span>
      <span role="img" aria-label={label} className="relative h-6 grid grid-cols-12 gap-[3px] items-end">
        <span aria-hidden className="absolute inset-x-0 bg-row-done" style={{ bottom: px(t.target.min), height: px(t.target.max) - px(t.target.min) }} />
        {t.values.map((v, i) => (
          <span key={i} aria-hidden className="relative rounded-[2px]"
            style={{ height: v ? Math.max(2, px(v)) : 0, background: v !== undefined && v >= t.target.min ? 'var(--color-accent)' : 'var(--color-under)' }} />
        ))}
      </span>
      <span className={`font-display text-sm font-semibold text-right tabular ${avg >= t.target.min ? '' : 'text-muted'}`}>{Math.round(avg)}</span>
    </>
  );
  const cls = 'grid grid-cols-[88px_minmax(0,1fr)_28px] items-center gap-2.5 min-h-8 w-full text-left';
  return onClick ? <button type="button" onClick={onClick} className={cls}>{body}</button> : <div className={cls}>{body}</div>;
}
