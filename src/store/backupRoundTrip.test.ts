// A backup restored with "Replace all data" on a fresh device must give back
// exactly the state that was exported: every workout, set, note, setting and
// piece of app state.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { useAppStore } from './appStore';
import { buildBackup } from '../lib/backupActions';
import { validateBackup } from '../domain/backup';
import { db } from '../db/repo';
import { makeOverride } from '../domain/calibrationOverrides';

const sortById = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));

function snapshot() {
  const s = useAppStore.getState();
  return {
    exercises: sortById(s.exercises),
    workouts: sortById(s.workouts),
    active: s.active,
    templates: sortById(s.templates),
    folders: s.folders,
    dayNotes: sortById(s.dayNotes),
    settings: s.settings,
    gyms: sortById(s.gyms),
    personalRecords: sortById(s.personalRecords),
    bodyweight: sortById(s.bodyweight),
    calibrationOverrides: sortById(s.calibrationOverrides),
    meta: {
      inspirationDeck: s.meta.inspirationDeck,
      lastInspiration: s.meta.lastInspiration,
      plateauSnoozes: s.meta.plateauSnoozes,
      dismissedRecaps: s.meta.dismissedRecaps,
      recentComparisons: s.meta.recentComparisons,
      tagPromptDismissed: s.meta.tagPromptDismissed,
      homeTiles: s.meta.homeTiles,
      hiddenInsights: s.meta.hiddenInsights,
    },
  };
}

describe('backup round trip', () => {
  it('restores every piece of data on an empty device', async () => {
    const st = useAppStore.getState;
    await st().init();
    await st().loadDemoData();
    // Touch every kind of user data beyond the demo workouts.
    const ex = st().exercises.find((e) => e.id === 'seed-bench-press-barbell')!;
    await st().saveExercise({ ...ex, notes: 'Grip on the rings', repRange: { min: 6, max: 10 }, weightStepKg: 1.25 });
    const cable = st().exercises.find((e) => e.equipment === 'Cable')!;
    await st().saveExercise({ ...cable, cableHeights: { '': '12', [st().gyms[0].id]: 'low' } });
    // Phase 4: an edited plate inventory, a remembered bar and the warm-up scheme.
    const gym = st().gyms[0];
    await st().saveGym({ ...gym, inventory: { ...gym.inventory!, plates: [{ weight: 20, pairs: 3 }, { weight: 0.5, pairs: null }], bars: [...gym.inventory!.bars, { id: 'bar-mine', name: 'Trap bar "hex"', weightKg: 27.5 }], defaultBarId: 'bar-mine' } });
    const squat = st().exercises.find((e) => e.id === 'seed-squat-barbell') ?? st().exercises.find((e) => e.equipment === 'Barbell' && e.id !== ex.id)!;
    await st().saveExercise({ ...squat, barIds: { [gym.id]: 'demo-bar-technique', '': 'bar-standard' } });
    await st().updateSettings({ warmupScheme: 'short' });
    // Phase 5: an exercise tracked left and right (demo sets already carry sides).
    const row = st().exercises.find((e) => e.id === 'seed-bent-over-one-arm-row-dumbbell')!;
    await st().saveExercise({ ...row, unilateral: true });
    // Phase 6: rest timer settings and a per-exercise rest (0 = no timer on another).
    await st().updateSettings({ restTimer: true, defaultRestSeconds: 150, autoStartRestTimer: false, restSound: true });
    await st().saveExercise({ ...st().exercises.find((e) => e.id === ex.id)!, defaultRestSeconds: 180 });
    await st().saveExercise({ ...st().exercises.find((e) => e.id === row.id)!, defaultRestSeconds: 0 });
    // Phase 7A: manual gym calibration, one of each kind (one on the no-gym key '').
    const [g0, g1] = [st().gyms[0].id, st().gyms[1].id];
    await st().setCalibrationOverride('seed-leg-press', g1, makeOverride('seed-leg-press', g1, g0, 'custom', 12.5, 5));
    await st().setCalibrationOverride('seed-seated-row-cable', g1, makeOverride('seed-seated-row-cable', g1, g0, 'different', undefined, 6));
    await st().setCalibrationOverride('seed-lat-pulldown-cable', '', makeOverride('seed-lat-pulldown-cable', '', g0, 'same', undefined, 7));
    // Phase 8: comeback suggestions switched off (demo day notes for its breaks come with the demo).
    await st().updateSettings({ comebackSuggestions: false });
    // Phase 9: race your last session switched on.
    await st().updateSettings({ raceLastSession: true });
    await st().createExercise({ name: 'My Press', bodyPart: 'Chest', equipment: 'Machine', trackingType: 'weight_reps', primaryMuscles: ['chest_mid'], secondaryMuscles: [] });
    await st().saveTemplate({ id: 't1', name: 'Push', folder: 'PPL', order: 0, exercises: [{ exerciseId: ex.id, order: 0, sets: [{ type: 'warmup' }, { type: 'normal', targetReps: 8 }], repRange: { min: 5, max: 8 } }] });
    await st().saveFolders([{ name: 'PPL', order: 0, mode: 'cycle', cycle: ['t1', null], collapsed: true }]);
    await st().saveBodyweight({ id: 'bw-mine', date: '2026-12-02', weightKg: 81.4, note: 'After "flu", light' });
    await st().saveDayNote({ id: 'n1', from: '2026-12-01', to: '2026-12-03', text: 'Flu', category: 'sick', createdAt: 1, updatedAt: 2 });
    await st().updateSettings({ showRpe: true, weeklySetTarget: { min: 12, max: 18 }, muscleTargets: { calves: { min: 6, max: 10 } } });
    await st().rateWorkout(st().workouts[0].id, 8);
    await st().snoozePlateau(ex.id);
    await st().dismissRecap('month:2026-11');
    await st().noteComparison('blue-whale');
    await st().setMeta({ tagPromptDismissed: true });
    await st().setMeta({ homeTiles: [{ kind: 'gym', size: 'wide' }, { kind: 'today', size: 'wide' }, { kind: 'insights', size: 'small' }] });
    // Phase 11: hidden insights, one for the demo data and one for your own.
    await st().setInsightHidden('demo', 'goodDay:timeOfDay', true);
    await st().setInsightHidden('real', 'setRange:chest_mid', true);
    st().nextInspiration();
    // Phase 9: the workout in progress repeats a finished one (the race compares with it).
    st().startWorkout({ repeat: st().workouts[1] });
    st().updateActive((w) => ({ ...w, name: 'In progress', note: 'Halfway', intensity: undefined, backfillFrom: w.startedAt, comeback: { state: 'applied', factor: 0.9 } }));
    await new Promise((r) => setTimeout(r, 20));

    const before = snapshot();
    expect(before.bodyweight.length).toBeGreaterThan(100);
    expect(before.calibrationOverrides).toHaveLength(3);
    expect(before.bodyweight.some((e) => !e.demo)).toBe(true);
    expect(before.gyms.find((g) => g.id === gym.id)?.inventory?.defaultBarId).toBe('bar-mine');
    expect(before.settings.warmupScheme).toBe('short');
    expect(before.exercises.find((e) => e.id === row.id)?.unilateral).toBe(true);
    expect(before.settings).toMatchObject({ restTimer: true, defaultRestSeconds: 150, autoStartRestTimer: false, restSound: true });
    expect(before.exercises.find((e) => e.id === ex.id)?.defaultRestSeconds).toBe(180);
    expect(before.exercises.find((e) => e.id === row.id)?.defaultRestSeconds).toBe(0);
    expect(before.settings.comebackSuggestions).toBe(false);
    expect(before.settings.raceLastSession).toBe(true);
    expect(before.meta.hiddenInsights).toEqual(['demo:goodDay:timeOfDay', 'real:setRange:chest_mid']);
    expect(before.active?.repeatOf).toBe(st().workouts[1].id);
    expect(before.dayNotes.filter((n) => n.demo).map((n) => n.category).sort()).toEqual(['holiday', 'sick', 'travel']);
    expect(before.dayNotes.some((n) => !n.demo)).toBe(true);
    expect(before.workouts.some((w) => w.exercises.some((we) => we.sets.some((s) => s.repsLeft !== undefined && s.repsRight !== undefined)))).toBe(true);
    const file = JSON.parse(JSON.stringify(buildBackup(st(), Date.now())));

    // A brand-new device: nothing stored at all.
    await db.delete();
    await db.open();
    await st().init();
    expect(st().workouts).toHaveLength(0);

    const v = validateBackup(file);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    await st().importBackup(v.backup, 'replace');
    expect(snapshot()).toEqual(before);
  });
});
