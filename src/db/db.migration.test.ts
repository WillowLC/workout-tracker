import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { CURRENT_DB_VERSION, JimDB } from './db';
import { defaultInventory } from '../domain/inventory';
import { seedIfNeeded } from './repo';

describe('Dexie migrations', () => {
  it('upgrades a v1 database to the current schema without losing data', async () => {
    const name = 'jim-migration-test';
    // Create a database exactly as v1 of the app did, with legacy-shaped rows.
    const v1 = new Dexie(name);
    v1.version(1).stores({ exercises: 'id, name, bodyPart, equipment', workouts: 'id, startedAt', templates: 'id, name', meta: 'key' });
    await v1.open();
    await v1.table('exercises').bulkAdd([
      { id: 'custom-1', name: 'My Press', bodyPart: 'Chest', equipment: 'Machine', trackingType: 'weight_reps', isCustom: true, notes: 'seat 4' },
      { id: 'seed-bench-press-barbell', name: 'Bench Press (Barbell)', bodyPart: 'Chest', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, notes: 'user note on seeded' },
    ]);
    await v1.table('workouts').bulkAdd([
      {
        id: 'w1', name: 'Push', startedAt: 1, finishedAt: 2,
        exercises: [{ id: 'we1', exerciseId: 'custom-1', order: 0, sets: [{ id: 's1', weight: 50, reps: 10, completed: true }, { id: 's2', type: 'warmup', weight: 20, reps: 10 }] }],
      },
    ]);
    await v1.table('templates').add({ id: 't1', name: 'Push', exercises: [] });
    await v1.table('meta').add({ key: 'settings', value: { unit: 'lb' } });
    v1.close();

    const db = new JimDB(name);
    await db.open();
    expect(db.verno).toBe(CURRENT_DB_VERSION);

    const w = await db.workouts.get('w1');
    expect(w?.exercises[0].sets).toEqual([
      { id: 's1', type: 'normal', weight: 50, reps: 10, completed: true },
      { id: 's2', type: 'warmup', weight: 20, reps: 10, completed: false },
    ]);
    expect(await db.exercises.get('custom-1')).toMatchObject({ name: 'My Press', notes: 'seat 4', archived: false });
    expect(await db.templates.count()).toBe(1);
    expect((await db.meta.get('settings'))?.value).toMatchObject({ unit: 'lb' });
    // New indexes work.
    expect(await db.workouts.where('finishedAt').above(0).count()).toBe(1);

    // Seeding after an upgrade never overwrites existing rows.
    await seedIfNeeded(db);
    expect((await db.exercises.get('seed-bench-press-barbell'))?.notes).toBe('user note on seeded');
    expect(await db.exercises.count()).toBeGreaterThan(120);
    db.close();
  });

  it('upgrades a v2 database (the previous release) to v3 without losing data', async () => {
    const name = 'jim-migration-v2-test';
    const v2 = new Dexie(name);
    v2.version(2).stores({ exercises: 'id, name, bodyPart, equipment', workouts: 'id, startedAt, finishedAt', templates: 'id, name, folder', meta: 'key' });
    await v2.open();
    const bench = { id: 'seed-bench-press-barbell', name: 'Bench Press (Barbell)', bodyPart: 'Chest', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, archived: false, notes: 'wide grip' };
    const custom = { id: 'c1', name: 'Hammer Strength Row', bodyPart: 'Back', equipment: 'Machine', trackingType: 'weight_reps', isCustom: true, archived: false };
    await v2.table('exercises').bulkAdd([bench, custom]);
    const s = (id: string, weight: number, reps: number, completedAt: number, type = 'normal') => ({ id, type, weight, reps, completed: true, completedAt });
    const workouts = [
      { id: 'w1', name: 'Push', startedAt: 1_000, finishedAt: 2_000, templateId: 't1', note: 'felt good', exercises: [
        { id: 'we1', exerciseId: bench.id, order: 0, sets: [s('a', 40, 10, 1, 'warmup'), s('b', 80, 8, 2), s('c', 80, 8, 3)] },
        { id: 'we2', exerciseId: 'c1', order: 1, supersetGroupId: 'g1', sessionNote: 'seat 4', sets: [s('d', 50, 12, 4)] },
      ] },
      { id: 'w2', name: 'Push', startedAt: 5_000, finishedAt: 6_000, exercises: [{ id: 'we3', exerciseId: bench.id, order: 0, sets: [s('e', 82.5, 6, 5), s('f', 85, 3, 6)] }] },
      // In-progress workout: no finishedAt.
      { id: 'w3', name: 'Now', startedAt: 9_000, exercises: [{ id: 'we4', exerciseId: bench.id, order: 0, sets: [{ id: 'g', type: 'normal', weight: 90, completed: false }] }] },
    ];
    await v2.table('workouts').bulkAdd(workouts);
    const template = { id: 't1', name: 'Push', folder: 'PPL', order: 0, exercises: [{ exerciseId: bench.id, order: 0, sets: [{ type: 'normal', targetReps: 8 }] }] };
    await v2.table('templates').add(template);
    await v2.table('meta').bulkAdd([
      { key: 'settings', value: { unit: 'kg', countWarmupsInStats: false, showRpe: true, weightIncrementKg: 1.25, barWeightKg: 20 } },
      { key: 'folders', value: [{ name: 'PPL', order: 0, plan: ['t1', null, null, null, null, null, null] }] },
      { key: 'lastBackupAt', value: 123 },
    ]);
    v2.close();

    const db = new JimDB(name);
    await db.open();
    expect(db.verno).toBe(CURRENT_DB_VERSION);

    // Every workout, set, template and meta row survives unchanged; workouts get no gym.
    expect(await db.workouts.toArray()).toEqual(workouts);
    expect((await db.workouts.toArray()).every((w) => w.gymId === undefined)).toBe(true);
    expect(await db.templates.get('t1')).toEqual(template);
    expect((await db.meta.get('folders'))?.value).toEqual([{ name: 'PPL', order: 0, plan: ['t1', null, null, null, null, null, null] }]);
    expect((await db.meta.get('lastBackupAt'))?.value).toBe(123);

    // Built-in exercises get muscle tags (notes kept); custom ones stay untagged.
    expect(await db.exercises.get(bench.id)).toMatchObject({ notes: 'wide grip', primaryMuscles: ['chest_mid', 'chest_lower'], secondaryMuscles: ['chest_upper', 'front_delts', 'triceps_lateral'] });
    expect(await db.exercises.get('c1')).toEqual(custom);

    // The changed weight increment becomes the barbell step; other settings are kept.
    const settings = (await db.meta.get('settings'))?.value as Record<string, unknown>;
    expect(settings).toMatchObject({ showRpe: true, barWeightKg: 20, weightStepsKg: { Barbell: 1.25, 'Smith Machine': 1.25, Dumbbell: 2, Machine: 5 } });
    expect(settings.weightIncrementKg).toBeUndefined();

    // PR history is rebuilt from finished workouts in date order.
    const prs = await db.personalRecords.orderBy('date').toArray();
    expect(prs.every((p) => p.workoutId !== 'w3')).toBe(true);
    expect(prs.filter((p) => p.workoutId === 'w1').map((p) => `${p.exerciseId}:${p.kind}`).sort()).toEqual(['c1:weight', 'seed-bench-press-barbell:weight']);
    expect(prs.find((p) => p.workoutId === 'w2' && p.kind === 'weight')).toMatchObject({ value: 85, previous: 80, set: { weight: 85, reps: 3 } });
    expect(await db.gyms.count()).toBe(0);
    db.close();
  });

  it('upgrades a v3 database (the pre-v2 release) to the current version without losing data', async () => {
    const name = 'jim-migration-v3-test';
    const v3 = new Dexie(name);
    v3.version(3).stores({
      exercises: 'id, name, bodyPart, equipment', workouts: 'id, startedAt, finishedAt', templates: 'id, name, folder', meta: 'key',
      gyms: 'id, name', personalRecords: 'id, exerciseId, workoutId, date',
    });
    await v3.open();
    const exercise = { id: 'c1', name: 'Weighted Dip', bodyPart: 'Chest', equipment: 'Bodyweight', trackingType: 'weighted_bodyweight', isCustom: true, archived: false };
    const w = { id: 'w1', name: 'Push', startedAt: 1_000, finishedAt: 2_000, gymId: 'g1', exercises: [{ id: 'we1', exerciseId: 'c1', order: 0, sets: [{ id: 's1', type: 'normal', weight: 20, reps: 8, completed: true }] }] };
    const pr = { id: 'p1', exerciseId: 'c1', workoutId: 'w1', setId: 's1', kind: 'weight', value: 20, set: { weight: 20, reps: 8 }, date: 1_000 };
    await v3.table('exercises').add(exercise);
    await v3.table('workouts').add(w);
    await v3.table('templates').add({ id: 't1', name: 'Push', exercises: [] });
    await v3.table('gyms').add({ id: 'g1', name: 'Home' });
    await v3.table('personalRecords').add(pr);
    await v3.table('meta').bulkAdd([{ key: 'settings', value: { unit: 'lb' } }, { key: 'dayNotes', value: [{ id: 'n1', from: '2026-01-01', to: '2026-01-02', text: 'Flu', createdAt: 1, updatedAt: 1 }] }]);
    v3.close();

    const db = new JimDB(name);
    await db.open();
    expect(db.verno).toBe(CURRENT_DB_VERSION);
    expect(await db.exercises.get('c1')).toEqual(exercise);
    expect(await db.workouts.toArray()).toEqual([w]);
    expect(await db.templates.count()).toBe(1);
    // v5: the gym gets the plates the calculator used before (lb app: standard lb plates, the 20 kg default bar).
    expect(await db.gyms.toArray()).toEqual([{ id: 'g1', name: 'Home', inventory: defaultInventory({ unit: 'lb', barWeightKg: 20 }) }]);
    expect(await db.personalRecords.toArray()).toEqual([pr]);
    expect((await db.meta.get('settings'))?.value).toEqual({ unit: 'lb' });
    expect((await db.meta.get('dayNotes'))?.value).toHaveLength(1);
    // The new store exists, starts empty, and is indexed by date.
    expect(await db.bodyweight.count()).toBe(0);
    await db.bodyweight.bulkAdd([{ id: 'b1', date: '2026-01-02', weightKg: 80 }, { id: 'b2', date: '2026-01-01', weightKg: 81 }]);
    expect((await db.bodyweight.orderBy('date').toArray()).map((e) => e.id)).toEqual(['b2', 'b1']);
    db.close();
  });

  it('upgrades a v4 database to v5: gyms get default plates and bars, nothing else changes', async () => {
    const name = 'jim-migration-v4-test';
    const v4 = new Dexie(name);
    v4.version(4).stores({
      exercises: 'id, name, bodyPart, equipment', workouts: 'id, startedAt, finishedAt', templates: 'id, name, folder', meta: 'key',
      gyms: 'id, name', personalRecords: 'id, exerciseId, workoutId, date', bodyweight: 'id, date',
    });
    await v4.open();
    const exercise = { id: 'c1', name: 'Bench Press (Barbell)', bodyPart: 'Chest', equipment: 'Barbell', trackingType: 'weight_reps', isCustom: false, archived: false, cableHeights: { g1: 'low' } };
    const w = { id: 'w1', name: 'Push', startedAt: 1_000, finishedAt: 2_000, gymId: 'g1', exercises: [{ id: 'we1', exerciseId: 'c1', order: 0, sets: [{ id: 's1', type: 'warmup', weight: 20, reps: 10, completed: true }, { id: 's2', type: 'normal', weight: 100, reps: 5, completed: true }] }] };
    const custom = { plateUnit: 'lb', plates: [{ weight: 45, pairs: 2 }], bars: [{ id: 'b', name: 'Bar', weightKg: 20.41 }], defaultBarId: 'b' };
    await v4.table('exercises').add(exercise);
    await v4.table('workouts').add(w);
    await v4.table('gyms').bulkAdd([{ id: 'g1', name: 'Home' }, { id: 'g2', name: 'Away', demo: true }, { id: 'g3', name: 'Has one', inventory: custom }]);
    await v4.table('bodyweight').add({ id: 'b1', date: '2026-01-02', weightKg: 80 });
    await v4.table('meta').add({ key: 'settings', value: { unit: 'kg', barWeightKg: 15, countWarmupsInStats: true } });
    v4.close();

    const db = new JimDB(name);
    await db.open();
    expect(db.verno).toBe(CURRENT_DB_VERSION);
    const inv = defaultInventory({ unit: 'kg', barWeightKg: 15 });
    expect(inv.bars[0].weightKg).toBe(15);
    expect(await db.gyms.get('g1')).toEqual({ id: 'g1', name: 'Home', inventory: inv });
    expect(await db.gyms.get('g2')).toEqual({ id: 'g2', name: 'Away', demo: true, inventory: inv });
    expect(await db.gyms.get('g3')).toEqual({ id: 'g3', name: 'Has one', inventory: custom });
    expect(await db.exercises.get('c1')).toEqual(exercise);
    expect(await db.workouts.toArray()).toEqual([w]);
    expect(await db.bodyweight.toArray()).toEqual([{ id: 'b1', date: '2026-01-02', weightKg: 80 }]);
    // Settings are not rewritten by this step (the new warm-up scheme comes from defaults on load).
    expect((await db.meta.get('settings'))?.value).toEqual({ unit: 'kg', barWeightKg: 15, countWarmupsInStats: true });
    db.close();
  });

  it('upgrades a v5 database to v6: an empty calibration overrides table, nothing else changes', async () => {
    const name = 'jim-migration-v5-test';
    const v5 = new Dexie(name);
    v5.version(5).stores({
      exercises: 'id, name, bodyPart, equipment', workouts: 'id, startedAt, finishedAt', templates: 'id, name, folder', meta: 'key',
      gyms: 'id, name', personalRecords: 'id, exerciseId, workoutId, date', bodyweight: 'id, date',
    });
    await v5.open();
    const exercise = { id: 'seed-leg-press', name: 'Leg Press', bodyPart: 'Legs', equipment: 'Machine', trackingType: 'weight_reps', isCustom: false, archived: false, cableHeights: { g1: 'low' }, unilateral: true, defaultRestSeconds: 90 };
    const w = { id: 'w1', name: 'Legs', startedAt: 1_000, finishedAt: 2_000, gymId: 'g2', exercises: [{ id: 'we1', exerciseId: 'seed-leg-press', order: 0, sets: [{ id: 's1', type: 'normal', weight: 150, reps: 10, repsLeft: 10, repsRight: 11, completed: true }] }] };
    const inv = defaultInventory({ unit: 'kg', barWeightKg: 20 });
    const gyms = [{ id: 'g1', name: 'Home', inventory: inv }, { id: 'g2', name: 'Away', inventory: inv, demo: true }];
    const pr = { id: 'pr1', exerciseId: 'seed-leg-press', workoutId: 'w1', date: 1_000, kind: 'weight', value: 150 };
    const settings = { unit: 'kg', restTimer: true, defaultRestSeconds: 120 };
    await v5.table('exercises').add(exercise);
    await v5.table('workouts').add(w);
    await v5.table('gyms').bulkAdd(gyms);
    await v5.table('personalRecords').add(pr);
    await v5.table('bodyweight').add({ id: 'b1', date: '2026-01-02', weightKg: 80 });
    await v5.table('meta').bulkAdd([{ key: 'settings', value: settings }, { key: 'dayNotes', value: [{ id: 'n1' }] }]);
    v5.close();

    const db = new JimDB(name);
    await db.open();
    expect(db.verno).toBe(CURRENT_DB_VERSION);
    expect(await db.exercises.toArray()).toEqual([exercise]);
    expect(await db.workouts.toArray()).toEqual([w]);
    expect(await db.gyms.toArray()).toEqual(gyms);
    expect(await db.personalRecords.toArray()).toEqual([pr]);
    expect(await db.bodyweight.toArray()).toEqual([{ id: 'b1', date: '2026-01-02', weightKg: 80 }]);
    expect((await db.meta.get('settings'))?.value).toEqual(settings);
    expect((await db.meta.get('dayNotes'))?.value).toEqual([{ id: 'n1' }]);
    expect(await db.calibrationOverrides.count()).toBe(0);
    // The new table works, and is indexed by exercise.
    await db.calibrationOverrides.put({ id: 'seed-leg-press::g2', exerciseId: 'seed-leg-press', gymId: 'g2', kind: 'custom', percent: 15, relativeToGymId: 'g1', updatedAt: 1 });
    expect(await db.calibrationOverrides.where('exerciseId').equals('seed-leg-press').count()).toBe(1);
    db.close();
  });

  it('v5 fills kg defaults when there are no settings yet', async () => {
    const name = 'jim-migration-v4-nosettings';
    const v4 = new Dexie(name);
    v4.version(4).stores({
      exercises: 'id, name, bodyPart, equipment', workouts: 'id, startedAt, finishedAt', templates: 'id, name, folder', meta: 'key',
      gyms: 'id, name', personalRecords: 'id, exerciseId, workoutId, date', bodyweight: 'id, date',
    });
    await v4.open();
    await v4.table('gyms').add({ id: 'g1', name: 'Home' });
    v4.close();
    const db = new JimDB(name);
    await db.open();
    expect((await db.gyms.get('g1'))?.inventory).toEqual(defaultInventory({ unit: 'kg', barWeightKg: 20 }));
    db.close();
  });
});
