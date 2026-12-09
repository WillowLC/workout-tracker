// Monthly recap / Year in Lifting as a row of swipeable cards. Functional
// styling only; everything arrives pre-formatted through props.
import { useRef, useState, type ReactNode } from 'react';
import type { Muscle } from '../domain/types';
import { MuscleMap, HeatLegend, VOLUME_LEGEND, type HeatLevel } from './MuscleMap';
import { Button } from './ui';
import { IconChevronLeft, IconChevronRight } from './icons';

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
  perSet?: CompareRow[];
  totals: CompareRow[];
  baselineNote?: string;
  comparison?: { volume: string; text: string };
  strength?: {
    counts?: { up: number; flat: number; down: number };
    median?: number;
    lifts: { name: string; detail: string; e1rm?: string; before?: string; pct?: number; allTime: boolean }[];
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
    under: { name: string; value: string }[];
    over: { name: string; value: string }[];
  };
  effort?: {
    zones: { label: string; hint: string; share: number; prevShare?: number }[];
    stats: { label: string; value: string }[];
  };
  favourites: { label: string; value: string }[];
  muscleLevels: Partial<Record<Muscle, HeatLevel>>;
  year?: {
    monthly: { label: string; value: number; text: string; workouts?: number }[];
    bestMonth?: string;
    topExercises: { name: string; sets: number }[];
    prTotal: number;
    vsYearAgo: { name: string; now: string; then?: string; pct?: number }[];
    lifetime?: { volume: string; text: string };
  };
}

export function ChangeBadge({ change, neutral = false, suffix = '%' }: { change?: number | null; neutral?: boolean; suffix?: string }) {
  if (change === undefined || change === null || !Number.isFinite(change)) return null;
  const rounded = Math.round(change);
  if (rounded === 0) return <span className="text-xs font-semibold tabular text-muted" aria-label="no change">0{suffix}</span>;
  const up = rounded > 0;
  const color = neutral ? 'text-muted' : up ? 'text-success' : 'text-danger';
  return (
    <span className={`text-xs font-semibold tabular whitespace-nowrap ${color}`} aria-label={`${up ? 'up' : 'down'} ${Math.abs(rounded)}${suffix === '%' ? '%' : ' points'} vs previous period`}>
      {up ? '▲' : '▼'} {Math.abs(rounded)}{suffix}
    </span>
  );
}

function StatGrid({ stats }: { stats: RecapStat[] }) {
  return (
    <dl className="grid grid-cols-2 gap-2">
      {stats.map((s) => (
        <div key={s.label} className="bg-surface-2 rounded p-3 flex flex-col gap-0.5 min-w-0">
          <dt className="text-xs text-muted">{s.label}</dt>
          <dd className="text-xl font-bold tabular truncate">{s.value}</dd>
          <ChangeBadge change={s.change} />
        </div>
      ))}
    </dl>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted uppercase font-semibold">{children}</p>;
}

/** Metric | previous | this | change. */
function CompareTable({ rows, caption, cur, prev }: { rows: CompareRow[]; caption?: string; cur?: string; prev?: string }) {
  return (
    <table className="w-full text-sm tabular">
      {caption && <caption className="text-left text-xs text-muted uppercase font-semibold pb-1">{caption}</caption>}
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
            <td className="text-right text-muted px-1 whitespace-nowrap">{r.prev}</td>
            <td className="text-right font-semibold px-1 whitespace-nowrap">{r.value}</td>
            <td className="text-right w-14"><ChangeBadge change={r.change} neutral={r.neutral} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Bars({ bars, height = 'h-24', label }: { bars: { label: string; value: number; text: string; sub?: string }[]; height?: string; label: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div className={`${height} flex items-end gap-1`} role="img" aria-label={`${label}: ${bars.map((b) => `${b.label} ${b.text}`).join(', ')}`}>
      {bars.map((b, i) => (
        <div key={i} className="flex-1 flex flex-col items-center gap-0.5 h-full justify-end min-w-0">
          {b.sub !== undefined && <span className="text-[10px] text-muted tabular">{b.sub}</span>}
          <span className="w-full rounded-t-sm" style={{ height: `${(b.value / max) * 100}%`, minHeight: b.value ? 2 : 0, background: 'var(--heat-3)' }} />
          <span className="text-[10px] text-muted tabular whitespace-nowrap">{b.label}</span>
        </div>
      ))}
    </div>
  );
}

function KeyValues({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
      {items.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="text-xs text-muted">{f.label}</dt>
          <dd className="font-semibold tabular">{f.value}</dd>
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

function RecapCard({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <article data-recap-card className="w-full h-full min-h-[440px] bg-surface border border-border rounded-lg p-5 flex flex-col gap-4">
      {title && <h3 className="text-xs font-bold uppercase tracking-[.08em] text-accent">{title}</h3>}
      {children}
    </article>
  );
}

export function recapCards(d: RecapDisplay): { key: string; node: ReactNode }[] {
  const cards: { key: string; node: ReactNode }[] = [];
  const add = (key: string, node: ReactNode) => cards.push({ key, node });

  add('intro', (
    <RecapCard>
      <div>
        <p className="text-sm text-muted">{d.subtitle}</p>
        <h2 className="text-[28px] leading-tight font-extrabold">{d.title}</h2>
        {d.partialNote && <p className="text-xs text-muted mt-1">{d.partialNote}</p>}
      </div>
      <StatGrid stats={d.headline} />
      {!!d.highlights?.length && (
        <ul className="flex flex-col gap-1.5 text-sm" aria-label="Highlights">
          {d.highlights.map((h) => (
            <li key={h.text} className="flex gap-2">
              <span aria-hidden className={`mt-[7px] w-1.5 h-1.5 shrink-0 rounded-full ${h.tone === 'up' ? 'bg-success' : 'bg-warning'}`} />
              <span>{h.text}</span>
            </li>
          ))}
        </ul>
      )}
    </RecapCard>
  ));

  if (d.perSession?.length) {
    add('relative', (
      <RecapCard title="Per session, per week">
        <CompareTable rows={d.perSession} caption="Per session" cur={d.curLabel} prev={d.prevLabel} />
        {d.perWeek && <CompareTable rows={d.perWeek} caption="Per week" />}
        {d.perSet && <CompareTable rows={d.perSet} caption="Intensity" />}
        {d.baselineNote && <p className="text-xs text-muted mt-auto">{d.baselineNote}</p>}
      </RecapCard>
    ));
  }

  if (d.strength) {
    const st = d.strength;
    add('strength', (
      <RecapCard title="Strength">
        {st.counts ? (
          <div>
            <p className="text-base">
              <b className="text-success tabular">{st.counts.up}</b> up · <b className="tabular">{st.counts.flat}</b> steady · <b className="text-danger tabular">{st.counts.down}</b> down
            </p>
            <p className="text-xs text-muted">Best estimated 1RM per lift vs {d.prevLabel ?? 'last time'} (or your last session before it).{st.median !== undefined && <> Typical change: <ChangeBadge change={st.median} /></>}</p>
          </div>
        ) : (
          <p className="text-sm text-muted">Nothing to compare yet: these are your first logged sessions of these lifts.</p>
        )}
        <ul className="flex flex-col gap-2.5">
          {st.lifts.map((l) => (
            <li key={l.name} className="flex justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold leading-snug">{l.name}</p>
                <p className="text-xs text-muted">{l.detail}</p>
              </div>
              <div className="text-right shrink-0">
                {l.e1rm && <p className="text-sm tabular">{l.before ? <span className="text-muted">{l.before} → </span> : null}<b>{l.e1rm}</b></p>}
                <p className="flex gap-1.5 justify-end items-center">
                  {l.allTime && <span className="text-[10px] font-bold uppercase text-pr">All-time best</span>}
                  <ChangeBadge change={l.pct} />
                </p>
              </div>
            </li>
          ))}
        </ul>
        {!st.lifts.length && <p className="text-sm text-muted">Log weighted lifts to see strength trends.</p>}
      </RecapCard>
    ));
  }

  add('totals', (
    <RecapCard title="Totals">
      <CompareTable rows={d.totals} cur={d.curLabel} prev={d.prevLabel} />
      {d.comparison && (
        <p className="text-base">
          <b className="tabular">{d.comparison.volume}</b> lifted: that’s <b>{d.comparison.text}</b>
          <span className="block text-xs text-muted">Weights are approx.</span>
        </p>
      )}
    </RecapCard>
  ));

  if (d.year) {
    const y = d.year;
    add('year', (
      <RecapCard title="Month by month">
        <div>
          <Label>Volume</Label>
          <Bars label="Volume by month" height="h-32" bars={y.monthly.map((m) => ({ ...m, sub: m.workouts ? String(m.workouts) : '' }))} />
          <p className="text-[11px] text-muted mt-1">Numbers above the bars: workouts.</p>
        </div>
        {y.bestMonth && <p className="text-sm">Best month: <b>{y.bestMonth}</b></p>}
        <div>
          <Label>Top exercises</Label>
          <ol className="text-sm flex flex-col gap-0.5 mt-1">
            {y.topExercises.map((e, i) => <li key={e.name} className="flex justify-between gap-2"><span className="truncate">{i + 1}. {e.name}</span><span className="text-muted tabular">{e.sets} sets</span></li>)}
          </ol>
        </div>
        <p className="text-sm"><b className="tabular">{y.prTotal}</b> PRs this year</p>
      </RecapCard>
    ));
    add('vs', (
      <RecapCard title="You vs a year ago">
        {y.vsYearAgo.length === 0 && <p className="text-sm text-muted">Log weighted lifts to compare.</p>}
        <p className="text-xs text-muted">Best estimated 1RM up to the end of the period vs 12 months earlier.</p>
        <ul className="flex flex-col gap-3">
          {y.vsYearAgo.map((v) => (
            <li key={v.name}>
              <p className="font-semibold">{v.name}</p>
              <p className="text-sm tabular">e1RM {v.then ?? 'new'} → <b>{v.now}</b> {v.pct !== undefined && <ChangeBadge change={v.pct} />}</p>
            </li>
          ))}
        </ul>
        {y.lifetime && (
          <p className="text-sm text-muted mt-auto">Lifetime: <b className="text-text tabular">{y.lifetime.volume}</b> ≈ {y.lifetime.text} (approx.)</p>
        )}
      </RecapCard>
    ));
  }

  add('prs', (
    <RecapCard title="Records">
      <p>
        <span className="text-4xl font-extrabold tabular">{d.prCount}</span> <span className="text-muted">new PR{d.prCount === 1 ? '' : 's'}</span>
        {d.records?.prevPrCount !== undefined && <span className="text-sm text-muted"> (vs {d.records.prevPrCount} in {d.prevLabel})</span>}
      </p>
      {d.records && d.prCount > 0 && (
        <>
          <KeyValues items={[...d.records.byKind, { label: 'Exercises with a PR', value: String(d.records.prExercises) }]} />
        </>
      )}
      {d.biggestJump && (
        <div>
          <Label>Biggest jump</Label>
          <p className="font-semibold">{d.biggestJump.exercise}</p>
          <p className="text-sm tabular">e1RM {d.biggestJump.from} → {d.biggestJump.to} <span className="text-success font-semibold">+{d.biggestJump.pct.toFixed(1)}%</span></p>
        </div>
      )}
      {d.heaviest && (
        <div>
          <Label>Heaviest set</Label>
          <p className="font-semibold">{d.heaviest.exercise}</p>
          <p className="text-sm tabular">{d.heaviest.set}</p>
        </div>
      )}
      {!!d.records?.newExercises.length && (
        <div>
          <Label>New exercises ({d.records.newExercises.length})</Label>
          <p className="text-sm">{d.records.newExercises.slice(0, 6).join(', ')}{d.records.newExercises.length > 6 ? ` and ${d.records.newExercises.length - 6} more` : ''}</p>
        </div>
      )}
    </RecapCard>
  ));

  if (d.consistency) {
    const c = d.consistency;
    add('consistency', (
      <RecapCard title="Consistency">
        <div>
          <Label>{c.barsLabel}</Label>
          <Bars label={c.barsLabel} bars={c.bars.map((b) => ({ ...b, sub: String(b.value) }))} />
        </div>
        <KeyValues items={c.stats} />
      </RecapCard>
    ));
  }

  if (d.balance) {
    const b = d.balance;
    add('balance', (
      <RecapCard title="Balance">
        <div>
          <Label>Share of sets by body part</Label>
          <ul className="flex flex-col gap-1.5 mt-1.5">
            {b.regions.map((r) => (
              <li key={r.label} className="grid grid-cols-[72px_1fr_44px_56px] items-center gap-2 text-sm">
                <span>{r.label}</span>
                <span className="h-2 rounded-full bg-surface-2 overflow-hidden" aria-hidden><span className="block h-full rounded-full" style={{ width: `${r.share * 100}%`, background: 'var(--heat-3)' }} /></span>
                <span className="text-right tabular font-semibold">{Math.round(r.share * 100)}%</span>
                <span className="text-right"><ChangeBadge change={r.delta} neutral suffix=" pts" /></span>
              </li>
            ))}
          </ul>
        </div>
        {b.ratios.length > 0 && (
          <dl className="flex flex-col gap-1.5">
            {b.ratios.map((r) => (
              <div key={r.label}>
                <div className="flex justify-between text-sm"><dt>{r.label}</dt><dd className="font-semibold tabular">{r.value}</dd></div>
                <p className="text-[11px] text-muted">{r.hint}</p>
              </div>
            ))}
          </dl>
        )}
        {b.under.length > 0 && <MuscleList title="Below your weekly target" items={b.under} />}
        {b.over.length > 0 && <MuscleList title="Above your weekly target" items={b.over} />}
      </RecapCard>
    ));
  }

  if (d.effort) {
    const e = d.effort;
    add('effort', (
      <RecapCard title="Effort">
        {e.zones.length > 0 && (
          <div>
            <Label>Weighted sets by rep range</Label>
            <div className="flex h-3 rounded-full overflow-hidden mt-1.5" aria-hidden>
              {e.zones.map((z, i) => <span key={z.label} style={{ width: `${z.share * 100}%`, background: `var(--heat-${4 - i})` }} />)}
            </div>
            <ul className="flex flex-col gap-1 mt-2 text-sm">
              {e.zones.map((z, i) => (
                <li key={z.label} className="flex items-center gap-2">
                  <span aria-hidden className="w-2.5 h-2.5 rounded-sm" style={{ background: `var(--heat-${4 - i})` }} />
                  <span className="flex-1">{z.label} <span className="text-muted">{z.hint}</span></span>
                  <span className="font-semibold tabular">{Math.round(z.share * 100)}%</span>
                  <span className="w-14 text-right"><ChangeBadge change={z.prevShare !== undefined ? (z.share - z.prevShare) * 100 : undefined} neutral suffix=" pts" /></span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <KeyValues items={e.stats} />
      </RecapCard>
    ));
  }

  add('habits', (
    <RecapCard title="Your habits">
      <dl className="flex flex-col gap-3">
        {d.favourites.map((f) => (
          <div key={f.label}>
            <dt className="text-xs text-muted uppercase font-semibold">{f.label}</dt>
            <dd className="font-semibold">{f.value}</dd>
          </div>
        ))}
      </dl>
    </RecapCard>
  ));

  add('muscles', (
    <RecapCard title="Muscles trained">
      <MuscleMap levels={d.muscleLevels} height={260} />
      <HeatLegend labels={VOLUME_LEGEND} />
      <p className="text-xs text-muted text-center">Average weekly sets vs your target.</p>
    </RecapCard>
  ));
  return cards;
}

/** Horizontally swipeable recap cards with dots and a Share button for the current card. */
export function RecapCards({ display, onShare }: { display: RecapDisplay; onShare?: (card: HTMLElement) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const cards = recapCards(display);
  const go = (i: number) => {
    const el = scroller.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };
  return (
    <div className="flex flex-col gap-3">
      <div
        ref={scroller}
        className="flex overflow-x-auto snap-x snap-mandatory gap-0 [scrollbar-width:none]"
        onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
        aria-roledescription="carousel"
      >
        {cards.map((c) => <div key={c.key} className="snap-center shrink-0 w-full px-0.5">{c.node}</div>)}
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="ghost" aria-label="Previous card" disabled={index === 0} onClick={() => go(index - 1)}><IconChevronLeft size={18} /></Button>
        <div className="flex-1 flex justify-center gap-1.5" aria-label={`Card ${index + 1} of ${cards.length}`}>
          {cards.map((c, i) => (
            <button key={c.key} type="button" aria-label={`Card ${i + 1}`} onClick={() => go(i)} className={`w-2 h-2 rounded-full ${i === index ? 'bg-accent' : 'bg-border-strong'}`} />
          ))}
        </div>
        <Button size="sm" variant="ghost" aria-label="Next card" disabled={index === cards.length - 1} onClick={() => go(index + 1)}><IconChevronRight size={18} /></Button>
      </div>
      {onShare && (
        <Button onClick={() => {
          const card = scroller.current?.querySelectorAll<HTMLElement>('[data-recap-card]')[index];
          if (card) onShare(card);
        }}>Share this card</Button>
      )}
    </div>
  );
}
