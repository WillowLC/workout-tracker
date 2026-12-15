// A backup exported by Jim before v2 (src/test/fixtures/backup-pre-v2.json,
// frozen: never regenerate it) must keep importing cleanly, in both modes,
// after every v2 phase. It holds demo history plus every other kind of user
// data that existed then, including a workout in progress.
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeOverride } from '../domain/calibrationOverrides';
import { useAppStore } from './appStore';
import { validateBackup, type Backup } from '../domain/backup';
import { db } from '../db/repo';
import { defaultInventory, inventoryFor, loadBarbell } from '../domain/inventory';

const raw = JSON.parse(readFileSync(new URL('../test/fixtures/backup-pre-v2.json', import.meta.url), 'utf8'));
const st = useAppStore.getState;
const ids = <T extends { id: string }>(xs: T[]) => xs.map((x) => x.id).sort();

function load(): Backup {
  const v = validateBackup(structuredClone(raw));
  if (!v.ok) throw new Error(v.error);
  return v.backup;
}

async function freshDevice() {
  await db.delete();
  await db.open();
  await st().init();
}

/** Everything in the fixture is in the store, field for field. */
function expectAllOf(b: Backup) {
  const s = st();
  const workouts = new Map([...s.workouts, ...(s.active ? [s.active] : [])].map((w) => [w.id, w]));
  for (const w of b.workouts) expect(workouts.get(w.id)).toEqual(w);
  const exercises = new Map(s.exercises.map((e) => [e.id, e]));
  for (const e of b.exercises) expect(exercises.get(e.id)).toEqual(e);
  expect(ids(s.templates)).toEqual(expect.arrayContaining(ids(b.templates)));
  expect(ids(s.gyms)).toEqual(expect.arrayContaining(ids(b.gyms ?? [])));
  expect(ids(s.dayNotes)).toEqual(expect.arrayContaining(ids(b.dayNotes ?? [])));
  for (const f of b.folders ?? []) expect(s.folders.map((x) => x.name)).toContain(f.name);
}

describe('pre-v2 backup fixture', () => {
  beforeEach(freshDevice);

  it('is a valid backup in the original format', () => {
    expect(raw.format).toBe('jim-backup');
    expect(raw.version).toBe(1);
    const b = load();
    expect(b.workouts.length).toBeGreaterThan(100);
    expect(b.workouts.some((w) => w.finishedAt === undefined)).toBe(true);
  });

  it('imports with Replace onto an empty device', async () => {
    const b = load();
    await st().importBackup(b, 'replace');
    expectAllOf(b);
    const s = st();
    expect(s.workouts.length + (s.active ? 1 : 0)).toBe(b.workouts.length);
    expect(s.active?.name).toBe('In progress');
    expect(s.settings).toMatchObject({ showRpe: true, weeklySetTarget: { min: 12, max: 18 } });
    // Phase 6: a pre-v2 backup leaves the rest timer off, with its defaults.
    expect(s.settings).toMatchObject({ restTimer: false, defaultRestSeconds: 120, autoStartRestTimer: true, restSound: false, comebackSuggestions: true, raceLastSession: false });
    expect(s.exercises.some((e) => e.defaultRestSeconds !== undefined)).toBe(false);
    expect(s.meta).toMatchObject({ tagPromptDismissed: true, dismissedRecaps: ['month:2026-11'] });
    expect(s.personalRecords.length).toBeGreaterThan(0);
  });

  it('imports with Replace over existing data, leaving only the backup', async () => {
    await st().createExercise({ name: 'Local Only', bodyPart: 'Chest', equipment: 'Machine', trackingType: 'weight_reps', primaryMuscles: ['chest_mid'], secondaryMuscles: [] });
    const b = load();
    await st().importBackup(b, 'replace');
    expectAllOf(b);
    expect(st().exercises.some((e) => e.name === 'Local Only')).toBe(false);
  });

  it('imports with Merge, keeping existing data and adding everything new', async () => {
    const mine = await st().createExercise({ name: 'Local Only', bodyPart: 'Chest', equipment: 'Machine', trackingType: 'weight_reps', primaryMuscles: ['chest_mid'], secondaryMuscles: [] });
    const b = load();
    const r = await st().importBackup(b, 'merge');
    expect(r.added).toBeGreaterThan(0);
    expect(st().exercises.some((e) => e.id === mine.id)).toBe(true);
    // Built-in exercises already on the device are kept as they were, so compare workouts, gyms and notes only.
    const s = st();
    const workouts = new Map([...s.workouts, ...(s.active ? [s.active] : [])].map((w) => [w.id, w]));
    for (const w of b.workouts) expect(workouts.get(w.id)).toEqual(w);
    expect(ids(s.gyms)).toEqual(ids(b.gyms ?? []));
    expect(ids(s.dayNotes)).toEqual(ids(b.dayNotes ?? []));
    expect(ids(s.templates)).toEqual(ids(b.templates));
  });

  it('has no bodyweight: Replace clears the log, Merge keeps yours', async () => {
    const b = load();
    expect(b.bodyweight).toBeUndefined();
    await st().saveBodyweight({ id: 'bw1', date: '2026-12-01', weightKg: 80 });
    await st().importBackup(b, 'merge');
    expect(st().bodyweight).toEqual([{ id: 'bw1', date: '2026-12-01', weightKg: 80 }]);
    await st().importBackup(load(), 'replace');
    expect(st().bodyweight).toEqual([]);
  });

  it('has no gym calibration overrides: Replace clears them, Merge keeps yours', async () => {
    const b = load();
    expect(b.calibrationOverrides).toBeUndefined();
    const mine = makeOverride('seed-leg-press', 'g-x', 'g-y', 'custom', -8, 1);
    await st().setCalibrationOverride(mine.exerciseId, mine.gymId, mine);
    await st().importBackup(b, 'merge');
    expect(st().calibrationOverrides).toEqual([mine]);
    await st().importBackup(load(), 'replace');
    expect(st().calibrationOverrides).toEqual([]);
  });

  it('has no hidden insights: Replace clears them, Merge keeps yours', async () => {
    const b = load();
    expect(b.appState?.hiddenInsights).toBeUndefined();
    await st().setInsightHidden('real', 'goodDay:timeOfDay', true);
    await st().importBackup(b, 'merge');
    expect(st().meta.hiddenInsights).toEqual(['real:goodDay:timeOfDay']);
    await st().importBackup(load(), 'replace');
    expect(st().meta.hiddenInsights).toEqual([]);
  });

  it('pre-v2 gyms have no inventory: they get the standard plates, and warm-ups the default scheme', async () => {
    const b = load();
    expect((b.gyms ?? []).length).toBeGreaterThan(0);
    expect((b.gyms ?? []).every((g) => g.inventory === undefined)).toBe(true);
    await st().importBackup(b, 'replace');
    const s = st();
    for (const g of s.gyms) {
      const inv = inventoryFor(g, s.settings);
      expect(inv).toEqual(defaultInventory(s.settings));
      expect(loadBarbell(100, inv, inv.bars[0]).exact?.perSide).toEqual([25, 15]);
    }
    expect(s.settings.warmupScheme).toBe('standard');
  });

  it('merging the same backup twice adds nothing the second time', async () => {
    const b = load();
    await st().importBackup(b, 'merge');
    const before = { w: st().workouts.length, e: st().exercises.length };
    const r = await st().importBackup(load(), 'merge');
    expect(r.added).toBe(0);
    expect({ w: st().workouts.length, e: st().exercises.length }).toEqual(before);
  });
});
