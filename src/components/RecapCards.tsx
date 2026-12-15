// Monthly recap / Year in Lifting as a story: bold, colourful swipeable cards
// (and the same cards stacked into one long poster for sharing). Everything
// arrives pre-formatted through props.
import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import type { Muscle } from '../domain/types';
import { MuscleMap, HeatLegend, VOLUME_LEGEND, type HeatLevel } from './MuscleMap';
import { Button } from './ui';
import { IconChevronLeft, IconChevronRight } from './icons';
import { JimLogo } from './JimLogo';
import { CountUp, Magnitude } from './CountUp';
import { LiftTrendRow, MuscleTrendRow, type LiftTrendView, type MuscleTrendView } from './Trend';

export interface RecapStat {
  label: string;
  value: string;
  /** % change vs the previous period; null = no data to compare. */
  change?: number | null;
}

/** One row of a "this period vs the previous one" table. */
export interface CompareRow {
  label: string;
  value: string;
  prev?: string;
  change?: number | null;
  /** Neither direction is better (e.g. session length): the change is shown in grey. */
  neutral?: boolean;
  /** The change is in points rather than %: '' (with decimals) for a 1-10 rating. */
  changeSuffix?: string;
  changeDecimals?: number;
}

/** Bars for an average rating, scaled to the 1-10 range. */
export interface IntensityBar {
  label: string;
  /** Average, 0 = nothing rated. */
  value: number;
  text: string;
}

/** Push : pull, ready to show big. */
export interface PushPullView {
  /** "1.08 : 1" or "1 : 1.25" (two decimals). */
  value: string;
  /** Push's share of push + pull sets, 0..1. */
  pushShare: number;
  pushSets: string;
  pullSets: string;
  tone: 'good' | 'warn' | 'bad';
  verdict: string;
  hint: string;
  prev?: string;
}

export interface RecapDisplay {
  title: string;
  /** e.g. "September 2026" */
  subtitle: string;
  /** Shown while the period is still running. */
  partialNote?: string;
  /** Column headings for the comparison tables, e.g. "Nov" and "Oct". */
  curLabel?: string;
  prevLabel?: string;
  headline: RecapStat[];
  highlights?: { text: string; tone: 'up' | 'down' }[];
  perSession?: CompareRow[];
  perWeek?: CompareRow[];
  /** Per month, with its own column headings (a month recap compares with your average month). */
  perMonth?: { rows: CompareRow[]; cur: string; prev: string; note?: string };
  perSet?: CompareRow[];
  totals: CompareRow[];
  baselineNote?: string;
  comparison?: { volume: string; text: string };
  strength?: {
    counts?: { up: number; flat: number; down: number };
    median?: number;
    lifts: {
      name: string;
      detail: string;
      e1rm?: string;
      before?: string;
      pct?: number;
      allTime: boolean;
      /** Nothing to compare with yet: the best set the first time it was logged, vs the best set ever. */
      first?: { date: string; set: string; best: { date: string; set: string }; stillBest: boolean };
    }[];
  };
  prCount: number;
  records?: {
    prevPrCount?: number;
    byKind: { label: string; value: string }[];
    prExercises: number;
    newExercises: string[];
  };
  biggestJump?: { exercise: string; from: string; to: string; pct: number };
  heaviest?: { exercise: string; set: string };
  consistency?: { barsLabel: string; bars: { label: string; value: number; text: string }[]; stats: { label: string; value: string }[] };
  balance?: {
    regions: { label: string; share: number; sets: string; delta?: number }[];
    ratios: { label: string; value: string; hint: string }[];
    /** The headline ratio of the card. */
    pushPull?: PushPullView;
    under: { name: string; value: string }[];
    over: { name: string; value: string }[];
  };
  effort?: {
    zones: { label: string; hint: string; share: number; prevShare?: number }[];
    stats: { label: string; value: string }[];
  };
  favourites: { label: string; value: string }[];
  /** How hard the workouts felt (1-10). Undefined when none was rated. */
  intensity?: {
    avg: string;
    /** "Hard" */
    label: string;
    /** Points vs the previous period. */
    change?: number;
    prev?: string;
    /** "12 of 14 workouts rated" */
    rated: string;
    bands: { label: string; hint: string; share: number; count: number }[];
    hardest?: { name: string; date: string; value: string };
    easiest?: { name: string; date: string; value: string };
    /** Monday first. */
    weekdays: IntensityBar[];
    /** Weeks of a month or months of a year. */
    buckets: { label: string; bars: IntensityBar[] };
    /** Months only: the 12 months ending with this one. */
    months?: IntensityBar[];
    insights: string[];
  };
  muscleLevels: Partial<Record<Muscle, HeatLevel>>;
  /** The playful story cards. */
  story?: {
    showedUp: {
      workouts: number;
      line: string;
      /** "That's about 7 movies back to back.": a different one each time the recap is opened. */
      comparison?: string;
      stats: { label: string; value: string }[];
    };
    lifted?: { volume: string; comparison?: string; stats: { label: string; value: string }[] };
    topLifts: { name: string; sets: number; detail?: string }[];
    persona: { name: string; blurb: string; traits: string[]; /** Other types, spun through before the reveal. */ decoys?: string[] };
    day?: { day: string; line: string };
    summary: {
      persona: string;
      traits: string[];
      topLifts: string[];
      topMuscle?: string;
      /** Biggest share of sets, e.g. "Legs · 38%". */
      topRegion?: string;
      /** What the volume weighs as much as, e.g. "2 blue whales". */
      comparison?: string;
      /** Standout moments: biggest jump, heaviest set, streak... */
      moments: { label: string; value: string }[];
      /** Workouts per week (month) or per month (year). */
      rhythm: { label: string; bars: { label: string; value: number }[] };
      stats: { label: string; value: string }[];
    };
  };
  /** 12 months ending with this period. */
  trends?: { months: string[]; lifts: LiftTrendView[]; muscles: MuscleTrendView[] };
  year?: {
    vsYearAgo: { name: string; now: string; then?: string; pct?: number }[];
    lifetime?: { volume: string; text: string };
  };
}

export function ChangeBadge({ change, neutral = false, suffix = '%', decimals = 0 }: { change?: number | null; neutral?: boolean; suffix?: string; decimals?: number }) {
  if (change === undefined || change === null || !Number.isFinite(change)) return null;
  const f = 10 ** decimals;
  const rounded = Math.round(change * f) / f;
  if (rounded === 0) return <span className="text-xs font-semibold tabular text-muted" aria-label="no change">0{suffix}</span>;
  const up = rounded > 0;
  const color = neutral ? 'text-muted' : up ? 'text-success' : 'text-danger';
  return (
    <span className={`text-xs font-semibold tabular whitespace-nowrap ${color}`} aria-label={`${up ? 'up' : 'down'} ${Math.abs(rounded)}${suffix === '%' ? '%' : ' points'} vs previous period`}>
      {up ? '▲' : '▼'} {Math.abs(rounded)}{suffix}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Building blocks

function StatGrid({ stats }: { stats: RecapStat[] }) {
  return (
    <dl className="grid grid-cols-2 gap-2">
      {stats.map((s) => (
        <div key={s.label} className="bg-surface-2 rounded-xl p-3 flex flex-col gap-0.5 min-w-0">
          <dt className="text-xs text-muted">{s.label}</dt>
          <dd className="text-xl font-extrabold tabular truncate"><CountUp text={s.value} /></dd>
          <ChangeBadge change={s.change} />
        </div>
      ))}
    </dl>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted uppercase font-bold tracking-wide">{children}</p>;
}

/** Huge story number; long values step down a size so they fit the card. */
function Big({ text }: { text: string }) {
  const size = text.length > 9 ? 'text-[44px]' : text.length > 6 ? 'text-[56px]' : 'text-[84px]';
  return <p className={`wrap-pop ${size} font-black leading-[0.9] tracking-[-0.04em] tabular`}><CountUp text={text} ms={1100} /></p>;
}

function Heading({ children }: { children: ReactNode }) {
  return <p className="text-[28px] font-black leading-[1.05] tracking-[-0.02em]">{children}</p>;
}

function StatRow({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="grid gap-2" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((s) => (
        <div key={s.label} className="bg-surface-2 rounded-xl px-3 py-2 min-w-0">
          <dd className={`${items.length > 2 ? (s.value.length > 6 ? 'text-[15px]' : 'text-lg') : 'text-xl'} font-extrabold tabular leading-tight whitespace-nowrap`}><CountUp text={s.value} /></dd>
          <dt className="text-[11px] text-muted">{s.label}</dt>
        </div>
      ))}
    </dl>
  );
}

/** Metric | previous | this | change. */
function CompareTable({ rows, caption, cur, prev }: { rows: CompareRow[]; caption?: string; cur?: string; prev?: string }) {
  return (
    <table className="w-full text-sm tabular">
      {caption && <caption className="text-left text-xs text-muted uppercase font-bold pb-1">{caption}</caption>}
      {(cur || prev) && (
        <thead>
          <tr className="text-[11px] text-muted">
            <th className="text-left font-normal" scope="col"><span className="sr-only">Metric</span></th>
            <th className="text-right font-normal px-1" scope="col">{prev}</th>
            <th className="text-right font-semibold text-text px-1" scope="col">{cur}</th>
            <th className="w-14 font-normal" scope="col"><span className="sr-only">Change</span></th>
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className="border-t border-divider">
            <th scope="row" className="text-left font-normal py-1.5 pr-1">{r.label}</th>
            <td className="text-right text-muted px-1 whitespace-nowrap">{r.prev && <Magnitude text={r.prev} />}</td>
            <td className="text-right font-semibold px-1 whitespace-nowrap"><Magnitude text={r.value} /></td>
            <td className="text-right w-14"><ChangeBadge change={r.change} neutral={r.neutral} suffix={r.changeSuffix} decimals={r.changeDecimals} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Bars({ bars, height = 'h-24', label, max: fixedMax }: { bars: { label: string; value: number; text: string; sub?: string }[]; height?: string; label: string; max?: number }) {
  const max = fixedMax ?? Math.max(1, ...bars.map((b) => b.value));
  return (
    <div className={`${height} flex items-end gap-1`} role="img" aria-label={`${label}: ${bars.map((b) => `${b.label} ${b.text}`).join(', ')}`}>
      {bars.map((b, i) => {
        // Heights are a share of the plot area only (not of the labels), with headroom for the value on top.
        const pct = (Math.min(b.value, max) / max) * 100;
        return (
          <div key={i} className="flex-1 flex flex-col items-center gap-0.5 h-full min-w-0">
            <div className={`flex-1 w-full min-h-0 ${b.sub !== undefined ? 'pt-3.5' : ''}`}>
              <div className="relative h-full w-full flex items-end">
                <span className="wrap-grow-y w-full rounded-t-md" style={{ height: `${pct}%`, minHeight: b.value ? 3 : 0, background: 'var(--heat-3)', ['--d' as string]: i }} />
                {b.sub !== undefined && <span className="absolute inset-x-0 text-center text-[10px] text-muted tabular leading-none" style={{ bottom: `calc(${pct}% + 3px)` }}>{b.sub}</span>}
              </div>
            </div>
            <span className="text-[10px] text-muted tabular whitespace-nowrap">{b.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function KeyValues({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
      {items.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="text-xs text-muted">{f.label}</dt>
          <dd className="font-bold tabular"><Magnitude text={f.value} /></dd>
        </div>
      ))}
    </dl>
  );
}

function MuscleList({ title, items }: { title: string; items: { name: string; value: string }[] }) {
  return (
    <div>
      <Label>{title}</Label>
      <ul className="text-sm mt-1">
        {items.map((m) => <li key={m.name} className="flex justify-between gap-2"><span>{m.name}</span><span className="text-muted tabular">{m.value}</span></li>)}
      </ul>
    </div>
  );
}

const TONE = {
  good: { text: 'text-success', bg: 'bg-success', border: 'border-success' },
  warn: { text: 'text-warning', bg: 'bg-warning', border: 'border-warning' },
  bad: { text: 'text-danger', bg: 'bg-danger', border: 'border-danger' },
} as const;

/** Push : pull as the Balance card's centrepiece: big coloured ratio, verdict and a split bar. */
function PushPullHero({ v }: { v: PushPullView }) {
  const t = TONE[v.tone];
  const push = Math.round(v.pushShare * 100);
  return (
    <section aria-label={`Push to pull ratio ${v.value}: ${v.verdict}`} className={`rounded-2xl border-[3px] ${t.border} bg-surface-2 p-4 flex flex-col gap-2`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold uppercase tracking-[.12em]">Push : pull</span>
        <span className={`text-[11px] font-black uppercase tracking-wide px-2.5 py-1 rounded-full text-white ${t.bg}`}>{v.verdict}</span>
      </div>
      <p className={`text-[56px] font-black tabular leading-none tracking-[-0.03em] ${t.text}`}>{v.value}</p>
      <div>
        <div className="relative flex h-3.5 rounded-full overflow-hidden" aria-hidden>
          <span className={`wrap-grow-x ${t.bg}`} style={{ width: `${push}%` }} />
          <span className="flex-1 bg-border-strong opacity-60" />
          <span className="absolute left-1/2 top-0 bottom-0 w-[2px] -translate-x-1/2 bg-text" />
        </div>
        <div className="flex justify-between text-xs font-bold mt-1 tabular">
          <span>Push {push}% · {v.pushSets} sets</span>
          <span>{v.pullSets} sets · {100 - push}% Pull</span>
        </div>
      </div>
      <p className="text-xs">{v.hint}{v.prev && <> Last time: <b className="tabular">{v.prev}</b>.</>}</p>
    </section>
  );
}

const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function shuffled<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Runs `start` each time the story card holding `ref` becomes the active one,
 * and its cleanup when the card stops being active. Never in the share poster.
 */
function useWhileActive(ref: { current: HTMLElement | null }, start: () => (() => void) | void, key: string) {
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    const el = ref.current;
    const slide = el?.closest('[data-story-slide]');
    if (!el || !slide || el.closest('.wrap-static')) return;
    let stop: (() => void) | void;
    let running = false;
    const check = () => {
      const active = slide.hasAttribute('data-active');
      if (active && !running) {
        running = true;
        stop = startRef.current();
      } else if (!active && running) {
        running = false;
        stop?.();
      }
    };
    const watch = new MutationObserver(check);
    watch.observe(slide, { attributes: true, attributeFilter: ['data-active'] });
    check();
    return () => {
      watch.disconnect();
      if (running) stop?.();
    };
  }, [ref, key]);
}

const personaSize = (name: string) => (name.length > 20 ? 'text-[34px]' : name.length > 14 ? 'text-[40px]' : 'text-[46px]');

/**
 * The lifter type, revealed like a spin wheel: other types flick past, slowing
 * down, until it lands on the real one; then `children` (blurb and traits)
 * appear. Static in the share poster and with reduced motion.
 */
function PersonaReveal({ name, decoys, children }: { name: string; decoys: string[]; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState({ text: name, n: 0, landed: true });
  useWhileActive(ref, () => {
    if (!decoys.length || reducedMotion()) return;
    const seq = [...shuffled(decoys), ...shuffled(decoys)].slice(0, 14);
    setShown({ text: seq[0], n: 1, landed: false });
    const timers: number[] = [];
    let t = 120;
    seq.forEach((text, i) => {
      t += 60 + 300 * Math.pow(i / seq.length, 2.6);
      if (i > 0) timers.push(window.setTimeout(() => setShown({ text, n: i + 1, landed: false }), t));
    });
    timers.push(window.setTimeout(() => setShown({ text: name, n: seq.length + 1, landed: true }), t + 460));
    return () => {
      timers.forEach((x) => window.clearTimeout(x));
      setShown({ text: name, n: 0, landed: true });
    };
  }, `${name}|${decoys.join('|')}`);
  return (
    <div ref={ref} className="flex flex-col gap-4">
      <p aria-hidden className="h-[88px] flex items-center overflow-hidden">
        <span key={shown.n} className={`block font-black leading-[0.95] tracking-[-0.03em] ${personaSize(shown.text)} ${shown.landed ? 'text-accent' : 'wrap-slot opacity-70'} ${shown.landed && shown.n ? 'wrap-land' : ''}`}>
          {shown.text}
        </span>
      </p>
      <p className="sr-only">{name}</p>
      <div className={`flex flex-col gap-4 transition-[opacity,transform] duration-500 ease-out ${shown.landed ? 'opacity-100' : 'opacity-0 translate-y-3'}`}>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Themes and decorations

const THEMES = {
  ember: 'dark', night: 'dark', ocean: 'dark', violet: 'dark',
  lime: 'light', blush: 'light', cream: 'light',
} as const;
type Theme = keyof typeof THEMES;

/** Soft shapes behind a card's content. Decorative only. */
function Deco({ n }: { n: number }) {
  const v = n % 5;
  // Paint set on every shape (image export doesn't carry inherited SVG fills),
  // and a solid colour with element opacity (it drops the alpha of rgba() fills).
  const fill = { fill: 'var(--wrap-deco)', stroke: 'none' };
  const line = { fill: 'none', stroke: 'var(--wrap-deco)' };
  return (
    <svg aria-hidden className="absolute inset-0 w-full h-full pointer-events-none -z-0" preserveAspectRatio="xMidYMid slice" viewBox="0 0 400 600" style={{ opacity: 'var(--wrap-deco-opacity)' }}>
      <g className="wrap-drift" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
        {v === 0 && <><circle cx="360" cy="40" r="130" style={fill} /><circle cx="40" cy="560" r="46" style={fill} /></>}
        {v === 1 && [70, 110, 150, 190].map((r) => <circle key={r} cx="380" cy="590" r={r} strokeWidth="14" style={line} />)}
        {v === 2 && [0, 1, 2, 3, 4].map((i) => <rect key={i} x={-120 + i * 46} y="-60" width="22" height="300" transform="rotate(-35 0 0)" style={fill} />)}
        {v === 3 && Array.from({ length: 30 }, (_, i) => <circle key={i} cx={250 + (i % 6) * 26} cy={430 + Math.floor(i / 6) * 26} r="5" style={fill} />)}
        {v === 4 && <path d="M-20 520 Q 40 470 100 520 T 220 520 T 340 520 T 460 520" strokeWidth="26" strokeLinecap="round" style={line} />}
      </g>
    </svg>
  );
}

function RecapCard({ theme, deco, kicker, poster, children }: { theme: Theme; deco: number; kicker?: string; poster?: boolean; children: ReactNode }) {
  return (
    <article
      data-recap-card
      className={`wrap wrap-${THEMES[theme]} wrap-${theme} relative isolate overflow-hidden w-full ${poster ? '' : 'min-h-[440px]'} rounded-[22px] p-6 flex flex-col gap-4`}
    >
      <Deco n={deco} />
      <div className="wrap-stagger relative flex flex-col gap-4 flex-1">
        {kicker && <h3 className="self-start text-[11px] font-extrabold uppercase tracking-[.12em] px-2.5 py-1 rounded-full bg-surface-2">{kicker}</h3>}
        {children}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// The cards

export function recapCards(d: RecapDisplay, { poster = false }: { poster?: boolean } = {}): { key: string; node: ReactNode }[] {
  const cards: { key: string; node: ReactNode }[] = [];
  const ORDER: Theme[] = ['ember', 'night', 'lime', 'blush', 'ocean', 'cream', 'violet'];
  const add = (key: string, kicker: string | undefined, body: ReactNode, theme?: Theme) => {
    const i = cards.length;
    cards.push({ key, node: <RecapCard theme={theme ?? ORDER[i % ORDER.length]} deco={i} kicker={kicker} poster={poster}>{body}</RecapCard> });
  };
  const st = d.story;

  add('intro', undefined, (
    <>
      <div>
        <p className="text-[11px] font-extrabold uppercase tracking-[.14em] text-muted">{d.subtitle}</p>
        <h2 className="wrap-pop text-[40px] leading-[0.95] font-black tracking-[-0.03em] mt-2">{d.title}</h2>
        {d.partialNote && <p className="text-xs text-muted mt-2">{d.partialNote}</p>}
      </div>
      <StatGrid stats={d.headline} />
      {!!d.highlights?.length && (
        <ul className="flex flex-col gap-1.5 text-sm" aria-label="Highlights">
          {d.highlights.map((h) => (
            <li key={h.text} className="flex gap-2">
              <span aria-hidden className={`mt-[6px] w-2 h-2 shrink-0 rounded-full ${h.tone === 'up' ? 'bg-accent' : 'bg-surface-2'}`} />
              <span className="font-medium"><Magnitude text={h.text} /></span>
            </li>
          ))}
        </ul>
      )}
    </>
  ), 'ember');

  if (st) {
    add('showed-up', 'Showing up', (
      <>
        <p className="text-2xl font-extrabold">You showed up</p>
        <Big text={String(st.showedUp.workouts)} />
        <p className="text-2xl font-extrabold -mt-2">time{st.showedUp.workouts === 1 ? '' : 's'}</p>
        <p className="text-lg font-semibold leading-snug">{st.showedUp.line}</p>
        {st.showedUp.comparison && <p className="text-[24px] font-black leading-tight text-accent">{st.showedUp.comparison}</p>}
        <div className="mt-auto"><StatRow items={st.showedUp.stats} /></div>
      </>
    ), 'night');

    if (st.lifted) {
      add('lifted', 'Volume', (
        <>
          <p className="text-2xl font-extrabold">In total, you lifted</p>
          <Big text={st.lifted.volume} />
          {st.lifted.comparison && (
            <p className="text-[26px] font-black leading-tight">
              That's as heavy as <span className="text-accent">{st.lifted.comparison}</span>.
            </p>
          )}
          <p className="text-xs text-muted">Every rep counted: weight × reps, added up. Comparison weights are approximate.</p>
          <div className="mt-auto"><StatRow items={st.lifted.stats} /></div>
        </>
      ), 'lime');
    }

    if (st.topLifts.length) {
      add('top-lifts', 'Top lifts', (
        <>
          <div>
            <Heading>Your top {st.topLifts.length > 1 ? st.topLifts.length : ''} lifts</Heading>
            <p className="text-xs text-muted mt-1">Ranked by working sets.</p>
          </div>
          <ol className="flex flex-col gap-2">
            {st.topLifts.map((l, i) => (
              <li key={l.name} className="flex items-center gap-3">
                {/* Each rank a step smaller than the one above: 40px for #1 down to 22px for #10. */}
                <span className={`w-10 shrink-0 font-black tabular leading-none text-right ${i === 0 ? 'text-accent' : ''}`} style={{ fontSize: 40 - i * 2 }}>{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block font-extrabold leading-tight truncate ${i === 0 ? 'text-lg' : 'text-[15px]'}`}>{l.name}</span>
                  <span className="block text-[11px] text-muted tabular">{l.sets} sets{l.detail ? ` · ${l.detail}` : ''}</span>
                </span>
              </li>
            ))}
          </ol>
        </>
      ), 'blush');
    }
  }

  if (d.strength) {
    const s = d.strength;
    add('strength', 'Strength', (
      <>
        {s.counts ? (
          <div>
            <Heading>
              Stronger on <span className="text-accent">{s.counts.up}</span> lift{s.counts.up === 1 ? '' : 's'}
            </Heading>
            <p className="text-sm mt-1">{s.counts.flat} steady · {s.counts.down} down</p>
            <p className="text-xs text-muted mt-1">Each lift's best estimated 1RM, compared with {d.prevLabel ?? 'last time'} (or the last time you trained it).{s.median !== undefined && <> Typical change: <ChangeBadge change={s.median} /></>}</p>
          </div>
        ) : (
          <>
            <Heading>Fresh starts</Heading>
            <p className="text-sm text-muted">Nothing to compare with yet. Your best set the first time you logged each lift, against your best set ever.</p>
          </>
        )}
        <ul className="flex flex-col gap-2.5">
          {s.lifts.map((l) => l.first ? (
            <li key={l.name}>
              <p className="font-bold leading-snug">{l.name}</p>
              <dl className="grid grid-cols-[1fr_auto_1fr] items-start gap-x-2 mt-1">
                <div className="min-w-0">
                  <dt className="text-[10px] font-bold uppercase text-muted">First logged</dt>
                  <dd className="text-sm font-bold tabular">{l.first.set} <span className="block text-[11px] font-medium text-muted">{l.first.date}</span></dd>
                </div>
                <span aria-hidden className="text-muted self-center">→</span>
                <div className="min-w-0 text-right">
                  <dt className="text-[10px] font-bold uppercase text-muted">Best ever</dt>
                  <dd className="text-sm font-black tabular text-accent">
                    {l.first.stillBest ? 'Still this one' : l.first.best.set}
                    {!l.first.stillBest && <span className="block text-[11px] font-medium text-muted">{l.first.best.date}</span>}
                  </dd>
                </div>
              </dl>
            </li>
          ) : (
            <li key={l.name} className="flex justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold leading-snug">{l.name}</p>
                <p className="text-xs text-muted">{l.detail}</p>
              </div>
              <div className="text-right shrink-0">
                {l.e1rm && <p className="text-sm tabular">{l.before ? <span className="text-muted">{l.before} → </span> : null}<b>{l.e1rm}</b></p>}
                <p className="flex gap-1.5 justify-end items-center">
                  {l.allTime && <span className="text-[10px] font-black uppercase text-pr">All-time best</span>}
                  <ChangeBadge change={l.pct} />
                </p>
              </div>
            </li>
          ))}
        </ul>
        {!s.lifts.length && <p className="text-sm text-muted">Log weighted lifts to see strength trends.</p>}
      </>
    ), 'ocean');
  }

  if (d.trends) {
    const t = d.trends;
    add('trends', 'Trends', (
      <>
        <Heading>12 months of progress</Heading>
        {t.lifts.length > 0 && (
          <div>
            <Label>Best estimated 1RM per month</Label>
            <div className="flex flex-col mt-1">
              {t.lifts.map((l) => <LiftTrendRow key={l.name} t={l} months={t.months} />)}
            </div>
          </div>
        )}
        {t.muscles.length > 0 && (
          <div>
            <Label>Weekly sets per muscle, by month</Label>
            <div className="flex flex-col mt-1">
              {t.muscles.map((m) => <MuscleTrendRow key={m.name} t={m} months={t.months} />)}
            </div>
            <p className="text-[11px] text-muted mt-1">Shaded band: your weekly target.</p>
          </div>
        )}
      </>
    ), 'cream');
  }

  add('prs', 'Records', (
    <>
      <p className="text-2xl font-extrabold">You set</p>
      <Big text={String(d.prCount)} />
      <p className="text-2xl font-extrabold -mt-2">
        new PR{d.prCount === 1 ? '' : 's'}
        {d.records?.prevPrCount !== undefined && <span className="block text-sm font-medium text-muted">vs {d.records.prevPrCount} in {d.prevLabel}</span>}
      </p>
      {d.records && d.prCount > 0 && <KeyValues items={[...d.records.byKind, { label: 'Exercises with a PR', value: String(d.records.prExercises) }]} />}
      {d.biggestJump && (
        <div className="bg-surface-2 rounded-xl p-3">
          <Label>Biggest jump</Label>
          <p className="font-extrabold">{d.biggestJump.exercise}</p>
          <p className="text-sm tabular">e1RM {d.biggestJump.from} → {d.biggestJump.to} <span className="text-accent font-black">+{d.biggestJump.pct.toFixed(1)}%</span></p>
        </div>
      )}
      {d.heaviest && (
        <div>
          <Label>Heaviest set</Label>
          <p className="font-extrabold">{d.heaviest.exercise}</p>
          <p className="text-sm tabular">{d.heaviest.set}</p>
        </div>
      )}
      {!!d.records?.newExercises.length && (
        <div>
          <Label>New exercises ({d.records.newExercises.length})</Label>
          <p className="text-sm">{d.records.newExercises.slice(0, 6).join(', ')}{d.records.newExercises.length > 6 ? ` and ${d.records.newExercises.length - 6} more` : ''}</p>
        </div>
      )}
    </>
  ), 'violet');

  if (d.year) {
    const y = d.year;
    add('vs', 'You vs a year ago', (
      <>
        <Heading>You vs you, a year ago</Heading>
        {y.vsYearAgo.length === 0 && <p className="text-sm text-muted">Log weighted lifts to compare.</p>}
        <p className="text-xs text-muted">Your best estimated 1RM now, against where it stood 12 months earlier.</p>
        <ul className="flex flex-col gap-3">
          {y.vsYearAgo.map((v) => (
            <li key={v.name}>
              <p className="font-extrabold">{v.name}</p>
              <p className="text-sm tabular">e1RM {v.then ?? 'new'} → <b>{v.now}</b> {v.pct !== undefined && <ChangeBadge change={v.pct} />}</p>
            </li>
          ))}
        </ul>
        {y.lifetime && (
          <p className="text-sm text-muted mt-auto">All-time volume: <b className="text-text tabular">{y.lifetime.volume}</b>, about as heavy as {y.lifetime.text}.</p>
        )}
      </>
    ), 'night');
  }

  if (d.consistency) {
    const c = d.consistency;
    add('consistency', 'Consistency', (
      <>
        <Heading>Your rhythm</Heading>
        <div>
          <Label>{c.barsLabel}</Label>
          <Bars label={c.barsLabel} bars={c.bars.map((b) => ({ ...b, sub: String(b.value) }))} />
        </div>
        <KeyValues items={c.stats} />
      </>
    ), 'lime');
  }

  add('muscles', 'Muscles', (
    <>
      <Heading>Where the work went</Heading>
      <div className="wrap-map flex flex-col gap-3">
        <MuscleMap levels={d.muscleLevels} height={poster ? 260 : 330} gap={poster ? -24 : -36} />
        <HeatLegend labels={VOLUME_LEGEND} />
      </div>
      <p className="text-xs text-muted text-center">Average weekly sets vs your target.</p>
    </>
  ), 'night');

  if (d.balance) {
    const b = d.balance;
    const top = [...b.regions].sort((x, y) => y.share - x.share)[0];
    add('balance', 'Balance', (
      <>
        <Heading>{top && top.share > 0 ? <><span className="text-accent">{top.label}</span> got {Math.round(top.share * 100)}% of your sets</> : 'Balance'}</Heading>
        {b.pushPull && <PushPullHero v={b.pushPull} />}
        <ul className="flex flex-col gap-1.5">
          {b.regions.map((r) => (
            <li key={r.label} className="grid grid-cols-[72px_1fr_44px_56px] items-center gap-2 text-sm">
              <span>{r.label}</span>
              <span className="h-2.5 rounded-full bg-surface-2 overflow-hidden" aria-hidden><span className="wrap-grow-x block h-full rounded-full" style={{ width: `${r.share * 100}%`, background: 'var(--heat-3)' }} /></span>
              <span className="text-right tabular font-bold">{Math.round(r.share * 100)}%</span>
              <span className="text-right"><ChangeBadge change={r.delta} neutral suffix=" pts" /></span>
            </li>
          ))}
        </ul>
        {b.ratios.length > 0 && (
          <dl className="flex flex-col gap-1.5">
            {b.ratios.map((r) => (
              <div key={r.label}>
                <div className="flex justify-between text-sm"><dt>{r.label}</dt><dd className="font-bold tabular">{r.value}</dd></div>
                <p className="text-[11px] text-muted">{r.hint}</p>
              </div>
            ))}
          </dl>
        )}
        {b.under.length > 0 && <MuscleList title="Below your weekly target" items={b.under} />}
        {b.over.length > 0 && <MuscleList title="Above your weekly target" items={b.over} />}
      </>
    ), 'cream');
  }

  if (d.effort) {
    const e = d.effort;
    const main = [...e.zones].sort((a, b) => b.share - a.share)[0];
    add('effort', 'Effort', (
      <>
        <Heading>{main ? <>Mostly <span className="text-accent">{main.label.toLowerCase()}</span> sets</> : 'Effort'}</Heading>
        {e.zones.length > 0 && (
          <div>
            <Label>Weighted sets by rep range</Label>
            <div className="wrap-grow-x flex h-4 rounded-full overflow-hidden mt-1.5" aria-hidden>
              {e.zones.map((z, i) => <span key={z.label} style={{ width: `${z.share * 100}%`, background: `var(--heat-${3 - i})` }} />)}
            </div>
            <ul className="flex flex-col gap-1 mt-2 text-sm">
              {e.zones.map((z, i) => (
                <li key={z.label} className="flex items-center gap-2">
                  <span aria-hidden className="w-2.5 h-2.5 rounded-sm" style={{ background: `var(--heat-${3 - i})` }} />
                  <span className="flex-1">{z.label} <span className="text-muted">{z.hint}</span></span>
                  <span className="font-bold tabular">{Math.round(z.share * 100)}%</span>
                  <span className="w-14 text-right"><ChangeBadge change={z.prevShare !== undefined ? (z.share - z.prevShare) * 100 : undefined} neutral suffix=" pts" /></span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <KeyValues items={e.stats} />
      </>
    ), 'ocean');
  }

  if (d.intensity) {
    const x = d.intensity;
    add('intensity', 'Intensity', (
      <>
        <p className="text-2xl font-extrabold">Your sessions felt</p>
        <div className="flex items-end gap-3">
          <Big text={x.avg} />
          <p className="text-2xl font-extrabold pb-1">/10</p>
        </div>
        <div className="-mt-2">
          <p className="text-[26px] font-black leading-tight text-accent">{x.label}</p>
          {x.prev !== undefined && (
            <p className="text-sm mt-1 flex items-center gap-1.5">
              <ChangeBadge change={x.change} neutral suffix="" decimals={1} />
              <span className="text-muted">vs {x.prev} in {d.prevLabel}</span>
            </p>
          )}
          <p className="text-xs text-muted mt-1">{x.rated}. Rated 1 to 10 at the end of each workout.</p>
        </div>
        <div>
          <Label>Easy, moderate, hard</Label>
          <div className="wrap-grow-x flex h-4 rounded-full overflow-hidden mt-1.5 bg-surface-2" aria-hidden>
            {x.bands.map((b, i) => <span key={b.label} style={{ width: `${b.share * 100}%`, background: `var(--heat-${i + 1})` }} />)}
          </div>
          <ul className="flex flex-col gap-1 mt-2 text-sm">
            {x.bands.map((b, i) => (
              <li key={b.label} className="flex items-center gap-2">
                <span aria-hidden className="w-2.5 h-2.5 rounded-sm" style={{ background: `var(--heat-${i + 1})` }} />
                <span className="flex-1">{b.label} <span className="text-muted">{b.hint}</span></span>
                <span className="text-muted tabular text-xs">{b.count}×</span>
                <span className="font-bold tabular w-10 text-right">{Math.round(b.share * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
        {(x.hardest || x.easiest) && (
          <dl className="grid grid-cols-2 gap-2 mt-auto">
            {x.hardest && (
              <div className="bg-surface-2 rounded-xl px-3 py-2 min-w-0">
                <dt className="text-[10px] text-muted uppercase font-bold tracking-wide">Hardest</dt>
                <dd className="text-sm font-bold leading-snug truncate">{x.hardest.name}</dd>
                <dd className="text-xs tabular"><b className="text-accent">{x.hardest.value}/10</b> · {x.hardest.date}</dd>
              </div>
            )}
            {x.easiest && (
              <div className="bg-surface-2 rounded-xl px-3 py-2 min-w-0">
                <dt className="text-[10px] text-muted uppercase font-bold tracking-wide">Easiest</dt>
                <dd className="text-sm font-bold leading-snug truncate">{x.easiest.name}</dd>
                <dd className="text-xs tabular"><b>{x.easiest.value}/10</b> · {x.easiest.date}</dd>
              </div>
            )}
          </dl>
        )}
      </>
    ), 'ember');

    const bars = (label: string, b: IntensityBar[], height = 'h-20') => (
      <div>
        <Label>{label}</Label>
        <div className="mt-1"><Bars label={`${label}, average intensity`} height={height} max={10} bars={b.map((x) => ({ ...x, sub: x.text }))} /></div>
      </div>
    );
    add('intensity-patterns', 'Intensity patterns', (
      <>
        <div>
          <Heading>When it felt hardest</Heading>
          <p className="text-xs text-muted mt-1">Average intensity, out of 10.</p>
        </div>
        {bars('By day of the week', x.weekdays)}
        {bars(x.buckets.label, x.buckets.bars)}
        {x.months && bars('Last 12 months', x.months, 'h-16')}
        {x.insights.length > 0 && (
          <ul className="flex flex-col gap-1.5 text-sm" aria-label="What the hard days had in common">
            {x.insights.map((t) => (
              <li key={t} className="flex gap-2">
                <span aria-hidden className="mt-[6px] w-2 h-2 shrink-0 rounded-full bg-accent" />
                <span className="font-medium">{t}</span>
              </li>
            ))}
          </ul>
        )}
      </>
    ), 'blush');
  }

  add('habits', 'Habits', (
    <>
      {st?.day ? (
        <div>
          <p className="text-xl font-extrabold">You're a</p>
          <p className="wrap-pop text-[52px] font-black leading-[0.95] tracking-[-0.03em]">{st.day.day}</p>
          <p className="text-xl font-extrabold">person.</p>
          <p className="text-sm font-semibold mt-1">{st.day.line}</p>
        </div>
      ) : <Heading>Your habits</Heading>}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 mt-auto">
        {d.favourites.map((f) => (
          <div key={f.label} className="min-w-0 bg-surface-2 rounded-xl px-3 py-2">
            <dt className="text-[10px] text-muted uppercase font-bold tracking-wide">{f.label}</dt>
            <dd className="text-sm font-bold leading-snug">{f.value}</dd>
          </div>
        ))}
      </dl>
    </>
  ), 'lime');

  if (st) {
    add('persona', 'Your lifter type', (
      // pb-10 balances the kicker above, so the reveal sits in the middle of the card.
      <div className="flex flex-col gap-4 flex-1 justify-center pb-10">
        <p className="text-lg font-bold">{d.partialNote ? `So far this ${d.year ? 'year' : 'month'}, you're` : `This ${d.year ? 'year' : 'month'}, you were`}</p>
        <PersonaReveal name={st.persona.name} decoys={poster ? [] : st.persona.decoys ?? []}>
          <p className="text-xl font-bold leading-snug">{st.persona.blurb}</p>
          <ul className="flex flex-wrap gap-2">
            {st.persona.traits.map((t) => <li key={t} className="text-xs font-bold px-2.5 py-1 rounded-full bg-surface-2">{t}</li>)}
          </ul>
        </PersonaReveal>
      </div>
    ), 'violet');
  }

  if (d.perSession?.length) {
    add('relative', 'Per session', (
      <>
        <CompareTable rows={d.perSession} caption="Per session" cur={d.curLabel} prev={d.prevLabel} />
        {d.perSet && <CompareTable rows={d.perSet} caption="Per set and intensity" cur={d.curLabel} prev={d.prevLabel} />}
        <p className="text-xs text-muted mt-auto">Rates, so a short {d.year ? 'year' : 'month'} and a long one compare fairly.</p>
      </>
    ), 'cream');
  }
  if (d.perWeek?.length || d.perMonth) {
    add('rates', 'Per week, per month', (
      <>
        {d.perWeek && <CompareTable rows={d.perWeek} caption="Per week" cur={d.curLabel} prev={d.prevLabel} />}
        {d.perMonth && <CompareTable rows={d.perMonth.rows} caption="Per month" cur={d.perMonth.cur} prev={d.perMonth.prev} />}
        {(d.perMonth?.note || d.baselineNote) && (
          <div className="text-xs text-muted mt-auto flex flex-col gap-1">
            {d.perMonth?.note && <p>{d.perMonth.note}</p>}
            {d.baselineNote && <p>{d.baselineNote}</p>}
          </div>
        )}
      </>
    ), 'ocean');
  }

  add('totals', 'Totals', (
    <>
      <CompareTable rows={d.totals} cur={d.curLabel} prev={d.prevLabel} />
      {d.comparison && !st?.lifted && (
        <p className="text-base">
          <b className="tabular">{d.comparison.volume}</b> lifted. That’s as heavy as <b>{d.comparison.text}</b>.
          <span className="block text-xs text-muted">Comparison weights are approximate.</span>
        </p>
      )}
    </>
  ), 'blush');

  if (st) {
    const sum = st.summary;
    add('summary', undefined, (
      <>
        <div className="flex items-center justify-between gap-3">
          <JimLogo className="h-7 w-auto" />
          <p className="text-[11px] font-extrabold uppercase tracking-[.14em] text-muted">{d.subtitle}</p>
        </div>
        <p className="text-[30px] font-black leading-[0.95] tracking-[-0.02em]">{d.title}</p>
        <div className="bg-surface-2 rounded-xl p-3">
          <Label>Lifter type</Label>
          <p className="text-2xl font-black text-accent leading-tight">{sum.persona}</p>
          {sum.traits.length > 0 && <p className="text-xs font-semibold mt-1">{sum.traits.join(' · ')}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {sum.topLifts.length > 0 && (
            <div className="min-w-0">
              <Label>Top lifts</Label>
              <ol className="mt-1 flex flex-col gap-0.5">
                {sum.topLifts.map((n, i) => <li key={n} className="text-sm font-bold leading-snug"><span className="text-accent tabular">{i + 1}</span> {n}</li>)}
              </ol>
            </div>
          )}
          <div className="min-w-0 flex flex-col gap-2">
            {sum.topMuscle && (
              <div>
                <Label>Top muscle</Label>
                <p className="text-sm font-bold">{sum.topMuscle}</p>
              </div>
            )}
            {sum.topRegion && (
              <div>
                <Label>Most sets on</Label>
                <p className="text-sm font-bold tabular">{sum.topRegion}</p>
              </div>
            )}
          </div>
        </div>
        {sum.moments.length > 0 && (
          <dl className="flex flex-col gap-1 text-sm" aria-label="Moments">
            {sum.moments.map((m) => (
              <div key={m.label} className="flex justify-between gap-3">
                <dt className="text-muted shrink-0">{m.label}</dt>
                <dd className="font-bold tabular text-right min-w-0 break-words">{m.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {sum.rhythm.bars.some((b) => b.value > 0) && (
          <div>
            <Label>{sum.rhythm.label}</Label>
            <div className="h-9 flex items-end gap-1 mt-1" role="img" aria-label={`${sum.rhythm.label}: ${sum.rhythm.bars.map((b) => `${b.label} ${b.value}`).join(', ')}`}>
              {sum.rhythm.bars.map((b, i) => {
                const max = Math.max(1, ...sum.rhythm.bars.map((x) => x.value));
                return <span key={i} className="wrap-grow-y flex-1 rounded-t-sm" style={{ ['--d' as string]: i, height: `${Math.max(b.value ? 12 : 4, (b.value / max) * 100)}%`, background: b.value ? 'var(--heat-3)' : 'var(--wrap-deco)', opacity: b.value ? 1 : 0.4 }} />;
              })}
            </div>
          </div>
        )}
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-auto">
          {sum.stats.map((s) => (
            <div key={s.label} className="min-w-0">
              <dt className="text-xs text-muted uppercase font-bold">{s.label}</dt>
              <dd className="text-[26px] font-black tabular leading-tight"><CountUp text={s.value} /></dd>
            </div>
          ))}
        </dl>
        {sum.comparison && <p className="text-sm font-semibold -mt-1">All that weight: as heavy as <span className="text-accent font-black">{sum.comparison}</span>.</p>}
      </>
    ), 'ember');
  }
  return cards;
}

// ---------------------------------------------------------------------------
// Carousel and poster

/** Story cards with progress segments, and Share buttons. A swipe or tap moves exactly one card. */
export function RecapCards({ display, onShare, onShareAll, sharingAll }: {
  display: RecapDisplay;
  onShare?: (card: HTMLElement) => void;
  /** Share every card as one long image. */
  onShareAll?: () => void;
  sharingAll?: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const [height, setHeight] = useState<number>();
  const gesture = useRef<{ id: number; x: number; y: number; t: number; axis?: 'x' | 'y' } | null>(null);
  const dragged = useRef(false);
  const cards = recapCards(display);
  const last = cards.length - 1;
  const go = (i: number) => setIndex(Math.max(0, Math.min(last, i)));

  // The viewport takes the active card's height, so the buttons sit right under it.
  useLayoutEffect(() => {
    const slide = viewport.current?.querySelectorAll<HTMLElement>('[data-story-slide]')[index];
    if (!slide) return;
    const measure = () => setHeight(slide.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(slide);
    return () => ro.disconnect();
  }, [index, cards.length]);

  // Story-style taps: the left third goes back, the rest goes forward.
  const tap = (e: MouseEvent<HTMLDivElement>) => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if ((e.target as Element).closest('button, a, input, select, textarea') || window.getSelection()?.toString()) return;
    const r = e.currentTarget.getBoundingClientRect();
    go(e.clientX - r.left < r.width / 3 ? index - 1 : index + 1);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      go(index + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  };
  // Swipes: the card follows the finger; letting go moves one card at most, however hard the flick.
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragged.current = false;
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (g.axis === 'x') e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    if (g.axis !== 'x') return;
    dragged.current = true;
    const atEdge = (index === 0 && dx > 0) || (index === last && dx < 0);
    setDrag(atEdge ? dx / 3 : dx);
  };
  const up = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.id !== e.pointerId || g.axis !== 'x') return;
    setDrag(null);
    if (cancelled) return;
    const dx = e.clientX - g.x;
    const speed = dx / Math.max(1, e.timeStamp - g.t);
    const w = viewport.current?.clientWidth ?? 360;
    if (dx < -w * 0.18 || (dx < -24 && speed < -0.3)) go(index + 1);
    else if (dx > w * 0.18 || (dx > 24 && speed > 0.3)) go(index - 1);
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1" aria-label={`Card ${index + 1} of ${cards.length}`}>
        {cards.map((c, i) => (
          <button key={c.key} type="button" aria-label={`Card ${i + 1}`} aria-current={i === index ? 'step' : undefined} onClick={() => go(i)} className="flex-1 py-2">
            <span className={`block h-1 rounded-full transition-colors ${i <= index ? 'bg-accent' : 'bg-border-strong opacity-50'}`} />
          </button>
        ))}
      </div>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the carousel itself: swipes and arrow keys; the card buttons above serve taps and screen readers */}
      <div
        ref={viewport}
        className="wrap-viewport overflow-hidden touch-pan-y cursor-pointer select-none outline-none"
        style={{ height }}
        tabIndex={0}
        role="region"
        aria-label="Recap cards. Swipe, tap the left side to go back or the right side to go forward, or use the arrow keys."
        aria-roledescription="carousel"
        onClick={tap}
        onKeyDown={key}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(e) => up(e)}
        onPointerCancel={(e) => up(e, true)}
      >
        <div
          className={`wrap-track flex items-start ${drag === null ? 'wrap-track-settle' : ''}`}
          style={{ transform: `translate3d(calc(${-index * 100}% + ${drag ?? 0}px), 0, 0)` }}
        >
          {cards.map((c, i) => (
            <div key={c.key} data-story-slide data-active={i === index ? '' : undefined} className="shrink-0 w-full px-0.5 flex min-h-[var(--story-h)]">{c.node}</div>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="ghost" aria-label="Previous card" disabled={index === 0} onClick={() => go(index - 1)}><IconChevronLeft size={18} /></Button>
        <p className="flex-1 text-center text-xs text-muted tabular">{index + 1} / {cards.length}</p>
        <Button size="sm" variant="ghost" aria-label="Next card" disabled={index === last} onClick={() => go(index + 1)}><IconChevronRight size={18} /></Button>
      </div>
      {(onShare || onShareAll) && (
        <div className="grid grid-cols-2 gap-2">
          {onShareAll && <Button variant="primary" disabled={sharingAll} onClick={onShareAll}>{sharingAll ? 'Creating image…' : 'Share full recap'}</Button>}
          {onShare && (
            <Button className={onShareAll ? '' : 'col-span-2'} onClick={() => {
              const card = viewport.current?.querySelectorAll<HTMLElement>('[data-recap-card]')[index];
              if (card) onShare(card);
            }}>Share this card</Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Every card stacked into one tall poster, framed for sharing as a single image. */
export const RecapPoster = forwardRef<HTMLDivElement, { display: RecapDisplay }>(function RecapPoster({ display }, ref) {
  const cards = recapCards(display, { poster: true });
  return (
    <div ref={ref} className="wrap-poster wrap-static w-[420px] p-4 flex flex-col gap-3">
      <header className="flex items-center justify-between px-1 pt-1">
        <JimLogo className="h-8 w-auto" />
        <p className="text-[11px] font-extrabold uppercase tracking-[.14em] text-muted">{display.subtitle}</p>
      </header>
      {cards.map((c) => <div key={c.key}>{c.node}</div>)}
      <footer className="text-center text-xs text-muted py-2">Made with Jim</footer>
    </div>
  );
});
