import { describe, expect, it } from 'vitest';
import { createRestTimerStore, REST_TIMER_KEY, type KeyValueStore } from './restTimerStore';
import { validateBackup } from '../domain/backup';

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe('rest timer store', () => {
  it('keeps the end timestamp in storage, so a reload picks it up', () => {
    const mem = memory();
    const a = createRestTimerStore(mem);
    a.getState().start(1000, 90, { workoutId: 'w1', setId: 's1' });
    expect(JSON.parse(mem.data.get(REST_TIMER_KEY)!)).toMatchObject({ workoutId: 'w1', endAt: 91_000, durationSec: 90 });
    // "Reload": a new store over the same storage.
    const b = createRestTimerStore(mem);
    expect(b.getState().timer).toEqual(a.getState().timer);
  });
  it('± is saved too; clear removes it; restore puts it back (Undo after Skip)', () => {
    const mem = memory();
    const st = createRestTimerStore(mem);
    st.getState().start(0, 60, { workoutId: 'w' });
    st.getState().adjust(15, 1000);
    expect(createRestTimerStore(mem).getState().timer?.endAt).toBe(75_000);
    const t = st.getState().timer!;
    st.getState().clear();
    expect(st.getState().timer).toBeNull();
    expect(mem.data.has(REST_TIMER_KEY)).toBe(false);
    st.getState().restore(t);
    expect(createRestTimerStore(mem).getState().timer).toEqual(t);
  });
  it('corrupt storage or none at all is harmless', () => {
    const mem = memory();
    mem.data.set(REST_TIMER_KEY, '{not json');
    expect(createRestTimerStore(mem).getState().timer).toBeNull();
    mem.data.set(REST_TIMER_KEY, JSON.stringify({ workoutId: 'w', endAt: 'soon' }));
    expect(createRestTimerStore(mem).getState().timer).toBeNull();
    const none = createRestTimerStore(undefined);
    none.getState().start(0, 30, { workoutId: 'w' });
    expect(none.getState().timer?.endAt).toBe(30_000);
    const throwing: KeyValueStore = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('blocked'); } };
    const st = createRestTimerStore(throwing);
    st.getState().start(0, 30, { workoutId: 'w' });
    expect(st.getState().timer?.durationSec).toBe(30);
    st.getState().clear();
    expect(st.getState().timer).toBeNull();
  });
});

describe('backup import: per-exercise rest', () => {
  const file = (defaultRestSeconds: unknown) => ({
    format: 'jim-backup', version: 1, exportedAt: 0, workouts: [], templates: [],
    exercises: [{ id: 'e1', name: 'Bench', trackingType: 'weight_reps', defaultRestSeconds }],
  });
  const restOf = (raw: unknown) => {
    const v = validateBackup(raw);
    if (!v.ok) throw new Error(v.error);
    return v.backup.exercises[0];
  };
  it('keeps valid values (0 = no timer) and drops broken ones without failing the import', () => {
    expect(restOf(file(90)).defaultRestSeconds).toBe(90);
    expect(restOf(file(0)).defaultRestSeconds).toBe(0);
    expect(restOf(file(90.6)).defaultRestSeconds).toBe(91);
    for (const bad of [-1, 3, 'x', null, 99999]) {
      const ex = restOf(file(bad));
      expect('defaultRestSeconds' in ex).toBe(false);
      expect(ex.name).toBe('Bench');
    }
  });
});
