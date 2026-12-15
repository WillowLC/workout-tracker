// Design reference: every key visual component in its main states, with mock data.
// Route: /dev/components
import { useState, type ReactNode } from 'react';
import type { Muscle, SetType } from '../domain/types';
import { MUSCLES } from '../domain/types';
import { ProgressionHint } from '../components/ProgressionHint';
import { PlateauCard, PlateauIdeas, PlateauTag } from '../components/Plateau';
import { GymMenu, GymSelector } from '../components/GymSelector';
import { MuscleTrend, WeeklySetsList, type WeeklySetsRow } from '../components/WeeklySets';
import { HeatLegend, MuscleMap, RECENCY_LEGEND, VOLUME_LEGEND, type HeatLevel } from '../components/MuscleMap';
import { PRToast } from '../components/PRToast';
import { TrophyWall } from '../components/TrophyWall';
import { VolumeComparisonLine } from '../components/VolumeComparisonLine';
import { RecapCards, type RecapDisplay } from '../components/RecapCards';
import { MuscleSelect } from '../components/MuscleSelect';
import { muscleStatus } from '../domain/muscles';
import { ExerciseCard } from '../components/ExerciseCard';
import { SetRow, type SetColumn } from '../components/SetRow';
import { SetTypeBadge } from '../components/SetTypeBadge';
import { PreviousCell } from '../components/PreviousCell';
import { BestLine } from '../components/BestLine';
import { PRBadge } from '../components/PRBadge';
import { SupersetBracket } from '../components/SupersetBracket';
import { WorkoutSummary } from '../components/WorkoutSummary';
import { HistoryCard } from '../components/HistoryCard';
import { WeekdayHeader, WeekRows } from '../components/Calendar';
import { INSPIRATIONS } from '../domain/inspiration';
import { PlateCalculator } from '../components/PlateCalculator';
import { InventoryEditor } from '../components/GymInventory';
import { barFor, defaultInventory, nearestLoadableKg, withBar } from '../domain/inventory';
import { describeScheme, planWarmups } from '../domain/warmup';
import { roundToStep } from '../domain/weightSteps';
import { lbToKg } from '../domain/units';
import { formatKg } from '../lib/format';
import { DEFAULT_SETTINGS, type Exercise, type GymInventory, type WarmupScheme } from '../domain/types';
import { IntensityPicker } from '../components/IntensityPicker';
import { ExerciseList } from '../components/ExerciseList';
import { BackupBanner, InstallHint, ResumeBar, ToastView, UpdateBanner } from '../components/shell';
import { Button, Chip, EmptyState, Tabs } from '../components/ui';
import { SEED_EXERCISES } from '../db/seed';
import { CrashScreen, ErrorLogView } from '../components/ErrorReport';
import { buildReport, type ErrorEntry } from '../lib/errorLog';
import { errorLog } from '../lib/errorReporting';
import type { BodyweightEntry } from '../domain/types';
import { DEMO_GYMS, generateDemoBodyweight } from '../domain/demo';
import { bodyweightChange } from '../domain/bodyweight';
import { isoDay } from '../domain/dayNotes';
import { BodyweightChart, BodyweightSheet, BodyweightTable, ChangeLine } from '../components/Bodyweight';
import { BodyweightTileView } from './home/tiles';
import { SideBalanceLine } from '../components/SideBalance';
import { columnsFor } from '../lib/format';
import { CalibrationGallery } from './dev/CalibrationGallery';
import { ComebackGallery } from './dev/ComebackGallery';
import { RaceGallery } from './dev/RaceGallery';
import { InsightsGallery } from './dev/InsightsGallery';
import { RestStartButton, RestStepper, RestTimerStrip, restStatusText, type RestStripProps } from '../components/RestTimer';
import { adjustRest, canShorten, overrunSec, remainingSec, restPhase, restProgress, startRest, type RestTimer } from '../domain/restTimer';
import { useNow } from '../lib/useNow';
import { IconChevronDown, IconPin } from '../components/icons';

const cols: SetColumn[] = [{ key: 'weight', label: 'KG' }, { key: 'reps', label: 'REPS' }];
const noop = () => {};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xs font-bold uppercase text-muted border-b border-border pb-1">{title}</h2>
      {children}
    </section>
  );
}

const restStrip = (p: Partial<RestStripProps>): RestStripProps => ({
  phase: 'running', remainingSec: 92, overrunSec: 0, progress: 0.77, canShorten: true,
  onMinus: noop, onPlus: noop, onSkip: noop, onDismiss: noop, ...p,
});

/** The active-workout header as it looks with the rest timer switched on. */
function RestHeaderMock({ strip, idle = true }: { strip?: RestStripProps; idle?: boolean }) {
  return (
    <div className="bg-bg border border-border rounded-[14px] max-w-[390px]">
      <div className="grid grid-cols-[96px_minmax(0,1fr)_96px] items-center px-4 pt-1 pb-2 min-h-[56px]">
        <div className="flex items-center gap-2">
          <span className="w-11 h-11 rounded-full bg-surface flex items-center justify-center"><IconChevronDown size={20} /></span>
          {idle && <RestStartButton sec={120} onClick={noop} />}
        </div>
        <div className="flex flex-col items-center gap-0.5 min-w-0">
          <p className="font-display tabular text-[26px] font-bold leading-none tracking-[-.02em] text-accent">1:02:05</p>
          <span className="h-[22px] text-xs text-muted inline-flex items-center gap-1 max-w-full"><IconPin size={13} /><span className="truncate">Demo Gym Downtown</span></span>
        </div>
        <span className="justify-self-end h-11 px-[18px] rounded-[12px] bg-accent text-accent-contrast text-[15px] font-bold flex items-center">Finish</span>
      </div>
      {strip && <div className="px-4 pb-2"><RestTimerStrip {...strip} /></div>}
    </div>
  );
}

/** A real 20-second timer (local only, not the app's), to watch it tick, end and overrun. */
function LiveRestDemo() {
  const [t, setT] = useState<RestTimer | null>(null);
  const now = useNow(250, !!t);
  const phase = t ? restPhase(t, now) : 'expired';
  return (
    <div className="flex flex-col gap-2 max-w-[390px]">
      {t && phase !== 'expired' ? (
        <RestTimerStrip phase={phase} remainingSec={remainingSec(t, now)} overrunSec={overrunSec(t, now)} progress={restProgress(t, now)} canShorten={canShorten(t, now)}
          onMinus={() => setT(adjustRest(t, -15, Date.now()))} onPlus={() => setT(adjustRest(t, 15, Date.now()))} onSkip={() => setT(null)} onDismiss={() => setT(null)} />
      ) : <p className="text-sm text-muted">No timer running.</p>}
      <Button size="sm" className="self-start" onClick={() => setT(startRest(Date.now(), 20, { workoutId: 'gallery' }))}>Start a 20 s rest</Button>
    </div>
  );
}

function RestStepperDemo() {
  const [sec, setSec] = useState(120);
  return <RestStepper sec={sec} step={15} min={15} max={600} onChange={setSec} />;
}

/** The calculator against a demo gym, with a working bar picker and chips. */
function DemoPlateCalc({ weightKg, gym }: { weightKg: number; gym: number }) {
  const g = DEMO_GYMS[gym];
  const inv = g.inventory!;
  const [kg, setKg] = useState(weightKg);
  const [ex, setEx] = useState<Pick<Exercise, 'barIds'>>({});
  return <PlateCalculator weightKg={kg} inventory={inv} bar={barFor(inv, ex, g.id)} unit="kg" source={g.name} onBarChange={(id) => setEx(withBar(ex, g.id, id, inv))} onPick={setKg} onEditPlates={noop} />;
}

function DemoInventory({ start }: { start: GymInventory }) {
  const [inv, setInv] = useState(start);
  return <InventoryEditor inventory={inv} appUnit="kg" onChange={(next) => setInv(next)} />;
}

function WarmupExamples() {
  const kgInv = DEMO_GYMS[0].inventory!;
  const lbInv = DEMO_GYMS[1].inventory!;
  const cases: { label: string; kg: number; scheme: WarmupScheme; inv?: GymInventory; step?: number }[] = [
    { label: 'Bench 100 kg, barbell', kg: 100, scheme: 'standard', inv: kgInv },
    { label: 'Bench 100 kg, barbell', kg: 100, scheme: 'short', inv: kgInv },
    { label: 'Squat 317.5 kg, barbell (out of plates above 280)', kg: 317.5, scheme: 'standard', inv: kgInv },
    { label: 'Row 40 kg: low steps fold into one bar set', kg: 40, scheme: 'standard', inv: kgInv },
    { label: 'Press 225 lb at the hotel (lb plates)', kg: lbToKg(225), scheme: 'standard', inv: lbInv },
    { label: 'Dumbbell press 32 kg (2 kg step, no bar)', kg: 32, scheme: 'standard', step: 2 },
    { label: 'Leg press 180 kg (5 kg step)', kg: 180, scheme: 'short', step: 5 },
    { label: 'Curl 20 kg on a 20 kg bar: none', kg: 20, scheme: 'standard', inv: kgInv },
  ];
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {cases.map((c, i) => {
        const bar = c.inv?.bars.find((b) => b.id === c.inv!.defaultBarId);
        const sets = planWarmups({
          workingKg: c.kg, scheme: c.scheme, barKg: bar?.weightKg,
          round: c.inv && bar ? (x) => nearestLoadableKg(x, c.inv!, bar) ?? x : (x) => roundToStep(x, c.step ?? 2.5),
        });
        return (
          <li key={i} className="rounded border border-border p-2">
            <p className="font-semibold">{c.label} · {c.scheme} ({describeScheme(c.scheme)})</p>
            <p className="tabular text-secondary">{sets.length ? sets.map((s) => `W ${formatKg(s.weightKg, 'kg')} × ${s.reps}`).join(' · ') : 'No warm-up sets (toast: the working weight is already light)'}</p>
          </li>
        );
      })}
    </ul>
  );
}

const row = (label: string, type: SetType, extra: Partial<Parameters<typeof SetRow>[0]> = {}) => (
  <SetRow key={label + type} label={label} type={type} values={{}} placeholder={{ weight: 80, reps: 8 }} previousText="80 kg × 8" columns={cols} unit="kg" showRpe={false} completed={false}
    onChange={noop} onToggleComplete={noop} onTypeClick={noop} onPreviousClick={noop} {...extra} />
);

/** Left and right: rows as they appear in a card on a phone of the given width (card = screen − 32 px). */
const sideCols = columnsFor('weight_reps', 'kg', true);
const sideRow = (label: string, extra: Partial<Parameters<typeof SetRow>[0]> = {}) => (
  <SetRow key={label + JSON.stringify(extra.values ?? {}) + (extra.previousText ?? '')} label={label} type="normal" values={{}} placeholder={{ weight: 20, reps: 8, repsLeft: 8, repsRight: 9 }} previousText="20 kg × 8 / 9"
    columns={sideCols} unit="kg" showRpe={false} completed={false} onChange={noop} onToggleComplete={noop} onTypeClick={noop} onPreviousClick={noop} {...extra} />
);
function SideRowsAt({ screen }: { screen: number }) {
  const card = (showRpe: boolean, superset?: boolean) => {
    const narrow = !!superset;
    const rows = [
      sideRow('1', { values: { weight: 20, reps: 8, repsLeft: 8, repsRight: 9, rpe: showRpe ? 8 : undefined }, completed: true, showRpe, narrow }),
      sideRow('2', { values: { weight: 20, repsLeft: 9 }, showRpe, highlighted: true, narrow }),
      sideRow('3', { showRpe, narrow }),
      sideRow('4', { showRpe, narrow, previousText: '20 kg × 10', placeholder: { weight: 20, reps: 10 } }),
      sideRow('5', { showRpe, narrow, previousText: '102.5 kg × 10 / 11', placeholder: { weight: 102.5, reps: 10, repsLeft: 10, repsRight: 11 }, prKinds: ['weight'] }),
    ];
    const c = (
      <ExerciseCard name="Bent Over One Arm Row (Dumbbell)" best="22 kg × 10 / 11" e1rm="29.3 kg" columns={sideCols} showRpe={showRpe} onMenu={noop} onAddSet={noop} superset={superset ? { letter: 'A', colorIndex: 0 } : undefined}>{rows}</ExerciseCard>
    );
    return superset ? <SupersetBracket letter="A" colorIndex={0}>{c}</SupersetBracket> : c;
  };
  return (
    <div className="flex flex-col gap-2 max-w-full" style={{ width: screen - 32 }}>
      <p className="text-xs text-muted">{screen} px screen: no RPE / RPE on / superset with RPE. Rows: done 8 / 9, left typed (right is the ghost), ghosts, last time not by side (both get 10), long weight with a PR.</p>
      {card(false)}
      {card(true)}
      {card(true, true)}
    </div>
  );
}

const weeklyMock: WeeklySetsRow[] = ([['chest_mid', 14], ['quads', 12], ['lats', 9.5], ['triceps_lateral', 22], ['side_delts', 4], ['calves', 0], ['forearms', 0]] as [Muscle, number][])
  .map(([muscle, sets]) => ({ muscle, sets, target: { min: 10, max: 20 }, status: muscleStatus(sets, { min: 10, max: 20 }) }));
const volumeMock = Object.fromEntries(MUSCLES.map((m, i) => [m, (i % 5) as HeatLevel])) as Record<Muscle, HeatLevel>;
const recencyMock = Object.fromEntries(MUSCLES.map((m, i) => [m, ((i * 3) % 5) as HeatLevel])) as Record<Muscle, HeatLevel>;
const recapMock: RecapDisplay = {
  title: 'Your September in lifting',
  subtitle: 'September 2026',
  curLabel: 'Sep',
  prevLabel: 'Aug',
  headline: [{ label: 'Workouts', value: '13', change: 8.3 }, { label: 'Time training', value: '14h 5m', change: 3 }, { label: 'Volume', value: '96.4k kg', change: 12 }, { label: 'Volume per session', value: '7,415 kg', change: 3.4 }],
  highlights: [
    { text: 'Highest volume of any month: 96.4k kg', tone: 'up' },
    { text: 'Stronger on 7 of 9 lifts than in August', tone: 'up' },
    { text: 'Workouts per week 12% below your 6-month average: 3 vs 3.4', tone: 'down' },
  ],
  perSession: [
    { label: 'Volume', prev: '7,170 kg', value: '7,415 kg', change: 3.4 },
    { label: 'Sets', prev: '20.1', value: '19.1', change: -5 },
    { label: 'Duration', prev: '61 min', value: '65 min', change: 6.5, neutral: true },
  ],
  perWeek: [{ label: 'Workouts', prev: '2.8', value: '3', change: 7 }, { label: 'Volume', prev: '20.1k kg', value: '22.5k kg', change: 12 }],
  perSet: [{ label: 'Avg weight per rep', prev: '39.8 kg', value: '41.7 kg', change: 4.8 }],
  perMonth: { cur: 'Sep', prev: 'Avg', note: 'Avg: your average month, over the 6 months before.', rows: [{ label: 'Workouts', prev: '12.4', value: '13', change: 4.8 }, { label: 'Volume', prev: '88.2k kg', value: '96.4k kg', change: 9.3 }] },
  baselineNote: 'Your 6-month average: 6,900 kg per session, 3.4 workouts per week.',
  totals: [{ label: 'Volume', prev: '86.1k kg', value: '96.4k kg', change: 12 }, { label: 'Sets', prev: '258', value: '248', change: -4 }, { label: 'Reps', prev: '2,280', value: '2,310', change: 1.3 }, { label: 'PRs', prev: '11', value: '9', change: -18 }],
  strength: {
    counts: { up: 7, flat: 1, down: 1 },
    median: 3.1,
    lifts: [
      { name: 'Squat (Barbell)', detail: '6 sessions · best 110 kg × 5', e1rm: '128.3 kg', before: '121.7 kg', pct: 5.4, allTime: true },
      { name: 'Bench Press (Barbell)', detail: '5 sessions · best 85 kg × 6', e1rm: '102 kg', before: '103.3 kg', pct: -1.3, allTime: false },
    ],
  },
  records: { prevPrCount: 11, byKind: [{ label: 'Best sets', value: '4' }, { label: 'Estimated 1RMs', value: '3' }, { label: 'Session volumes', value: '2' }], prExercises: 6, newExercises: ['Bayesian Curl (Cable)'] },
  consistency: { barsLabel: 'Workouts per week', bars: [{ label: '1–7', value: 3, text: '3' }, { label: '8–14', value: 4, text: '4' }, { label: '15–21', value: 2, text: '2' }, { label: '22–30', value: 4, text: '4' }], stats: [{ label: 'Weeks trained', value: '4 of 4' }, { label: 'Longest break', value: '3 rest days' }] },
  balance: {
    regions: [{ label: 'Chest', share: 0.18, sets: '44', delta: 2 }, { label: 'Back', share: 0.22, sets: '54', delta: -1 }, { label: 'Legs', share: 0.3, sets: '74' }],
    ratios: [{ label: 'Push : pull', value: '1.2 : 1', hint: 'Sets for pressing vs pulling muscles.' }],
    under: [{ name: 'Rear delts', value: '3.1 of 10 sets/week' }],
    over: [],
  },
  effort: { zones: [{ label: 'Heavy', hint: '1–5 reps', share: 0.2, prevShare: 0.18 }, { label: 'Moderate', hint: '6–12 reps', share: 0.65 }, { label: 'Light', hint: '13+ reps', share: 0.15 }], stats: [{ label: 'Failure sets', value: '6' }, { label: 'Average RPE', value: '8.2 (40 sets)' }] },
  comparison: { volume: '96,400 kg', text: 'about 2 humpback whales' },
  prCount: 9,
  biggestJump: { exercise: 'Squat (Barbell)', from: '116.7 kg', to: '124.3 kg', pct: 6.5 },
  heaviest: { exercise: 'Deadlift (Barbell)', set: '140 kg × 5' },
  favourites: [
    { label: 'Most-trained exercise', value: 'Bench Press (Barbell) · 36 sets' },
    { label: 'Most-trained muscle', value: 'Chest · 58 sets' },
    { label: 'Favourite day', value: 'Monday' },
    { label: 'Favourite time', value: 'Evening' },
    { label: 'Longest streak', value: '4 weeks in a row' },
    { label: 'Top gym', value: 'SATS Nørrebro · 11 workouts' },
  ],
  intensity: {
    avg: '7.4', label: 'Hard', change: 0.6, prev: '6.8', rated: '12 of 13 workouts rated',
    bands: [{ label: 'Easy', hint: '1–4', share: 0.08, count: 1 }, { label: 'Moderate', hint: '5–7', share: 0.42, count: 5 }, { label: 'Hard', hint: '8–10', share: 0.5, count: 6 }],
    hardest: { name: 'Leg Day', date: '21 Sep', value: '9' },
    easiest: { name: 'Pull Day', date: '4 Sep', value: '4' },
    weekdays: [8.3, 0, 6.5, 0, 7, 0, 0].map((v, i) => ({ label: 'MTWTFSS'[i], value: v, text: v ? String(v) : '–' })),
    buckets: { label: 'By week', bars: [['1–7', 7], ['8–14', 7.5], ['15–21', 8], ['22–30', 7]].map(([l, v]) => ({ label: String(l), value: Number(v), text: String(v) })) },
    months: [6, 6.5, 0, 7, 6.8, 7.2, 7, 6.9, 7.1, 6.8, 6.8, 7.4].map((v, i) => ({ label: 'ONDJFMAMJJAS'[i], value: v, text: v ? String(v) : '–' })),
    insights: ['Mondays felt hardest (8.3), Wednesdays easiest (6.5).', 'Leg Day was your toughest workout (8.4 on average); Pull Day the gentlest (6.1).', 'PR days felt harder: 8.1 vs 7.0 on days without one.'],
  },
  muscleLevels: volumeMock,
};
const yearMock: RecapDisplay = {
  ...recapMock,
  title: 'Your 2026 in lifting',
  subtitle: '1 Jan – 31 Dec 2026',
  year: {
    vsYearAgo: [{ name: 'Bench Press (Barbell)', now: '106.7 kg', then: '88.3 kg', pct: 20.8 }, { name: 'Squat (Barbell)', now: '133.3 kg', then: '110 kg', pct: 21.2 }, { name: 'Deadlift (Barbell)', now: '163.3 kg' }],
    lifetime: { volume: '1.2 million kg', text: '3 Space Stations' },
  },
};

const errorMock: ErrorEntry[] = [
  { id: 'e1', at: Date.UTC(2026, 11, 12, 18, 4), count: 1, kind: 'invariant', message: 'e1rm.below-heaviest in BestLine', route: '/workout', appVersion: '1.1.0', buildDate: '2026-12-12T09:00:00.000Z', userAgent: 'Mozilla/5.0 (iPhone)', detail: { exerciseId: 'seed-lateral-raise', valueKg: 11.2, heaviestKg: 12 } },
  { id: 'e2', at: Date.UTC(2026, 11, 12, 18, 9), lastAt: Date.UTC(2026, 11, 12, 18, 10), count: 4, kind: 'other', message: 'Unhandled promise rejection: QuotaExceededError: The quota has been exceeded.', route: '/history/2b1d0c7e-4f7a-4f52-9a0e-6f1d2c3b4a59/edit', appVersion: '1.1.0', buildDate: '2026-12-12T09:00:00.000Z', userAgent: 'Mozilla/5.0 (iPhone)' },
  { id: 'e3', at: Date.UTC(2026, 11, 13, 7, 30), count: 1, kind: 'crash', message: "TypeError: Cannot read properties of undefined (reading 'weight')", stack: 'TypeError: Cannot read properties of undefined\n    at SetRow (index-abc123.js:1:2345)', route: '/folders/:name', appVersion: '1.1.0', buildDate: '2026-12-12T09:00:00.000Z', userAgent: 'Mozilla/5.0 (iPhone)' },
];
const errorReportMock = () => buildReport(errorMock, { now: Date.UTC(2026, 11, 13, 8, 0), appVersion: '1.1.0', buildDate: '2026-12-12T09:00:00.000Z', userAgent: 'Mozilla/5.0 (iPhone)' });

/** Renders normally until asked to throw, so the real crash screen can be tried. */
function BodyweightGallery() {
  const [sheet, setSheet] = useState(false);
  const now = Date.now();
  const day = (ago: number) => isoDay(now - ago * 86_400_000);
  let n = 0;
  const many = generateDemoBodyweight(now, () => `g${++n}`);
  const one: BodyweightEntry[] = [{ id: 'one', date: day(0), weightKg: 81.4 }];
  const heavy: BodyweightEntry[] = [{ id: 'h1', date: day(31), weightKg: 154.2 }, { id: 'h2', date: day(0), weightKg: 152.4 }];
  // Sparse: isolated points and two short runs, months apart.
  const sparse: BodyweightEntry[] = [[300, 80.2], [200, 79], [190, 78.6], [186, 78.9], [90, 81.3], [40, 80.1], [36, 79.7], [33, 79.9], [2, 79.2]]
    .map(([ago, kg]) => ({ id: `s${ago}`, date: day(ago), weightKg: kg }));
  const change = bodyweightChange(many);
  return (
    <>
      <Section title="Bodyweight tile: none / one entry / many (small and wide) / lb">
        <div className="grid grid-cols-2 gap-2.5">
          <BodyweightTileView size="small" entries={[]} unit="kg" now={now} onOpen={noop} onLog={() => setSheet(true)} />
          <BodyweightTileView size="small" entries={one} unit="kg" now={now} onOpen={noop} onLog={() => setSheet(true)} />
          <BodyweightTileView size="small" entries={many} unit="kg" now={now} onOpen={noop} onLog={() => setSheet(true)} />
          <BodyweightTileView size="small" entries={heavy} unit="lb" now={now} onOpen={noop} onLog={() => setSheet(true)} />
          <div className="col-span-2"><BodyweightTileView size="wide" entries={many} unit="kg" now={now} onOpen={noop} onLog={() => setSheet(true)} /></div>
          <div className="col-span-2"><BodyweightTileView size="wide" entries={[]} unit="lb" now={now} onOpen={noop} onLog={() => setSheet(true)} /></div>
        </div>
      </Section>
      <Section title="Bodyweight sheet (uses this phone's real log)">
        <Button onClick={() => setSheet(true)}>Open the log sheet</Button>
        <BodyweightSheet open={sheet} onClose={() => setSheet(false)} />
      </Section>
      <Section title="Bodyweight chart: 14 months with a holiday gap / sparse / lb / empty">
        <BodyweightChart entries={many} now={now} unit="kg" />
        <BodyweightChart entries={sparse} now={now} unit="kg" />
        <BodyweightChart entries={heavy} now={now} unit="lb" height={140} />
        <BodyweightChart entries={[]} now={now} unit="kg" />
      </Section>
      <Section title="Bodyweight as text (chart's table) / change line">
        <BodyweightTable entries={sparse} now={now} unit="kg" />
        {change && <ChangeLine change={change} unit="kg" />}
        {change && <ChangeLine change={{ ...change, deltaKg: 1.24 }} unit="lb" />}
        {change && <ChangeLine change={{ ...change, deltaKg: 0.01 }} unit="kg" />}
      </Section>
    </>
  );
}

function CrashOnDemand({ crash }: { crash: boolean }) {
  if (crash) throw new Error('Test crash from the component gallery');
  return null;
}

function ErrorLogGallery() {
  const [crash, setCrash] = useState(false);
  return (
    <>
      <Section title="Crash screen">
        <div className="border border-border rounded-lg"><CrashScreen report={errorReportMock} onReload={noop} onHome={noop} /></div>
      </Section>
      <Section title="Error log: empty / with entries">
        <ErrorLogView entries={[]} onShare={noop} onCopy={noop} onClear={noop} />
        <ErrorLogView entries={errorMock} onShare={noop} onCopy={noop} onClear={noop} />
      </Section>
      <Section title="Error log: try it for real">
        <p className="text-sm text-muted">Adds to this phone's real error log (Settings, Error log). The crash shows the real crash screen; Reload comes back.</p>
        <div className="flex gap-2 flex-wrap">
          <Button onClick={() => errorLog.add({ kind: 'other', message: 'Test entry from the component gallery' })}>Log a test entry</Button>
          <Button variant="danger" onClick={() => setCrash(true)}>Throw a test crash</Button>
        </div>
        <CrashOnDemand crash={crash} />
      </Section>
    </>
  );
}

export function DevComponentsScreen() {
  const weeks = Array.from({ length: 3 }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => ({ date: new Date(2026, 8, 7 + w * 7 + d, 12).getTime(), workouts: (w * 7 + d) % 3 === 0 ? [{ id: 'x', name: 'x', startedAt: 0, exercises: [] }] : [], future: w * 7 + d > 18 })),
  );
  return (
    <main className="p-4 flex flex-col gap-8 max-w-2xl mx-auto pb-24">
      <h1 className="text-2xl font-bold">Component gallery</h1>

      <Section title="SetTypeBadge">
        <div className="grid grid-cols-4 gap-2 w-48">
          <SetTypeBadge type="normal" label="1" /><SetTypeBadge type="warmup" label="W" /><SetTypeBadge type="drop" label="D" /><SetTypeBadge type="failure" label="F" />
        </div>
      </Section>

      <Section title="PreviousCell / BestLine / PRBadge">
        <div className="w-40"><PreviousCell text="80 kg × 8" /></div>
        <div className="w-40"><PreviousCell text="—" /></div>
        <BestLine best="100 kg × 5" e1rm="116.7 kg" />
        <BestLine best="12 kg × 30" e1rm="20.6 kg" e1rmHighRep />
        <BestLine best="317.5 kg × 30" e1rm="544.9 kg" e1rmHighRep />
        <BestLine />
        <div className="flex gap-2"><PRBadge kinds={['weight']} /><PRBadge kinds={['weight', 'e1rm', 'volume']} /></div>
      </Section>

      <Section title="SetRow states">
        <div className="bg-surface rounded-lg border border-border py-2 flex flex-col gap-1">
          {row('W', 'warmup', { previousText: '40 kg × 10', placeholder: { weight: 40, reps: 10 } })}
          {row('1', 'normal')}
          {row('1', 'normal', { values: { weight: 82.5, reps: 8 }, completed: true })}
          {row('2', 'normal', { values: { weight: 85, reps: 6 }, completed: true, prKinds: ['weight', 'e1rm'] })}
          {row('D', 'drop', { previousText: '60 kg × 10', placeholder: { weight: 60, reps: 10 } })}
          {row('F', 'failure')}
          {row('3', 'normal', { highlighted: true })}
          {row('4', 'normal', { previousText: '—', placeholder: undefined })}
          {row('5', 'normal', { previousText: '317.5 kg × 12 / 13', placeholder: { weight: 317.5, reps: 12 } })}
        </div>
        <p className="text-xs text-muted">Last row: PREVIOUS logged left and right on an ordinary row (side tracking off) breaks after the weight instead of being cut.</p>
      </Section>

      <Section title="RPE on: set rows at 360 px (compact grid, D4)">
        <div style={{ width: 328 }}>
          <ExerciseCard name="Squat (Barbell)" best="317.5 kg × 5" e1rm="370.4 kg" columns={cols} showRpe onMenu={noop} onAddSet={noop}>
            {row('W', 'warmup', { showRpe: true, previousText: '140 kg × 5', placeholder: { weight: 140, reps: 5 } })}
            {row('1', 'normal', { showRpe: true, values: { weight: 317.5, reps: 12, rpe: 9.5 }, completed: true, prKinds: ['weight'] })}
            {row('2', 'normal', { showRpe: true, previousText: '317.5 kg × 12', placeholder: { weight: 317.5, reps: 12 } })}
            {row('3', 'normal', { showRpe: true })}
          </ExerciseCard>
        </div>
      </Section>

      <Section title="Left and right: set rows at 360 and 390 px">
        <SideRowsAt screen={360} />
        <SideRowsAt screen={390} />
        <ExerciseCard name="Pistol Squat" columns={columnsFor('reps_only', 'kg', true)} showRpe onAddSet={noop}>
          <SetRow label="1" type="normal" values={{ reps: 6, repsLeft: 7, repsRight: 6 }} previousText="6 / 6 reps" columns={columnsFor('reps_only', 'kg', true)} unit="kg" showRpe completed onToggleComplete={noop} onChange={noop} />
          <SetRow label="2" type="normal" values={{}} placeholder={{ reps: 6, repsLeft: 6, repsRight: 6 }} previousText="6 / 6 reps" columns={columnsFor('reps_only', 'kg', true)} unit="kg" showRpe completed={false} onToggleComplete={noop} onChange={noop} />
        </ExerciseCard>
        <ExerciseCard name="Side Plank" columns={columnsFor('duration', 'kg', true)} showRpe={false} onAddSet={noop}>
          <SetRow label="1" type="normal" values={{ durationSec: 45, durationLeft: 45, durationRight: 50 }} previousText="0:45 / 0:50" columns={columnsFor('duration', 'kg', true)} unit="kg" showRpe={false} completed onToggleComplete={noop} onChange={noop} />
          <SetRow label="2" type="normal" values={{}} placeholder={{ durationSec: 3725, durationLeft: 3725, durationRight: 3600 }} previousText="1:02:05 / 1:00:00" columns={columnsFor('duration', 'kg', true)} unit="kg" showRpe={false} completed={false} onToggleComplete={noop} onChange={noop} />
        </ExerciseCard>
      </Section>

      <Section title="Left vs right (Exercise detail → Records): left weaker / right weaker / even / time / 2 of 4 / none yet">
        <div className="bg-surface rounded-lg border border-border p-3">
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <SideBalanceLine tracking="weight_reps" balance={{ ready: true, sessions: 8, left: 1093, right: 1175, weaker: 'left', pct: 7 }} />
            <SideBalanceLine tracking="weight_reps" balance={{ ready: true, sessions: 4, left: 120, right: 114, weaker: 'right', pct: 5 }} />
            <SideBalanceLine tracking="reps_only" balance={{ ready: true, sessions: 6, left: 300, right: 301, pct: 0 }} />
            <SideBalanceLine tracking="duration" balance={{ ready: true, sessions: 8, left: 3725, right: 4100, weaker: 'left', pct: 9 }} />
            <SideBalanceLine tracking="weight_reps" balance={{ ready: false, sessions: 2, needed: 4 }} />
            <SideBalanceLine tracking="weight_reps" balance={undefined} />
          </dl>
        </div>
      </Section>

      <Section title="ExerciseCard">
        <ExerciseCard name="Bench Press (Barbell)" best="100 kg × 5" e1rm="116.7 kg" exerciseNote="Grip on the rings" columns={cols} showRpe={false} onMenu={noop} onAddSet={noop}>
          {row('1', 'normal', { values: { weight: 80, reps: 8 }, completed: true })}
          {row('2', 'normal')}
        </ExerciseCard>
        <ExerciseCard name="Pull Up (Assisted)" best="-20 kg × 8" columns={[{ key: 'weight', label: '-KG' }, { key: 'reps', label: 'REPS' }]} showRpe onMenu={noop} onAddSet={noop}>
          <SetRow label="1" type="normal" values={{}} placeholder={{ weight: 20, reps: 8 }} previousText="-20 kg × 8" columns={[{ key: 'weight', label: '-KG' }, { key: 'reps', label: 'REPS' }]} unit="kg" showRpe completed={false} onChange={noop} onToggleComplete={noop} />
        </ExerciseCard>
        <ExerciseCard name="Plank" columns={[{ key: 'durationSec', label: 'TIME' }]} showRpe={false} onAddSet={noop}>
          <SetRow label="1" type="normal" values={{ durationSec: 60 }} previousText="1:00" columns={[{ key: 'durationSec', label: 'TIME' }]} unit="kg" showRpe={false} completed onToggleComplete={noop} onChange={noop} />
        </ExerciseCard>
      </Section>

      <Section title="SupersetBracket">
        <SupersetBracket letter="A" colorIndex={0}>
          <ExerciseCard name="Bench Press (Barbell)" best="100 kg × 5" superset={{ letter: 'A', colorIndex: 0 }} columns={cols} showRpe={false} onMenu={noop} onAddSet={noop}>{row('1', 'normal')}</ExerciseCard>
          <ExerciseCard name="Bent Over Row (Barbell)" best="90 kg × 8" superset={{ letter: 'A', colorIndex: 0 }} columns={cols} showRpe={false} onMenu={noop} onAddSet={noop}>{row('1', 'normal')}</ExerciseCard>
        </SupersetBracket>
        <SupersetBracket letter="B" colorIndex={1}><p className="text-sm">…second group colour</p></SupersetBracket>
      </Section>

      <Section title="Rest timer in the header: running / ending / overrun / skipped (strip gone, start button back, toast with Undo)">
        <RestHeaderMock idle={false} strip={restStrip({})} />
        <RestHeaderMock idle={false} strip={restStrip({ phase: 'ending', remainingSec: 7, progress: 0.06 })} />
        <RestHeaderMock idle={false} strip={restStrip({ phase: 'ending', remainingSec: 12, progress: 0.1, canShorten: false })} />
        <RestHeaderMock idle={false} strip={restStrip({ phase: 'overrun', remainingSec: 0, overrunSec: 40, progress: 0 })} />
        <RestHeaderMock idle={false} strip={restStrip({ phase: 'overrun', remainingSec: 0, overrunSec: 14 * 60 + 59, progress: 0 })} />
        <RestHeaderMock />
        <ToastView message="Rest skipped" onUndo={noop} onDismiss={noop} />
      </Section>

      <Section title="Rest timer: live (20 s) / ResumeBar on other tabs / Settings stepper">
        <LiveRestDemo />
        <ResumeBar name="Push Day" elapsed="42:13" onClick={noop} rest={restStatusText('running', 92, 0)} />
        <ResumeBar name="Upper Body Hypertrophy Block, Week 3 (Heavy)" elapsed="1:02:05" onClick={noop} rest={restStatusText('overrun', 0, 40)} />
        <RestStepperDemo />
      </Section>

      <Section title="ResumeBar / Toast / Banners">
        <ResumeBar name="Push Day" elapsed="42:13" onClick={noop} />
        <ToastView message="Set deleted" onUndo={noop} onDismiss={noop} />
        <UpdateBanner duringWorkout={false} onReload={noop} />
        <UpdateBanner duringWorkout onReload={noop} />
        <BackupBanner onBackup={noop} onDismiss={noop} daysSinceBackup={32} snoozeDays={30} />
        <BackupBanner onBackup={noop} onDismiss={noop} snoozeDays={30} />
        <InstallHint ios onDismiss={noop} />
      </Section>

      <Section title="WorkoutSummary">
        <WorkoutSummary name="Push Day" date="24 Sep 2026, 18:30" duration="1h 5m" volume="8,450 kg" sets={18} count={42} inspiration={INSPIRATIONS[0]}
          comparison={<VolumeComparisonLine volume="8,450 kg" comparison="about 19 grand pianos" className="text-center" />}
          prs={[
            { exercise: 'Bench Press (Barbell)', kind: 'Best set', value: '102.5 kg × 5', was: '100 kg × 5' },
            { exercise: 'Bench Press (Barbell)', kind: 'e1RM', value: '119.6 kg', was: '116.7 kg' },
            { exercise: 'Hack Squat (Machine)', kind: 'Best set', value: '120 kg × 8' },
          ]}
          rating={<IntensityPicker value={7} onChange={noop} />}>
          <Button variant="primary">Done</Button>
        </WorkoutSummary>
      </Section>

      <Section title="HistoryCard / Calendar">
        <HistoryCard name="Push Day" weekday="Wed" day="24" dateLabel="Wednesday 24 September" meta="18:30 · SATS Nørrebro" duration="1h 5m" volume="8,450 kg" prCount={2} intensity="7/10"
          exercises={[{ sets: 3, name: 'Bench Press (Barbell)', best: '100 kg × 5', pr: true }, { sets: 3, name: 'Pull Up (Assisted)', best: '-20 kg × 8' }]} />
        <WeekdayHeader />
        <WeekRows weeks={weeks} now={new Date(2026, 8, 25, 12).getTime()} />
      </Section>

      <Section title="ProgressionHint (up / hold / down)">
        <div className="flex flex-col gap-2">
          <ProgressionHint kind="increase" text="Try 82.5 kg × 8" onApply={noop} />
          <ProgressionHint kind="hold" text="Stay at 80 kg, aim for 11+ reps" onApply={noop} />
          <ProgressionHint kind="decrease" text="Consider 75 kg" onApply={noop} />
        </div>
      </Section>

      <CalibrationGallery />
      <ComebackGallery />
      <RaceGallery />
      <InsightsGallery />

      <Section title="ExerciseCard with hint, plateau and “other gym”">
        <ExerciseCard name="Overhead Press (Barbell)" best="52.5 kg × 5" e1rm="61.3 kg" columns={cols} showRpe={false} onMenu={noop} onAddSet={noop}
          hint={{ kind: 'hold', text: 'Stay at 50 kg, aim for 7+ reps', onApply: noop }} plateauWeeks={8} onPlateau={noop} previousNote="other gym">
          {row('1', 'normal')}
        </ExerciseCard>
      </Section>

      <Section title="Plateau tag / sheet / dashboard card">
        <PlateauTag weeks={6} onClick={noop} />
        <div className="bg-surface border border-border rounded-lg p-4"><PlateauIdeas exercise="Overhead Press (Barbell)" weeks={8} onSnooze={noop} /></div>
        <PlateauCard items={[{ exerciseId: 'a', name: 'Overhead Press (Barbell)', weeks: 8 }, { exerciseId: 'b', name: 'Lat Pulldown (Cable)', weeks: 6 }]} onOpen={noop} />
      </Section>

      <Section title="GymSelector">
        <div className="flex gap-4"><GymSelector name="SATS Nørrebro" onClick={noop} /><GymSelector onClick={noop} /></div>
        <div className="bg-surface border border-border rounded-lg px-4">
          <GymMenu gyms={[{ id: 'a', name: 'SATS Nørrebro' }, { id: 'b', name: 'Hotel gym' }]} currentId="a" onPick={noop} onAdd={noop} onManage={noop} />
        </div>
      </Section>

      <Section title="Weekly sets list / 12-week trend">
        <div className="bg-surface border border-border rounded-lg px-3 py-2"><WeeklySetsList rows={weeklyMock} /></div>
        <div className="bg-surface border border-border rounded-lg px-3 py-2">
          <MuscleTrend target={{ min: 10, max: 20 }} weeks={[8, 10, 12, 0, 14, 16, 12, 11, 18, 22, 15, 12].map((sets, i) => ({ label: `${i + 1}/7`, sets }))} />
        </div>
      </Section>

      <Section title="MuscleMap — volume (front + back)">
        <MuscleMap levels={volumeMock} selected="chest_mid" onSelect={noop} />
        <HeatLegend labels={VOLUME_LEGEND} />
      </Section>
      <Section title="MuscleMap — recency">
        <MuscleMap levels={recencyMock} onSelect={noop} />
        <HeatLegend labels={RECENCY_LEGEND} />
      </Section>
      <Section title="MuscleMap — small (workout detail)">
        <MuscleMap levels={volumeMock} height={150} />
      </Section>

      <Section title="MuscleSelect (exercise form)">
        <MuscleSelect primary={['chest_mid']} secondary={['front_delts', 'triceps_lateral']} onChange={noop} />
      </Section>

      <Section title="PR toast">
        <PRToast exercise="Bench Press (Barbell)" lines={['100 kg × 5 (was 97.5 kg × 5)']} onDismiss={noop} />
        <PRToast exercise="Bench Press (Barbell)" lines={['102.5 kg × 5 (was 100 kg × 5)', 'e1RM 119.6 kg (was 116.7 kg)', 'Volume 2,460 kg (was 2,400 kg)']} onDismiss={noop} />
      </Section>

      <Section title="Trophy wall">
        <TrophyWall headline="47 PRs this year" groups={[
          { month: 'September 2026', items: [
            { id: '1', exercise: 'Bench Press (Barbell)', kind: 'Best set', value: '100 kg × 5', was: '97.5 kg × 5', date: 'Wed 24 Sep', onOpen: noop },
            { id: '2', exercise: 'Bench Press (Barbell)', kind: 'e1RM', value: '116.7 kg', was: '113.8 kg', date: 'Wed 24 Sep', onOpen: noop },
          ] },
          { month: 'August 2026', items: [{ id: '3', exercise: 'Hack Squat (Machine)', kind: 'Best set', value: '120 kg × 8', date: 'Mon 4 Aug', onOpen: noop }] },
        ]} />
      </Section>

      <Section title="Volume comparison / lifetime">
        <VolumeComparisonLine volume="8,450 kg" comparison="about 7 grand pianos" />
        <VolumeComparisonLine volume="310 kg" comparison="about a grizzly bear" />
      </Section>

      <Section title="Monthly recap cards">
        <RecapCards display={recapMock} onShare={noop} />
      </Section>
      <Section title="Yearly recap cards">
        <RecapCards display={yearMock} onShare={noop} />
      </Section>

      <Section title="PlateCalculator">
        <p className="text-xs text-muted">Exact, standard kg plates (an unedited gym):</p>
        <PlateCalculator weightKg={102.5} inventory={defaultInventory(DEFAULT_SETTINGS)} bar={defaultInventory(DEFAULT_SETTINGS).bars[0]} unit="kg" />
        <p className="text-xs text-muted">Three bars to pick from, limited pairs, can&rsquo;t make 141 kg exactly:</p>
        <DemoPlateCalc weightKg={141} gym={0} />
        <p className="text-xs text-muted">Heavy, 6+ plates per side (unlimited 25s):</p>
        <PlateCalculator weightKg={340} inventory={defaultInventory(DEFAULT_SETTINGS)} bar={defaultInventory(DEFAULT_SETTINGS).bars[0]} unit="kg" />
        <p className="text-xs text-muted">lb plates in a kg app (hotel gym): 100 kg wanted, nearest 220 and 225 lb; then an exact 225 lb:</p>
        <DemoPlateCalc weightKg={100} gym={1} />
        <PlateCalculator weightKg={lbToKg(225)} inventory={DEMO_GYMS[1].inventory!} bar={DEMO_GYMS[1].inventory!.bars[0]} unit="kg" source={DEMO_GYMS[1].name} />
        <p className="text-xs text-muted">More than the plates can load, the bar alone, below the bar, no weight yet:</p>
        <PlateCalculator weightKg={200} inventory={DEMO_GYMS[1].inventory!} bar={DEMO_GYMS[1].inventory!.bars[0]} unit="kg" source={DEMO_GYMS[1].name} onPick={noop} />
        <PlateCalculator weightKg={20} inventory={defaultInventory(DEFAULT_SETTINGS)} bar={defaultInventory(DEFAULT_SETTINGS).bars[0]} unit="kg" />
        <PlateCalculator weightKg={12.5} inventory={defaultInventory(DEFAULT_SETTINGS)} bar={defaultInventory(DEFAULT_SETTINGS).bars[0]} unit="kg" onPick={noop} />
        <PlateCalculator weightKg={0} inventory={defaultInventory(DEFAULT_SETTINGS)} bar={defaultInventory(DEFAULT_SETTINGS).bars[0]} unit="kg" />
        <p className="text-xs text-muted">kg plates in an lb app, long gym name:</p>
        <PlateCalculator weightKg={142.5} inventory={DEMO_GYMS[0].inventory!} bar={DEMO_GYMS[0].inventory!.bars[0]} unit="lb" source="The Very Long Named Strength and Conditioning Gym, Upstairs" onEditPlates={noop} />
      </Section>

      <Section title="Gym plates and bars (InventoryEditor)">
        <p className="text-xs text-muted">Standard kg (what every existing gym starts with):</p>
        <DemoInventory start={defaultInventory(DEFAULT_SETTINGS)} />
        <p className="text-xs text-muted">lb plates with limited pairs, in a kg app:</p>
        <DemoInventory start={DEMO_GYMS[1].inventory!} />
        <p className="text-xs text-muted">No plates, a long bar name:</p>
        <DemoInventory start={{ plateUnit: 'kg', plates: [], bars: [{ id: 'x', name: 'Rogue Ohio Power Bar with a very long name, black zinc', weightKg: 20 }, { id: 'y', name: 'Safety squat bar', weightKg: 30 }], defaultBarId: 'y' }} />
      </Section>

      <Section title="Warm-up generator (plans)">
        <WarmupExamples />
      </Section>

      <Section title="IntensityPicker">
        <IntensityPicker onChange={noop} />
        <IntensityPicker compact value={4} onChange={noop} />
      </Section>

      <Section title="Misc primitives">
        <div className="flex gap-2 flex-wrap"><Button variant="primary">Primary</Button><Button>Secondary</Button><Button variant="ghost">Ghost</Button><Button variant="danger">Danger</Button></div>
        <div className="flex gap-2"><Chip selected>Chest</Chip><Chip>Back</Chip></div>
        <Tabs value="a" onChange={noop} options={[{ value: 'a', label: 'History' }, { value: 'b', label: 'Records' }, { value: 'c', label: 'Charts' }]} />
      </Section>

      <Section title="Empty states">
        <EmptyState title="No workouts yet" message="Finished workouts show up here." action={<Button variant="primary">Start a workout</Button>} />
        <EmptyState title="No exercises yet" message="Add exercises from the library to start logging sets." />
      </Section>

      <ErrorLogGallery />
      <BodyweightGallery />

      <Section title="ExerciseList (library)">
        <div className="h-96 overflow-y-auto border border-border rounded-lg">
          <ExerciseList exercises={SEED_EXERCISES.slice(0, 30)} recentIds={[SEED_EXERCISES[0].id]} onPick={noop} />
        </div>
      </Section>
    </main>
  );
}
