// "What works for you" visuals (Phase 11). Everything comes in as props; the
// words come from lib/insightsDisplay, so the gallery matches the app.
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Settings } from '../domain/types';
import { isTestedInsight, type Insight, type InsightAction, type TestedInsight } from '../lib/analysis/insights';
import {
  HIGH_REP_MISMATCH_INTRO, SUSPECT_INTRO, UNRELIABLE_INTRO, adoptLabel, highRepMismatchText, adoptSummary, adoptedText, basedOnText, binUnit, chartBins, chartCaption, chartText, comebackLines,
  droppedWindowsText, evidenceLines, isAdopted, skippedSessionsText, strengthLabel, suspectLine, unreliableLiftText, type LearningItem,
} from '../lib/insightsDisplay';
import { Button, Sheet } from './ui';
import { IconCheckCircle, IconChevronDown, IconChevronUp, IconHide, IconShow } from './icons';

type Targets = Pick<Settings, 'weeklySetTarget' | 'muscleTargets'>;

/** Strength in words with an icon or outline, never colour alone. */
export function StrengthBadge({ insight }: { insight: Insight }) {
  const label = strengthLabel(insight);
  if (insight.kind !== 'comeback' && insight.strength === 'strong') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-accent text-accent-contrast px-2 h-6 text-xs font-semibold">
        <IconCheckCircle size={14} />{label}
      </span>
    );
  }
  return <span className="inline-flex items-center rounded-full border border-border-strong text-secondary px-2 h-6 text-xs font-semibold">{label}</span>;
}

/** Bin medians as horizontal bars from a zero line, n under each label; the text equivalent is read instead. */
export function BinChart({ insight }: { insight: TestedInsight }) {
  const bins = chartBins(insight);
  const lo = Math.min(0, ...bins.map((b) => b.median));
  const hi = Math.max(0, ...bins.map((b) => b.median));
  const span = hi - lo || 1;
  const zero = ((0 - lo) / span) * 100;
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-xs text-muted">{chartCaption(insight)}</figcaption>
      <p className="sr-only">{chartText(insight)}</p>
      <div aria-hidden className="flex flex-col gap-2">
        {bins.map((b) => {
          const from = Math.min(zero, ((b.median - lo) / span) * 100);
          const width = Math.max(1.5, Math.abs(b.median) / span * 100);
          return (
            <div key={b.label} className="grid grid-cols-[minmax(0,38%)_1fr_auto] items-center gap-2">
              <div className="min-w-0">
                <div className={`text-[13px] leading-4 break-words ${b.best ? 'font-semibold text-text' : 'text-secondary'}`}>{b.label}</div>
                <div className="text-[11px] leading-4 text-muted tabular">{binUnit(insight, b.n)}</div>
              </div>
              <div className="relative h-3 rounded-full bg-surface-2">
                <div className="absolute inset-y-[-3px] w-px bg-border-strong" style={{ left: `${zero}%` }} />
                <div className={`absolute inset-y-0 rounded-full ${b.best ? 'bg-accent' : 'bg-border-strong'}`} style={{ left: `${from}%`, width: `${width}%` }} />
              </div>
              <div className={`text-[13px] tabular text-right min-w-[3.5rem] ${b.best ? 'font-semibold' : 'text-secondary'}`}>
                {b.value}{b.best && <span className="block text-[11px] leading-3 font-semibold text-accent">Best</span>}
              </div>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

function Lines({ lines }: { lines: string[] }) {
  return <ul className="flex flex-col gap-1.5 list-disc pl-4 marker:text-muted">{lines.map((l) => <li key={l}>{l}</li>)}</ul>;
}

/** "How we worked this out": the numbers in plain language, then what was left out and why. */
export function InsightEvidence({ insight, names, unit }: { insight: Insight; names: (exerciseId: string) => string; unit: Settings['unit'] }) {
  const ex = insight.excluded;
  const dropped = droppedWindowsText(isTestedInsight(insight) ? ex.windowsDropped.filter((d) => !d.exerciseId || !insight.exerciseId || d.exerciseId === insight.exerciseId) : []);
  const skipped = skippedSessionsText(ex.sessionsSkipped);
  const unreliable = ex.unreliableLifts.map((l) => unreliableLiftText(names(l.exerciseId), l.medianWorkingReps));
  const mismatch = (ex.highRepMismatch ?? []).map((m) => highRepMismatchText(names(m.exerciseId), m));
  const comeback = comebackLines(insight);
  return (
    <div className="flex flex-col gap-3 text-[13px] leading-5 text-secondary">
      {isTestedInsight(insight) ? <Lines lines={evidenceLines(insight)} /> : (
        <>
          <Lines lines={comeback.summary} />
          <div>
            <p className="font-semibold text-text">Each break</p>
            <Lines lines={comeback.breaks} />
          </div>
        </>
      )}
      {(dropped || skipped || unreliable.length > 0 || mismatch.length > 0 || ex.suspects.length > 0) && (
        <div className="flex flex-col gap-2">
          <p className="font-semibold text-text">What was left out</p>
          {dropped && <p>{dropped}</p>}
          {skipped && <p>{skipped}</p>}
          {unreliable.length > 0 && <p>{UNRELIABLE_INTRO} {unreliable.join(', ')}.</p>}
          {mismatch.length > 0 && (
            <div>
              <p>{HIGH_REP_MISMATCH_INTRO}</p>
              <Lines lines={mismatch.map((l) => `${l}.`)} />
            </div>
          )}
          {ex.suspects.length > 0 && (
            <div>
              <p>{SUSPECT_INTRO}</p>
              <ul className="flex flex-col">
                {ex.suspects.map((s) => {
                  const line = suspectLine(s, names(s.exerciseId), unit);
                  return (
                    <li key={`${s.workoutId}:${s.setId}`}>
                      <Link to={`/history/${s.workoutId}`} className="min-h-[44px] flex items-center underline underline-offset-2 text-text">{line.text}</Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function InsightCard({ insight, names, unit, targets, onAdopt, onHide, defaultOpen = false }: {
  insight: Insight;
  names: (exerciseId: string) => string;
  unit: Settings['unit'];
  /** Current weekly set targets (for the adopt button). */
  targets: Targets;
  onAdopt?: (a: InsightAction) => void;
  onHide: () => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const action = isTestedInsight(insight) ? insight.action : undefined;
  const adopted = action && isAdopted(action, targets) ? adoptedText(action) : undefined;
  return (
    <article aria-labelledby={`${id}-t`} className="rounded-lg bg-surface border border-border p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <h3 id={`${id}-t`} className="text-[11px] font-bold tracking-[0.12em] uppercase text-muted pt-1 min-w-0 break-words">{insight.title}</h3>
        <StrengthBadge insight={insight} />
      </div>
      <p className="text-[17px] leading-6 font-semibold tabular text-pretty">{insight.sentence}</p>
      <p className="text-xs text-muted tabular">{basedOnText(insight)}</p>
      {isTestedInsight(insight) && <BinChart insight={insight} />}
      {action && (adopted
        ? <p className="text-sm text-secondary flex items-center gap-1.5"><IconCheckCircle size={16} className="text-accent" />{adopted}</p>
        : onAdopt && <Button variant="primary" className="self-start text-left" onClick={() => onAdopt(action)}>{adoptLabel(action)}</Button>)}
      <div className="flex flex-col">
        <button type="button" aria-expanded={open} aria-controls={`${id}-e`} onClick={() => setOpen(!open)}
          className="min-h-[44px] -mx-1 px-1 flex items-center justify-between gap-2 text-sm font-medium text-text rounded">
          How we worked this out
          {open ? <IconChevronUp size={18} className="text-muted" /> : <IconChevronDown size={18} className="text-muted" />}
        </button>
        {open && <div id={`${id}-e`} className="pt-1 pb-2"><InsightEvidence insight={insight} names={names} unit={unit} /></div>}
      </div>
      <div className="flex justify-end -mb-2 -mr-2">
        <Button variant="ghost" size="md" onClick={onHide} className="flex items-center gap-1.5 text-secondary" aria-label={`Hide this: ${insight.title}`}>
          <IconHide size={18} />Hide this
        </Button>
      </div>
    </article>
  );
}

/** "Still learning": what each kind needs, with a bar for how far along it is. */
export function StillLearning({ items }: { items: LearningItem[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="still-learning" className="flex flex-col gap-2">
      <h2 id="still-learning" className="text-[11px] font-bold tracking-[0.12em] uppercase text-muted">Still learning</h2>
      <ul className="rounded-lg bg-surface border border-border divide-y divide-border">
        {items.map((it) => (
          <li key={it.kind} className="p-4 flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold">{it.heading}</span>
              <span className="text-xs text-muted tabular">{Math.min(it.have, it.need)} of {it.need}</span>
            </div>
            <div role="progressbar" aria-label={`${it.heading}: ${Math.min(it.have, it.need)} of ${it.need}`} aria-valuemin={0} aria-valuemax={it.need} aria-valuenow={Math.min(it.have, it.need)}
              className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(it.progress * 100)}%` }} />
            </div>
            <p className="text-[13px] leading-5 text-secondary tabular">{it.text}{it.eta ? ` ${it.eta}` : ''}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Show hidden (2)": a disclosure with each hidden insight and a Show again button. */
export function HiddenList({ items, onShow, defaultOpen = false }: { items: { id: string; title: string; sentence: string }[]; onShow: (id: string) => void; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <Button variant="secondary" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex items-center justify-center gap-2">
        {open ? <IconChevronUp size={18} /> : <IconChevronDown size={18} />}{open ? 'Hide the hidden list' : `Show hidden (${items.length})`}
      </Button>
      {open && (
        <ul id={id} className="rounded-lg bg-surface border border-border divide-y divide-border">
          {items.map((it) => (
            <li key={it.id} className="p-3 pl-4 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold break-words">{it.title}</p>
                <p className="text-xs text-muted tabular line-clamp-2">{it.sentence}</p>
              </div>
              <Button variant="ghost" onClick={() => onShow(it.id)} className="flex-none flex items-center gap-1.5" aria-label={`Show again: ${it.title}`}>
                <IconShow size={18} />Show again
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A quiet placeholder while the insights are computed. */
export function InsightsSkeleton() {
  const block = 'rounded bg-surface-2 motion-safe:animate-pulse';
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <p role="status" className="sr-only">Working out your patterns</p>
      {[0, 1].map((k) => (
        <div key={k} aria-hidden className="rounded-lg bg-surface border border-border p-4 flex flex-col gap-3">
          <div className={`${block} h-3 w-1/3`} />
          <div className={`${block} h-5 w-full`} />
          <div className={`${block} h-5 w-4/5`} />
          <div className={`${block} h-3 w-1/2`} />
          <div className={`${block} h-16 w-full`} />
        </div>
      ))}
    </div>
  );
}

/** Confirm before changing the weekly set target; the screen offers Undo afterwards. */
export function AdoptTargetSheet({ action, targets, onConfirm, onClose }: { action?: InsightAction; targets: Targets; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet open={!!action} title="Change your weekly target?" onClose={onClose}
      footer={<><Button variant="ghost" className="flex-1" onClick={onClose}>Cancel</Button><Button variant="primary" className="flex-1" onClick={onConfirm}>Use {action?.min}–{action?.max}</Button></>}>
      {action && (
        <div className="flex flex-col gap-2 text-sm">
          {adoptSummary(action, targets).map((l) => <p key={l} className="tabular">{l}</p>)}
          <p className="text-secondary">The Muscles view and your weekly sets use it from now on. You can change it any time in Settings.</p>
        </div>
      )}
    </Sheet>
  );
}
