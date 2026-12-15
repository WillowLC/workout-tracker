// Words and numbers for "What works for you" (Phase 11). Pure: the screen,
// the home tile and the gallery all use these, and they are unit-tested.
// Wording rules (plan, Phase 10B): never causal, state n and the date range,
// one decimal at most, units follow the setting.
import type { Muscle, RepRange, Settings } from '../domain/types';
import { MUSCLE_LABELS } from '../domain/muscles';
import { BACK_TO_BASELINE, BREAK_MIN_DAYS, COMEBACK_TRACK_WEEKS, E1RM_MAX_REPS, FDR_Q, HIGH_REP_FROM, GOOD_DAY_MAX_GAP_DAYS, STRONG_BIN_FACTOR, STRONG_Q, WINDOW_MIN_SESSIONS, WINDOW_MIN_WORKOUTS } from './analysis/config';
import {
  formatRate, isTestedInsight, type DroppedWindow, type Insight, type InsightAction, type InsightKind, type NotEnoughData, type TestedInsight,
} from './analysis/insights';
import type { Suspect } from './analysis/sessions';
import { formatKg } from './format';
import type { InsightsView } from './insightsCompute';

export const KIND_ORDER: readonly InsightKind[] = ['setRange', 'repRange', 'goodDay', 'comeback'];

export const KIND_HEADINGS: Record<InsightKind, string> = {
  setRange: 'Set ranges',
  repRange: 'Rep ranges',
  goodDay: 'Good days',
  comeback: 'Comebacks',
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const joinWords = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** "1.5", "12", at most one decimal. */
const one = (x: number) => String(Math.round(x * 10) / 10);

// ---------------------------------------------------------------------------
// Order and grouping

export interface InsightGroup {
  kind: InsightKind;
  heading: string;
  insights: Insight[];
}

const strengthRank = (i: Insight) => (i.kind === 'comeback' ? 2 : i.strength === 'strong' ? 0 : 1);

/**
 * Cards grouped by kind, strong first: groups with a strong insight come
 * first (then the plan's kind order; comeback history always last). Inside a
 * group, strong before moderate, keeping the engine's order otherwise. Good
 * days of one condition stay together, the pooled one ("Your lifts") first and
 * the per-lift ones under it, so near-duplicates read as one finding.
 */
export function groupInsights(insights: readonly Insight[]): InsightGroup[] {
  const groups: InsightGroup[] = [];
  for (const kind of KIND_ORDER) {
    const of = insights.filter((i) => i.kind === kind);
    if (!of.length) continue;
    let ordered = [...of].sort((a, b) => strengthRank(a) - strengthRank(b));
    if (kind === 'goodDay') {
      const conditions: string[] = [];
      for (const i of ordered) {
        const c = (i as TestedInsight).condition ?? '';
        if (!conditions.includes(c)) conditions.push(c);
      }
      ordered = conditions.flatMap((c) => {
        const same = ordered.filter((i) => ((i as TestedInsight).condition ?? '') === c);
        return [...same.filter((i) => !i.exerciseId), ...same.filter((i) => i.exerciseId)];
      });
    }
    groups.push({ kind, heading: KIND_HEADINGS[kind], insights: ordered });
  }
  const rank = (g: InsightGroup) => (g.kind === 'comeback' ? 2 : g.insights.some((i) => i.strength === 'strong') ? 0 : 1);
  return groups.sort((a, b) => rank(a) - rank(b) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

/** The insight a home tile shows: the first one not hidden, in screen order. */
export function topInsight(insights: readonly Insight[], isHidden: (i: Insight) => boolean): Insight | undefined {
  return groupInsights(insights.filter((i) => !isHidden(i)))[0]?.insights[0];
}

// ---------------------------------------------------------------------------
// Card lines

/** The strength label in words (never colour alone). Comeback history is a description, not a test. */
export function strengthLabel(i: Insight): string {
  if (i.kind === 'comeback') return 'Summary';
  return i.strength === 'strong' ? 'Strong' : 'Moderate';
}

/** "Mar–Dec 2026", "Nov 2025–Feb 2026", "Dec 2026". */
export function monthRange(from: number, to: number): string {
  const a = new Date(from);
  const b = new Date(to);
  const month = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short' });
  if (a.getFullYear() === b.getFullYear()) {
    return a.getMonth() === b.getMonth() ? `${month(b)} ${b.getFullYear()}` : `${month(a)}–${month(b)} ${b.getFullYear()}`;
  }
  return `${month(a)} ${a.getFullYear()}–${month(b)} ${b.getFullYear()}`;
}

/** The lifts a tested insight's units came from. */
const liftsOf = (i: TestedInsight) => new Set(i.evidence.units.map((u) => u.exerciseId).filter(Boolean)).size;

/** "Based on 41 sessions · Mar–Dec 2026". */
export function basedOnText(i: Insight): string {
  const range = monthRange(i.evidence.dateRange.from, i.evidence.dateRange.to);
  if (!isTestedInsight(i)) return `Based on ${plural(i.evidence.breaks, 'break')} and ${plural(i.evidence.n, 'lift restart')} · ${range}`;
  const n = i.evidence.n;
  if (i.kind === 'goodDay') return `Based on ${plural(n, 'session')} · ${range}`;
  if (i.kind === 'repRange' && !i.exerciseId) return `Based on ${plural(n, '4-week block')} across ${plural(liftsOf(i), 'lift')} · ${range}`;
  return `Based on ${plural(n, '4-week block')} · ${range}`;
}

/**
 * The home tile's one-line version of basedOnText (D11): no "Based on", so the
 * period always fits at 360 px. "760 sessions · Nov 2025–Dec 2026",
 * "12 4-week blocks · Feb–Aug 2026", "2 breaks, 34 restarts · Feb–Aug 2026".
 */
export function tileBasedOnText(i: Insight): string {
  const range = monthRange(i.evidence.dateRange.from, i.evidence.dateRange.to);
  if (!isTestedInsight(i)) return `${plural(i.evidence.breaks, 'break')}, ${plural(i.evidence.n, 'restart')} · ${range}`;
  return `${plural(i.evidence.n, i.kind === 'goodDay' ? 'session' : '4-week block')} · ${range}`;
}

/** A value in the insight's own unit: "+2.1% a month", "+3.0%". */
export function valueText(i: TestedInsight, x: number): string {
  return i.evidence.unit === 'pctPerMonth' ? `${formatRate(x)} a month` : formatRate(x);
}

/** A difference: "1.5 points a month", "3.1%". */
export function differenceText(i: TestedInsight, x: number): string {
  const r = one(Math.abs(x));
  const sign = x < 0 ? '−' : '';
  return i.evidence.unit === 'pctPerMonth' ? `${sign}${r} point${r === '1' ? '' : 's'} a month` : `${sign}${r}%`;
}

export interface ChartBin {
  label: string;
  n: number;
  median: number;
  /** "+2.1%" (the chart's caption gives the unit). */
  value: string;
  best: boolean;
}

/** A bin's label for people: "12–16 sets", "Heavy (1–5 reps)", "Started before 12:00". */
export function binLabel(i: TestedInsight, label: string): string {
  const l = i.kind === 'setRange' ? `${label} sets` : i.kind === 'repRange' ? label.replace(/\)$/, ' reps)') : label;
  return l.charAt(0).toUpperCase() + l.slice(1);
}

export function chartBins(i: TestedInsight): ChartBin[] {
  return i.evidence.bins.map((b, k) => ({ label: binLabel(i, b.label), n: b.n, median: b.median, value: formatRate(b.median), best: k === i.evidence.best }));
}

/** What the chart's numbers are. */
export function chartCaption(i: TestedInsight): string {
  if (i.kind === 'setRange') return 'Median progress a month, by weekly sets';
  if (i.kind === 'repRange') return 'Median progress a month, by main rep range';
  return 'Median session against expected';
}

/** Units the n under each bar counts. */
export const binUnit = (i: TestedInsight, n: number) => (i.kind === 'goodDay' ? plural(n, 'session') : plural(n, 'block'));

/** The chart as text, for screen readers. */
export function chartText(i: TestedInsight): string {
  const bins = chartBins(i).map((b) => `${b.label}: ${valueText(i, b.median)}, ${binUnit(i, b.n)}${b.best ? ' (best)' : ''}`);
  return `${chartCaption(i)}. ${bins.join('; ')}.`;
}

// ---------------------------------------------------------------------------
// How we worked this out

/** "3%", "0.4%", "below 0.1%": a q-value as a percentage, one decimal at most. */
export function chancePct(q: number): string {
  const pct = q * 100;
  if (pct < 0.1) return 'below 0.1%';
  return `${pct < 1 ? one(pct) : Math.round(pct)}%`;
}

/** Plain-language lines about how a tested insight was checked. */
export function evidenceLines(i: TestedInsight): string[] {
  const e = i.evidence;
  const best = e.bins[e.best];
  const lines = [
    `${binLabel(i, best.label)}: ${valueText(i, best.median)} (median of ${binUnit(i, best.n)}), against ${valueText(i, e.restMedian)} for the rest (${binUnit(i, e.n - best.n)}).`,
    `Difference: ${differenceText(i, e.effect)}. Resampling your data, it stayed between ${differenceText(i, e.ci90[0])} and ${differenceText(i, e.ci90[1])} nine times out of ten.`,
    `It held in both halves of your history: ${differenceText(i, e.splitHalf.first)} in the older half, ${differenceText(i, e.splitHalf.second)} in the newer.`,
  ];
  if (Number.isFinite(e.looMin)) {
    lines.push(`Leaving out any single ${i.kind === 'goodDay' ? 'workout' : '4-week block'} still left a difference of ${differenceText(i, e.looMin)} or more.`);
  }
  lines.push(
    `It passed a test against reshuffled data. Allowing for every other pattern checked at the same time, the estimated chance that it is a false find is ${chancePct(e.qFdr)} (it has to be ${FDR_Q * 100}% or less to show).`,
  );
  lines.push(i.strength === 'strong'
    ? `Strong: that chance is ${STRONG_Q * 100}% or less, and every group has at least ${STRONG_BIN_FACTOR} times the data it needs.`
    : `Moderate: it passed every check, with less margin than a strong pattern (a chance of ${STRONG_Q * 100}% or less, and ${STRONG_BIN_FACTOR} times the data needed in every group).`);
  return lines;
}

const dayMonthYear = (ts: number) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Comeback history: the summary and one line per break. */
export function comebackLines(i: Insight): { summary: string[]; breaks: string[] } {
  if (isTestedInsight(i)) return { summary: [], breaks: [] };
  const e = i.evidence;
  const [lo, hi] = e.gapDays;
  const summary = [
    `${plural(e.breaks, 'break')} of ${lo === hi ? `${lo} days` : `${lo} to ${hi} days`}, with ${plural(e.n, 'lift')} restarted after them.`,
    `First session back: a median of ${Math.round(e.restartMedian * 100)}% of where you were before.`,
    `Back to where you were (${Math.round(BACK_TO_BASELINE * 100)}% or more): ${e.back} of ${e.back + e.notBack + e.stillTracking}${e.notBack ? `; ${e.notBack} not within ${COMEBACK_TRACK_WEEKS} weeks` : ''}${e.stillTracking ? `; ${e.stillTracking} still on the way back` : ''}.`,
    'This describes what happened after past breaks; it is not a test, so it says how many breaks it is based on.',
  ];
  const breaks = e.items.map((b) => {
    const ratios = b.lifts.map((l) => l.restartRatio).sort((x, y) => x - y);
    const mid = ratios.length ? ratios[Math.floor((ratios.length - 1) / 2)] : NaN;
    const back = b.lifts.map((l) => l.sessionsToReturn).filter((x): x is number => x !== undefined).sort((x, y) => x - y);
    const backText = back.length ? `, back in ${plural(back[Math.floor((back.length - 1) / 2)], 'session')}` : '';
    return `${plural(b.gapDays, 'day')} off, back on ${dayMonthYear(b.returnAt)}: restarted around ${Number.isFinite(mid) ? Math.round(mid * 100) : '?'}% (${plural(b.lifts.length, 'lift')})${backText}.`;
  });
  return { summary, breaks };
}

const DROP_WORDS: Record<DroppedWindow['reason'], string> = {
  'in-progress': 'still in progress',
  break: `with a break of ${BREAK_MIN_DAYS} days or more`,
  'sick-or-injured': 'with days noted sick or injured',
  'few-workouts': `with fewer than ${WINDOW_MIN_WORKOUTS} workouts`,
  'few-sessions': `with fewer than ${WINDOW_MIN_SESSIONS} sessions of the lift`,
  'mixed-reps': 'with no main rep range',
};

/** "3 four-week blocks left out: 1 with a break of 10 days or more, 2 with fewer than 4 workouts." */
export function droppedWindowsText(dropped: readonly DroppedWindow[]): string | undefined {
  if (!dropped.length) return undefined;
  const counts = new Map<DroppedWindow['reason'], number>();
  for (const d of dropped) counts.set(d.reason, (counts.get(d.reason) ?? 0) + 1);
  const parts = [...counts].map(([r, n]) => `${n} ${DROP_WORDS[r]}`);
  return `${plural(dropped.length, '4-week block')} left out: ${joinWords(parts)}.`;
}

export interface SuspectLine {
  workoutId: string;
  at: number;
  text: string;
}

/** "Bench Press, 3 Mar 2026: 152.5 kg estimated, about 1.5 times the sessions around it." */
export function suspectLine(s: Suspect, exerciseName: string, unit: Settings['unit']): SuspectLine {
  const when = dayMonthYear(s.at);
  const what = s.direction === 'invalid'
    ? 'a value that can’t be right'
    : `${formatKg(s.valueKg, unit)} estimated, ${s.direction === 'high' ? 'about' : 'only'} ${one(s.ratio ?? NaN)} times the sessions around it`;
  return { workoutId: s.workoutId, at: s.at, text: `${exerciseName}, ${when}: ${what}.` };
}

/** "Lateral Raise (median 20 reps)". */
export function unreliableLiftText(name: string, medianReps: number): string {
  return Number.isFinite(medianReps) ? `${name} (median ${Math.round(medianReps)} reps)` : name;
}

export const UNRELIABLE_INTRO = `Left out because they are mostly trained above ${E1RM_MAX_REPS} reps, where 1-rep-max estimates are rough:`;

/**
 * "Lat Pulldown: 3 sessions with more than 12 reps, whose estimates came out 14% above your heavier sets."
 * The high-rep sense check (decision D12) left these sessions out.
 */
export function highRepMismatchText(name: string, m: { ratio: number; sessions: number }): string {
  const pct = Math.round(Math.abs(m.ratio - 1) * 100);
  return `${name}: ${plural(m.sessions, 'session')} with more than ${HIGH_REP_FROM} reps, whose estimates came out ${pct}% ${m.ratio > 1 ? 'above' : 'below'} your heavier sets`;
}
export const HIGH_REP_MISMATCH_INTRO = 'Left out because their 1-rep-max estimates did not agree with the same lift at lower reps:';
export const SUSPECT_INTRO = 'Left out because they look like a typo (tap to check the workout):';

export function skippedSessionsText(n: number | undefined): string | undefined {
  if (!n) return undefined;
  return `${plural(n, 'session')} had too few earlier sessions to compare with, or came after more than ${GOOD_DAY_MAX_GAP_DAYS} days without the lift (breaks belong to comebacks).`;
}

// ---------------------------------------------------------------------------
// Adopt a weekly set target

const musclesText = (ms: readonly Muscle[]) => joinWords(ms.map((m) => lowerFirst(MUSCLE_LABELS[m])));

/** "Use 12–16 as my chest target". */
export function adoptLabel(a: InsightAction): string {
  return `Use ${a.min}–${a.max} as my ${musclesText(a.muscles)} target`;
}

const targetOf = (m: Muscle, s: Pick<Settings, 'weeklySetTarget' | 'muscleTargets'>): RepRange => s.muscleTargets?.[m] ?? s.weeklySetTarget;

/** True when every muscle already has exactly this target. */
export function isAdopted(a: InsightAction, s: Pick<Settings, 'weeklySetTarget' | 'muscleTargets'>): boolean {
  return a.muscles.every((m) => s.muscleTargets?.[m]?.min === a.min && s.muscleTargets?.[m]?.max === a.max);
}

/** "Your chest target is 12–16 sets a week." */
export const adoptedText = (a: InsightAction) => `Your ${musclesText(a.muscles)} target is ${a.min}–${a.max} sets a week.`;

/** The confirmation sheet's lines: what changes, from what. */
export function adoptSummary(a: InsightAction, s: Pick<Settings, 'weeklySetTarget' | 'muscleTargets'>): string[] {
  return a.muscles.map((m) => {
    const cur = targetOf(m, s);
    const own = !!s.muscleTargets?.[m];
    return `${MUSCLE_LABELS[m]}: ${cur.min}–${cur.max} sets a week${own ? '' : ' (your general target)'} becomes ${a.min}–${a.max}.`;
  });
}

/** The muscle targets after adopting (others unchanged). */
export function adoptedTargets(a: InsightAction, current: Settings['muscleTargets']): NonNullable<Settings['muscleTargets']> {
  const next = { ...current };
  for (const m of a.muscles) next[m] = { min: a.min, max: a.max };
  return next;
}

// ---------------------------------------------------------------------------
// Still learning and the empty state

export interface LearningItem {
  kind: InsightKind;
  heading: string;
  /** The engine's sentence without its "Set ranges: " prefix. */
  text: string;
  have: number;
  need: number;
  /** 0–1. */
  progress: number;
  /** Rough month it could have enough, at the current pace (4-week windows only). */
  eta?: string;
}

const MONTH_YEAR = (ts: number) => new Date(ts).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** What each kind still needs, with a rough date for the window-based ones. */
export function learningItems(view: Pick<InsightsView, 'notEnough' | 'usableWindows' | 'closedWindows' | 'computedAt'>): LearningItem[] {
  // Share of closed windows that were usable so far (breaks, sick days and light months are left out).
  const pace = view.closedWindows ? Math.max(0.25, view.usableWindows / view.closedWindows) : 1;
  return [...view.notEnough]
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
    .map((n: NotEnoughData): LearningItem => {
      const text = n.text.replace(/^[^:]+:\s*/, '');
      const item: LearningItem = {
        kind: n.kind,
        heading: KIND_HEADINGS[n.kind],
        text: text.charAt(0).toUpperCase() + text.slice(1),
        have: n.have,
        need: n.need,
        progress: n.need > 0 ? Math.max(0, Math.min(1, n.have / n.need)) : 0,
      };
      if (n.measure === 'windows' && n.have < n.need) {
        // The window in progress counts once it closes; each later one at the current pace.
        const left = n.need - n.have;
        item.eta = `At your current pace, around ${MONTH_YEAR(view.computedAt + (left / pace) * 28 * 86_400_000)}.`;
      }
      return item;
    });
}

export interface EmptyText {
  title: string;
  message: string;
}

/** The screen when nothing is shown (before hiding): new users, still learning, or nothing clear. */
export function emptyText(view: Pick<InsightsView, 'workoutCount' | 'notEnough'>): EmptyText {
  if (!view.workoutCount) {
    return {
      title: 'Nothing to learn from yet',
      message: 'Log your workouts as usual. After a few months of regular training, patterns in your good days can start to show; set and rep ranges need about a year of history.',
    };
  }
  if (view.notEnough.length) {
    return {
      title: 'Still learning your patterns',
      message: 'Jim only shows patterns that hold up in your own data. Keep logging as usual; below is what each kind still needs.',
    };
  }
  return {
    title: 'Nothing clear yet',
    message: 'Everything with enough data was checked, and no pattern was clear enough to show. That is a result too: nothing stood out as working better than the rest.',
  };
}

export const INTRO = 'Patterns in your own training. Only ones that hold up in your data are shown, never as cause and effect.';

/** Shown when the insights come from the demo data. */
export const DEMO_NOTE = 'From the demo data. Your own patterns show once you log real workouts.';

export const hiddenCountText = (n: number) => `Show hidden (${n})`;
