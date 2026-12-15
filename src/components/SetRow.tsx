import { useRef, useState, type CSSProperties } from 'react';
import type { SetType, SetValues, Settings } from '../domain/types';
import type { PRKind } from '../domain/prs';
import { formatNumber, fromDisplayWeight, toDisplayWeight } from '../domain/units';
import { SetTypeBadge } from './SetTypeBadge';
import { PreviousCell } from './PreviousCell';
import { PRBadge } from './PRBadge';
import { BeatMark } from './Race';
import { ClockInput, NumberInput } from './inputs';
import { IconCheck } from './icons';
import type { SetColumnKey } from '../lib/format';

export type SetColumn = { key: SetColumnKey; label: string };

const SIDE_NAMES: Partial<Record<SetColumnKey, string>> = { repsLeft: 'left reps', repsRight: 'right reps', durationLeft: 'left time', durationRight: 'right time' };
const isSide = (k: SetColumnKey): k is 'repsLeft' | 'repsRight' | 'durationLeft' | 'durationRight' => k in SIDE_NAMES;

/**
 * Left and right inputs don't fit at 360 px with the usual widths, least of
 * all with RPE on, so rows tracked by side use a compact grid: narrower inputs
 * and gaps, and a PREVIOUS cell that wraps onto two lines. With RPE on, every
 * row uses it (D4): otherwise PREVIOUS is cut to "8…" at 360 px.
 */
const isSideRow = (columns: SetColumn[]) => columns.some((c) => isSide(c.key));
export const isCompactRow = (columns: SetColumn[], showRpe: boolean) => showRpe || isSideRow(columns);

/** `narrow`: inside a superset bracket, where the card is a little narrower. */
export function setGridStyle(columns: SetColumn[], showRpe: boolean, narrow = false): CSSProperties {
  if (isCompactRow(columns, showRpe)) {
    const width = (c: SetColumn) =>
      c.key === 'durationLeft' || c.key === 'durationRight' ? (narrow ? 58 : 64) : isSide(c.key) ? (narrow ? 36 : 38) : narrow ? 48 : 52;
    const small = narrow ? 34 : 36;
    return {
      gridTemplateColumns: `${narrow ? 28 : 30}px minmax(0,1fr) ${columns.map((c) => `${width(c)}px`).join(' ')}${showRpe ? ` ${small}px` : ''} ${small}px`,
      columnGap: '3px',
    };
  }
  const n = columns.length;
  const value = n > 1 ? (narrow ? 56 : 64) : narrow ? 72 : 80;
  return { gridTemplateColumns: `${narrow ? 32 : 36}px minmax(0,1fr) repeat(${n}, ${value}px)${showRpe ? ' 48px' : ''} 40px` };
}

export function SetTableHeader({ columns, showRpe, previousNote, narrow }: { columns: SetColumn[]; showRpe: boolean; /** e.g. "other gym" */ previousNote?: string; narrow?: boolean }) {
  return (
    <div className={`grid gap-1.5 py-1 text-[11px] font-bold tracking-[.06em] text-muted uppercase ${narrow ? 'px-2.5' : 'px-3'}`} style={setGridStyle(columns, showRpe, narrow)} aria-hidden>
      <span className="text-center">Set</span>
      {/* With RPE on, a side-tracked row's PREVIOUS column is too narrow for the full word. */}
      <span className="text-center">{isSideRow(columns) && showRpe ? 'Prev' : 'Previous'}{previousNote && <span className="block normal-case tracking-normal font-medium text-[10px] leading-none text-warning">{previousNote}</span>}</span>
      {columns.map((c) => (
        <span key={c.key} className="text-center">{c.label}</span>
      ))}
      {showRpe && <span className="text-center">RPE</span>}
      <span className="flex justify-center"><IconCheck size={13} /></span>
    </div>
  );
}

export interface SetRowProps {
  label: string;
  type: SetType;
  values: SetValues;
  placeholder?: SetValues;
  previousText: string;
  /** PREVIOUS is from another gym and the ghost weight was converted for this one. */
  previousAdjusted?: boolean;
  columns: SetColumn[];
  unit: Settings['unit'];
  showRpe: boolean;
  completed: boolean;
  prKinds?: PRKind[];
  /** Race your last session: this completed set beat its match last time. */
  beat?: boolean;
  highlighted?: boolean;
  weightStepKg?: number;
  /** Is a barbell exercise → offer the plate calculator. */
  plates?: boolean;
  onTypeClick?: () => void;
  onPreviousClick?: () => void;
  onChange?: (patch: SetValues) => void;
  onToggleComplete?: () => void;
  onDelete?: () => void;
  onPlates?: (weightKg: number) => void;
  setId?: string;
  /** Inside a superset bracket: tighter columns. */
  narrow?: boolean;
}

export function SetRow(p: SetRowProps) {
  const [swipe, setSwipe] = useState(0);
  const [weightFocused, setWeightFocused] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const ariaBase = `Set ${p.label}`;
  const effectiveWeight = p.values.weight ?? p.placeholder?.weight;

  const tone = p.completed ? ('plain' as const) : ('field' as const);
  const field = (c: SetColumn) => {
    const common = { 'aria-label': `${ariaBase} ${SIDE_NAMES[c.key] ?? c.label}`, disabled: !p.onChange, tone };
    if (isSide(c.key)) {
      // Left and right: a side not stored shows the set's reps (or time), as does its ghost.
      const duration = c.key === 'durationLeft' || c.key === 'durationRight';
      const canonical = duration ? 'durationSec' : 'reps';
      const pair = duration ? (['durationLeft', 'durationRight'] as const) : (['repsLeft', 'repsRight'] as const);
      const shown = (v: SetValues | undefined, k: SetColumnKey) => (v ? v[k as keyof SetValues] ?? v[canonical] : undefined);
      const onChange = (v: number | undefined) => {
        const other = pair[0] === c.key ? pair[1] : pair[0];
        p.onChange?.({ [c.key]: v, [other]: shown(p.values, other) });
      };
      return duration
        ? <ClockInput key={c.key} {...common} value={shown(p.values, c.key)} placeholder={shown(p.placeholder, c.key)} onChange={onChange} />
        : <NumberInput key={c.key} {...common} decimals={false} value={shown(p.values, c.key)} placeholder={shown(p.placeholder, c.key)} onChange={onChange} />;
    }
    if (c.key === 'durationSec')
      return <ClockInput key={c.key} {...common} value={p.values.durationSec} placeholder={p.placeholder?.durationSec} onChange={(v) => p.onChange?.({ durationSec: v })} />;
    if (c.key === 'distanceM')
      return (
        <NumberInput key={c.key} {...common} value={p.values.distanceM !== undefined ? p.values.distanceM / 1000 : undefined}
          placeholder={p.placeholder?.distanceM !== undefined ? p.placeholder.distanceM / 1000 : undefined}
          onChange={(v) => p.onChange?.({ distanceM: v === undefined ? undefined : Math.round(v * 1000) })} />
      );
    if (c.key === 'reps')
      return <NumberInput key={c.key} {...common} decimals={false} value={p.values.reps} placeholder={p.placeholder?.reps} onChange={(v) => p.onChange?.({ reps: v })} />;
    return (
      <NumberInput key={c.key} {...common}
        data-set-weight={p.setId}
        value={p.values.weight !== undefined ? toDisplayWeight(p.values.weight, p.unit) : undefined}
        placeholder={p.placeholder?.weight !== undefined ? toDisplayWeight(p.placeholder.weight, p.unit) : undefined}
        onFocus={() => setWeightFocused(true)}
        onBlur={() => setWeightFocused(false)}
        onChange={(v) => p.onChange?.({ weight: v === undefined ? undefined : fromDisplayWeight(v, p.unit) })} />
    );
  };

  const keepFocus = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();
  const step = (dir: 1 | -1) => {
    const base = effectiveWeight ?? 0;
    p.onChange?.({ weight: Math.max(0, base + dir * (p.weightStepKg ?? 2.5)) });
  };

  // Every set type shares one layout, so the W / D / F letter lines up with the set numbers.
  const pad = p.narrow ? 'px-2.5' : 'px-3';
  return (
    <div className="relative rounded-[12px]" data-set-row={p.setId}>
      {/* The next set: one ring around the row and its ± / Plates buttons. */}
      {p.highlighted && <span aria-hidden className="pointer-events-none absolute inset-0 z-[1] rounded-[12px] shadow-[inset_0_0_0_1.5px_var(--color-accent-line)]" />}
      {p.onDelete && swipe < 0 && (
        <button type="button" onClick={() => { setSwipe(0); p.onDelete?.(); }} className="absolute inset-y-0 right-0 w-24 bg-danger text-accent-contrast text-sm font-semibold rounded-[12px]">
          Delete
        </button>
      )}
      <div
        className={`relative grid gap-1.5 items-center ${pad} py-1 rounded-[12px] tabular transition-transform ${p.completed ? 'bg-row-done' : 'bg-surface'}`}
        style={{ ...setGridStyle(p.columns, p.showRpe, p.narrow), transform: swipe ? `translateX(${swipe}px)` : undefined }}
        onTouchStart={(e) => { start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchMove={(e) => {
          if (!start.current || !p.onDelete) return;
          const dx = e.touches[0].clientX - start.current.x;
          const dy = e.touches[0].clientY - start.current.y;
          if (Math.abs(dx) > Math.abs(dy) && dx < 0) setSwipe(Math.max(dx, -96));
          else if (dx > 0 && swipe < 0) setSwipe(0);
        }}
        onTouchEnd={() => { setSwipe((s) => (s < -48 ? -96 : 0)); start.current = null; }}
      >
        <SetTypeBadge type={p.type} label={p.label} onClick={p.onTypeClick} />
        <div className="min-w-0 flex items-center justify-center gap-[5px]">
          <PreviousCell text={p.previousText} onClick={p.onPreviousClick} wrap={isCompactRow(p.columns, p.showRpe)} adjusted={p.previousAdjusted} />
          {p.prKinds && p.prKinds.length > 0 && <PRBadge kinds={p.prKinds} compact />}
          {p.beat && p.completed && <BeatMark />}
        </div>
        {p.columns.map(field)}
        {p.showRpe && (
          <NumberInput aria-label={`${ariaBase} RPE`} tone={tone} disabled={!p.onChange} value={p.values.rpe} placeholder={p.placeholder?.rpe}
            onChange={(v) => p.onChange?.({ rpe: v === undefined ? undefined : Math.min(10, Math.max(6, Math.round(v * 2) / 2)) })} />
        )}
        <button
          type="button"
          onClick={p.onToggleComplete}
          disabled={!p.onToggleComplete}
          aria-pressed={p.completed}
          aria-label={p.completed ? `${ariaBase} completed. Tap to undo` : `Complete ${ariaBase.toLowerCase()}`}
          className="h-10 w-full flex items-center justify-center"
        >
          <span
            aria-hidden
            className={`w-9 h-9 rounded-[10px] flex items-center justify-center ${p.completed ? 'bg-accent text-accent-contrast' : 'border-[1.5px] border-border-strong text-ghost'}`}
          >
            <IconCheck size={18} />
          </span>
        </button>
      </div>
      {weightFocused && p.onChange && (
        <div className="flex items-center justify-end gap-1.5 px-3 pt-0.5 pb-2.5">
          <button type="button" onPointerDown={keepFocus} onMouseDown={keepFocus} onClick={() => step(-1)} className="h-10 px-3.5 rounded-[10px] border border-border-strong bg-surface-2 text-sm font-semibold tabular">
            −{formatNumber(toDisplayWeight(p.weightStepKg ?? 2.5, p.unit))}
          </button>
          {p.plates && (
            <button type="button" onPointerDown={keepFocus} onMouseDown={keepFocus} onClick={() => p.onPlates?.(effectiveWeight ?? 0)} className="h-10 px-3.5 rounded-[10px] border border-border-strong bg-surface-2 text-sm font-semibold">
              Plates
            </button>
          )}
          <button type="button" onPointerDown={keepFocus} onMouseDown={keepFocus} onClick={() => step(1)} className="h-10 px-3.5 rounded-[10px] border border-border-strong bg-surface-2 text-sm font-semibold tabular">
            +{formatNumber(toDisplayWeight(p.weightStepKg ?? 2.5, p.unit))}
          </button>
        </div>
      )}
    </div>
  );
}
