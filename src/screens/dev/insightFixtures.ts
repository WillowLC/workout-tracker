// Hand-built "What works for you" insights for the component gallery and the
// display tests (Phase 11): one of each kind and strength, with long names,
// everything left out that can be, and a pooled good-day insight with a
// per-lift one of the same condition. Shaped exactly like the engine's output.
import type { ComebackInsight, Evidence, EvidenceUnit, Insight, InsightExcluded, TestedInsight } from '../../lib/analysis/insights';
import type { InsightsView } from '../../lib/insightsCompute';

const DAY = 86_400_000;
export const FIX_NOW = new Date(2026, 11, 13, 12).getTime();
const at = (daysAgo: number) => FIX_NOW - daysAgo * DAY;

export const FIX_NAMES: Record<string, string> = {
  squat: 'Squat (Barbell)',
  bench: 'Bench Press (Barbell)',
  long: 'Single-Arm Half-Kneeling High-to-Low Cable Woodchopper (Rope)',
  raise: 'Lateral Raise (Dumbbell)',
  calf: 'Standing Calf Raise (Machine)',
};
export const fixName = (id: string) => FIX_NAMES[id] ?? 'Deleted exercise';

const excluded: InsightExcluded = {
  suspects: [
    { exerciseId: 'bench', workoutId: 'w-typo', at: at(120), setId: 's1', valueKg: 152.5, direction: 'high', neighbourMedianKg: 100, ratio: 1.53 },
    { exerciseId: 'long', workoutId: 'w-typo2', at: at(40), setId: 's2', valueKg: 4, direction: 'low', neighbourMedianKg: 9, ratio: 0.44 },
  ],
  unreliableLifts: [{ exerciseId: 'raise', medianWorkingReps: 20 }, { exerciseId: 'calf', medianWorkingReps: 15 }],
  windowsDropped: [
    { startDay: 0, endDay: 28, from: at(300), reason: 'break' },
    { startDay: 28, endDay: 56, from: at(272), reason: 'few-workouts' },
    { startDay: 56, endDay: 84, from: at(244), reason: 'few-workouts' },
    { startDay: 84, endDay: 112, from: at(216), reason: 'sick-or-injured' },
  ],
};

const units = (bins: number[][], opts: { lift?: string; session?: boolean } = {}): EvidenceUnit[] =>
  bins.flatMap((ys, bin) => ys.map((y, k) => ({ bin, y, ...(opts.session ? { workoutId: `w${bin}-${k}`, day: k } : { window: k }), ...(opts.lift ? { exerciseId: opts.lift } : {}) })));

function evidence(o: Partial<Evidence> & Pick<Evidence, 'bins' | 'best' | 'restMedian' | 'effect' | 'unit'>): Evidence {
  const n = o.bins.reduce((a, b) => a + b.n, 0);
  return {
    n,
    dateRange: { from: at(400), to: at(10) },
    ci90: [o.effect * 0.45, o.effect * 1.6],
    pPerm: 0.001,
    qFdr: 0.03,
    splitHalf: { first: o.effect * 1.2, second: o.effect * 0.8 },
    looStable: true,
    looMin: o.effect * 0.7,
    units: units(o.bins.map((b) => Array.from({ length: b.n }, () => b.median))),
    citations: [],
    ...o,
  };
}

export const FIX_SET_RANGE: TestedInsight = {
  id: 'setRange:chest_mid',
  kind: 'setRange',
  title: 'Set ranges: chest',
  sentence: 'Your chest lifts progressed fastest at about 12–16 sets a week (+2.1% a month), compared with +0.6% at other amounts.',
  strength: 'strong',
  muscles: ['chest_mid'],
  evidence: evidence({
    bins: [{ label: '6–9', n: 6, median: 0.4 }, { label: '10–11', n: 6, median: 0.8 }, { label: '12–16', n: 7, median: 2.1 }],
    best: 2, restMedian: 0.6, effect: 1.5, unit: 'pctPerMonth', qFdr: 0.02,
  }),
  excluded,
  action: { kind: 'adoptTarget', muscles: ['chest_mid'], min: 12, max: 16 },
};

export const FIX_SET_RANGE_MERGED: TestedInsight = {
  ...FIX_SET_RANGE,
  id: 'setRange:quads+glutes',
  title: 'Set ranges: quads and glutes',
  sentence: 'Your quads and glutes lifts progressed fastest at about 9–11 sets a week (+1.8% a month), compared with −0.4% at other amounts.',
  strength: 'moderate',
  muscles: ['quads', 'glutes'],
  evidence: evidence({
    bins: [{ label: '4–8', n: 4, median: -0.4 }, { label: '9–11', n: 5, median: 1.8 }, { label: '12–20', n: 4, median: -0.6 }],
    best: 1, restMedian: -0.4, effect: 2.2, unit: 'pctPerMonth', qFdr: 0.08,
  }),
  action: { kind: 'adoptTarget', muscles: ['quads', 'glutes'], min: 9, max: 11 },
};

export const FIX_REP_RANGE: TestedInsight = {
  id: 'repRange:squat',
  kind: 'repRange',
  title: 'Rep ranges: Squat (Barbell)',
  sentence: 'Your Squat (Barbell) progressed faster in blocks of mostly heavy sets (1–5 reps): +2.4% a month, against +0.8% in moderate blocks.',
  strength: 'moderate',
  exerciseId: 'squat',
  evidence: { ...evidence({ bins: [{ label: 'heavy (1–5)', n: 5, median: 2.4 }, { label: 'moderate (6–12)', n: 8, median: 0.8 }], best: 0, restMedian: 0.8, effect: 1.6, unit: 'pctPerMonth', qFdr: 0.07 }),
    units: units([[2.4, 2.4, 2.4, 2.4, 2.4], [0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8]], { lift: 'squat' }) },
  excluded: { ...excluded, windowsDropped: [...excluded.windowsDropped, { startDay: 140, endDay: 168, from: at(160), reason: 'mixed-reps', exerciseId: 'squat' }] },
};

export const FIX_GOOD_DAY: TestedInsight = {
  id: 'goodDay:timeOfDay:all',
  kind: 'goodDay',
  title: 'Good days: time of day',
  sentence: 'Your lifts went about 5% better in workouts started after 17:00 (582 sessions) than in those started before 12:00 (52 sessions).',
  strength: 'strong',
  condition: 'timeOfDay',
  evidence: {
    ...evidence({ bins: [{ label: 'started before 12:00', n: 52, median: -5.4 }, { label: 'started after 17:00', n: 582, median: 0 }], best: 1, restMedian: -5.4, effect: 5.4, unit: 'pct', qFdr: 0.0065 }),
    units: units([Array.from({ length: 52 }, () => -5.4), Array.from({ length: 582 }, () => 0)], { session: true }).map((u, k) => ({ ...u, exerciseId: ['squat', 'bench', 'long'][k % 3] })),
  },
  excluded: { ...excluded, windowsDropped: [], sessionsSkipped: 118 },
};

export const FIX_GOOD_DAY_LIFT: TestedInsight = {
  ...FIX_GOOD_DAY,
  id: 'goodDay:timeOfDay:long',
  title: `Good days: ${FIX_NAMES.long}, time of day`,
  sentence: `Your ${FIX_NAMES.long} went about 4% better in workouts started after 17:00 (31 sessions) than in those started before 12:00 (9 sessions).`,
  strength: 'moderate',
  exerciseId: 'long',
  evidence: {
    ...evidence({ bins: [{ label: 'started before 12:00', n: 9, median: -3.8 }, { label: 'started after 17:00', n: 31, median: 0.2 }], best: 1, restMedian: -3.8, effect: 4, unit: 'pct', qFdr: 0.09 }),
    units: units([Array.from({ length: 9 }, () => -3.8), Array.from({ length: 31 }, () => 0.2)], { session: true, lift: 'long' }),
    looMin: NaN,
  },
};

export const FIX_COMEBACK: ComebackInsight = {
  id: 'comeback:21',
  kind: 'comeback',
  title: 'Comebacks: breaks of 3 to 6 weeks',
  sentence: 'After breaks of 3 to 6 weeks you restarted around 94% and were back where you were in a median of 2 sessions (2 breaks).',
  strength: 'moderate',
  evidence: {
    n: 32, breaks: 2, dateRange: { from: at(300), to: at(130) }, gapDays: [21, 24], restartMedian: 0.9436, sessionsToReturnMedian: 2,
    back: 27, notBack: 3, stillTracking: 2,
    items: [
      { lastWorkoutId: 'a1', returnWorkoutId: 'a2', returnAt: at(276), gapDays: 24, reason: 'travel', lifts: [0.92, 0.95, 0.9].map((r, k) => ({ exerciseId: `e${k}`, restartRatio: r, sessionsToReturn: 2, stillTracking: false })) },
      { lastWorkoutId: 'b1', returnWorkoutId: 'b2', returnAt: at(130), gapDays: 21, lifts: [0.97, 0.93].map((r, k) => ({ exerciseId: `e${k}`, restartRatio: r, sessionsToReturn: k ? undefined : 3, stillTracking: !!k })) },
    ],
    citations: [],
  },
  excluded: { suspects: [], unreliableLifts: excluded.unreliableLifts, windowsDropped: [] },
};

export const FIX_INSIGHTS: Insight[] = [FIX_GOOD_DAY, FIX_SET_RANGE, FIX_GOOD_DAY_LIFT, FIX_REP_RANGE, FIX_SET_RANGE_MERGED, FIX_COMEBACK];

const baseView: InsightsView = {
  source: 'real',
  insights: FIX_INSIGHTS,
  notEnough: [],
  excluded: { suspects: excluded.suspects, unreliableLifts: excluded.unreliableLifts, highRepMismatch: [], otherGymSessions: [], noBodyweight: [] },
  workoutCount: 210,
  firstWorkoutAt: at(420),
  usableWindows: 12,
  closedWindows: 14,
  computedAt: FIX_NOW,
};

export const FIX_VIEW_FULL: InsightsView = baseView;

/** A few months in: good days found, set and rep ranges still learning. */
export const FIX_VIEW_SOME: InsightsView = {
  ...baseView,
  insights: [FIX_GOOD_DAY],
  workoutCount: 64,
  usableWindows: 3,
  closedWindows: 4,
  notEnough: [
    { kind: 'setRange', measure: 'windows', need: 12, have: 3, text: 'Set ranges: needs 12 usable 4-week windows; you have 3.' },
    { kind: 'repRange', measure: 'windowsPerRange', need: 4, have: 1, text: 'Rep ranges: needs 4 usable 4-week windows in each of two rep ranges for a lift; your closest has 1.' },
    { kind: 'comeback', measure: 'breaks', need: 2, have: 0, text: 'Comeback history: needs 2 past breaks of 10 days or more; you have none.' },
  ],
};

/** Two weeks in: nothing yet. */
export const FIX_VIEW_NEW: InsightsView = {
  ...FIX_VIEW_SOME,
  insights: [],
  workoutCount: 6,
  usableWindows: 0,
  closedWindows: 0,
  notEnough: [
    { kind: 'setRange', measure: 'windows', need: 12, have: 0, text: 'Set ranges: needs 12 usable 4-week windows; you have 0.' },
    { kind: 'repRange', measure: 'windowsPerRange', need: 4, have: 0, text: 'Rep ranges: needs a lift trained in 4-week blocks of different rep ranges (heavy 1–5, moderate 6–12, light 13+); so far each lift has stayed in one.' },
    { kind: 'goodDay', measure: 'sessionsPerGroup', need: 8, have: 2, text: 'Good days: needs 8 comparable sessions in each of two groups (for example, mornings and evenings); your closest has 2.' },
    { kind: 'comeback', measure: 'breaks', need: 2, have: 0, text: 'Comeback history: needs 2 past breaks of 10 days or more; you have none.' },
  ],
};

/** No workouts at all. */
export const FIX_VIEW_EMPTY: InsightsView = { ...FIX_VIEW_NEW, source: 'none', workoutCount: 0, firstWorkoutAt: undefined };

/** Everything tested, nothing clear. */
export const FIX_VIEW_NOTHING: InsightsView = { ...baseView, insights: [], notEnough: [] };
