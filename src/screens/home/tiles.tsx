// The Workout tab tiles. Each tile reads what it needs from the store and
// renders nothing when it has nothing to say (a placeholder while customising,
// so it can still be moved or removed).
import { useId, useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Template } from '../../domain/types';
import type { TileKind, TileSize } from '../../domain/homeLayout';
import { useAppStore } from '../../store/appStore';
import { useUiStore } from '../../store/uiStore';
import { useExerciseMap, useTrackingOf } from '../../store/selectors';
import { sortedExercises } from '../../domain/superset';
import { cycleSlots, folderMode, whenLabel, type DaySuggestion } from '../../domain/schedule';
import { groupTemplatesByFolder, patchFolderInfo, weekdayIndex, WEEK_DAYS } from '../../domain/templates';
import { DAY_MS, MUSCLE_LABELS, monthPeriod, muscleSets, weekPeriod, weeklyRows } from '../../domain/muscles';
import { dueRecaps, recapKey } from '../../domain/recap';
import { hasLoadVolume, completedSetCount, workoutVolume } from '../../domain/records';
import { monthlyLiftTrend, summarize, topTrendLifts } from '../../domain/trends';
import { averageIntensity, formatIntensity, intensityLabel, intensityOf } from '../../domain/intensity';
import { recentWeeks, workoutsByDay } from '../../domain/history';
import { formatDayRange, isoDay, noteLabel, notesOn } from '../../domain/dayNotes';
import { workoutDurationMs } from '../../domain/duration';
import { comparisonPhrase, pickComparison, seededRng } from '../../domain/volumeComparison';
import { INSPIRATIONS } from '../../domain/inspiration';
import { toDisplayWeight } from '../../domain/units';
import {
  compactWeight, formatTrainingTime, mostRested, pushPullBalance, pushPullSets, timeTrained, usualStart, weekDays, weekStreak, weeklyVolumes,
} from '../../domain/homeStats';
import { daysAgo, formatDate, formatKg, formatPR } from '../../lib/format';
import { exportJsonBackup } from '../../lib/backupActions';
import {
  IconAlert, IconArrowDown, IconArrowRight, IconArrowUp, IconBulb, IconChevronDown, IconChevronRight, IconClose, IconDownload,
  IconLocation, IconPlus, IconQuote, IconReorder, IconTrophy,
} from '../../components/icons';
import { TILE_INFO } from './tileInfo';
import type { BodyweightEntry, Settings } from '../../domain/types';
import { bodyweightChange, latestEntry } from '../../domain/bodyweight';
import { isoToNoon } from '../../domain/dayNotes';
import { BodyweightSpark, ChangeLine } from '../../components/Bodyweight';
import { IconScale } from '../../components/icons';
import { isTestedInsight, type Insight } from '../../lib/analysis/insights';
import { strengthLabel, tileBasedOnText, topInsight } from '../../lib/insightsDisplay';
import { useInsights } from '../../lib/insightsCache';
import { isInsightHidden } from '../../domain/hiddenInsights';

/** What the home screen shares with its tiles. */
export interface HomeCtx {
  now: number;
  editing: boolean;
  /** Today's workout in the folder you follow. */
  suggestion?: DaySuggestion;
  byId: Map<string, Template>;
  lastPerformed: Map<string, number>;
  plateaus: { exerciseId: string; weeks: number }[];
  openPreview: (t: Template) => void;
  start: (t?: Template) => void;
  openPlateau: (exerciseId: string) => void;
  openGym: () => void;
  /** Open the quick bodyweight entry sheet. */
  openBodyweight: () => void;
  openReorder: () => void;
}

export interface TileProps {
  size: TileSize;
  ctx: HomeCtx;
}

// ---------------------------------------------------------------------------
// Building blocks

const big = 'font-display font-bold tracking-[-0.04em] tabular';

/**
 * A tile: an eyebrow heading, content, and (optionally) the whole tile as one
 * button. Controls inside the content sit above that button.
 */
export function TileCard({ title, aside, onOpen, openLabel, tone = 'plain', compact, className = '', children }: {
  title: ReactNode;
  aside?: ReactNode;
  onOpen?: () => void;
  openLabel?: string;
  tone?: 'plain' | 'tint' | 'dashed';
  compact?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const id = useId();
  const bg = tone === 'tint' ? 'bg-accent-soft' : tone === 'dashed' ? 'border-[1.5px] border-dashed border-border-strong' : 'bg-surface';
  return (
    <section aria-labelledby={id} className={`relative h-full rounded-tile p-4 flex flex-col gap-3 ${compact ? 'min-h-[132px]' : 'min-h-[168px]'} ${bg} ${className}`}>
      {onOpen && <button type="button" onClick={onOpen} aria-label={openLabel} className="absolute inset-0 w-full rounded-tile" />}
      <div className="relative pointer-events-none flex items-center justify-between gap-2 min-h-[16px]">
        <h2 id={id} className={`text-[11px] font-bold tracking-[0.12em] uppercase truncate ${tone === 'tint' ? 'text-accent' : 'text-muted'}`}>{title}</h2>
        {aside}
      </div>
      <div className="relative pointer-events-none flex-1 flex flex-col justify-between gap-3 min-w-0">{children}</div>
    </section>
  );
}

/** Shown in place of a tile with nothing to show, only while customising. */
function Placeholder({ kind, note }: { kind: TileKind; note: string }) {
  return (
    <TileCard title={TILE_INFO[kind].name} tone="dashed">
      <span className="text-muted">{TILE_INFO[kind].icon}</span>
      <p className="text-xs text-muted">{note}</p>
    </TileCard>
  );
}

const Muted = ({ children, className = '' }: { children: ReactNode; className?: string }) => <span className={`text-sm text-muted ${className}`}>{children}</span>;
const Chevron = () => <IconChevronRight size={16} className="text-muted" />;

function exerciseSummary(t: Template): string {
  const ex = sortedExercises(t);
  const sets = ex.reduce((a, e) => a + e.sets.length, 0);
  return `${ex.length} exercise${ex.length === 1 ? '' : 's'} · ${sets} set${sets === 1 ? '' : 's'}`;
}

// ---------------------------------------------------------------------------
// Today (hero)

export function TodayTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const exMap = useExerciseMap();
  const active = useAppStore((s) => s.active);
  const { suggestion: s, byId, now } = ctx;
  const date = formatDate(now, { weekday: 'short', day: 'numeric', month: 'short' });

  if (active) {
    const done = active.exercises.reduce((a, e) => a + e.sets.filter((x) => x.completed).length, 0);
    return (
      <Hero eyebrow="In progress" date={date} title={active.name} sub={`Started ${new Date(active.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · ${done} set${done === 1 ? '' : 's'} done`}
        action={`Resume “${active.name}”`} onAction={() => navigate('/workout')} />
    );
  }
  const todayT = s && !s.doneToday && s.templateId ? byId.get(s.templateId) : undefined;
  const nextT = s?.next ? byId.get(s.next.templateId) : undefined;
  if (todayT) {
    const last = ctx.lastPerformed.get(todayT.id);
    const ex = sortedExercises(todayT);
    return (
      <Hero eyebrow={`Today · ${s!.folder || 'Templates'}`} date={date} title={todayT.name}
        sub={`${exerciseSummary(todayT)} · ${last ? `last done ${daysAgo(last, now).toLowerCase()}` : 'first time'}`}
        onOpen={() => ctx.openPreview(todayT)} openLabel={`Preview ${todayT.name}`}
        action={`Start ${todayT.name}`} onAction={() => ctx.start(todayT)}
      >
        {ex.length > 0 && (
          <ol className="mt-4 flex flex-col">
            {ex.slice(0, 6).map((te) => (
              <li key={te.order} className="flex items-center justify-between gap-3 h-9 border-t text-[15px] font-medium" style={{ borderColor: 'color-mix(in srgb, currentColor 20%, transparent)' }}>
                <span className="truncate">{exMap.get(te.exerciseId)?.name ?? 'Unknown'}</span>
                <span className="shrink-0 text-[13px] opacity-80">{te.sets.length} set{te.sets.length === 1 ? '' : 's'}</span>
              </li>
            ))}
            {ex.length > 6 && <li className="h-9 flex items-center text-[13px] opacity-80 border-t" style={{ borderColor: 'color-mix(in srgb, currentColor 20%, transparent)' }}>and {ex.length - 6} more</li>}
          </ol>
        )}
      </Hero>
    );
  }
  if (s && nextT) {
    const doneT = s.doneToday && s.templateId ? byId.get(s.templateId) : undefined;
    return (
      <Hero calm eyebrow={`${doneT ? 'Done today' : 'Rest day'} · ${s.folder || 'Templates'}`} date={date}
        title={doneT ? `${doneT.name} done` : 'Rest day'} sub={`Next: ${nextT.name} · ${whenLabel(s.next!.inDays, now)}`}
        onOpen={() => ctx.openPreview(nextT)} openLabel={`Preview ${nextT.name}`}
        action={doneT ? `Start ${nextT.name}` : `Start ${nextT.name} anyway`} onAction={() => ctx.start(nextT)} />
    );
  }
  return (
    <Hero calm eyebrow="Today" date={date} title="Ready when you are"
      sub={byId.size ? 'Pick a template below, or give a folder a weekly plan or cycle and today’s workout shows here.' : 'Start an empty workout below, or make a template for workouts you repeat.'} />
  );
}

function Hero({ eyebrow, date, title, sub, action, onAction, onOpen, openLabel, calm, children }: {
  eyebrow: string; date: string; title: string; sub: string;
  action?: string; onAction?: () => void; onOpen?: () => void; openLabel?: string; calm?: boolean; children?: ReactNode;
}) {
  const id = useId();
  const size = title.length <= 12 ? 'text-[56px] min-[380px]:text-[64px]' : title.length <= 20 ? 'text-[44px]' : 'text-[34px]';
  return (
    <section aria-labelledby={id} className={`relative rounded-hero p-[22px] flex flex-col ${calm ? 'bg-surface text-text' : 'bg-accent text-accent-contrast'}`}>
      {onOpen && <button type="button" onClick={onOpen} aria-label={openLabel} className="absolute inset-0 w-full rounded-hero" />}
      <div className="relative pointer-events-none flex flex-col">
        <p className={`flex justify-between gap-2 text-xs font-bold tracking-[0.1em] uppercase ${calm ? 'text-accent' : 'opacity-80'}`}>
          <span className="truncate">{eyebrow}</span><span className="shrink-0">{date}</span>
        </p>
        <h2 id={id} className={`mt-2.5 font-display font-bold leading-none tracking-[-0.04em] [overflow-wrap:anywhere] ${calm ? 'text-[34px]' : size}`}>{title}</h2>
        <p className={`mt-2 text-sm leading-5 ${calm ? 'text-muted' : 'opacity-85'}`}>{sub}</p>
        {children}
      </div>
      {action && onAction && (
        <button type="button" onClick={onAction}
          className={`relative mt-[18px] h-[60px] rounded-[18px] flex items-center justify-between gap-3 pl-[22px] pr-5 font-display font-semibold text-[19px] text-left ${calm ? 'bg-surface-2 text-text' : 'bg-accent-contrast text-accent'}`}>
          <span className="truncate">{action}</span><IconArrowRight className="shrink-0" />
        </button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Small stat tiles

export function WeekTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const days = useMemo(() => weekDays(workouts, ctx.now), [workouts, ctx.now]);
  const count = workouts.filter((w) => w.finishedAt !== undefined && w.startedAt >= weekPeriod(ctx.now).start && w.startedAt <= ctx.now).length;
  const desc = days.map((d, i) => `${WEEK_DAYS[i]}: ${d.trained ? 'trained' : d.future ? 'ahead' : d.today ? 'today' : 'rest'}`).join(', ');
  return (
    <TileCard title="This week" onOpen={() => navigate('/history/calendar')} openLabel="Open calendar">
      <span className="flex items-baseline gap-1.5"><span className={`${big} text-[60px] leading-[0.9]`}>{count}</span><Muted>workout{count === 1 ? '' : 's'}</Muted></span>
      <span role="img" aria-label={desc} className="grid grid-cols-7 gap-1">
        {days.map((d, i) => (
          <span key={d.start} className="flex flex-col items-center gap-1.5">
            <span className={`w-4 h-4 rounded-full box-border ${d.trained ? 'bg-accent' : d.today ? 'border-2 border-accent' : d.future ? 'border-[1.5px] border-dashed border-border-strong' : 'bg-surface-2'} ${d.trained && d.today ? 'ring-2 ring-accent-line ring-offset-2 ring-offset-surface' : ''}`} />
            <span className={`text-[11px] ${d.today ? 'font-bold text-accent' : 'text-muted'}`}>{WEEK_DAYS[i][0]}</span>
          </span>
        ))}
      </span>
    </TileCard>
  );
}

export function StreakTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const st = useMemo(() => weekStreak(workouts, ctx.now), [workouts, ctx.now]);
  return (
    <TileCard title="Week streak" onOpen={() => navigate('/history/calendar')} openLabel="Open calendar">
      <span className="flex items-baseline gap-1.5"><span className={`${big} text-[60px] leading-[0.9]`}>{st.weeks}</span><Muted>week{st.weeks === 1 ? '' : 's'}</Muted></span>
      <span role="img" aria-label={`Trained in ${st.recent.filter(Boolean).length} of the last ${st.recent.length} weeks${st.thisWeek ? ', including this week' : ''}`} className="grid grid-cols-7 gap-[5px]">
        {st.recent.map((t, i) => {
          const current = i === st.recent.length - 1;
          return <span key={i} className={`h-3.5 rounded-[4px] box-border ${current ? (t ? 'bg-accent' : 'border-[1.5px] border-dashed border-accent-line') : t ? 'bg-heat-2' : 'bg-surface-2'}`} />;
        })}
      </span>
    </TileCard>
  );
}

export function RecapTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const dismissed = useAppStore((s) => s.meta.dismissedRecaps);
  const dismissRecap = useAppStore((s) => s.dismissRecap);
  const r = useMemo(() => dueRecaps(workouts, ctx.now, dismissed)[0], [workouts, ctx.now, dismissed]);
  if (!r) return ctx.editing ? <Placeholder kind="recap" note="Shows when a monthly or yearly recap is ready." /> : null;
  return (
    <TileCard tone="tint" title="Recap ready" onOpen={() => navigate(`/history/recaps/${recapKey(r.ref)}`)} openLabel={`Open ${r.title}`}
      aside={<button type="button" aria-label={`Dismiss ${r.title}`} onClick={() => void dismissRecap(r.dismissKey)} className="pointer-events-auto -m-3 w-11 h-11 flex items-center justify-center text-muted"><IconClose size={18} /></button>}>
      <span className="w-9 h-9 rounded-full bg-accent text-accent-contrast flex items-center justify-center"><IconBulb size={20} /></span>
      <span className="font-display font-semibold text-xl leading-tight tracking-[-0.02em]">{r.title}</span>
    </TileCard>
  );
}

export function PRsTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const prs = useAppStore((s) => s.personalRecords);
  const unit = useAppStore((s) => s.settings.unit);
  const exMap = useExerciseMap();
  const d = new Date(ctx.now);
  const month = monthPeriod(d.getFullYear(), d.getMonth());
  const inMonth = prs.filter((p) => p.date >= month.start && p.date < month.end);
  const latest = [...inMonth].sort((a, b) => b.date - a.date || (a.kind === 'weight' ? -1 : 1))[0];
  const ex = latest && exMap.get(latest.exerciseId);
  return (
    <TileCard title={`PRs in ${formatDate(ctx.now, { month: 'short' })}`} aside={<IconTrophy size={20} className="text-accent" />} onOpen={() => navigate('/history/records')} openLabel="Open records">
      <span className="flex items-baseline gap-1.5"><span className={`${big} text-[60px] leading-[0.9]`}>{inMonth.length}</span><Muted>record{inMonth.length === 1 ? '' : 's'}</Muted></span>
      {latest && ex ? (
        <span className="flex flex-col gap-0.5 min-w-0">
          <span className="text-xs text-muted truncate">Latest · {ex.name}</span>
          <span className="text-[15px] font-semibold text-accent truncate">{formatPR(latest, ex.trackingType, unit).value}</span>
        </span>
      ) : <span className="text-xs text-muted">None yet this month</span>}
    </TileCard>
  );
}

export function SetsTile({ size, ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const settings = useAppStore((s) => s.settings);
  const exMap = useExerciseMap();
  const rows = useMemo(
    () => weeklyRows(muscleSets(workouts, exMap, settings.countWarmupsInStats, weekPeriod(ctx.now)), settings).filter((r) => r.sets > 0).sort((a, b) => b.sets - a.sets),
    [workouts, exMap, settings, ctx.now],
  );
  const wide = size === 'wide';
  const shown = rows.slice(0, wide ? 6 : 4);
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  const t = settings.weeklySetTarget;
  return (
    <TileCard title="Sets this week" onOpen={() => navigate('/history?view=muscles')} openLabel="Open muscles"
      aside={<span className="flex items-center gap-0.5 text-[13px] font-semibold text-accent shrink-0">{wide ? `Target ${t.min}–${t.max}` : 'Muscles'}<IconChevronRight size={16} /></span>}>
      {shown.length === 0 && <Muted>No sets logged this week yet.</Muted>}
      <div className={`grid ${wide ? 'grid-cols-2 gap-x-5' : 'grid-cols-1'} gap-y-3`}>
        {shown.map((r) => {
          const scale = Math.max(r.target.max, r.sets);
          const color = r.status === 'in' ? 'var(--color-accent)' : r.status === 'over' ? 'var(--heat-4)' : 'var(--heat-2)';
          return (
            <div key={r.muscle} data-status={r.status} className="flex flex-col gap-1.5 min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium truncate">{MUSCLE_LABELS[r.muscle]}</span>
                <span className={`font-display font-semibold text-lg leading-none tabular ${r.status === 'under' ? 'text-muted' : ''}`}>
                  {fmt(r.sets)}<span className="sr-only"> sets, target {r.target.min} to {r.target.max}, {r.status === 'in' ? 'in range' : r.status === 'over' ? 'over target' : 'under target'}</span>
                </span>
              </div>
              <div aria-hidden className="relative h-1.5 rounded-full bg-surface-2">
                <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, (r.sets / scale) * 100)}%`, background: color }} />
                <div className="absolute -inset-y-[3px] w-0.5 bg-border-strong" style={{ left: `${(r.target.min / scale) * 100}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      {rows.length > shown.length && <span className="text-xs text-muted">and {rows.length - shown.length} more</span>}
    </TileCard>
  );
}

export function RestedTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const exMap = useExerciseMap();
  const list = useMemo(() => mostRested(workouts, exMap, ctx.now, 3), [workouts, exMap, ctx.now]);
  const todayT = ctx.suggestion && !ctx.suggestion.doneToday && ctx.suggestion.templateId ? ctx.byId.get(ctx.suggestion.templateId) : undefined;
  const match = useMemo(() => {
    if (!todayT) return false;
    const hit = new Set(sortedExercises(todayT).flatMap((te) => exMap.get(te.exerciseId)?.primaryMuscles ?? []));
    return list.some((g) => g.muscles.some((m) => hit.has(m)));
  }, [todayT, exMap, list]);
  if (!list.length) return ctx.editing ? <Placeholder kind="rested" note="Shows once you’ve trained in the last 4 weeks." /> : null;
  return (
    <TileCard title="Most rested" onOpen={() => navigate('/history?view=muscles')} openLabel="Open muscles">
      <span className="flex flex-col">
        {list.map((g) => (
          <span key={g.label} className="flex items-center justify-between gap-2 h-6 text-sm">
            <span className="truncate">{g.label}</span>
            <span className="text-[13px] text-muted shrink-0">{g.days === 0 ? 'today' : `${g.days} day${g.days === 1 ? '' : 's'}`}</span>
          </span>
        ))}
      </span>
      {match && todayT && <span className="text-xs font-semibold text-accent line-clamp-2">Good match for {todayT.name} today</span>}
    </TileCard>
  );
}

export function GymTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const gyms = useAppStore((s) => s.gyms);
  const currentId = useAppStore((s) => s.settings.currentGymId);
  const gym = gyms.find((g) => g.id === currentId);
  return (
    <TileCard title="Current gym" onOpen={gyms.length ? ctx.openGym : () => navigate('/settings/gyms')} openLabel={gym ? `Change gym, now ${gym.name}` : gyms.length ? 'Choose a gym' : 'Add your gym'}>
      <span className="w-9 h-9 rounded-full bg-surface-2 flex items-center justify-center"><IconLocation size={20} /></span>
      <span className="flex flex-col gap-1 min-w-0">
        <span className="font-display font-semibold text-lg leading-tight [overflow-wrap:anywhere] line-clamp-2">{gym?.name ?? (gyms.length ? 'No gym' : 'No gym yet')}</span>
        <span className="text-[13px] font-semibold text-accent">{gyms.length ? 'Change' : 'Add one'}</span>
      </span>
    </TileCard>
  );
}

/**
 * Bodyweight: latest value, the 30-day change and a 3-month line, with a Log
 * button for the quick-entry sheet. With nothing logged it invites the first
 * entry. Presentational, so the gallery can show every state.
 */
export function BodyweightTileView({ size, entries, unit, now, onOpen, onLog }: {
  size: TileSize; entries: readonly BodyweightEntry[]; unit: Settings['unit']; now: number; onOpen: () => void; onLog: () => void;
}) {
  const latest = latestEntry(entries);
  const change = useMemo(() => bodyweightChange(entries), [entries]);
  // Wide: "+ Log" in the heading row. Small: a round plus at the bottom, so the heading isn't cut short.
  // Either way a 44 px target around a smaller pill.
  const wide = size === 'wide';
  const log = (
    <button type="button" onClick={onLog} aria-label="Log bodyweight"
      className={`pointer-events-auto min-h-[44px] flex items-center shrink-0 ${wide ? '-my-3.5 -mr-2 px-2' : '-m-1.5 min-w-[44px] justify-center'}`}>
      <span className={`h-8 rounded-full bg-accent-soft text-accent text-[13px] font-semibold inline-flex items-center justify-center gap-1 ${wide ? 'px-3' : 'w-8'}`}>
        <IconPlus size={16} />{wide && 'Log'}
      </span>
    </button>
  );
  return (
    <TileCard compact title="Bodyweight" aside={wide ? log : undefined} onOpen={onOpen} openLabel={latest ? `Open bodyweight, latest ${formatKg(latest.weightKg, unit)}` : 'Open bodyweight'}>
      {latest ? (
        <span className="flex flex-col gap-1 min-w-0">
          <span className={`${big} ${wide ? 'text-[34px]' : 'text-[28px]'} leading-none whitespace-nowrap`}>{formatKg(latest.weightKg, unit)}</span>
          {change ? <ChangeLine change={change} unit={unit} wrap /> : <Muted className="!text-xs">{entries.length === 1 ? 'Log again to see a trend' : daysAgo(isoToNoon(latest.date), now)}</Muted>}
        </span>
      ) : (
        <span className="flex flex-col gap-2">
          <span className="w-9 h-9 rounded-full bg-surface-2 flex items-center justify-center"><IconScale size={20} /></span>
          <Muted className="!text-xs">Log your weight to see your trend here.</Muted>
        </span>
      )}
      {(entries.length > 1 || !wide) && (
        <span className="flex items-end gap-2 min-w-0">
          <span className="flex-1 min-w-0">{entries.length > 1 && <BodyweightSpark entries={entries} now={now} height={wide ? 40 : 28} />}</span>
          {!wide && log}
        </span>
      )}
    </TileCard>
  );
}

export function BodyweightTile({ size, ctx }: TileProps) {
  const navigate = useNavigate();
  const entries = useAppStore((s) => s.bodyweight);
  const unit = useAppStore((s) => s.settings.unit);
  return <BodyweightTileView size={size} entries={entries} unit={unit} now={ctx.now} onOpen={() => navigate('/settings/bodyweight')} onLog={ctx.openBodyweight} />;
}

// ---------------------------------------------------------------------------
// What works for you (optional; hidden by default)

/**
 * The top insight, or what the screen will say when there is none. While it
 * is computed (in a worker, never on this screen's thread) the tile says so
 * quietly instead of showing a spinner.
 */
export function InsightsTileView({ size, status, insight, demo, onOpen }: {
  size: TileSize; status: 'computing' | 'ready' | 'error'; insight?: Insight; demo?: boolean; onOpen: () => void;
}) {
  const wide = size === 'wide';
  const label = insight ? `Open What works for you: ${insight.sentence}` : 'Open What works for you';
  return (
    <TileCard compact title={TILE_INFO.insights.name} onOpen={onOpen} openLabel={label}
      aside={insight ? <span className="text-[11px] font-semibold text-secondary flex-none">{strengthLabel(insight)}</span> : undefined}>
      {status === 'computing' && <Muted>Working out your patterns…</Muted>}
      {status === 'error' && <Muted>Couldn’t work this out. Open to try again.</Muted>}
      {status === 'ready' && (insight ? (
        <>
          <p className={`font-semibold tabular text-pretty ${wide ? 'text-[15px] leading-[21px] line-clamp-4' : 'text-[13px] leading-[18px] line-clamp-5'}`}>{insight.sentence}</p>
          <span className="text-xs text-muted tabular truncate">{wide ? tileBasedOnText(insight) : `${isTestedInsight(insight) ? `${insight.evidence.n} ${insight.kind === 'goodDay' ? 'sessions' : 'blocks'}` : `${insight.evidence.breaks} breaks`}${demo ? ' · demo data' : ''}`}</span>
        </>
      ) : (
        <>
          <span className="text-accent">{TILE_INFO.insights.icon}</span>
          <Muted>Nothing clear yet. Open to see what it still needs.</Muted>
        </>
      ))}
    </TileCard>
  );
}

export function InsightsTile({ size }: TileProps) {
  const navigate = useNavigate();
  const state = useInsights(true);
  const hidden = useAppStore((s) => s.meta.hiddenInsights);
  const view = state.status === 'ready' ? state.view : undefined;
  const source = view?.source === 'demo' ? 'demo' : 'real';
  const insight = view ? topInsight(view.insights, (i) => isInsightHidden(hidden, source, i.id)) : undefined;
  return <InsightsTileView size={size} status={state.status} insight={insight} demo={view?.source === 'demo'} onOpen={() => navigate('/history/insights')} />;
}

// ---------------------------------------------------------------------------
// Charts and longer tiles

export function MainLiftTile({ size, ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const settings = useAppStore((s) => s.settings);
  const exMap = useExerciseMap();
  const todayT = ctx.suggestion && !ctx.suggestion.doneToday && ctx.suggestion.templateId ? ctx.byId.get(ctx.suggestion.templateId) : undefined;
  const pick = useMemo(() => {
    const fromToday = todayT && sortedExercises(todayT).find((te) => { const t = exMap.get(te.exerciseId)?.trackingType; return t && hasLoadVolume(t); })?.exerciseId;
    if (fromToday) return { id: fromToday, today: true };
    const top = topTrendLifts(workouts, exMap, settings.countWarmupsInStats, ctx.now, 10).find((id) => { const t = exMap.get(id)?.trackingType; return t && hasLoadVolume(t); });
    return top ? { id: top, today: false } : undefined;
  }, [todayT, workouts, exMap, settings.countWarmupsInStats, ctx.now]);
  const ex = pick && exMap.get(pick.id);
  const points = useMemo(() => (ex ? monthlyLiftTrend(workouts, ex.id, ex.trackingType, settings.countWarmupsInStats, ctx.now) : []), [ex, workouts, settings.countWarmupsInStats, ctx.now]);
  const sum = summarize(points);
  if (!ex || sum.last === undefined) return ctx.editing ? <Placeholder kind="mainLift" note="Shows once you’ve logged a weighted lift." /> : null;
  const delta = sum.months >= 2 ? sum.last - sum.first! : undefined;
  const vals = points.map((p) => p.value);
  const have = vals.map((v, i) => [i, v] as const).filter((x): x is readonly [number, number] => x[1] !== undefined);
  const min = Math.min(...have.map((x) => x[1]));
  const max = Math.max(...have.map((x) => x[1]));
  const X = (i: number) => (i / (points.length - 1)) * 100;
  const Y = (v: number) => 92 - ((v - min) / (max - min || 1)) * 80;
  const lastPt = have[have.length - 1];
  const firstMonth = formatDate(points[0].start, { month: 'short' });
  return (
    <TileCard title={pick!.today ? 'Today’s main lift' : 'Top lift'} aside={<span className="text-[11px] font-bold tracking-[0.12em] text-muted">12 MONTHS</span>}
      onOpen={() => navigate(`/exercises/${ex.id}`)} openLabel={`Open ${ex.name}`}>
      <span className="flex flex-col gap-1 min-w-0">
        <span className="text-[15px] font-semibold leading-5 truncate">{ex.name}</span>
        <span className="flex items-baseline gap-2 flex-wrap">
          <span className={`${big} text-[32px] leading-none`}>{formatKg(sum.last, settings.unit)}</span>
          <Muted className="!text-[13px]">e1RM</Muted>
          {delta !== undefined && Math.abs(delta) >= 0.05 && (
            <span className={`ml-auto inline-flex items-center gap-0.5 text-sm font-semibold ${delta > 0 ? 'text-success' : 'text-muted'}`}>
              {delta > 0 ? <IconArrowUp size={14} /> : <IconArrowDown size={14} />}{formatKg(Math.abs(delta), settings.unit)}
              <span className="sr-only">{delta > 0 ? 'up' : 'down'} over the year</span>
            </span>
          )}
        </span>
      </span>
      <span className="flex flex-col gap-1.5">
        <span className="relative block h-[60px]">
          <svg role="img" aria-label={`Best estimated 1RM per month: ${have.map(([i, v]) => `${formatDate(points[i].start, { month: 'short' })} ${formatKg(v, settings.unit)}`).join(', ')}`}
            viewBox="0 0 100 100" preserveAspectRatio="none" className={`block w-full ${size === 'wide' ? 'h-[60px]' : 'h-[48px]'}`}>
            <line x1="0" y1="99" x2="100" y2="99" stroke="var(--color-border)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <polyline points={have.map(([i, v]) => `${X(i)},${Y(v)}`).join(' ')} fill="none" stroke="var(--color-accent)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {lastPt && <span aria-hidden className="absolute w-2 h-2 -ml-1 -mt-1 rounded-full bg-accent" style={{ left: `${X(lastPt[0])}%`, top: `${(Y(lastPt[1]) / 100) * (size === 'wide' ? 60 : 48)}px` }} />}
        </span>
        <span className="flex justify-between text-[11px] text-muted"><span>{firstMonth}</span><span>{formatDate(points[points.length - 1].start, { month: 'short' })}</span></span>
      </span>
    </TileCard>
  );
}

export function LastWorkoutTile({ size, ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const prs = useAppStore((s) => s.personalRecords);
  const settings = useAppStore((s) => s.settings);
  const exMap = useExerciseMap();
  const trackingOf = useTrackingOf();
  const w = useMemo(() => workouts.reduce<typeof workouts[number] | undefined>((a, x) => (x.finishedAt !== undefined && (!a || x.startedAt > a.startedAt) ? x : a), undefined), [workouts]);
  if (!w) return ctx.editing ? <Placeholder kind="lastWorkout" note="Shows after your first workout." /> : null;
  const vol = workoutVolume(w, trackingOf, settings.countWarmupsInStats);
  const sets = completedSetCount(w, settings.countWarmupsInStats);
  const rating = intensityOf(w);
  const own = prs.filter((p) => p.workoutId === w.id).sort((a, b) => (a.kind === 'weight' ? -1 : b.kind === 'weight' ? 1 : 0));
  const pr = own[0];
  const prEx = pr && exMap.get(pr.exerciseId);
  const stats: [string, string][] = [
    [formatTrainingTime(workoutDurationMs(w)), 'duration'],
    [Math.round(toDisplayWeight(vol, settings.unit)).toLocaleString('en-US'), `${settings.unit} lifted`],
    [String(sets), 'sets'],
    [rating ? `${rating}/10` : 'Not rated', rating ? intensityLabel(rating).toLowerCase() : 'effort'],
  ];
  return (
    <TileCard title={`Last workout · ${formatDate(w.startedAt)}`} aside={<Chevron />} onOpen={() => navigate(`/history/${w.id}`)} openLabel={`Open ${w.name}`}>
      <span className="font-display font-semibold text-[22px] leading-[26px] tracking-[-0.02em] truncate">{w.name}</span>
      <span className={`grid ${size === 'wide' ? 'grid-cols-4' : 'grid-cols-2'} gap-2.5`}>
        {stats.map(([v, l]) => (
          <span key={l} className="flex flex-col gap-0.5 min-w-0">
            <span className="font-display font-semibold text-lg leading-tight tabular truncate">{v}</span>
            <span className="text-[11px] text-muted truncate">{l}</span>
          </span>
        ))}
      </span>
      {pr && prEx && (
        <span className="pt-3 border-t border-border flex items-center gap-2 text-[13px] min-w-0">
          <IconTrophy size={16} className="text-accent" />
          <span className="truncate">{own.length} PR{own.length === 1 ? '' : 's'} · {prEx.name} <b className="font-semibold text-accent">{formatPR(pr, prEx.trackingType, settings.unit).value}</b></span>
        </span>
      )}
    </TileCard>
  );
}

function BigWeight({ kg, unit, className }: { kg: number; unit: 'kg' | 'lb'; className: string }) {
  const c = compactWeight(toDisplayWeight(kg, unit));
  return <span className={`${big} leading-none ${className}`}>{c.num}{c.suffix && <span className="text-accent">{c.suffix}</span>} {unit}</span>;
}

export function VolumeTile({ size, ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const settings = useAppStore((s) => s.settings);
  const trackingOf = useTrackingOf();
  const weeks = useMemo(() => weeklyVolumes(workouts, trackingOf, settings.countWarmupsInStats, ctx.now, 8), [workouts, trackingOf, settings.countWarmupsInStats, ctx.now]);
  const max = Math.max(1, ...weeks.map((w) => w.kg));
  const cur = weeks[weeks.length - 1];
  const fmt = (kg: number) => { const c = compactWeight(toDisplayWeight(kg, settings.unit)); return `${c.num}${c.suffix}`; };
  return (
    <TileCard title="Weekly volume" aside={<span className="text-[11px] font-bold tracking-[0.12em] text-muted">8 WEEKS</span>} onOpen={() => navigate('/history')} openLabel="Open history">
      <span className="flex items-baseline gap-2 flex-wrap"><BigWeight kg={cur.kg} unit={settings.unit} className="text-[32px]" /><Muted className="!text-[13px]">so far this week</Muted></span>
      <span className="flex flex-col gap-1.5">
        <span role="img" aria-label={`Weekly volume for 8 weeks: ${weeks.map((w) => fmt(w.kg)).join(', ')} ${settings.unit}, the last one this week so far`}
          className={`grid grid-cols-8 ${size === 'wide' ? 'gap-2 h-[72px]' : 'gap-1 h-12'} items-end`}>
          {weeks.map((w, i) => (
            <span key={w.start} className={`rounded-md ${i === weeks.length - 1 ? 'bg-accent' : 'bg-surface-2'}`} style={{ height: `${Math.max(4, (w.kg / max) * 100)}%` }} />
          ))}
        </span>
        <span className="flex justify-between text-[11px] text-muted"><span>{formatDate(weeks[0].start, { day: 'numeric', month: 'short' })}</span><span>This week</span></span>
      </span>
    </TileCard>
  );
}

export function IntensityTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const d = new Date(ctx.now);
  const month = monthPeriod(d.getFullYear(), d.getMonth());
  const { avg } = averageIntensity(workouts.filter((w) => w.startedAt >= month.start && w.startedAt < month.end));
  const last = useMemo(() => [...workouts].filter((w) => intensityOf(w) !== undefined).sort((a, b) => b.startedAt - a.startedAt).slice(0, 6).reverse().map((w) => intensityOf(w)!), [workouts]);
  return (
    <TileCard title={`Intensity · ${formatDate(ctx.now, { month: 'short' })}`} onOpen={() => navigate('/history')} openLabel="Open history">
      {avg !== undefined ? (
        <span className="flex items-baseline gap-1"><span className={`${big} text-[44px] leading-[0.95]`}>{formatIntensity(avg)}</span><Muted>/10 · {intensityLabel(avg)}</Muted></span>
      ) : <Muted className="!text-xs">Rate how hard a workout felt on its summary to see this.</Muted>}
      {last.length > 0 && (
        <span className="flex flex-col gap-1.5">
          <span role="img" aria-label={`Last ${last.length} rated sessions: ${last.join(', ')}`} className="grid grid-cols-6 gap-1.5 h-8 items-end">
            {last.map((v, i) => <span key={i} className={`rounded ${v >= 8 ? 'bg-accent' : 'bg-heat-2'}`} style={{ height: `${(v / 10) * 100}%` }} />)}
          </span>
          <span className="text-[11px] text-muted">Last {last.length} rated</span>
        </span>
      )}
    </TileCard>
  );
}

export function PushPullTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const cw = useAppStore((s) => s.settings.countWarmupsInStats);
  const exMap = useExerciseMap();
  const d = new Date(ctx.now);
  const { push, pull } = useMemo(() => pushPullSets(workouts, exMap, cw, monthPeriod(d.getFullYear(), d.getMonth())), [workouts, exMap, cw, ctx.now]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = push + pull;
  const bal = pushPullBalance(push, pull);
  const pct = total ? Math.round((push / total) * 100) : 0;
  return (
    <TileCard title={`Push : pull · ${formatDate(ctx.now, { month: 'short' })}`} onOpen={() => navigate('/history?view=muscles')} openLabel="Open muscles">
      {total ? (
        <>
          <span className="flex flex-col items-start gap-2">
            <span className={`${big} text-[36px] leading-none`}>{pull ? `${(push / pull).toFixed(1)} : 1` : 'All push'}</span>
            <span className="text-[11px] font-bold tracking-[0.06em] uppercase px-2 py-[3px] rounded-full border border-border-strong">{bal === 'balanced' ? 'Balanced' : bal === 'push' ? 'Push heavy' : 'Pull heavy'}</span>
          </span>
          <span className="flex flex-col gap-1.5">
            <span role="img" aria-label={`Push ${pct} percent, pull ${100 - pct} percent of sets`} className="flex gap-[3px] h-2">
              {pct > 0 && <span className="rounded bg-accent" style={{ width: `${pct}%` }} />}
              {pct < 100 && <span className="rounded bg-border-strong" style={{ width: `${100 - pct}%` }} />}
            </span>
            <span className="flex justify-between text-[11px] text-muted"><span>Push {pct}%</span><span>Pull {100 - pct}%</span></span>
          </span>
        </>
      ) : <Muted className="!text-xs">No push or pull sets yet this month.</Muted>}
    </TileCard>
  );
}

export function TomorrowTile({ ctx }: TileProps) {
  const s = ctx.suggestion;
  const t = s?.next ? ctx.byId.get(s.next.templateId) : undefined;
  if (!s?.next || !t) return ctx.editing ? <Placeholder kind="tomorrow" note="Shows when a folder has a weekly plan or cycle." /> : null;
  const when = whenLabel(s.next.inDays, ctx.now);
  return (
    <TileCard compact title={when === 'Tomorrow' ? 'Tomorrow' : `Next · ${when}`} onOpen={() => ctx.openPreview(t)} openLabel={`Preview ${t.name}`}>
      <span className="flex flex-col gap-1 min-w-0">
        <span className="font-display font-semibold text-[22px] leading-[1.1] tracking-[-0.02em] [overflow-wrap:anywhere] line-clamp-2">{t.name}</span>
        <span className="text-xs text-muted">{exerciseSummary(t)}</span>
      </span>
    </TileCard>
  );
}

export function TimeTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const { ms, sessions } = useMemo(() => timeTrained(workouts, weekPeriod(ctx.now)), [workouts, ctx.now]);
  return (
    <TileCard compact title="Time this week" onOpen={() => navigate('/history')} openLabel="Open history">
      <span className="flex flex-col gap-1">
        <span className={`${big} text-[34px] leading-none`}>{formatTrainingTime(ms)}</span>
        <span className="text-xs text-muted">{sessions ? `${Math.round(ms / sessions / 60_000)} min per session` : 'No workouts yet this week'}</span>
      </span>
    </TileCard>
  );
}

export function CalendarTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const notes = useAppStore((s) => s.dayNotes);
  const weeks = useMemo(() => recentWeeks(workoutsByDay(workouts.filter((w) => w.finishedAt !== undefined)), ctx.now, 3), [workouts, ctx.now]);
  const days = weeks.flat();
  const todayIso = isoDay(ctx.now);
  const count = days.reduce((a, d) => a + d.workouts.length, 0);
  const first = isoDay(days[0].date);
  const last = isoDay(days[days.length - 1].date);
  const shownNotes = notes.filter((n) => n.from <= last && n.to >= first).sort((a, b) => (a.from < b.from ? -1 : 1)).slice(-2);
  const year = new Date(ctx.now).getFullYear();
  return (
    <TileCard title="Last 3 weeks" aside={<span className="flex items-center gap-0.5 text-[13px] font-semibold">{count} workout{count === 1 ? '' : 's'}<Chevron /></span>}
      onOpen={() => navigate('/history/calendar')} openLabel="Open calendar">
      <span className="flex flex-col gap-1.5">
        <span aria-hidden className="grid grid-cols-7 gap-[3px] text-[11px] text-muted text-center">{WEEK_DAYS.map((d, i) => <span key={i}>{d[0]}</span>)}</span>
        <span role="img" aria-label={`Last 3 weeks: ${count} workouts${shownNotes.length ? `, notes: ${shownNotes.map((n) => `${formatDayRange(n.from, n.to, year)} ${noteLabel(n)}`).join(', ')}` : ''}`}
          className="grid grid-cols-7 gap-[3px]">
          {days.map((d) => {
            const iso = isoDay(d.date);
            const noted = notesOn(notes, iso).length > 0;
            const cls = d.workouts.length ? 'bg-accent'
              : noted ? 'bg-note-soft border-b-2 border-note'
              : d.future ? 'border-[1.5px] border-dashed border-border-strong'
              : 'bg-surface-2';
            return <span key={d.date} className={`aspect-square rounded-[4px] box-border ${cls} ${iso === todayIso ? 'ring-[1.5px] ring-accent ring-offset-[1.5px] ring-offset-surface' : ''}`} />;
          })}
        </span>
      </span>
      {shownNotes.length > 0 && (
        <span className="flex flex-col gap-1">
          {shownNotes.map((n) => (
            <span key={n.id} className="flex items-center gap-2 text-xs text-muted min-w-0">
              <span className="w-2 h-2 rounded-full bg-note shrink-0" /><span className="truncate">{formatDayRange(n.from, n.to, year)} · {noteLabel(n)}</span>
            </span>
          ))}
        </span>
      )}
    </TileCard>
  );
}

export function PlateauTile({ size, ctx }: TileProps) {
  const exMap = useExerciseMap();
  const items = ctx.plateaus;
  if (!items.length) return ctx.editing ? <Placeholder kind="plateau" note="Shows when a lift hasn’t improved for weeks." /> : null;
  const shown = size === 'wide' ? items : items.slice(0, 2);
  return (
    <TileCard title="Plateau alerts" aside={<span className="w-7 h-7 rounded-full bg-surface-2 text-warning flex items-center justify-center"><IconAlert size={16} /></span>}>
      <span className="font-display font-semibold text-[17px]">{items.length} lift{items.length === 1 ? ' has' : 's have'} stalled</span>
      <ul className="flex flex-col -my-1">
        {shown.map((p) => (
          <li key={p.exerciseId}>
            <button type="button" onClick={() => ctx.openPlateau(p.exerciseId)} className="pointer-events-auto w-full min-h-[44px] flex items-center gap-2 text-left text-sm">
              <span className="flex-1 truncate">{exMap.get(p.exerciseId)?.name ?? 'Unknown'}</span>
              <span className="text-xs text-muted shrink-0">{p.weeks} wk</span>
              <Chevron />
            </button>
          </li>
        ))}
      </ul>
      {shown.length < items.length && <span className="text-xs text-muted">and {items.length - shown.length} more</span>}
    </TileCard>
  );
}

export function RhythmTile({ ctx }: TileProps) {
  const workouts = useAppStore((s) => s.workouts);
  const r = useMemo(() => usualStart(workouts, ctx.now), [workouts, ctx.now]);
  return (
    <TileCard compact title="Your rhythm">
      {r ? (
        <span className="flex flex-col gap-1">
          <span className={`${big} text-[34px] leading-none whitespace-nowrap`}>{new Date(2000, 0, 1, Math.floor(r.minutes / 60), r.minutes % 60).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
          <span className="text-xs text-muted">Usual start{r.weekday !== undefined ? ` · ${WEEK_DAYS[r.weekday]}s most` : ''}</span>
        </span>
      ) : <Muted className="!text-xs">Log a few workouts to see when you usually train.</Muted>}
    </TileCard>
  );
}

export function BackupTile({ ctx }: TileProps) {
  const last = useAppStore((s) => s.meta.lastBackupAt);
  const showToast = useUiStore((s) => s.showToast);
  const stale = !last || ctx.now - last > 14 * DAY_MS;
  return (
    <TileCard compact title="Backup" onOpen={async () => { if (await exportJsonBackup()) showToast('Backup saved'); }} openLabel="Back up now">
      <span className="flex flex-col gap-1">
        <span className={`text-sm leading-snug ${stale ? 'text-warning' : ''}`}>{last ? `Last backup ${daysAgo(last, ctx.now).toLowerCase()}` : 'Not backed up yet'}</span>
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-accent"><IconDownload size={16} />Back up now</span>
      </span>
    </TileCard>
  );
}

export function AllTimeTile({ size, ctx }: TileProps) {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const settings = useAppStore((s) => s.settings);
  const trackingOf = useTrackingOf();
  const done = useMemo(() => workouts.filter((w) => w.finishedAt !== undefined), [workouts]);
  const total = useMemo(() => done.reduce((a, w) => a + workoutVolume(w, trackingOf, settings.countWarmupsInStats), 0), [done, trackingOf, settings.countWarmupsInStats]);
  const pick = useMemo(() => pickComparison(total, [], seededRng(`alltime:${done.length}`)), [total, done.length]);
  if (!done.length) return ctx.editing ? <Placeholder kind="allTime" note="Shows after your first workout." /> : null;
  const firstAt = Math.min(...done.map((w) => w.startedAt));
  return (
    <TileCard title="All time" onOpen={() => navigate('/history')} openLabel="Open history">
      <span className="flex flex-col gap-1.5">
        <BigWeight kg={total} unit={settings.unit} className={size === 'wide' ? 'text-[44px]' : 'text-[32px]'} />
        {pick && <span className="text-sm leading-5">{pick.fits ? 'About as heavy as' : 'As heavy as'} {comparisonPhrase(pick)}</span>}
        <span className="text-xs text-muted">{done.length} workout{done.length === 1 ? '' : 's'} since {formatDate(firstAt, { month: 'short', year: 'numeric' })}</span>
      </span>
    </TileCard>
  );
}

export function QuoteTile({ size, ctx }: TileProps) {
  const day = Math.floor((ctx.now - new Date(ctx.now).getTimezoneOffset() * 60_000) / DAY_MS);
  const q = INSPIRATIONS[day % INSPIRATIONS.length];
  const quote = q.kind === 'quote';
  return (
    <TileCard title={quote ? 'Words to lift by' : 'Did you know?'} aside={quote ? <IconQuote size={18} className="text-accent" /> : <IconBulb size={18} className="text-accent" />}>
      <span className="flex flex-col gap-2">
        <p className={`font-display font-medium tracking-[-0.02em] ${size === 'wide' ? 'text-[22px] leading-7' : 'text-base leading-snug'}`}>{q.text}</p>
        {quote && <p className="text-[13px] text-muted">{q.author}</p>}
      </span>
    </TileCard>
  );
}

// ---------------------------------------------------------------------------
// Templates

export function TemplatesTile({ ctx }: TileProps) {
  const navigate = useNavigate();
  const exMap = useExerciseMap();
  const templates = useAppStore((s) => s.templates);
  const folders = useAppStore((s) => s.folders);
  const saveFolders = useAppStore((s) => s.saveFolders);
  const groups = useMemo(() => groupTemplatesByFolder(templates, folders), [templates, folders]);
  const today = weekdayIndex(ctx.now);
  const s = ctx.suggestion;
  const canReorder = groups.filter(([f]) => f).length > 1 || groups.some(([, l]) => l.length > 1);
  const firstOpen = groups.findIndex(([f]) => !f || !folders.find((x) => x.name === f)?.collapsed);
  const newTile = (
    <button type="button" onClick={() => navigate('/templates/new')}
      className="min-h-[168px] rounded-tile border-[1.5px] border-dashed border-border-strong text-muted flex flex-col items-center justify-center gap-2 text-sm font-medium">
      <IconPlus /><span>New template</span>
    </button>
  );
  return (
    <section aria-labelledby="home-templates" className="flex flex-col gap-2 pt-3">
      <div className="flex items-center gap-2 min-h-[44px]">
        <h2 id="home-templates" className="flex-1 font-display font-semibold text-[28px] tracking-[-0.02em]">Templates</h2>
        {canReorder && (
          <button type="button" onClick={ctx.openReorder} aria-label="Reorder templates" title="Reorder templates" className="w-11 h-11 rounded-full bg-surface text-muted flex items-center justify-center"><IconReorder size={20} /></button>
        )}
      </div>
      {templates.length === 0 && <p className="text-sm text-muted">Make a template for workouts you repeat, or save one from the summary after a workout.</p>}
      {groups.map(([folder, list], gi) => {
        const info = folders.find((f) => f.name === folder);
        const sg = folder === s?.folder ? s : undefined;
        const todayId = sg && !sg.doneToday ? sg.templateId : undefined;
        const nextId = sg && (sg.doneToday || !sg.templateId) ? sg.next?.templateId : undefined;
        const cycleLen = folderMode(info) === 'cycle' ? cycleSlots(info, list).length : 0;
        const collapsed = !!folder && !!info?.collapsed;
        const nameOf = (id: string) => ctx.byId.get(id)?.name;
        return (
          <div key={folder || '_'} className="flex flex-col gap-2.5">
            {folder && (
              <div className="flex items-center gap-2 min-h-[48px] border-t border-border">
                <button type="button" onClick={() => void saveFolders(patchFolderInfo(folders, folder, { collapsed: !collapsed }))} aria-expanded={!collapsed}
                  aria-label={`${collapsed ? 'Show' : 'Hide'} ${folder} templates`} className="flex-1 min-w-0 min-h-[48px] flex items-center gap-2 text-left text-[15px] font-semibold">
                  <IconChevronDown size={18} className={`text-muted shrink-0 transition-transform ${collapsed ? '-rotate-90' : ''}`} />
                  <span className="truncate">{folder}</span>
                  {collapsed && <span className="text-xs font-semibold text-muted bg-surface px-2 py-0.5 rounded-full">{list.length}</span>}
                </button>
                <button type="button" onClick={() => navigate(`/folders/${encodeURIComponent(folder)}`)} aria-label={`Folder ${folder}: schedule`} className="min-h-[44px] flex items-center gap-1 text-[13px] text-muted">
                  {cycleLen ? cycleLen > 1 && <span>{cycleLen}-day cycle</span> : (
                    <span className="flex items-center gap-1.5" aria-hidden>
                      {WEEK_DAYS.map((d, i) => {
                        const w = info?.plan?.[i] ? nameOf(info.plan[i]!) : undefined;
                        return <span key={d} title={`${d}: ${w ?? 'Rest'}`} className={`w-2 h-2 rounded-full box-border ${i === today ? 'border-2 border-accent' : w ? 'bg-secondary' : 'bg-surface-2'}`} />;
                      })}
                    </span>
                  )}
                  <IconChevronRight size={16} />
                </button>
              </div>
            )}
            {!collapsed && (
              <div className="grid grid-cols-2 gap-2.5">
                {list.map((t) => {
                  const last = ctx.lastPerformed.get(t.id);
                  const isToday = todayId === t.id;
                  const isNext = nextId === t.id;
                  const names = sortedExercises(t).map((te) => exMap.get(te.exerciseId)?.name ?? '?').join(', ');
                  return (
                    <button key={t.id} type="button" onClick={() => ctx.openPreview(t)}
                      aria-label={`${t.name}${isToday ? ', today' : isNext ? ', next' : ''}. ${last ? daysAgo(last, ctx.now) : 'Never done'}. ${names || 'No exercises'}`}
                      className={`min-h-[168px] rounded-tile bg-surface p-4 flex flex-col gap-2 text-left ${isToday ? 'border-[1.5px] border-accent' : 'border border-border'}`}>
                      <span className="flex items-center gap-2 min-h-[22px]">
                        {isToday && <span className="text-[11px] font-bold tracking-[0.08em] uppercase px-2 py-1 rounded-full bg-accent text-accent-contrast">Today</span>}
                        {isNext && <span className="text-[11px] font-bold tracking-[0.08em] uppercase px-[7px] py-[3px] rounded-full border border-border-strong">Next</span>}
                        <span className="ml-auto text-xs text-muted text-right">{last ? daysAgo(last, ctx.now) : 'Never done'}</span>
                      </span>
                      <span className="mt-1 font-display font-semibold text-[22px] leading-[1.1] tracking-[-0.02em] [overflow-wrap:anywhere]">{t.name}</span>
                      <span className="text-xs leading-[17px] text-muted line-clamp-3">{names || 'No exercises'}</span>
                    </button>
                  );
                })}
                {gi === firstOpen && newTile}
              </div>
            )}
          </div>
        );
      })}
      {firstOpen < 0 && <div className="grid grid-cols-2 gap-2.5">{newTile}</div>}
    </section>
  );
}

// ---------------------------------------------------------------------------

export const TILE_COMPONENTS: Record<TileKind, (p: TileProps) => JSX.Element | null> = {
  today: TodayTile,
  week: WeekTile,
  streak: StreakTile,
  recap: RecapTile,
  prs: PRsTile,
  sets: SetsTile,
  rested: RestedTile,
  gym: GymTile,
  mainLift: MainLiftTile,
  lastWorkout: LastWorkoutTile,
  volume: VolumeTile,
  intensity: IntensityTile,
  pushPull: PushPullTile,
  tomorrow: TomorrowTile,
  time: TimeTile,
  calendar: CalendarTile,
  plateau: PlateauTile,
  rhythm: RhythmTile,
  backup: BackupTile,
  allTime: AllTimeTile,
  quote: QuoteTile,
  templates: TemplatesTile,
  bodyweight: BodyweightTile,
  insights: InsightsTile,
};
