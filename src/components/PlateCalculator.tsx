import type { Bar, GymInventory, Settings } from '../domain/types';
import { barInUnit, loadBarbell, unitToKg } from '../domain/inventory';
import type { Loading } from '../domain/plates';
import { formatNumber, kgToLb, lbToKg, toDisplayWeight } from '../domain/units';
import { IconArrowDown, IconArrowUp, IconEdit } from './icons';

type Unit = Settings['unit'];

/** A weight in one unit, in another: one decimal (it's an equivalent, not a plate). */
function convert(x: number, from: Unit, to: Unit): number {
  if (from === to) return x;
  const v = from === 'lb' ? lbToKg(x) : kgToLb(x);
  return Math.round(v * 10) / 10;
}

/** "225 lb = 102.1 kg" when the plates and the app differ, else "102.5 kg". */
export function loadedText(total: number, plateUnit: Unit, appUnit: Unit): string {
  const own = `${formatNumber(total)} ${plateUnit}`;
  return plateUnit === appUnit ? own : `${own} = ${formatNumber(convert(total, plateUnit, appUnit))} ${appUnit}`;
}

export interface PlateCalculatorProps {
  /** Weight wanted, kg (the set's typed or ghost weight). */
  weightKg: number;
  inventory: GymInventory;
  bar: Bar;
  /** The app's unit. */
  unit: Unit;
  /** Where the plates come from, e.g. the gym's name; undefined = no gym (standard plates). */
  source?: string;
  onBarChange?: (barId: string) => void;
  /** A nearest-weight chip was tapped: the loadable weight, kg. */
  onPick?: (kg: number) => void;
  onEditPlates?: () => void;
}

/**
 * Plates per side for a barbell weight, from a gym's plates and a chosen bar.
 * Solved in the gym's plate unit; totals are also shown in the app's unit
 * when they differ. When the weight can't be made, the nearest makeable
 * weights either side are offered as chips.
 */
export function PlateCalculator({ weightKg, inventory, bar, unit, source, onBarChange, onPick, onEditPlates }: PlateCalculatorProps) {
  const r = loadBarbell(weightKg, inventory, bar);
  const pu = inventory.plateUnit;
  const wantedApp = `${formatNumber(toDisplayWeight(weightKg, unit))} ${unit}`;
  const wantedText = pu === unit ? wantedApp : `${wantedApp} (${formatNumber(Math.round(r.target * 10) / 10)} ${pu})`;
  const empty = !(weightKg > 0);
  const belowBar = !empty && !r.exact && !r.below && !!r.above;

  const chip = (l: Loading, dir: 'down' | 'up') => {
    const label = `${dir === 'down' ? 'Lighter' : 'Heavier'}: ${loadedText(l.total, pu, unit)}`;
    return (
      <button key={dir} type="button" onClick={onPick ? () => onPick(unitToKg(l.total, pu)) : undefined} disabled={!onPick}
        aria-label={`${label}${l.perSide.length ? `, ${l.perSide.map(formatNumber).join(', ')} per side` : ', just the bar'}`}
        className="min-h-[44px] px-3.5 rounded-full border border-border-strong bg-surface text-sm font-semibold tabular inline-flex items-center gap-1.5 disabled:opacity-100">
        {dir === 'down' ? <IconArrowDown size={16} /> : <IconArrowUp size={16} />}
        {loadedText(l.total, pu, unit)}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {inventory.bars.length > 1 && (
        <div role="radiogroup" aria-label="Bar" className="flex flex-wrap gap-2">
          {inventory.bars.map((b) => (
            <button key={b.id} type="button" role="radio" aria-checked={b.id === bar.id} onClick={() => onBarChange?.(b.id)}
              className={`min-h-[44px] px-3.5 rounded-full border text-sm inline-flex items-center gap-1.5 max-w-full ${b.id === bar.id ? 'bg-accent-soft text-accent border-accent-line font-semibold' : 'bg-surface border-border text-secondary'}`}>
              <span className="truncate">{b.name || 'Bar'}</span>
              <span className="tabular shrink-0">{formatNumber(barInUnit(b, pu))} {pu}</span>
            </button>
          ))}
        </div>
      )}
      <p className="text-sm text-muted">
        {empty ? 'No weight yet' : wantedText} · {inventory.bars.length > 1 ? 'bar' : bar.name || 'Bar'} {formatNumber(r.bar)} {pu}
      </p>

      {empty ? (
        <p>Enter a weight to see the plates.</p>
      ) : r.exact ? (
        <>
          <Barbell plates={r.exact.perSide} sizes={r.sizes} unit={pu} />
          {r.exact.perSide.length === 0 ? (
            <p>Just the bar.</p>
          ) : (
            <>
              <p className="font-semibold">Per side:</p>
              <div className="flex flex-wrap gap-2" aria-label="Plates per side">
                {r.exact.perSide.map((pl, i) => (
                  <span key={i} className="rounded border border-border bg-surface-2 px-3 py-2 font-semibold tabular">{formatNumber(pl)}</span>
                ))}
              </div>
            </>
          )}
          {pu !== unit && <p className="text-sm tabular">Loaded {loadedText(r.exact.total, pu, unit)}</p>}
        </>
      ) : (
        <>
          <p>
            {belowBar ? 'That’s less than the bar.' : !r.above ? 'That’s more than these plates can load.' : `Can’t make that exactly with these plates.`}
            {(r.below || r.above) && ' Nearest:'}
          </p>
          <div className="flex flex-wrap gap-2">
            {r.below && chip(r.below, 'down')}
            {r.above && chip(r.above, 'up')}
          </div>
        </>
      )}

      <div className="flex items-center gap-2 border-t border-border pt-2 -mb-1">
        <p className="flex-1 min-w-0 text-xs text-muted">
          {source ? <>Plates at <span className="font-semibold">{source}</span> ({pu})</> : `Standard ${pu} plates. Pick a gym to use its plates.`}
        </p>
        {onEditPlates && (
          <button type="button" onClick={onEditPlates} className="min-h-[44px] px-2 text-sm font-semibold text-accent inline-flex items-center gap-1.5 shrink-0">
            <IconEdit size={16} /> Edit plates
          </button>
        )}
      </div>
    </div>
  );
}

// Plate drawing, in SVG units. Heavier plates are taller and thicker, like the real thing.
const PLATE_H = 84;
const FONT = 11;
/** Rough width of a bold label in SVG units: digits and the times sign are wide, the decimal point narrow. */
const labelWidth = (text: string) => [...text].reduce((w, ch) => w + FONT * (ch === '.' ? 0.32 : 0.66), 0);
const LABEL_GAP = 6;

/** Height (share of the biggest) and thickness for the plate at `rank` (0 = heaviest size). */
function plateShape(rank: number): { h: number; w: number } {
  const heights = [1, 0.92, 0.82, 0.7, 0.54, 0.44, 0.36];
  const widths = [24, 22, 21, 20, 19, 19, 19];
  return { h: PLATE_H * (heights[rank] ?? 0.36), w: widths[rank] ?? 19 };
}

/** Big plates in the accent scale, change plates (5 kg / 10 lb and under) in grey. */
const PLATE_FILL = ['var(--heat-4)', 'var(--heat-3)', 'var(--heat-2)', 'var(--heat-1)'];

/**
 * A loaded barbell, drawn in the app's palette: both sleeves carry the
 * plates per side (heaviest inside), and the weights are written under the
 * right-hand side, one label per run of identical plates ("3×25").
 * Decorative: the chips under it say the same in text.
 */
export function Barbell({ plates, sizes, unit }: { plates: number[]; sizes: number[]; unit: Settings['unit'] }) {
  const shaft = 56;
  const collar = 7;
  const gap = 2;
  const shapes = plates.map((p) => ({ p, rank: Math.max(0, sizes.indexOf(p)), ...plateShape(Math.max(0, sizes.indexOf(p))) }));
  const loaded = shapes.reduce((a, s) => a + s.w + gap, 0);
  const sleeve = Math.max(64, loaded + 16);
  const width = shaft + 2 * (collar + sleeve);
  const mid = 50;
  const cx = width / 2;

  // Plate positions on the right sleeve; the left side mirrors them.
  let x = cx + shaft / 2 + collar + gap;
  const placed = shapes.map((s) => {
    const at = x;
    x += s.w + gap;
    return { ...s, x: at };
  });

  // One label per run of identical plates, centred under the run; down a row only if two would touch.
  const groups: { p: number; n: number; from: number; to: number }[] = [];
  for (const pl of placed) {
    const g = groups[groups.length - 1];
    if (g && g.p === pl.p) {
      g.n++;
      g.to = pl.x + pl.w;
    } else groups.push({ p: pl.p, n: 1, from: pl.x, to: pl.x + pl.w });
  }
  // Crowded labels slide right a little (the sleeve has room), and only drop a row if they'd run off the end.
  const rows: number[] = [];
  const labels = groups.map((g) => {
    const text = g.n > 1 ? `${g.n}×${formatNumber(g.p)}` : formatNumber(g.p);
    const half = labelWidth(text) / 2;
    const want = (g.from + g.to) / 2;
    let row = 0;
    let center = want;
    for (;; row++) {
      center = Math.max(want, (rows[row] ?? -Infinity) + LABEL_GAP + half);
      if (center + half <= width || rows[row] === undefined) break;
    }
    rows[row] = center + half;
    return { text, center, row };
  });
  const top = mid + PLATE_H / 2 + 6;
  const height = top + Math.max(1, rows.length) * (FONT + 3) + 2;

  const plate = (pl: (typeof placed)[number], mirror: boolean, k: number) => (
    <rect key={`${mirror ? 'l' : 'r'}${k}`} x={mirror ? 2 * cx - pl.x - pl.w : pl.x} y={mid - pl.h / 2} width={pl.w} height={pl.h} rx={3}
      style={{ fill: PLATE_FILL[pl.rank] ?? 'var(--color-text-muted)', stroke: 'var(--color-surface)', strokeWidth: 1 }} />
  );

  return (
    <div className="rounded-lg bg-surface-2 px-3 pt-3 pb-1" role="img"
      aria-label={plates.length ? `Barbell loaded with ${plates.map(formatNumber).join(', ')} ${unit} on each side` : 'Empty barbell'}>
      <svg viewBox={`0 0 ${width} ${height}`} className={`block w-full h-auto ${plates.length ? 'max-h-[160px]' : 'max-h-[64px]'}`} aria-hidden>
        {/* The shaft between the collars, then the collars and the sleeves the plates sit on. */}
        <rect x={cx - shaft / 2} y={mid - 3} width={shaft} height={6} rx={3} style={{ fill: 'var(--color-border-strong)' }} />
        {[-1, 1].map((side) => (
          <g key={side}>
            <rect x={side < 0 ? cx - shaft / 2 - collar : cx + shaft / 2} y={mid - 11} width={collar} height={22} rx={2} style={{ fill: 'var(--color-text-muted)' }} />
            <rect x={side < 0 ? cx - shaft / 2 - collar - sleeve : cx + shaft / 2 + collar} y={mid - 5} width={sleeve} height={10} rx={3} style={{ fill: 'var(--color-border-strong)' }} />
          </g>
        ))}
        {placed.map((pl, k) => plate(pl, true, k))}
        {placed.map((pl, k) => plate(pl, false, k))}
        {labels.map((l, k) => (
          <text key={k} x={l.center} y={top + FONT + l.row * (FONT + 3)} textAnchor="middle" fontSize={FONT} fontWeight={700}
            style={{ fill: 'var(--color-text)', fontVariantNumeric: 'tabular-nums' }}>
            {l.text}
          </text>
        ))}
        {plates.length > 0 && (
          <text x={cx - shaft / 2 - collar - sleeve} y={top + FONT} fontSize={FONT - 1} style={{ fill: 'var(--color-text-muted)' }}>{unit} per side</text>
        )}
      </svg>
    </div>
  );
}
