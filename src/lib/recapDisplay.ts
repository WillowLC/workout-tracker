// Turn RecapData (numbers) into the pre-formatted RecapDisplay the cards render.
import type { Exercise, Settings, Workout } from '../domain/types';
import type { Highlight, MetricKey, RateKey, RecapData, Region, TotalKey } from '../domain/recap';
import { NEUTRAL_METRICS, metricValue, pctChange, recapTitle } from '../domain/recap';
import { MUSCLE_LABELS, volumeLevels } from '../domain/muscles';
import { WEEK_DAYS } from '../domain/templates';
import { comparisonPhrase, formatBigWeight, formatComparison, pickComparison, seededRng } from '../domain/volumeComparison';
import { formatDuration, toDisplayWeight } from '../domain/units';
import type { CompareRow, PushPullView, RecapDisplay } from '../components/RecapCards';
import { formatDate, formatKg, formatSet } from './format';
import { topTrendLifts } from '../domain/trends';
import { liftTrendView, muscleTrendViews, trendMonthLabels } from './trendDisplay';
import { formatIntensity, intensityLabel } from '../domain/intensity';
import type { IntensityStats } from '../domain/recap';

const TIME_LABEL = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' } as const;

type Unit = Settings['unit'];

/** Short weight for tables: "8,450 kg", "110.9k kg", "1.24M kg". */
export function compactWeight(kg: number, unit: Unit): string {
  const v = toDisplayWeight(kg, unit);
  if (v >= 1e6) return `${(v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 })}M ${unit}`;
  if (v >= 1e4) return `${(v / 1e3).toLocaleString('en-US', { maximumFractionDigits: 1 })}k ${unit}`;
  return `${Math.round(v).toLocaleString('en-US')} ${unit}`;
}

const one = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const int = (n: number) => Math.round(n).toLocaleString('en-US');

interface MetricInfo {
  label: string;
  /** For rankings: "Most workouts", "Highest volume per session". */
  most: string;
  fmt: (v: number, unit: Unit) => string;
}

export const METRICS: Record<MetricKey, MetricInfo> = {
  workouts: { label: 'Workouts', most: 'Most workouts', fmt: int },
  trainingDays: { label: 'Training days', most: 'Most training days', fmt: int },
  timeMs: { label: 'Time training', most: 'Most time training', fmt: (v) => formatDuration(v) },
  sets: { label: 'Sets', most: 'Most sets', fmt: int },
  reps: { label: 'Reps', most: 'Most reps', fmt: int },
  volumeKg: { label: 'Volume', most: 'Highest volume', fmt: compactWeight },
  prs: { label: 'PRs', most: 'Most PRs', fmt: int },
  restDays: { label: 'Rest days', most: 'Most rest days', fmt: int },
  distinctExercises: { label: 'Exercises', most: 'Most different exercises', fmt: int },
  bestSessionVolumeKg: { label: 'Biggest session', most: 'Biggest session', fmt: compactWeight },
  longestSessionMs: { label: 'Longest session', most: 'Longest session', fmt: (v) => formatDuration(v) },
  volumePerSession: { label: 'Volume', most: 'Highest volume per session', fmt: compactWeight },
  setsPerSession: { label: 'Sets', most: 'Most sets per session', fmt: one },
  repsPerSession: { label: 'Reps', most: 'Most reps per session', fmt: int },
  minutesPerSession: { label: 'Duration', most: 'Longest sessions', fmt: (v) => `${Math.round(v)} min` },
  exercisesPerSession: { label: 'Exercises', most: 'Most exercises per session', fmt: one },
  setsPerExercise: { label: 'Sets per exercise', most: 'Most sets per exercise', fmt: one },
  sessionsPerWeek: { label: 'Workouts', most: 'Most workouts per week', fmt: one },
  trainingDaysPerWeek: { label: 'Training days', most: 'Most training days per week', fmt: one },
  setsPerWeek: { label: 'Sets', most: 'Most sets per week', fmt: one },
  repsPerWeek: { label: 'Reps', most: 'Most reps per week', fmt: int },
  volumePerWeek: { label: 'Volume', most: 'Highest volume per week', fmt: compactWeight },
  minutesPerWeek: { label: 'Time training', most: 'Most time per week', fmt: (v) => formatDuration(v * 60_000) },
  sessionsPerMonth: { label: 'Workouts', most: 'Most workouts per month', fmt: one },
  trainingDaysPerMonth: { label: 'Training days', most: 'Most training days per month', fmt: one },
  setsPerMonth: { label: 'Sets', most: 'Most sets per month', fmt: int },
  repsPerMonth: { label: 'Reps', most: 'Most reps per month', fmt: int },
  volumePerMonth: { label: 'Volume', most: 'Highest volume per month', fmt: compactWeight },
  minutesPerMonth: { label: 'Time training', most: 'Most time per month', fmt: (v) => formatDuration(v * 60_000) },
  prsPerMonth: { label: 'PRs', most: 'Most PRs per month', fmt: one },
  repsPerSet: { label: 'Reps per set', most: 'Most reps per set', fmt: one },
  volumePerSet: { label: 'Volume per set', most: 'Highest volume per set', fmt: (v, u) => formatKg(v, u) },
  kgPerRep: { label: 'Avg weight per rep', most: 'Heaviest average weight per rep', fmt: (v, u) => formatKg(v, u) },
  kgPerMinute: { label: 'Volume per minute', most: 'Densest training', fmt: (v, u) => `${int(toDisplayWeight(v, u))} ${u}/min` },
};

/** Names used in sentences: "volume per session", "workouts per week". */
const SENTENCE_NAME: Partial<Record<MetricKey, string>> = {
  volumePerSession: 'Volume per session',
  setsPerSession: 'Sets per session',
  sessionsPerWeek: 'Workouts per week',
  kgPerRep: 'Average weight per rep',
  kgPerMinute: 'Volume per minute',
  volumeKg: 'Volume',
  workouts: 'Workouts',
  sets: 'Sets',
};

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

const monthLong = (m: number) => new Date(2000, m, 1).toLocaleDateString('en-US', { month: 'long' });
const monthShort = (m: number) => new Date(2000, m, 1).toLocaleDateString('en-US', { month: 'short' });

export function highlightText(h: Highlight, d: Pick<RecapData, 'ref'>, unit: Unit): { text: string; tone: 'up' | 'down' } {
  const kind = d.ref.kind;
  const prevName = kind === 'month' ? monthLong((d.ref.month! + 11) % 12) : String(d.ref.year - 1);
  switch (h.kind) {
    case 'rank': {
      const m = METRICS[h.metric];
      const value = m.fmt(h.value, unit);
      if (h.rank === 1) return { text: `${m.most} of any ${kind}: ${value}`, tone: 'up' };
      const most = m.most.replace(/^(Most|Highest|Heaviest|Longest|Densest)/, (w) => `${ordinal(h.rank)}-${w.toLowerCase()}`);
      return { text: `${most} of your ${h.of} ${kind}s: ${value}`, tone: 'up' };
    }
    case 'vsPrev': {
      const name = SENTENCE_NAME[h.metric] ?? METRICS[h.metric].label;
      return { text: `${name} ${h.pct >= 0 ? 'up' : 'down'} ${Math.abs(Math.round(h.pct))}% on ${prevName}: ${METRICS[h.metric].fmt(h.value, unit)}`, tone: h.pct >= 0 ? 'up' : 'down' };
    }
    case 'vsAvg': {
      const name = SENTENCE_NAME[h.metric] ?? METRICS[h.metric].label;
      const f = METRICS[h.metric].fmt;
      return {
        text: `${name} ${Math.abs(Math.round(h.pct))}% ${h.pct >= 0 ? 'above' : 'below'} your ${h.months}-month average: ${f(h.value, unit)} vs ${f(h.avg, unit)}`,
        tone: h.pct >= 0 ? 'up' : 'down',
      };
    }
    case 'stronger':
      return { text: `Stronger on ${h.up} of ${h.of} lifts than in ${prevName}`, tone: 'up' };
    case 'allTimeBests':
      return { text: `All-time best e1RM on ${h.count} lifts`, tone: 'up' };
    case 'everyWeek':
      return { text: `Trained every single week: ${h.weeks} of ${h.weeks}`, tone: 'up' };
    case 'newExercises':
      return { text: `Tried ${h.count} new exercises`, tone: 'up' };
    case 'intensity':
      return {
        text: `Sessions felt ${h.delta > 0 ? 'harder' : 'easier'}: average intensity ${formatIntensity(h.avg)}/10, ${h.delta > 0 ? 'up' : 'down'} ${formatIntensity(Math.abs(h.delta))} on ${prevName}`,
        tone: 'up',
      };
  }
}

const WEEKDAY_PLURAL = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const WEEKDAY_LETTER = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Short sentences about what the hard sessions had in common. Only the ones with a real difference. */
export function intensityInsights(x: IntensityStats): string[] {
  const out: string[] = [];
  const f = formatIntensity;
  const days = x.byWeekday.map((d, i) => ({ ...d, i })).filter((d): d is { avg: number; n: number; i: number } => d.avg !== undefined);
  if (days.length >= 2) {
    const hi = days.reduce((a, d) => (d.avg > a.avg ? d : a));
    const lo = days.reduce((a, d) => (d.avg < a.avg ? d : a));
    if (hi.avg - lo.avg >= 0.5) out.push(`${WEEKDAY_PLURAL[hi.i]} felt hardest (${f(hi.avg)}), ${WEEKDAY_PLURAL[lo.i]} easiest (${f(lo.avg)}).`);
  }
  if (x.byName.length >= 2) {
    const hi = x.byName[0];
    const lo = x.byName[x.byName.length - 1];
    if (hi.avg - lo.avg >= 0.5) out.push(`${hi.name} was your toughest workout (${f(hi.avg)} on average); ${lo.name} the gentlest (${f(lo.avg)}).`);
  }
  const times = (Object.entries(x.byTime) as [string, { avg?: number; n: number }][]).filter(([, t]) => t.avg !== undefined && t.n >= 2);
  if (times.length >= 2) {
    const hi = times.reduce((a, t) => (t[1].avg! > a[1].avg! ? t : a));
    const lo = times.reduce((a, t) => (t[1].avg! < a[1].avg! ? t : a));
    if (hi[1].avg! - lo[1].avg! >= 0.5) out.push(`${hi[0][0].toUpperCase()}${hi[0].slice(1)} sessions felt harder than ${lo[0]} ones: ${f(hi[1].avg!)} vs ${f(lo[1].avg!)}.`);
  }
  if (x.prDays && Math.abs(x.prDays.withPR - x.prDays.without) >= 0.3) {
    out.push(x.prDays.withPR > x.prDays.without
      ? `PR days felt harder: ${f(x.prDays.withPR)} vs ${f(x.prDays.without)} on days without one.`
      : `Your PRs came on easier days: ${f(x.prDays.withPR)} vs ${f(x.prDays.without)} without one.`);
  }
  const h = x.harderSessions;
  if (h) {
    const parts: string[] = [];
    if (h.volumePct !== null && Math.abs(h.volumePct) >= 5) parts.push(`moved ${Math.abs(Math.round(h.volumePct))}% ${h.volumePct > 0 ? 'more' : 'less'} volume`);
    if (h.minutesPct !== null && Math.abs(h.minutesPct) >= 5) parts.push(`ran ${Math.abs(Math.round(h.minutesPct))}% ${h.minutesPct > 0 ? 'longer' : 'shorter'}`);
    if (parts.length) out.push(`Sessions you rated above your average ${parts.join(' and ')}.`);
  }
  return out;
}

const REGION_ORDER: Region[] = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core'];

/** Every lifter type, for the spin before the reveal. */
export const PERSONA_NAMES = [
  'The Metronome', 'The Record Breaker', 'The Powerhouse', 'The Pump Chaser', 'The Leg Day Loyalist', 'The Upper-Body Specialist',
  'The Volume Machine', 'The Explorer', 'The Early Bird', 'The Night Owl', 'The Balanced Builder', 'The Steady Grinder',
  'The Redliner', 'The Smooth Operator',
];

export interface Persona {
  name: string;
  blurb: string;
  /** Short reasons, e.g. "52% heavy sets". */
  traits: string[];
}

/**
 * A playful "lifter type" for the period, picked from the strongest signal in
 * the data. Deterministic: the same recap always gets the same type.
 */
export function lifterPersona(d: RecapData): Persona {
  const zones = d.repZones.heavy + d.repZones.moderate + d.repZones.light;
  const heavy = zones ? d.repZones.heavy / zones : 0;
  const light = zones ? d.repZones.light / zones : 0;
  const legs = d.regions.find((r) => r.region === 'Legs')?.share ?? 0;
  const perSession = d.curRates.setsPerSession ?? 0;
  const start = d.usualStart;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const options: { score: number; p: Persona }[] = [];
  if (d.weeksTotal >= 3 && d.weeksTrained === d.weeksTotal) {
    options.push({ score: 70 + d.weeksTotal, p: { name: 'The Metronome', blurb: 'Not a single week missed. Rain, work, life: you still showed up.', traits: [`${d.weeksTrained} of ${d.weeksTotal} weeks`, `${d.workouts} workouts`] } });
  }
  if (d.prCount >= Math.max(5, d.workouts)) {
    options.push({ score: 72 + d.prCount / 2, p: { name: 'The Record Breaker', blurb: 'PRs fell like dominoes. Your old numbers never stood a chance.', traits: [`${d.prCount} PRs`, `${d.prExercises} lifts improved`] } });
  }
  if (zones >= 20 && heavy >= 0.4) {
    options.push({ score: 60 + heavy * 40, p: { name: 'The Powerhouse', blurb: 'Low reps, big plates. You came to move serious weight.', traits: [`${pct(heavy)} of sets at 1 to 5 reps`] } });
  }
  if (zones >= 20 && light >= 0.35) {
    options.push({ score: 58 + light * 40, p: { name: 'The Pump Chaser', blurb: 'High reps, deep burn, sleeves feeling tight.', traits: [`${pct(light)} of sets at 13+ reps`] } });
  }
  if (legs >= 0.35 && d.sets >= 30) {
    options.push({ score: 62 + legs * 30, p: { name: 'The Leg Day Loyalist', blurb: 'Others skip it. You built a whole personality around it.', traits: [`${pct(legs)} of sets on legs`] } });
  }
  if ((d.upperLower ?? 0) >= 3.5 && d.sets >= 30) {
    options.push({ score: 55, p: { name: 'The Upper-Body Specialist', blurb: 'Chest, back, arms, repeat. Legs are a rumour.', traits: [`Upper : lower ${one(d.upperLower!)} : 1`] } });
  }
  if (perSession >= 22 && d.workouts >= 3) {
    options.push({ score: 57 + perSession / 4, p: { name: 'The Volume Machine', blurb: 'Set after set after set. Your sessions are marathons.', traits: [`${one(perSession)} sets per session`] } });
  }
  if (d.newExercises.length >= 4) {
    options.push({ score: 50 + d.newExercises.length, p: { name: 'The Explorer', blurb: 'New movements, new angles. Nothing stays boring for long.', traits: [`${d.newExercises.length} new exercises`] } });
  }
  if (start !== undefined && start < 8 * 60 && d.workouts >= 3) {
    options.push({ score: 54, p: { name: 'The Early Bird', blurb: 'Lifting before most people find their keys.', traits: [`Usually starts before 8 am`] } });
  }
  if (start !== undefined && start >= 20 * 60 && d.workouts >= 3) {
    options.push({ score: 54, p: { name: 'The Night Owl', blurb: 'When the gym empties out, you get to work.', traits: [`Usually starts after 8 pm`] } });
  }
  if (d.pushPull !== undefined && d.pushPull >= 0.85 && d.pushPull <= 1.18 && d.workouts >= 4) {
    options.push({ score: 45, p: { name: 'The Balanced Builder', blurb: 'Push, pull, legs, core: everything gets its turn.', traits: [`Push : pull ${ratioText2(d.pushPull)}`] } });
  }
  const x = d.intensity;
  if (x && x.rated >= 4 && x.avg >= 8.3) {
    options.push({ score: 64 + x.avg, p: { name: 'The Redliner', blurb: 'No easy days. Every session rated near the top of the scale.', traits: [`Average intensity ${formatIntensity(x.avg)}/10`, `${x.bands.hard} hard sessions`] } });
  }
  if (x && x.rated >= 4 && x.avg <= 4.5) {
    options.push({ score: 48, p: { name: 'The Smooth Operator', blurb: 'Controlled, sustainable, always something left in the tank.', traits: [`Average intensity ${formatIntensity(x.avg)}/10`] } });
  }
  options.sort((a, b) => b.score - a.score);
  return options[0]?.p ?? { name: 'The Steady Grinder', blurb: 'No drama, no shortcuts. Just showing up and doing the work.', traits: [`${d.workouts} workout${d.workouts === 1 ? '' : 's'}`] };
}

/** "14.5 hours under the bar." */
function timeLine(ms: number): string {
  const hours = ms / 3_600_000;
  if (hours < 1) return `${Math.max(1, Math.round(ms / 60_000))} minutes under the bar. Short and sharp.`;
  const h = hours < 10 ? one(hours) : int(hours);
  return `${h} hour${h === '1' ? '' : 's'} under the bar.`;
}

/** Things that take about as long as the training time. Hours each; `one` reads after "That's about" / "That's". */
const TIME_COMPARISONS: { hours: number; many: (n: string) => string; one: string }[] = [
  { hours: 2, many: (n) => `${n} movies back to back`, one: 'a whole movie' },
  { hours: 22 / 60, many: (n) => `${n} sitcom episodes`, one: 'a sitcom episode' },
  { hours: 4.5, many: (n) => `${n} marathons at an average finishing time`, one: 'a marathon at an average finishing time' },
  { hours: 1.25, many: (n) => `${n} flights from London to Paris`, one: 'a flight from London to Paris' },
  { hours: 2.5, many: (n) => `${n} flights from London to Rome`, one: 'a flight from London to Rome' },
  { hours: 6, many: (n) => `${n} flights from New York to Los Angeles`, one: 'a flight from New York to Los Angeles' },
  { hours: 7, many: (n) => `${n} flights from London to Dubai`, one: 'a flight from London to Dubai' },
  { hours: 7.5, many: (n) => `${n} flights from London to New York`, one: 'a flight from London to New York' },
  { hours: 11, many: (n) => `${n} flights from Los Angeles to Tokyo`, one: 'a flight from Los Angeles to Tokyo' },
  { hours: 14, many: (n) => `${n} flights from London to Tokyo`, one: 'a flight from London to Tokyo' },
  { hours: 18.5, many: (n) => `${n} flights from Singapore to New York, the longest in the world`, one: 'the longest flight in the world, Singapore to New York' },
  { hours: 22, many: (n) => `${n} flights from London to Sydney`, one: 'a flight from London to Sydney' },
  { hours: 8, many: (n) => `${n} full nights of sleep`, one: 'a full night of sleep' },
  { hours: 1.75, many: (n) => `${n} football matches, half-time included`, one: 'a football match, half-time included' },
  { hours: 1, many: (n) => `${n} hour-long podcast episodes`, one: 'an hour-long podcast episode' },
  { hours: 0.75, many: (n) => `${n} albums, start to finish`, one: 'an album, start to finish' },
  { hours: 4, many: (n) => `${n} rounds of golf`, one: 'a round of golf' },
  { hours: 11.4, many: (n) => `${n} back-to-back viewings of the extended Lord of the Rings trilogy`, one: 'the whole extended Lord of the Rings trilogy' },
  { hours: 24, many: (n) => `${n} full days, around the clock`, one: 'a full day, around the clock' },
  { hours: 40, many: (n) => `${n} full working weeks`, one: 'a full working week' },
  { hours: 0.1, many: (n) => `${n} soft-boiled eggs, cooked one at a time`, one: 'a soft-boiled egg' },
];

const pickOne = <T>(xs: T[], rng: () => number): T | undefined => (xs.length ? xs[Math.min(xs.length - 1, Math.floor(rng() * xs.length))] : undefined);

/** "That's about 7 movies back to back." for every comparison that fits the time at least once. */
export function timeComparisons(ms: number): string[] {
  const hours = ms / 3_600_000;
  const out: string[] = [];
  for (const c of TIME_COMPARISONS) {
    const ratio = hours / c.hours;
    if (ratio < 0.9 || ratio > 5000) continue;
    const n = ratio < 10 ? Math.round(ratio * 2) / 2 : Math.round(ratio);
    if (n === 1) {
      out.push(`That's about ${c.one}.`);
      continue;
    }
    const whole = Math.floor(n);
    const text = n !== whole ? `${whole}½` : int(n);
    out.push(`That's about ${c.many(text)}.`);
  }
  return out;
}

function dayLine(day: number): string {
  const lines = [
    'Starting the week strong, every week.',
    'Tuesdays are for lifting. Apparently.',
    'Midweek is your moment.',
    "Thursday: the gains don't wait for Friday.",
    'Ending the work week on a high.',
    'Weekend warrior, reporting for duty.',
    'Sunday reset, done properly.',
  ];
  return lines[day] ?? '';
}

/** "1.08 : 1" / "1 : 1.25": the larger side over the smaller, two decimals. */
export const ratioText2 = (r: number) => (r >= 1 ? `${r.toFixed(2)} : 1` : `1 : ${(1 / r).toFixed(2)}`);

/**
 * Push : pull with a verdict. Within about 10% of 1 : 1 is balanced; leaning
 * to pull is fine for shoulders up to 1 : 1.5; leaning to push is flagged
 * sooner, and strongly past 1.33 : 1.
 */
export function pushPullView(r: number, sets: { push: number; pull: number }, prev?: number): PushPullView {
  const base = { value: ratioText2(r), pushShare: r / (1 + r), pushSets: one(sets.push), pullSets: one(sets.pull), prev: prev !== undefined ? ratioText2(prev) : undefined };
  if (r >= 0.9 && r <= 1.11) return { ...base, tone: 'good', verdict: 'Balanced', hint: 'Pressing and pulling are evenly matched. Exactly what healthy shoulders like.' };
  if (r < 0.9) {
    return r >= 0.67
      ? { ...base, tone: 'good', verdict: 'Pull-leaning', hint: 'A bit more pulling than pushing: a good place for posture and shoulders.' }
      : { ...base, tone: 'warn', verdict: 'Pull-heavy', hint: 'Far more pulling than pushing. Some pressing would round things out.' };
  }
  return r <= 1.33
    ? { ...base, tone: 'warn', verdict: 'Push-leaning', hint: 'Slightly more pressing than pulling. A few extra rows or pulldowns would even it out.' }
    : { ...base, tone: 'bad', verdict: 'Push-heavy', hint: 'Much more pressing than pulling. Add rows, pulldowns and face pulls to protect your shoulders.' };
}

type Summary = NonNullable<RecapDisplay['story']>['summary'];

/** The last card: everything worth sharing about the period at a glance. */
function summaryCard(d: RecapData, persona: Persona, topLifts: string[], comparison: string | undefined, name: (id: string) => string, unit: Unit): Summary {
  const hours = d.totalTimeMs / 3_600_000;
  const moments: { label: string; value: string }[] = [];
  if (d.biggestJump) moments.push({ label: 'Biggest jump', value: `${name(d.biggestJump.exerciseId)} +${d.biggestJump.pct.toFixed(1)}%` });
  if (d.heaviestSet) moments.push({ label: 'Heaviest set', value: `${name(d.heaviestSet.exerciseId)} ${formatSet(d.heaviestSet.set, 'weight_reps', unit)}` });
  const compared = d.strength.up + d.strength.flat + d.strength.down;
  if (compared) moments.push({ label: 'Stronger on', value: `${d.strength.up} of ${compared} lifts` });
  if (d.intensity) moments.push({ label: 'Intensity', value: `${formatIntensity(d.intensity.avg)}/10 · ${intensityLabel(d.intensity.avg)}` });
  if (d.longestWeekStreak > 1) moments.push({ label: 'Longest streak', value: `${d.longestWeekStreak} weeks in a row` });
  if (d.favouriteDay !== undefined && d.workouts >= 3) moments.push({ label: 'Favourite day', value: `${WEEK_DAYS[d.favouriteDay]}${d.favouriteTime ? ` ${TIME_LABEL[d.favouriteTime].toLowerCase()}s` : ''}` });
  if (d.longestSession && d.workouts > 1) moments.push({ label: 'Longest session', value: formatDuration(d.longestSession.ms) });
  if (d.newExercises.length) moments.push({ label: 'New exercises', value: String(d.newExercises.length) });
  const top = [...d.regions].sort((a, b) => b.share - a.share)[0];
  const rhythm = d.ref.kind === 'month'
    ? { label: 'Workouts per week', bars: d.buckets.map((b) => ({ label: `${new Date(b.start).getDate()}–${new Date(b.end - 1).getDate()}`, value: b.workouts })) }
    : { label: 'Workouts per month', bars: d.buckets.map((b, m) => ({ label: monthShort(m), value: b.workouts })) };
  return {
    persona: persona.name,
    traits: persona.traits.slice(0, 2),
    topLifts,
    topMuscle: d.topMuscle ? MUSCLE_LABELS[d.topMuscle.muscle] : undefined,
    topRegion: top && top.share > 0 ? `${top.region} · ${Math.round(top.share * 100)}%` : undefined,
    comparison: d.volumeKg > 0 ? comparison : undefined,
    moments: moments.slice(0, 5),
    rhythm,
    stats: [
      { label: 'Workouts', value: String(d.workouts) },
      { label: 'Hours', value: hours < 10 ? one(hours) : int(hours) },
      { label: 'Volume', value: compactWeight(d.volumeKg, unit) },
      { label: 'PRs', value: String(d.prCount) },
      { label: 'Sets', value: int(d.sets) },
      { label: 'Weeks', value: `${d.weeksTrained}/${d.weeksTotal}` },
    ],
  };
}

/** Per-month rows for a "monthly" table: totals per average month. */
const PER_MONTH: { rate: RateKey; total: TotalKey }[] = [
  { rate: 'sessionsPerMonth', total: 'workouts' },
  { rate: 'trainingDaysPerMonth', total: 'trainingDays' },
  { rate: 'setsPerMonth', total: 'sets' },
  { rate: 'repsPerMonth', total: 'reps' },
  { rate: 'volumePerMonth', total: 'volumeKg' },
  { rate: 'minutesPerMonth', total: 'timeMs' },
  { rate: 'prsPerMonth', total: 'prs' },
];

/**
 * The "Per month" table. A year: its average month vs last year's. A month:
 * this month vs your average month (the recent-months baseline); while the
 * month is running, its pace per month. Left out when a month has no
 * earlier months to average.
 */
function perMonthRows(d: RecapData, unit: Unit, curLabel: string, prevLabel: string): Pick<RecapDisplay, 'perMonth'> {
  const fmt = (k: RateKey, v: number | undefined) => (v === undefined ? '–' : METRICS[k].fmt(v, unit));
  const asRate = (k: TotalKey, v: number) => (k === 'timeMs' ? v / 60_000 : v);
  if (d.ref.kind === 'year') {
    return {
      perMonth: {
        cur: curLabel,
        prev: prevLabel,
        rows: PER_MONTH.map(({ rate }) => {
          const cur = d.curRates[rate];
          const prev = d.prevRates[rate];
          return { label: METRICS[rate].label, value: fmt(rate, cur), prev: d.prev.workouts ? fmt(rate, prev) : '–', change: d.prev.workouts ? pctChange(cur, prev) : null };
        }),
      },
    };
  }
  const b = d.baseline;
  if (!b) return {};
  return {
    perMonth: {
      cur: d.partial ? 'Pace' : curLabel,
      prev: 'Avg',
      note: `Avg: your average month, over the ${b.months} months before.${d.partial ? ' Pace: where this month is heading.' : ''}`,
      rows: PER_MONTH.map(({ rate, total }) => {
        const t = b.totals[total];
        const cur = d.partial || t === undefined ? d.curRates[rate] : asRate(total, d.cur[total]);
        const prev = d.partial || t === undefined ? b.rates[rate] : asRate(total, t);
        return { label: METRICS[rate].label, value: fmt(rate, cur), prev: fmt(rate, prev), change: pctChange(cur, prev) };
      }),
    },
  };
}

/**
 * `rng` picks the time comparison on the Showing up card: pass a fresh one
 * each time the recap is opened for a different comparison each time.
 */
export function buildRecapDisplay(d: RecapData, exMap: Map<string, Exercise>, settings: Settings, now: number, lifetimeKg?: number, workouts?: Workout[], rng: () => number = Math.random): RecapDisplay {
  const unit = settings.unit;
  const name = (id: string) => exMap.get(id)?.name ?? 'Unknown exercise';
  const tracking = (id: string) => exMap.get(id)?.trackingType ?? 'weight_reps';
  const key = d.ref.kind === 'month' ? `${d.ref.year}-${d.ref.month}` : String(d.ref.year);
  const pick = pickComparison(d.volumeKg, [], seededRng(`recap-${key}`));
  const endShown = d.period.end - 1;
  const subtitle = d.ref.kind === 'month'
    ? d.partial
      ? `${formatDate(d.period.start, { day: 'numeric', month: 'long' })} – ${formatDate(endShown, { day: 'numeric', month: 'long', year: 'numeric' })}`
      : formatDate(d.period.start, { month: 'long', year: 'numeric' })
    : `${formatDate(d.period.start, { day: 'numeric', month: 'short' })} – ${formatDate(endShown, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const curLabel = d.ref.kind === 'month' ? monthShort(d.ref.month!) : String(d.ref.year);
  const prevLabel = d.ref.kind === 'month' ? monthShort((d.ref.month! + 11) % 12) : String(d.ref.year - 1);
  const partialNote = d.partial
    ? `So far, compared with the same ${d.ref.kind === 'month' ? 'days' : 'dates'} of ${d.ref.kind === 'month' ? monthLong((d.ref.month! + 11) % 12) : d.ref.year - 1}.`
    : undefined;

  const row = (k: MetricKey, label = METRICS[k].label): CompareRow => {
    const cur = metricValue(d.cur, d.curRates, k);
    const prev = metricValue(d.prev, d.prevRates, k);
    return {
      label,
      value: cur === undefined ? '–' : METRICS[k].fmt(cur, unit),
      prev: prev === undefined || d.prev.workouts === 0 ? '–' : METRICS[k].fmt(prev, unit),
      change: pctChange(cur, prev),
      neutral: NEUTRAL_METRICS.has(k),
    };
  };

  // --- Strength
  const s = d.strength;
  const comparedLifts = s.up + s.flat + s.down;
  // Fresh starts take more room per lift: five fit the card.
  const lifts = d.lifts.slice(0, comparedLifts ? 6 : 5).map((l) => {
    const t = tracking(l.exerciseId);
    const sessions = `${l.sessions} session${l.sessions === 1 ? '' : 's'}`;
    // Nothing to compare with: show what was actually lifted the first time, not an estimate.
    if (l.first) {
      const day = (ts: number) => formatDate(ts, { day: 'numeric', month: 'short', year: 'numeric' });
      return {
        name: name(l.exerciseId),
        detail: `${sessions} · best ${formatSet(l.bestSet, t, unit)}`,
        first: {
          date: day(l.first.date),
          set: formatSet(l.first.set, t, unit),
          best: { date: day(l.first.best.date), set: formatSet(l.first.best.set, t, unit) },
          stillBest: l.first.best.date === l.first.date,
        },
        allTime: false,
      };
    }
    return {
      name: name(l.exerciseId),
      detail: `${sessions} · best ${formatSet(l.bestSet, t, unit)}`,
      e1rm: l.e1rm !== undefined ? formatKg(l.e1rm, unit) : undefined,
      before: l.before !== undefined ? formatKg(l.before, unit) : undefined,
      pct: l.pct,
      allTime: l.allTimeBest,
    };
  });

  // --- Consistency
  const bars = d.ref.kind === 'month'
    ? d.buckets.map((b) => ({
        label: `${new Date(b.start).getDate()}–${new Date(b.end - 1).getDate()}`,
        value: b.workouts,
        text: `${b.workouts}`,
      }))
    : d.buckets.map((b, m) => ({ label: new Date(2000, m, 1).toLocaleDateString('en-US', { month: 'narrow' }), value: b.workouts, text: `${b.workouts}` }));
  const consistencyStats: { label: string; value: string }[] = [
    { label: 'Weeks trained', value: `${d.weeksTrained} of ${d.weeksTotal}` },
    { label: 'Longest streak', value: `${d.longestWeekStreak} week${d.longestWeekStreak === 1 ? '' : 's'}` },
    { label: 'Training days', value: `${d.cur.trainingDays} of ${d.cur.days}` },
  ];
  if (d.avgDaysBetween !== undefined) consistencyStats.push({ label: 'Average gap', value: `${one(d.avgDaysBetween)} days` });
  if (d.longestBreakDays !== undefined) consistencyStats.push({ label: 'Longest break', value: `${d.longestBreakDays} rest day${d.longestBreakDays === 1 ? '' : 's'}` });

  // --- Balance
  const ratioText = (r: number) => (r >= 1 ? `${one(r)} : 1` : `1 : ${one(1 / r)}`);
  const ratios: { label: string; value: string; hint: string }[] = [];
  const pushPull = d.pushPull !== undefined ? pushPullView(d.pushPull, d.pushPullSets, d.prev.workouts ? d.prevPushPull : undefined) : undefined;
  if (d.upperLower !== undefined) ratios.push({ label: 'Upper : lower', value: ratioText(d.upperLower), hint: 'Upper-body sets vs leg sets.' });
  const under = d.underTarget.slice(0, 4).map((u) => ({ name: MUSCLE_LABELS[u.muscle], value: `${one(u.perWeek)} of ${u.min} sets/week` }));
  const over = d.overTarget.slice(0, 3).map((o) => ({ name: MUSCLE_LABELS[o.muscle], value: `${one(o.perWeek)} sets/week, max ${o.max}` }));

  // --- Effort
  const zoneTotal = d.repZones.heavy + d.repZones.moderate + d.repZones.light;
  const prevZoneTotal = d.prevRepZones.heavy + d.prevRepZones.moderate + d.prevRepZones.light;
  const zone = (k: 'heavy' | 'moderate' | 'light', label: string, hint: string) => ({
    label,
    hint,
    share: zoneTotal ? d.repZones[k] / zoneTotal : 0,
    prevShare: prevZoneTotal ? d.prevRepZones[k] / prevZoneTotal : undefined,
  });
  const effortStats: { label: string; value: string }[] = [
    { label: 'Failure sets', value: String(d.setTypes.failure) },
    { label: 'Drop sets', value: String(d.setTypes.drop) },
    { label: 'Warm-up sets', value: String(d.setTypes.warmup) },
  ];
  if (d.avgRpe !== undefined) effortStats.push({ label: 'Average RPE', value: `${one(d.avgRpe)} (${d.rpeSets} sets)` });
  if (d.intensity) effortStats.push({ label: 'Average intensity', value: `${formatIntensity(d.intensity.avg)}/10 (${d.intensity.rated} rated)` });

  // --- Habits
  const favourites: RecapDisplay['favourites'] = [];
  if (d.topExercise) favourites.push({ label: 'Most-trained exercise', value: `${name(d.topExercise.exerciseId)} · ${d.topExercise.sets} sets` });
  if (d.topMuscle) favourites.push({ label: 'Most-trained muscle', value: `${MUSCLE_LABELS[d.topMuscle.muscle]} · ${one(d.topMuscle.sets)} sets` });
  if (d.favouriteDay !== undefined) favourites.push({ label: 'Favourite day', value: WEEK_DAYS[d.favouriteDay] });
  if (d.favouriteTime) {
    const at = d.usualStart !== undefined ? ` · usually around ${new Date(2000, 0, 1, Math.floor(d.usualStart / 60), Math.round((d.usualStart % 60) / 5) * 5).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : '';
    favourites.push({ label: 'Favourite time', value: `${TIME_LABEL[d.favouriteTime]}${at}` });
  }
  if (d.longestSession && d.workouts > 1) favourites.push({ label: 'Longest session', value: formatDuration(d.longestSession.ms) });
  if (d.topGym) favourites.push({ label: 'Top gym', value: `${d.topGym.name} · ${d.topGym.workouts} of ${d.workouts} workouts` });
  const ratedDays = d.intensity?.byWeekday.map((x, i) => ({ ...x, i })).filter((x) => x.avg !== undefined) ?? [];
  if (ratedDays.length >= 2) {
    const tough = ratedDays.reduce((a, x) => (x.avg! > a.avg! ? x : a));
    favourites.push({ label: 'Toughest day', value: `${WEEK_DAYS[tough.i]} · ${formatIntensity(tough.avg!)}/10` });
  }

  const display: RecapDisplay = {
    title: recapTitle(d.ref, now),
    subtitle,
    partialNote,
    curLabel,
    prevLabel,
    headline: [
      { label: 'Workouts', value: String(d.workouts), change: d.change.workouts },
      { label: 'Time training', value: formatDuration(d.totalTimeMs), change: pctChange(d.cur.timeMs, d.prev.timeMs) },
      { label: 'Volume', value: compactWeight(d.volumeKg, unit), change: d.change.volume },
      { label: 'Volume per session', value: d.curRates.volumePerSession !== undefined ? compactWeight(d.curRates.volumePerSession, unit) : '–', change: pctChange(d.curRates.volumePerSession, d.prevRates.volumePerSession) },
    ],
    highlights: d.highlights.map((h) => highlightText(h, d, unit)),
    perSession: [
      ...(['volumePerSession', 'setsPerSession', 'repsPerSession', 'exercisesPerSession', 'setsPerExercise', 'minutesPerSession'] as MetricKey[]).map((k) => row(k, k === 'minutesPerSession' ? 'Duration' : undefined)),
      ...(d.intensity ? [{
        label: 'Intensity',
        value: `${formatIntensity(d.intensity.avg)}/10`,
        prev: d.intensity.prevAvg !== undefined ? `${formatIntensity(d.intensity.prevAvg)}/10` : '–',
        // In points, not %: a 1-10 scale.
        change: d.intensity.prevAvg !== undefined ? d.intensity.avg - d.intensity.prevAvg : null,
        changeSuffix: '',
        changeDecimals: 1,
        neutral: true,
      }] : []),
    ],
    perWeek: (['sessionsPerWeek', 'trainingDaysPerWeek', 'setsPerWeek', 'repsPerWeek', 'volumePerWeek', 'minutesPerWeek'] as MetricKey[]).map((k) => row(k)),
    ...perMonthRows(d, unit, curLabel, prevLabel),
    perSet: [row('repsPerSet', 'Reps'), row('volumePerSet', 'Volume'), row('kgPerRep', 'Weight per rep'), row('kgPerMinute', 'Per minute')],
    totals: (['workouts', 'trainingDays', 'restDays', 'timeMs', 'volumeKg', 'sets', 'reps', 'prs', 'distinctExercises', 'bestSessionVolumeKg', 'longestSessionMs'] as MetricKey[]).map((k) => row(k)),
    baselineNote: d.baseline
      ? `Your ${d.baseline.months}-month average: ${METRICS.volumePerSession.fmt(d.baseline.rates.volumePerSession ?? 0, unit)} per session, ${one(d.baseline.rates.sessionsPerWeek ?? 0)} workouts per week.`
      : undefined,
    comparison: pick && { volume: formatBigWeight(d.volumeKg, unit), text: formatComparison(pick) },
    strength: {
      counts: comparedLifts ? { up: s.up, flat: s.flat, down: s.down } : undefined,
      median: s.medianPct,
      lifts,
    },
    prCount: d.prCount,
    records: {
      prevPrCount: d.prev.workouts ? d.prev.prs : undefined,
      byKind: [
        { label: 'Best sets', value: String(d.prsByKind.weight) },
        { label: 'Estimated 1RMs', value: String(d.prsByKind.e1rm) },
        { label: 'Session volumes', value: String(d.prsByKind.volume) },
      ],
      prExercises: d.prExercises,
      newExercises: d.newExercises.map(name),
    },
    biggestJump: d.biggestJump && { exercise: name(d.biggestJump.exerciseId), from: formatKg(d.biggestJump.from, unit), to: formatKg(d.biggestJump.to, unit), pct: d.biggestJump.pct },
    heaviest: d.heaviestSet && { exercise: name(d.heaviestSet.exerciseId), set: formatSet(d.heaviestSet.set, 'weight_reps', unit) },
    consistency: { barsLabel: d.ref.kind === 'month' ? 'Workouts per week' : 'Workouts per month', bars, stats: consistencyStats },
    balance: {
      regions: REGION_ORDER.map((r) => {
        const x = d.regions.find((g) => g.region === r)!;
        return { label: r, share: x.share, sets: one(x.sets), delta: x.prevShare !== undefined && d.prev.workouts ? (x.share - x.prevShare) * 100 : undefined };
      }),
      ratios,
      pushPull,
      under,
      over,
    },
    effort: {
      zones: zoneTotal ? [zone('heavy', 'Heavy', '1–5 reps'), zone('moderate', 'Moderate', '6–12 reps'), zone('light', 'Light', '13+ reps')] : [],
      stats: effortStats,
    },
    favourites,
    muscleLevels: volumeLevels(d.muscleSets, d.weeks, settings),
  };
  // --- Intensity
  if (d.intensity) {
    const x = d.intensity;
    const bar = (a: { avg?: number }, label: string) => ({ label, value: a.avg ?? 0, text: a.avg !== undefined ? formatIntensity(a.avg) : '–' });
    const day = (ts: number) => formatDate(ts, { day: 'numeric', month: 'short' });
    display.intensity = {
      avg: formatIntensity(x.avg),
      label: intensityLabel(x.avg),
      change: x.prevAvg !== undefined ? x.avg - x.prevAvg : undefined,
      prev: x.prevAvg !== undefined ? formatIntensity(x.prevAvg) : undefined,
      rated: `${x.rated} of ${x.of} workout${x.of === 1 ? '' : 's'} rated`,
      bands: (['easy', 'moderate', 'hard'] as const).map((b) => ({
        label: b === 'easy' ? 'Easy' : b === 'moderate' ? 'Moderate' : 'Hard',
        hint: b === 'easy' ? '1–4' : b === 'moderate' ? '5–7' : '8–10',
        share: x.bands[b] / x.rated,
        count: x.bands[b],
      })),
      hardest: x.hardest && { name: x.hardest.name, date: day(x.hardest.date), value: String(x.hardest.value) },
      easiest: x.easiest && { name: x.easiest.name, date: day(x.easiest.date), value: String(x.easiest.value) },
      weekdays: x.byWeekday.map((a, i) => bar(a, WEEKDAY_LETTER[i])),
      buckets: {
        label: d.ref.kind === 'month' ? 'By week' : 'By month',
        bars: x.buckets.map((b, m) => bar(b, d.ref.kind === 'month' ? `${new Date(b.start).getDate()}–${new Date(b.end - 1).getDate()}` : monthShort(m).slice(0, 1))),
      },
      months: x.months && x.months.some((m, i) => i < 11 && m.avg !== undefined)
        ? x.months.map((m) => bar(m, new Date(m.start).toLocaleDateString('en-US', { month: 'narrow' })))
        : undefined,
      insights: intensityInsights(x).slice(0, 4),
    };
  }

  // --- Story cards
  const persona = lifterPersona(d);
  const topLifts = (d.topExercises ?? []).map((e) => {
    const l = d.lifts.find((x) => x.exerciseId === e.exerciseId);
    return { name: name(e.exerciseId), sets: e.sets, detail: l ? `best ${formatSet(l.bestSet, tracking(e.exerciseId), unit)}` : undefined };
  });
  const hours = d.totalTimeMs / 3_600_000;
  display.story = {
    showedUp: {
      workouts: d.workouts,
      line: timeLine(d.totalTimeMs),
      comparison: pickOne(timeComparisons(d.totalTimeMs), rng),
      stats: [
        { label: 'Hours', value: hours < 10 ? one(hours) : int(hours) },
        { label: 'Training days', value: String(d.cur.trainingDays) },
        { label: 'Weeks trained', value: `${d.weeksTrained}/${d.weeksTotal}` },
      ],
    },
    lifted: d.volumeKg > 0 ? {
      volume: formatBigWeight(d.volumeKg, unit),
      comparison: pick ? formatComparison(pick) : undefined,
      stats: [
        { label: 'Sets', value: int(d.sets) },
        { label: 'Reps', value: int(d.reps) },
        { label: 'Per session', value: d.curRates.volumePerSession !== undefined ? compactWeight(d.curRates.volumePerSession, unit) : '–' },
      ],
    } : undefined,
    topLifts,
    persona: { ...persona, decoys: PERSONA_NAMES.filter((n) => n !== persona.name) },
    day: d.favouriteDay !== undefined && d.workouts >= 3 ? { day: WEEK_DAYS[d.favouriteDay], line: dayLine(d.favouriteDay) } : undefined,
    summary: summaryCard(d, persona, topLifts.slice(0, 3).map((l) => l.name), pick ? formatComparison(pick) : undefined, name, unit),
  };

  // --- 12-month trends, ending with this period
  if (workouts) {
    const end = d.period.end;
    const fromLifts = d.lifts.map((l) => l.exerciseId);
    const ids = [...new Set([...fromLifts, ...topTrendLifts(workouts, exMap, settings.countWarmupsInStats, end, 8)])].slice(0, 5);
    const lifts = ids.map((id) => exMap.get(id)).filter((e): e is Exercise => !!e).map((e) => liftTrendView(workouts, e, settings, end)).filter((t) => t.values.filter((v) => v !== undefined).length >= 1);
    const muscles = muscleTrendViews(workouts, exMap, settings, end, 6);
    if (lifts.length || muscles.length) {
      display.trends = { months: trendMonthLabels(end), lifts, muscles };
    }
  }

  if (d.ref.kind === 'year') {
    const life = lifetimeKg ? pickComparison(lifetimeKg, [], seededRng('lifetime')) : undefined;
    display.year = {
      vsYearAgo: (d.vsYearAgo ?? []).filter((v) => v.now !== undefined).map((v) => ({
        name: name(v.exerciseId),
        now: formatKg(v.now!, unit),
        then: v.then !== undefined ? formatKg(v.then, unit) : undefined,
        pct: v.then ? ((v.now! - v.then) / v.then) * 100 : undefined,
      })),
      lifetime: life && lifetimeKg ? { volume: formatBigWeight(lifetimeKg, unit), text: comparisonPhrase(life) } : undefined,
    };
  }
  return display;
}
