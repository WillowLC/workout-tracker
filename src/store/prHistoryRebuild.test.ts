// Users who updated from before the high-rep e1RM fix have a stored PR table
// built without 13+ rep sets. On the first start after the update it is
// rebuilt once from history (PR_HISTORY_VERSION), so their 30-rep sets get
// their e1RM records and the stale rows go.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { useAppStore } from './appStore';
import { db } from '../db/repo';
import * as repo from '../db/repo';
import { PR_HISTORY_VERSION } from '../domain/prs';
import { estimate1RM } from '../domain/records';
import type { PersonalRecord, Workout } from '../domain/types';

const LR = 'seed-lateral-raise-dumbbell';
const w = (id: string, startedAt: number, weight: number, reps: number): Workout => ({
  id, name: 'Shoulders', startedAt, finishedAt: startedAt + 3_600_000,
  exercises: [{ id: `${id}-we`, exerciseId: LR, order: 0, sets: [{ id: `${id}-s`, type: 'normal', weight, reps, completed: true, completedAt: startedAt + 60_000 }] }],
});

describe('PR history rebuild after the e1RM change', () => {
  it('replays history once when the stored table is from an older rule set', async () => {
    const st = useAppStore.getState;
    await st().init();
    await repo.putWorkouts([w('old', Date.UTC(2026, 0, 10), 8, 12), w('new', Date.UTC(2026, 10, 10), 12, 30)]);
    // A table as the pre-fix rules built it: only the 8 kg x 12 e1RM, and a version of 1.
    const stale: PersonalRecord = { id: 'old:' + LR + ':e1rm', exerciseId: LR, workoutId: 'old', setId: 'old-s', kind: 'e1rm', value: 11.2, set: { weight: 8, reps: 12 }, date: Date.UTC(2026, 0, 10) };
    await repo.replacePersonalRecords([stale]);
    await repo.setMeta('prHistoryVersion', 1);

    await st().init();
    const e1rm = st().personalRecords.filter((p) => p.kind === 'e1rm' && p.exerciseId === LR);
    const nov = e1rm.find((p) => p.workoutId === 'new');
    expect(nov?.value).toBeCloseTo(estimate1RM(12, 30)!);
    expect(nov?.previous).toBeCloseTo(11.2);
    expect(await repo.getMeta('prHistoryVersion')).toBe(PR_HISTORY_VERSION);
    await db.close();
  });
});
