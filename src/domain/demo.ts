// "Load demo data": ~14 months of push/pull/legs history across two gyms,
// shaped so every progress feature has something to show. Everything is
// tagged `demo: true` so "Clear demo data" never touches real workouts.
import type { BodyweightEntry, DayNote, DayNoteCategory, Equipment, Gym, SetType, Workout, WorkoutExercise, WorkoutSet } from './types';
import { isoDay } from './dayNotes';
import { DAY_MS } from './muscles';
import { pickComparison, seededRng } from './volumeComparison';
import { workoutVolume } from './records';
import { lbToKg } from './units';
import { SEED_BY_ID } from '../db/seed';

export const DEMO_GYM_MAIN = 'demo-gym-main';
export const DEMO_GYM_TRAVEL = 'demo-gym-travel';

/**
 * Plates and bars: the main gym has kg plates (a few sizes limited) and three
 * bars; the hotel gym has a short stack of lb plates and one 45 lb bar, so the
 * plate calculator shows lb plates in a kg app and nearest-weight chips.
 */
export const DEMO_GYMS: Gym[] = [
  {
    id: DEMO_GYM_MAIN, name: 'Demo Gym Downtown', demo: true,
    inventory: {
      plateUnit: 'kg',
      plates: [{ weight: 25, pairs: 4 }, { weight: 20, pairs: 3 }, { weight: 15, pairs: 2 }, { weight: 10, pairs: 3 }, { weight: 5, pairs: 2 }, { weight: 2.5, pairs: 2 }, { weight: 1.25, pairs: 2 }],
      bars: [{ id: 'demo-bar-olympic', name: 'Olympic bar', weightKg: 20 }, { id: 'demo-bar-technique', name: 'Technique bar', weightKg: 15 }, { id: 'demo-bar-ez', name: 'EZ curl bar', weightKg: 10 }],
      defaultBarId: 'demo-bar-olympic',
    },
  },
  {
    id: DEMO_GYM_TRAVEL, name: 'Demo Hotel Gym', demo: true,
    inventory: {
      plateUnit: 'lb',
      plates: [{ weight: 45, pairs: 2 }, { weight: 25, pairs: 2 }, { weight: 10, pairs: 2 }, { weight: 5, pairs: 2 }, { weight: 2.5, pairs: 1 }],
      bars: [{ id: 'demo-bar-hotel', name: 'Hotel bar', weightKg: lbToKg(45) }],
      defaultBarId: 'demo-bar-hotel',
    },
  },
];

interface Plan {
  id: string;
  sets: number;
  /** Working weight at the latest session (history climbs to it). */
  end: number;
  step: number;
  /** Duration plans only: sessions per step. (Weighted plans climb on demoLadder.) */
  every?: number;
  reps: [number, number];
  warmup?: number;
  tracking?: 'duration';
  /** Logged left and right for the last SIDES_FROM_DAYS days, this side a little weaker. */
  weaker?: 'left' | 'right';
}

/** The demo's single-arm and single-leg lifts are logged by side only this recently, so older sessions show plain reps. */
export const DEMO_SIDES_FROM_DAYS = 120;

const s = (id: string, sets: number, end: number, step: number, reps: [number, number], warmup?: number): Plan => ({ id, sets, end, step, reps, warmup });

const DAYS: { name: string; plans: Plan[] }[] = [
  {
    name: 'Push Day',
    plans: [
      s('seed-bench-press-barbell', 3, 80, 2.5, [5, 8], 40),
      s('seed-overhead-press-barbell', 3, 50, 2.5, [5, 8]),
      s('seed-incline-bench-press-dumbbell', 3, 28, 2, [8, 12]),
      s('seed-lateral-raise-dumbbell', 3, 10, 2, [10, 15]),
      s('seed-triceps-rope-pushdown-cable', 3, 35, 5, [10, 15]),
    ],
  },
  {
    name: 'Pull Day',
    plans: [
      s('seed-deadlift-barbell', 2, 140, 2.5, [5, 8], 60),
      s('seed-lat-pulldown-cable', 3, 65, 5, [10, 15]),
      s('seed-seated-row-cable', 3, 60, 5, [10, 15]),
      { ...s('seed-bent-over-one-arm-row-dumbbell', 3, 30, 2, [8, 12]), weaker: 'left' },
      s('seed-face-pull-cable', 3, 25, 5, [10, 15]),
      s('seed-bicep-curl-dumbbell', 3, 14, 2, [8, 12]),
    ],
  },
  {
    name: 'Leg Day',
    plans: [
      s('seed-squat-barbell', 3, 100, 2.5, [5, 8], 50),
      s('seed-leg-press', 3, 200, 10, [8, 12]),
      { ...s('seed-bulgarian-split-squat-dumbbell', 3, 24, 2, [8, 12]), weaker: 'right' },
      s('seed-romanian-deadlift-barbell', 3, 90, 2.5, [5, 8]),
      s('seed-lying-leg-curl-machine', 3, 45, 5, [10, 15]),
      s('seed-standing-calf-raise-machine', 3, 70, 5, [12, 20]),
      { id: 'seed-plank', sets: 2, end: 90, step: 5, every: 2, reps: [0, 0], tracking: 'duration' },
    ],
  },
];

const round = (x: number, step: number) => Math.round(x / step) * step;

/** Each demo lift starts at about this share of its final working weight. */
export const DEMO_START_SHARE = 0.6;

/**
 * At the hotel gym these machines read this many times heavier than downtown:
 * the same effort shows a smaller number (gym calibration, Phase 7A).
 */
export const DEMO_HOTEL_READS_HEAVIER: Readonly<Record<string, number>> = {
  'seed-leg-press': 1.15,
  'seed-seated-row-cable': 1.15,
  'seed-lat-pulldown-cable': 1.15,
};

/**
 * Breaks in training (comeback cues, Phase 8): no workouts from `fromAgo` to
 * `toAgo` days ago (both included), a day note saying why, and each lift's
 * first sessions back lighter by `dips` (then the normal climb). The travel
 * and holiday breaks are both 3 weeks or so, so comebacks after breaks like
 * them get a personal factor. The holiday is the bodyweight log's gap.
 */
export const DEMO_BREAKS: readonly { fromAgo: number; toAgo: number; category: DayNoteCategory; text: string; dips: number[] }[] = [
  { fromAgo: 300, toAgo: 280, category: 'travel', text: 'Work trip', dips: [0.9, 0.95, 0.98] },
  { fromAgo: 230, toAgo: 218, category: 'sick', text: '', dips: [0.86, 0.92, 0.96] },
  { fromAgo: 150, toAgo: 131, category: 'holiday', text: '', dips: [0.92, 0.96, 0.99] },
];

/** Reps fewer on every set in the early-morning workouts (some Fridays), about 5% on e1RM. */
export const DEMO_MORNING_REPS_DOWN = 2;

/** Equipment that differs at the hotel gym (free weights are the same everywhere). */
const DEMO_HOTEL_DIFFERENT_KIT: readonly Equipment[] = ['Machine', 'Cable', 'Smith Machine', 'Assisted'];

/** Skipped in the last this-many days (sore elbow, no note): its own comeback hint when added to a workout. */
export const DEMO_SKIPPED_LIFT = { id: 'seed-incline-bench-press-dumbbell', days: 24 };

/**
 * Deterministic demo history ending just before `now`. Scenarios:
 * - Bench Press: the last session at the main gym hit the top of 5–8 on every set → "↑ Try +2.5 kg".
 * - Overhead Press: stuck for 6+ weeks after a 52.5 kg best → plateau alert.
 * - Lateral Raise: the last two sessions (any gym: free weights carry across gyms, D7) were below 10 reps → "↓ Consider lighter".
 * - Lifts climb from about 60% of their final weight (DEMO_START_SHARE).
 * - Leg Press, Seated Row and Lat Pulldown read about 15% heavier at the hotel
 *   gym → switching gyms changes PREVIOUS, and gym calibration learns the factor.
 * - One Arm Row (left a little weaker) and Bulgarian Split Squat (right a little
 *   weaker): logged left and right for the last DEMO_SIDES_FROM_DAYS days → PREVIOUS
 *   "20 kg × 8 / 9" and the Left vs right line on Exercise detail.
 * - Bodyweight: see generateDemoBodyweight.
 * - Early mornings (some Fridays at 7:30): DEMO_MORNING_REPS_DOWN fewer reps on every set.
 * - Breaks (DEMO_BREAKS): a work trip, two weeks sick and a holiday, each
 *   with a dip and a recovery; Incline Bench Press skipped lately (DEMO_SKIPPED_LIFT).
 */
export function generateDemoData(now: number, newId: () => string): { gyms: Gym[]; workouts: Workout[]; bodyweight: BodyweightEntry[]; dayNotes: DayNote[] } {
  const rng = seededRng('jim-demo');
  const start = new Date(now - 420 * DAY_MS);
  start.setHours(0, 0, 0, 0);
  const sessionsOf = new Map<string, number>();
  const workouts: Workout[] = [];
  let dayIdx = 0;

  const today = new Date(now);
  const agoIso = (n: number) => isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - n, 12).getTime());
  const breaks = DEMO_BREAKS.map((b) => ({ ...b, from: agoIso(b.fromAgo), to: agoIso(b.toAgo) }));
  const slots: { at: number; day: number; gymId: string; afterBreak: number }[] = [];
  for (let d = new Date(start); d.getTime() < now; d.setDate(d.getDate() + 1)) {
    const wd = (d.getDay() + 6) % 7; // 0 = Monday
    if (wd !== 0 && wd !== 2 && wd !== 4) continue;
    const iso = isoDay(d.getTime());
    if (breaks.some((b) => b.from <= iso && iso <= b.to)) continue;
    const at = new Date(d);
    // Mostly evenings, some morning Fridays.
    if (wd === 4 && slots.length % 4 === 1) at.setHours(7, 30 + Math.floor(rng() * 20));
    else at.setHours(17 + Math.floor(rng() * 2), Math.floor(rng() * 50));
    if (at.getTime() + 80 * 60_000 > now) continue;
    let afterBreak = -1;
    breaks.forEach((b, k) => { if (b.to < iso) afterBreak = k; });
    slots.push({ at: at.getTime(), day: dayIdx % 3, gymId: slots.length % 5 === 3 ? DEMO_GYM_TRAVEL : DEMO_GYM_MAIN, afterBreak });
    dayIdx++;
  }
  // The last session of each exercise at the main gym (for scripted endings).
  const lastMain = new Map<number, number>();
  const secondLastMain = new Map<number, number>();
  slots.forEach((sl, i) => {
    if (sl.gymId !== DEMO_GYM_MAIN) return;
    if (lastMain.has(sl.day)) secondLastMain.set(sl.day, lastMain.get(sl.day)!);
    lastMain.set(sl.day, i);
  });
  // The same at any gym: PREVIOUS for free weights is the newest session anywhere (D7).
  const lastAny = new Map<number, number>();
  const secondLastAny = new Map<number, number>();
  slots.forEach((sl, i) => {
    if (lastAny.has(sl.day)) secondLastAny.set(sl.day, lastAny.get(sl.day)!);
    lastAny.set(sl.day, i);
  });

  const totals = new Map<number, number>();
  for (const sl of slots) totals.set(sl.day, (totals.get(sl.day) ?? 0) + 1);

  const recent: string[] = [];
  // Sessions of each lift since the last break, for the dips.
  const sinceBreak = new Map<string, number>();
  slots.forEach((slot, i) => {
    const day = DAYS[slot.day];
    const daysAgo = (now - slot.at) / DAY_MS;
    const travel = slot.gymId === DEMO_GYM_TRAVEL;
    let clock = slot.at + 5 * 60_000;
    const plans = day.plans.filter((p) => !(p.id === DEMO_SKIPPED_LIFT.id && daysAgo <= DEMO_SKIPPED_LIFT.days));
    const exercises: WorkoutExercise[] = plans.map((p, order) => {
      const k = sessionsOf.get(p.id) ?? 0;
      sessionsOf.set(p.id, k + 1);
      const total = totals.get(slot.day)!;
      const stage = demoLadder(p, total)[k];
      const weight = stage.weight;
      const [lo, hi] = p.reps;
      let reps = Array.from({ length: p.sets }, (_, j) => Math.max(lo, Math.round(lo + ((hi - lo) * stage.pos) / Math.max(1, stage.len - 1)) - (j === p.sets - 1 && stage.pos > 0 ? 1 : 0)));
      let weights = reps.map(() => weight);
      // Early mornings go a little worse (a good-day pattern "What works for you" can find).
      if (new Date(slot.at).getHours() < 12 && p.tracking !== 'duration') reps = reps.map((r) => Math.max(1, r - DEMO_MORNING_REPS_DOWN));

      if (p.id === 'seed-bench-press-barbell') {
        if (i === lastMain.get(slot.day)) { weights = [80, 80, 80]; reps = [8, 8, 8]; }
        else if (i === secondLastMain.get(slot.day)) { weights = [80, 80, 80]; reps = [8, 7, 6]; }
      }
      if (p.id === 'seed-overhead-press-barbell') {
        if (daysAgo <= 42) { weights = [50, 50, 50]; reps = [6, 6, 5]; }
        else if (daysAgo <= 56) { weights = [52.5, 52.5, 52.5]; reps = [5, 4, 4]; }
        else if (daysAgo <= 84) { weights = [50, 50, 50]; reps = [7, 6, 6]; }
        else { weights = weights.map((w) => Math.min(w, 47.5)); }
      }
      if (p.id === 'seed-lateral-raise-dumbbell') {
        if (i === lastAny.get(slot.day) || i === secondLastAny.get(slot.day)) { weights = [12, 12, 12]; reps = [8, 8, 7]; }
      }
      if (slot.afterBreak >= 0) {
        // Back from a break: lighter for the first few sessions. Where the step is too coarse
        // for the dip (a 15 kg face pull), the weight stays and the reps drop instead.
        const key = `${p.id}:${slot.afterBreak}`;
        const n = sinceBreak.get(key) ?? 0;
        sinceBreak.set(key, n + 1);
        const dip = DEMO_BREAKS[slot.afterBreak].dips[n];
        if (dip !== undefined) {
          const lighter = Math.max(p.step, round(weight * dip, p.step));
          if (lighter < weight) weights = weights.map((w) => (w === weight ? lighter : Math.min(w, lighter)));
          else reps = reps.map((r) => Math.max(1, Math.round(r - (1 - dip) * 30)));
        }
      }
      if (travel) {
        // Different kit at the hotel. Leg press, seated row and lat pulldown read about
        // 15% heavier (gym calibration learns it); the other machines and cables are lighter.
        // Free weights weigh the same everywhere.
        const reads = DEMO_HOTEL_READS_HEAVIER[p.id];
        const kit = SEED_BY_ID.get(p.id)?.equipment;
        if (reads || (kit && DEMO_HOTEL_DIFFERENT_KIT.includes(kit))) weights = weights.map((w) => round(reads ? w / reads : w * 0.85, p.step));
      }

      const sets: WorkoutSet[] = [];
      const add = (type: SetType, values: Partial<WorkoutSet>) => {
        clock += 90_000 + Math.floor(rng() * 90_000);
        sets.push({ id: newId(), type, completed: true, completedAt: clock, ...values });
      };
      if (p.tracking === 'duration') {
        for (let j = 0; j < p.sets; j++) add('normal', { durationSec: Math.max(20, p.end - p.step * Math.floor((totals.get(slot.day)! - 1 - k) / (p.every ?? 1))) });
      } else {
        if (p.warmup) add('warmup', { weight: p.warmup, reps: 8 });
        // Its own generator, so adding sides changes no other demo value. The reps stay the weaker side.
        const bySide = p.weaker && daysAgo <= DEMO_SIDES_FROM_DAYS ? seededRng(`demo-sides-${p.id}-${i}`) : undefined;
        weights.forEach((w, j) => add('normal', { weight: w, reps: reps[j], ...(bySide ? demoSides(reps[j], p.weaker!, bySide()) : {}) }));
      }
      return { id: newId(), exerciseId: p.id, order, sets };
    });
    const w: Workout = {
      id: newId(),
      name: day.name,
      startedAt: slot.at,
      finishedAt: clock + 3 * 60_000,
      exercises,
      gymId: slot.gymId,
      demo: true,
    };
    // How hard it felt: legs hardest, pull easiest, Mondays a touch harder, the hotel gym easier. Most are rated.
    // A separate generator, so ratings don't change any other demo value.
    const feel = seededRng(`demo-intensity-${i}`);
    if (feel() < 0.85) {
      const base = slot.day === 2 ? 8 : slot.day === 0 ? 7 : 6;
      const monday = new Date(slot.at).getDay() === 1 ? 1 : 0;
      w.intensity = Math.max(1, Math.min(10, base + monday - (travel ? 2 : 0) + Math.round(feel() * 2 - 1)));
    }
    const vol = workoutVolume(w, (id) => (id === 'seed-plank' ? 'duration' : 'weight_reps'), false);
    const pick = pickComparison(vol, recent, rng);
    if (pick) {
      w.volumeComparisonId = pick.item.id;
      recent.push(pick.item.id);
      if (recent.length > 5) recent.shift();
    }
    workouts.push(w);
  });
  const dayNotes: DayNote[] = breaks.map((b) => ({
    id: newId(), from: b.from, to: b.to, text: b.text, category: b.category, createdAt: now, updatedAt: now, demo: true,
  }));
  return { gyms: DEMO_GYMS.map((g) => structuredClone(g)), workouts, bodyweight: generateDemoBodyweight(now, newId), dayNotes };
}

const ladders = new Map<string, { weight: number; pos: number; len: number }[]>();

/**
 * Working weight for each of a lift's `total` sessions, and where that session
 * sits among the sessions at the same weight: a steady climb from about
 * DEMO_START_SHARE of the final weight to the final weight, rounded to the
 * lift's step. Reps climb through each weight's sessions before the weight goes
 * up (double progression), so records keep coming however small the climb.
 */
export function demoLadder(p: Pick<Plan, 'id' | 'end' | 'step'>, total: number): { weight: number; pos: number; len: number }[] {
  const key = `${p.id}:${total}`;
  const cached = ladders.get(key);
  if (cached) return cached;
  const start = p.end * DEMO_START_SHARE;
  const ws = Array.from({ length: total }, (_, k) => Math.max(p.step, round(start + ((p.end - start) * k) / Math.max(1, total - 1), p.step)));
  const out: { weight: number; pos: number; len: number }[] = [];
  for (let i = 0; i < total; ) {
    let j = i;
    while (j < total && ws[j] === ws[i]) j++;
    for (let k = i; k < j; k++) out.push({ weight: ws[i], pos: k - i, len: j - i });
    i = j;
  }
  ladders.set(key, out);
  return out;
}

/** Left and right reps for a set of `reps` (the weaker side): mostly one rep short on the weaker side, sometimes even, now and then the other way. */
function demoSides(reps: number, weaker: 'left' | 'right', u: number): Pick<WorkoutSet, 'repsLeft' | 'repsRight'> {
  const [weak, strong] = u < 0.75 ? [reps, reps + 1] : u < 0.95 ? [reps, reps] : [reps + 1, reps];
  return weaker === 'left' ? { repsLeft: weak, repsRight: strong } : { repsLeft: strong, repsRight: weak };
}

/** Days ago with no bodyweight entries (a holiday): longer than BW_MAX_GAP_DAYS, so charts show a gap. */
export const DEMO_BW_GAP: readonly [number, number] = [150, 131];

/**
 * ~14 months of bodyweight, about three mornings a week, with a gentle,
 * realistic drift: a slow cut from about 83 kg to 79.5 kg over the first
 * eight months, a holiday with no entries and a little gained, then a slow
 * lean gain. Day-to-day noise of a few hundred grams. Its own seeded
 * generator, so no other demo value changes.
 */
export function generateDemoBodyweight(now: number, newId: () => string): BodyweightEntry[] {
  const rng = seededRng('jim-demo-bodyweight');
  const out: BodyweightEntry[] = [];
  const total = 420;
  const today = new Date(now);
  for (let ago = total; ago >= 0; ago--) {
    if (ago <= DEMO_BW_GAP[0] && ago >= DEMO_BW_GAP[1]) continue;
    // Calendar arithmetic at local noon: one entry per day, also across DST changes.
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago, 12);
    const wd = (d.getDay() + 6) % 7; // 0 = Monday
    // Mondays, Wednesdays and Fridays mostly; now and then another day, or a missed one.
    const planned = wd === 0 || wd === 2 || wd === 4;
    if (planned ? rng() < 0.12 : rng() > 0.08) continue;
    const t = total - ago; // days since the start
    const cutEnd = 240;
    let trend = t <= cutEnd ? 83 - 3.5 * (t / cutEnd) : 79.5 + 1.1 * ((t - cutEnd) / (total - cutEnd));
    // The holiday left about a kilo that fades over the next month.
    const sinceHoliday = DEMO_BW_GAP[1] - ago;
    if (sinceHoliday >= 0) trend += 1.2 * Math.max(0, 1 - sinceHoliday / 35);
    const noise = (rng() + rng() + rng() - 1.5) * 0.5;
    const e: BodyweightEntry = { id: newId(), date: isoDay(d.getTime()), weightKg: Math.round((trend + noise) * 10) / 10, demo: true };
    if (!out.length) e.note = 'Morning, before breakfast';
    if (sinceHoliday >= 0 && !out.some((x) => x.note === 'Back from holiday')) e.note = 'Back from holiday';
    out.push(e);
  }
  return out;
}
