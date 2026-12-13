// Gym calibration overrides in the store: persisted, undoable, in backups
// (both import modes), and removed with the demo gyms they mention.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from './appStore';
import { db } from '../db/repo';
import { validateBackup } from '../domain/backup';
import { makeOverride } from '../domain/calibrationOverrides';
import { DEMO_GYM_MAIN, DEMO_GYM_TRAVEL } from '../domain/demo';
import { buildBackup } from '../lib/backupActions';
import { calibrateGyms } from '../lib/analysis/calibration';

const st = useAppStore.getState;

async function freshDevice() {
  await db.delete();
  await db.open();
  await st().init();
}

describe('gym calibration overrides in the store', () => {
  beforeEach(freshDevice);

  it('sets, replaces, removes (returning the old one for undo) and survives a reload', async () => {
    const a = makeOverride('seed-leg-press', 'g2', 'g1', 'custom', 15, 1);
    expect(await st().setCalibrationOverride('seed-leg-press', 'g2', a)).toBeUndefined();
    const b = makeOverride('seed-leg-press', 'g2', 'g1', 'different', undefined, 2);
    expect(await st().setCalibrationOverride('seed-leg-press', 'g2', b)).toEqual(a);
    await st().setCalibrationOverride('seed-seated-row-cable', '', makeOverride('seed-seated-row-cable', '', 'g1', 'same', undefined, 3));
    await st().init();
    expect(st().calibrationOverrides.map((o) => `${o.id}:${o.kind}`).sort()).toEqual(['seed-leg-press::g2:different', 'seed-seated-row-cable:::same']);
    // Undo puts the old one back.
    await st().setCalibrationOverride('seed-leg-press', 'g2', a);
    expect(await st().setCalibrationOverride('seed-seated-row-cable', '', undefined)).toMatchObject({ kind: 'same' });
    await st().init();
    expect(st().calibrationOverrides).toEqual([a]);
    expect(await db.calibrationOverrides.count()).toBe(1);
    await expect(st().setCalibrationOverride('seed-leg-press', 'other', a)).rejects.toThrow();
  });

  it('merges a backup (yours win) and restores it with Replace', async () => {
    const mine = makeOverride('seed-leg-press', 'g2', 'g1', 'same', undefined, 1);
    await st().setCalibrationOverride(mine.exerciseId, mine.gymId, mine);
    const file = {
      format: 'jim-backup', version: 1, exportedAt: 1, exercises: [], workouts: [], templates: [],
      calibrationOverrides: [
        { ...makeOverride('seed-leg-press', 'g2', 'g1', 'custom', 30, 5) },
        { ...makeOverride('seed-lat-pulldown-cable', 'g2', 'g1', 'custom', -5, 5) },
        { exerciseId: 'broken', gymId: 'g2', relativeToGymId: 'g1', kind: 'custom', percent: 900 },
      ],
    };
    const v = validateBackup(file);
    if (!v.ok) throw new Error(v.error);
    expect(v.backup.calibrationOverrides).toHaveLength(2);
    await st().importBackup(v.backup, 'merge');
    expect(st().calibrationOverrides.map((o) => `${o.id}:${o.kind}`).sort()).toEqual(['seed-lat-pulldown-cable::g2:custom', 'seed-leg-press::g2:same']);
    await st().importBackup(v.backup, 'merge');
    expect(st().calibrationOverrides).toHaveLength(2);
    await st().importBackup(v.backup, 'replace');
    expect(st().calibrationOverrides.find((o) => o.id === mine.id)).toMatchObject({ kind: 'custom', percent: 30 });
    expect(await db.calibrationOverrides.count()).toBe(2);
    expect(validateBackup({ ...file, calibrationOverrides: {} }).ok).toBe(false);
    // And they are in the next export.
    expect(buildBackup(st(), 1).calibrationOverrides).toHaveLength(2);
  });

  it('demo data shows learned factors; clearing it removes overrides on or against demo gyms only', async () => {
    await st().loadDemoData();
    const s = st();
    const cal = calibrateGyms({ workouts: s.workouts, exercises: new Map(s.exercises.map((e) => [e.id, e])), countWarmups: s.settings.countWarmupsInStats });
    expect(cal.exercises.get('seed-leg-press')!.gym(DEMO_GYM_TRAVEL).learned.kind).toBe('calibrated');

    const onDemo = makeOverride('seed-leg-press', DEMO_GYM_TRAVEL, DEMO_GYM_MAIN, 'custom', 10, 1);
    const againstDemo = makeOverride('seed-seated-row-cable', 'my-gym', DEMO_GYM_MAIN, 'same', undefined, 1);
    const real = makeOverride('seed-lat-pulldown-cable', 'my-gym', 'my-other-gym', 'different', undefined, 1);
    for (const o of [onDemo, againstDemo, real]) await st().setCalibrationOverride(o.exerciseId, o.gymId, o);
    await st().clearDemoData();
    expect(st().calibrationOverrides).toEqual([real]);
    await st().init();
    expect(st().calibrationOverrides).toEqual([real]);
  });

  it('Reset all data clears them', async () => {
    await st().setCalibrationOverride('seed-leg-press', 'g2', makeOverride('seed-leg-press', 'g2', 'g1', 'same', undefined, 1));
    await st().resetAll();
    expect(st().calibrationOverrides).toEqual([]);
    expect(await db.calibrationOverrides.count()).toBe(0);
  });
});
