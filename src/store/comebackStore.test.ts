// Comeback cues in the store and in backups (Phase 8): the demo's noted breaks
// come and go with the demo, your own notes stay; a workout's comeback answer
// is dropped when it is finished or malformed; the setting defaults to on.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from './appStore';
import { db } from '../db/repo';
import { migrateSettings } from '../domain/weightSteps';
import { finalizeWorkout } from '../domain/workoutOps';
import { sanitizeWorkoutComeback } from '../domain/comebackWeights';
import { validateBackup } from '../domain/backup';
import { buildBackup } from '../lib/backupActions';
import { set, we, workout } from '../test/fixtures';

const st = useAppStore.getState;

describe('comeback data', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await st().init();
  });

  it('loads the demo breaks as demo day notes and clears only those', async () => {
    await st().saveDayNote({ id: 'mine', from: '2026-12-01', to: '2026-12-03', text: '', category: 'sick', createdAt: 1, updatedAt: 1 });
    await st().loadDemoData();
    expect(st().dayNotes.filter((n) => n.demo)).toHaveLength(3);
    await st().init();
    expect(st().dayNotes).toHaveLength(4);
    // Loading again doesn't duplicate them.
    await st().loadDemoData();
    expect(st().dayNotes).toHaveLength(4);
    await st().clearDemoData();
    expect(st().dayNotes.map((n) => n.id)).toEqual(['mine']);
    await st().init();
    expect(st().dayNotes.map((n) => n.id)).toEqual(['mine']);
  });

  it('keeps the demo flag on day notes through a backup', async () => {
    await st().loadDemoData();
    const v = validateBackup(JSON.parse(JSON.stringify(buildBackup(st(), Date.now()))));
    expect(v.ok && v.backup.dayNotes?.filter((n) => n.demo)).toHaveLength(3);
  });

  it('defaults comeback suggestions to on, and keeps a stored off', () => {
    expect(migrateSettings({}).comebackSuggestions).toBe(true);
    expect(migrateSettings({ comebackSuggestions: false }).comebackSuggestions).toBe(false);
    expect(migrateSettings({ comebackSuggestions: 'yes' }).comebackSuggestions).toBe(true);
  });

  it('drops the comeback answer when the workout is finished', () => {
    const w = { ...workout(1000, [we('a', [set(50, 5)])]), finishedAt: undefined, comeback: { state: 'applied' as const, factor: 0.9 } };
    expect(finalizeWorkout(w, 'discard', () => 'weight_reps', () => undefined, 5000).comeback).toBeUndefined();
  });

  it('sanitizes the comeback answer on import', () => {
    const live = { ...workout(1000, []), finishedAt: undefined };
    expect(sanitizeWorkoutComeback({ ...live, comeback: { state: 'applied', factor: 0.9 } }).comeback).toEqual({ state: 'applied', factor: 0.9 });
    expect(sanitizeWorkoutComeback({ ...live, comeback: { state: 'dismissed', extra: 1 } as never }).comeback).toEqual({ state: 'dismissed' });
    expect('comeback' in sanitizeWorkoutComeback({ ...live, comeback: { state: 'applied', factor: 3 } })).toBe(false);
    expect('comeback' in sanitizeWorkoutComeback({ ...live, comeback: 'yes' as never })).toBe(false);
    // A finished workout never keeps one.
    expect('comeback' in sanitizeWorkoutComeback({ ...workout(1000, []), comeback: { state: 'dismissed' } })).toBe(false);
  });
});
