// The demo data must show every progress feature (definition of done).
import { describe, expect, it } from 'vitest';
import { DEMO_GYM_MAIN, DEMO_GYM_TRAVEL, DEMO_HOTEL_READS_HEAVIER, generateDemoData } from './demo';
import { previousSessions } from './previous';
import { exerciseRepRange, suggestProgression } from './progression';
import { effectiveStepKg } from './weightSteps';
import { detectPlateaus, recentExerciseIds } from './plateau';
import { muscleSets, weekPeriod } from './muscles';
import { buildPRHistory } from './prs';
import { availableRecaps } from './recap';
import { SEED_BY_ID } from '../db/seed';
import { DEFAULT_SETTINGS } from './types';
import { isGymSpecific } from '../lib/analysis/sessions';
import { loadBarbell, sanitizeInventory } from './inventory';

const now = new Date(2026, 8, 25, 20).getTime();
let n = 0;
const { workouts, gyms } = generateDemoData(now, () => `id${++n}`);
const trackingOf = (id: string) => SEED_BY_ID.get(id)?.trackingType;

const hint = (exerciseId: string, gymId = DEMO_GYM_MAIN) => {
  const ex = SEED_BY_ID.get(exerciseId)!;
  return suggestProgression({
    // As the workout does for free weights (D7): the newest sessions at any gym.
    sessions: previousSessions(exerciseId, workouts, { gymId, ...(isGymSpecific(ex.equipment) ? {} : { crossGym: () => true }) }).slice(0, 2).map((s) => s.sets),
    range: exerciseRepRange(ex),
    stepKg: effectiveStepKg(ex, DEFAULT_SETTINGS),
    tracking: ex.trackingType,
  });
};

describe('demo data', () => {
  it('is tagged, uses only built-in exercises, and ends before now', () => {
    expect(workouts.length).toBeGreaterThan(150);
    expect(workouts.every((w) => w.demo && w.finishedAt! < now)).toBe(true);
    expect(gyms.every((g) => g.demo)).toBe(true);
    expect(workouts.every((w) => w.exercises.every((we) => SEED_BY_ID.has(we.exerciseId)))).toBe(true);
  });
  it('gyms carry valid plate inventories: kg with three bars downtown, a short lb stack at the hotel', () => {
    for (const g of gyms) expect(sanitizeInventory(g.inventory)).toEqual(g.inventory);
    const main = gyms.find((g) => g.id === DEMO_GYM_MAIN)!.inventory!;
    const hotel = gyms.find((g) => g.id === DEMO_GYM_TRAVEL)!.inventory!;
    expect(main.plateUnit).toBe('kg');
    expect(main.bars).toHaveLength(3);
    expect(hotel.plateUnit).toBe('lb');
    // The hotel can't load 100 kg exactly, and runs out of plates before 200 kg.
    expect(loadBarbell(100, hotel, hotel.bars[0]).exact).toBeNull();
    expect(loadBarbell(200, hotel, hotel.bars[0]).above).toBeNull();
    // A fresh copy each time: editing one load doesn't change the next.
    expect(generateDemoData(now, () => 'x').gyms[0].inventory).not.toBe(main);
  });

  it('bench press hit the top of the range → increase hint', () => {
    expect(hint('seed-bench-press-barbell')).toEqual({ kind: 'increase', weightKg: 82.5, reps: 5 });
  });
  it('lateral raises stalled below the range twice → consider lighter', () => {
    expect(hint('seed-lateral-raise-dumbbell')).toEqual({ kind: 'decrease', weightKg: 10 });
  });
  it('overhead press is the one plateaued exercise', () => {
    const p = detectPlateaus(recentExerciseIds(workouts, now), trackingOf, workouts, false, now);
    expect(p.map((x) => x.exerciseId)).toEqual(['seed-overhead-press-barbell']);
  });
  it('leg press, seated row and lat pulldown read about 15% heavier at the hotel, so PREVIOUS differs by gym', () => {
    const lastWeight = (id: string, gymId: string) => {
      const sets = previousSessions(id, workouts, { gymId })[0].sets;
      return sets[sets.length - 1].weight!;
    };
    for (const id of Object.keys(DEMO_HOTEL_READS_HEAVIER)) {
      const main = lastWeight(id, DEMO_GYM_MAIN);
      const travel = lastWeight(id, DEMO_GYM_TRAVEL);
      expect(travel, id).toBeLessThan(main);
      // Rounded to the machine's 5 or 10 kg step, so within one step of main / 1.15.
      expect(Math.abs(travel - main / 1.15), id).toBeLessThanOrEqual(10);
    }
  });
  it('lifts start at about 60% of their final weight (none starts at a single weight step)', () => {
    const finalKg: Record<string, number> = { 'seed-overhead-press-barbell': 50, 'seed-leg-press': 200, 'seed-lateral-raise-dumbbell': 10, 'seed-face-pull-cable': 25 };
    for (const [id, end] of Object.entries(finalKg)) {
      const main = previousSessions(id, workouts, { gymId: DEMO_GYM_MAIN });
      const first = main[main.length - 1].sets[0].weight!;
      expect(first / end, id).toBeGreaterThanOrEqual(0.55);
      expect(first / end, id).toBeLessThanOrEqual(0.65);
    }
  });
  it('this week has sets per muscle, and there are PRs and recaps', () => {
    const exMap = new Map([...SEED_BY_ID]);
    const wk = muscleSets(workouts, exMap, false, weekPeriod(now));
    expect(wk.chest_mid.total + wk.quads.total + wk.lats.total).toBeGreaterThan(5);
    expect(buildPRHistory(workouts, trackingOf, false).length).toBeGreaterThan(50);
    expect(availableRecaps(workouts).years.length).toBe(2);
    expect(workouts.every((w) => w.volumeComparisonId)).toBe(true);
  });
});
