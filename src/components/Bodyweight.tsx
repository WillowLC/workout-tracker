// Bodyweight log UI: the 12-month chart (with gaps), its text equivalent, the
// small trend line for the home tile, the change line and the entry sheet.
import { useId, useMemo, useState } from 'react';
import type { BodyweightEntry, Settings } from '../domain/types';
import {
  BW_MAX_KG, BW_MIN_KG, BW_NOTE_MAX, bodyweightSeries, isValidBodyweightKg, latestEntry, monthlyBodyweight, type BodyweightChange,
} from '../domain/bodyweight';
import { isIsoDay, isoDay, isoToNoon } from '../domain/dayNotes';
import { fromDisplayWeight, toDisplayWeight } from '../domain/units';
import { newId } from '../domain/ids';
import { formatDate, formatKg } from '../lib/format';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { NumberInput } from './inputs';
import { Button, Sheet, inputClass } from './ui';
import { IconArrowDown, IconArrowUp, IconMinus } from './icons';
import { useWidth } from './Trend';

type Unit = Settings['unit'];

/** Rounded to one decimal in the user's unit. */
const shown = (kg: number, unit: Unit) => Math.round(toDisplayWeight(kg, unit) * 10) / 10;

/** "12 Mar 2026" for a YYYY-MM-DD day. */
export const formatBwDay = (date: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => formatDate(isoToNoon(date), opts);

/**
 * "0.8 kg down in 31 days". Direction is said in words and with an arrow, never
 * by colour: bodyweight going up or down is neither good nor bad here.
 */
export function ChangeLine({ change, unit, wrap, className = '' }: { change: BodyweightChange; unit: Unit; wrap?: boolean; className?: string }) {
  const d = shown(change.deltaKg, unit);
  const text = d === 0 ? `No change in ${change.days} days` : `${formatKg(Math.abs(change.deltaKg), unit)} ${d > 0 ? 'up' : 'down'} in ${change.days} days`;
  return (
    <span className={`inline-flex ${wrap ? 'items-start' : 'items-center'} gap-1 text-[13px] leading-[18px] text-muted min-w-0 ${className}`}>
      <span className="shrink-0 h-[18px] flex items-center">{d > 0 ? <IconArrowUp size={14} /> : d < 0 ? <IconArrowDown size={14} /> : <IconMinus size={14} />}</span>
      <span className={wrap ? '' : 'truncate'}>{text}</span>
    </span>
  );
}

/** Pick round axis values covering [lo, hi] in the user's unit. */
function axis(loKg: number, hiKg: number, unit: Unit) {
  const lo = toDisplayWeight(loKg, unit);
  const hi = toDisplayWeight(hiKg, unit);
  const span = Math.max(hi - lo, unit === 'lb' ? 4 : 2);
  const step = span <= 4 ? 1 : span <= 10 ? 2 : span <= 25 ? 5 : 10;
  const mid = (lo + hi) / 2;
  let a = Math.floor((mid - span / 2 - step * 0.25) / step) * step;
  let b = Math.ceil((mid + span / 2 + step * 0.25) / step) * step;
  if (a === b) { a -= step; b += step; }
  const ticks: number[] = [];
  for (let v = a; v <= b + 1e-9; v += step) ticks.push(Math.round(v * 10) / 10);
  return { lo: a, hi: b, ticks };
}

export interface BodyweightChartProps {
  entries: readonly BodyweightEntry[];
  now: number;
  unit: Unit;
  height?: number;
}

/**
 * The last 12 months as a line on a real time axis. Where more than 14 days
 * pass without an entry the line breaks, so a gap is never drawn as data.
 */
export function BodyweightChart({ entries, now, unit, height = 180 }: BodyweightChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>(320);
  const s = useMemo(() => bodyweightSeries(entries, now), [entries, now]);
  if (!s.points.length) {
    return <p className="text-sm text-muted py-6 text-center">No entries in the last 12 months. Log your weight to start the chart.</p>;
  }
  const { lo, hi, ticks } = axis(s.minKg!, s.maxKg!, unit);
  const padL = 34;
  const padR = 8;
  const padT = 8;
  const padB = 20;
  const x = (at: number) => padL + ((at - s.start) / Math.max(1, s.end - s.start)) * (width - padL - padR);
  const y = (kg: number) => padT + (1 - (toDisplayWeight(kg, unit) - lo) / (hi - lo)) * (height - padT - padB);
  const months: { at: number; label: string }[] = [];
  for (let k = 0; k < 12; k += 3) {
    const d = new Date(s.start);
    const at = new Date(d.getFullYear(), d.getMonth() + k, 1).getTime();
    months.push({ at, label: formatDate(at, { month: 'short' }) });
  }
  const first = s.points[0];
  const last = s.points[s.points.length - 1];
  const gaps = s.segments.length - 1;
  const label = `Bodyweight over the last 12 months: ${s.points.length} ${s.points.length === 1 ? 'entry' : 'entries'}, from ${formatKg(first.kg, unit)} on ${formatBwDay(first.date)} to ${formatKg(last.kg, unit)} on ${formatBwDay(last.date)}. Lowest ${formatKg(s.minKg!, unit)}, highest ${formatKg(s.maxKg!, unit)}.${gaps ? ` ${gaps} ${gaps === 1 ? 'gap' : 'gaps'} of more than two weeks.` : ''}`;
  return (
    <div ref={ref} role="img" aria-label={label} style={{ height }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="block overflow-visible">
        {ticks.map((t) => {
          const ty = padT + (1 - (t - lo) / (hi - lo)) * (height - padT - padB);
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={ty} y2={ty} strokeWidth={1} style={{ stroke: 'var(--color-border)' }} />
              <text x={padL - 6} y={ty + 3.5} textAnchor="end" fontSize={10} className="tabular" style={{ fill: 'var(--color-text-muted)' }}>{t}</text>
            </g>
          );
        })}
        {months.map((m) => (
          <text key={m.at} x={x(m.at)} y={height - 4} fontSize={10} style={{ fill: 'var(--color-text-muted)' }}>{m.label}</text>
        ))}
        {s.segments.map((seg, k) =>
          seg.length > 1 ? (
            <path key={k} d={seg.map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ')} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" style={{ stroke: 'var(--color-accent)' }} />
          ) : (
            <circle key={k} cx={x(seg[0].at)} cy={y(seg[0].kg)} r={2.5} style={{ fill: 'var(--color-accent)' }} />
          ),
        )}
        <circle cx={x(last.at)} cy={y(last.kg)} r={4} strokeWidth={2} style={{ fill: 'var(--color-surface)', stroke: 'var(--color-accent)' }} />
      </svg>
    </div>
  );
}

/** The chart as a table: average, range and number of entries per month. */
export function BodyweightTable({ entries, now, unit }: { entries: readonly BodyweightEntry[]; now: number; unit: Unit }) {
  const rows = useMemo(() => monthlyBodyweight(entries, now), [entries, now]);
  if (!rows.length) return <p className="text-sm text-muted">No entries in the last 12 months.</p>;
  return (
    <table className="w-full text-sm tabular">
      <caption className="sr-only">Bodyweight per month, last 12 months</caption>
      <thead>
        <tr className="text-xs text-muted"><th scope="col" className="text-left font-medium py-1">Month</th><th scope="col" className="text-right font-medium">Average</th><th scope="col" className="text-right font-medium">Range</th><th scope="col" className="text-right font-medium">Entries</th></tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.start} className="border-t border-border">
            <th scope="row" className="text-left font-normal py-1.5">{formatDate(r.start, { month: 'short', year: 'numeric' })}</th>
            <td className="text-right font-semibold">{formatKg(r.avgKg, unit)}</td>
            <td className="text-right text-muted whitespace-nowrap">{r.count > 1 ? `${shown(r.minKg, unit)}–${shown(r.maxKg, unit)}` : '–'}</td>
            <td className="text-right">{r.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Small trend for the home tile: the last 3 months, same gap rule, no axes. */
export function BodyweightSpark({ entries, now, height = 40 }: { entries: readonly BodyweightEntry[]; now: number; height?: number }) {
  const [ref, width] = useWidth<HTMLSpanElement>(140);
  const s = useMemo(() => bodyweightSeries(entries, now, 3), [entries, now]);
  const pad = 4;
  // At least half a kilo tall, centred, so day-to-day noise doesn't look like a cliff.
  const span = Math.max(0.5, (s.maxKg ?? 0) - (s.minKg ?? 0));
  const lo = ((s.minKg ?? 0) + (s.maxKg ?? 0)) / 2 - span / 2;
  const x = (at: number) => pad + ((at - s.start) / Math.max(1, s.end - s.start)) * (width - pad * 2);
  const y = (kg: number) => pad + (1 - (kg - lo) / span) * (height - pad * 2);
  const last = s.points[s.points.length - 1];
  return (
    <span ref={ref} aria-hidden className="block w-full" style={{ height }}>
      {last && (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block overflow-visible">
          {s.segments.map((seg, k) =>
            seg.length > 1 ? (
              <path key={k} d={seg.map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ')} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" style={{ stroke: 'var(--color-accent)' }} />
            ) : (
              <circle key={k} cx={x(seg[0].at)} cy={y(seg[0].kg)} r={2} style={{ fill: 'var(--color-accent)' }} />
            ),
          )}
          <circle cx={x(last.at)} cy={y(last.kg)} r={3.5} style={{ fill: 'var(--color-accent)' }} />
        </svg>
      )}
    </span>
  );
}

/**
 * Add or edit an entry. Today's date and the numeric keypad by default; the
 * last weight as the placeholder. A day that already has an entry is replaced
 * (with Undo), so there is never more than one per day.
 */
export function BodyweightSheet({ open, onClose, entry }: { open: boolean; onClose: () => void; entry?: BodyweightEntry }) {
  return (
    <Sheet open={open} title={entry ? 'Edit bodyweight' : 'Log bodyweight'} onClose={onClose}>
      {open && <BodyweightForm entry={entry} onDone={onClose} />}
    </Sheet>
  );
}

function BodyweightForm({ entry, onDone }: { entry?: BodyweightEntry; onDone: () => void }) {
  const entries = useAppStore((s) => s.bodyweight);
  const unit = useAppStore((s) => s.settings.unit);
  const save = useAppStore((s) => s.saveBodyweight);
  const remove = useAppStore((s) => s.deleteBodyweight);
  const showToast = useUiStore((s) => s.showToast);
  const today = isoDay(Date.now());
  const initialWeight = entry ? toDisplayWeight(entry.weightKg, unit) : undefined;
  const [weight, setWeight] = useState<number | undefined>(initialWeight);
  const [date, setDate] = useState(entry?.date ?? today);
  const [note, setNote] = useState(entry?.note ?? '');
  const [tried, setTried] = useState(false);
  const ids = { weight: useId(), date: useId(), note: useId(), error: useId() };
  const last = latestEntry(entries);
  // Unchanged weight keeps the stored kg exactly (no lb round-trip drift).
  const kg = weight === undefined ? undefined : entry && weight === initialWeight ? entry.weightKg : fromDisplayWeight(weight, unit);
  const weightOk = isValidBodyweightKg(kg);
  const dateOk = isIsoDay(date) && date <= today;
  const clash = dateOk ? entries.find((e) => e.date === date && e.id !== entry?.id) : undefined;
  const range = `${shown(BW_MIN_KG, unit)} and ${Math.round(toDisplayWeight(BW_MAX_KG, unit))} ${unit}`;
  const error = !weightOk ? (weight === undefined ? 'Enter your weight.' : `Enter a weight between ${range}.`) : !dateOk ? 'Pick a day up to today.' : undefined;

  const submit = async () => {
    setTried(true);
    if (error || kg === undefined) return;
    const next: BodyweightEntry = { id: entry?.id ?? newId(), date, weightKg: kg };
    const n = note.trim().slice(0, BW_NOTE_MAX);
    if (n) next.note = n;
    if (entry?.demo) next.demo = true;
    const replaced = await save(next);
    onDone();
    const undo = async () => {
      if (entry) await save(entry);
      else await remove(next.id);
      for (const r of replaced) await save(r);
    };
    showToast(replaced.length ? `Replaced the entry for ${formatBwDay(date, { day: 'numeric', month: 'short' })}` : entry ? 'Bodyweight updated' : 'Bodyweight logged', () => void undo());
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.weight} className="text-sm font-medium">Weight ({unit})</label>
        <div className="flex items-center gap-2">
          <NumberInput id={ids.weight} autoFocus value={weight} onChange={setWeight} placeholder={last ? shown(last.weightKg, unit) : undefined}
            aria-invalid={tried && !weightOk} aria-describedby={tried && error ? ids.error : undefined} className="!h-14 !text-2xl" />
          <span className="text-muted font-semibold">{unit}</span>
        </div>
        {last && !entry && <p className="text-xs text-muted">Last: {formatKg(last.weightKg, unit)} on {formatBwDay(last.date, { day: 'numeric', month: 'short' })}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.date} className="text-sm font-medium">Day</label>
        <input id={ids.date} type="date" className={inputClass} style={{ colorScheme: 'light dark' }} value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        {clash && <p className="text-xs text-warning">Replaces your entry for this day ({formatKg(clash.weightKg, unit)}).</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.note} className="text-sm font-medium">Note <span className="text-muted font-normal">(optional)</span></label>
        <input id={ids.note} className={inputClass} value={note} maxLength={BW_NOTE_MAX} placeholder="e.g. after holiday" onChange={(e) => setNote(e.target.value)} />
      </div>
      {tried && error && <p id={ids.error} role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        {entry && (
          <Button variant="ghost" className="!text-danger" onClick={async () => {
            await remove(entry.id);
            onDone();
            showToast('Entry deleted', () => void save(entry));
          }}>Delete</Button>
        )}
        <Button type="submit" variant="primary" className="flex-1">Save</Button>
      </div>
    </form>
  );
}
