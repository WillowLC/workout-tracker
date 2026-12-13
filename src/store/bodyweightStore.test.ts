// The bodyweight log in the store: one entry per day, persisted, in backups
// (both import modes), and in demo data. Existing volume and PRs never
// depend on it.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from './appStore';
import { db } from '../db/repo';
import { buildBackup } from '../lib/backupActions';
import { validateBackup } from '../domain/backup';
import { workoutVolume } from '../domain/records';
import { isoDay } from '../domain/dayNotes';
import { set, we, workout } from '../test/fixtures';

const st = useAppStore.getState;

async function freshDevice() {
  await db.delete();
  await db.open();
  await st().init();
}

describe('bodyweight log in the store', () => {
  beforeEach(freshDevice);

  it('saves, keeps one entry per day, deletes, and survives a reload', async () => {
    await st().saveBodyweight({ id: 'a', date: '2026-12-01', weightKg: 80 });
    await st().saveBodyweight({ id: 'b', date: '2026-12-02', weightKg: 80.4, note: 'evening' });
    const replaced = await st().saveBodyweight({ id: 'c', date: '2026-12-02', weightKg: 80.2 });
    expect(replaced.map((e) => e.id)).toEqual(['b']);
    expect(st().bodyweight.map((e) => e.id).sort()).toEqual(['a', 'c']);
    const gone = await st().deleteBodyweight('a');
    expect(gone).toEqual({ id: 'a', date: '2026-12-01', weightKg: 80 });
    await st().init();
    expect(st().bodyweight).toEqual([{ id: 'c', date: '2026-12-02', weightKg: 80.2 }]);
    expect(await db.bodyweight.count()).toBe(1);
  });

  it('merges a backup by day (yours wins) and restores it with Replace', async () => {
    await st().saveBodyweight({ id: 'mine', date: '2026-12-01', weightKg: 80 });
    const file = { format: 'jim-backup', version: 1, exportedAt: 1, exercises: [], workouts: [], templates: [], bodyweight: [
      { id: 'theirs-1', date: '2026-12-01', weightKg: 99 },
      { id: 'theirs-2', date: '2026-12-03', weightKg: 81 },
      { id: 'bad', date: 'yesterday', weightKg: 81 },
    ] };
    const v = validateBackup(file);
    if (!v.ok) throw new Error(v.error);
    await st().importBackup(v.backup, 'merge');
    expect(st().bodyweight.map((e) => `${e.id}:${e.weightKg}`).sort()).toEqual(['mine:80', 'theirs-2:81']);
    await st().importBackup(v.backup, 'merge');
    expect(st().bodyweight).toHaveLength(2);
    await st().importBackup(v.backup, 'replace');
    expect(st().bodyweight.map((e) => e.id).sort()).toEqual(['theirs-1', 'theirs-2']);
    expect(validateBackup({ ...file, bodyweight: 'x' }).ok).toBe(false);
  });

  it('demo data adds bodyweight without touching yours, and clearing removes only demo entries', async () => {
    const today = isoDay(Date.now());
    await st().saveBodyweight({ id: 'mine', date: today, weightKg: 70 });
    await st().loadDemoData();
    const demo = st().bodyweight.filter((e) => e.demo);
    expect(demo.length).toBeGreaterThan(150);
    expect(st().bodyweight.filter((e) => e.date === today)).toEqual([{ id: 'mine', date: today, weightKg: 70 }]);
    // Loading again doesn't double up.
    await st().loadDemoData();
    expect(st().bodyweight.filter((e) => e.demo)).toHaveLength(demo.length);
    await st().clearDemoData();
    expect(st().bodyweight).toEqual([{ id: 'mine', date: today, weightKg: 70 }]);
    expect(await db.bodyweight.count()).toBe(1);
  });

  it('is in the backup file', async () => {
    await st().saveBodyweight({ id: 'a', date: '2026-12-01', weightKg: 80, note: 'x' });
    expect(buildBackup(st(), 1).bodyweight).toEqual([{ id: 'a', date: '2026-12-01', weightKg: 80, note: 'x' }]);
  });

  it('never changes existing volume or PRs of bodyweight exercises', async () => {
    const ex = await st().createExercise({ name: 'Weighted Dip', bodyPart: 'Chest', equipment: 'Bodyweight', trackingType: 'weighted_bodyweight', primaryMuscles: ['chest_lower'], secondaryMuscles: [] });
    const t0 = new Date(2026, 10, 2, 18).getTime();
    for (const [i, w] of [10, 15, 20].entries()) await st().saveWorkout(workout(t0 + i * 3 * 86_400_000, [we(ex.id, [set(w, 8)])]));
    const trackingOf = () => 'weighted_bodyweight' as const;
    const before = { prs: st().personalRecords, volume: st().workouts.map((w) => workoutVolume(w, trackingOf, false)) };
    for (let d = 1; d <= 9; d++) await st().saveBodyweight({ id: `bw${d}`, date: `2026-11-0${d}`, weightKg: 80 });
    await st().rebuildPRs();
    expect(st().personalRecords).toEqual(before.prs);
    expect(st().workouts.map((w) => workoutVolume(w, trackingOf, false))).toEqual(before.volume);
  });
});
