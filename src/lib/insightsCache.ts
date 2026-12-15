// "What works for you" (Phase 11), computed from history and cached by data
// version: the identity of the store's workouts, exercises, calibration
// overrides, bodyweight log, day notes and gyms, the warm-up setting, and the
// local day (the window in progress and comeback tracking depend on today).
//
// It is never computed on the active-workout screen. Only the insights screen
// and the (optional) home tile ask for it, and the run happens in a Web Worker
// so it can't block navigation. Without workers (or if the worker fails to
// start) it runs on the main thread at an idle moment instead.
import { useEffect, useState } from 'react';
import type { BodyweightEntry, DayNote, Exercise, Gym, GymCalibrationOverride, Workout } from '../domain/types';
import { useAppStore } from '../store/appStore';
import { localDay } from './analysis/sessions';
import { whenIdle } from './calibrationCache';
import { errorLog, logThrown } from './errorReporting';
import { reportInvariant } from './invariants';
import type { InsightsInput, InsightsView } from './insightsCompute';
import type { InsightsRequest, InsightsResponse } from './insights.worker';

export interface InsightsKey {
  workouts: readonly Workout[];
  exercises: readonly Exercise[];
  overrides: readonly GymCalibrationOverride[];
  bodyweight: readonly BodyweightEntry[];
  dayNotes: readonly DayNote[];
  gyms: readonly Gym[];
  countWarmups: boolean;
  /** Local day number (see localDay). */
  day: number;
}

const sameKey = (a: InsightsKey, b: InsightsKey) =>
  a.workouts === b.workouts && a.exercises === b.exercises && a.overrides === b.overrides && a.bodyweight === b.bodyweight &&
  a.dayNotes === b.dayNotes && a.gyms === b.gyms && a.countWarmups === b.countWarmups && a.day === b.day;

let cached: { key: InsightsKey; view: InsightsView } | undefined;
let inflight: { key: InsightsKey; promise: Promise<InsightsView> } | undefined;

export function peekInsights(key: InsightsKey): InsightsView | undefined {
  return cached && sameKey(cached.key, key) ? cached.view : undefined;
}

/** For tests. */
export function resetInsightsCache() {
  cached = undefined;
  inflight = undefined;
}

const inputOf = (key: InsightsKey): InsightsInput => ({
  workouts: key.workouts,
  exercises: key.exercises,
  overrides: key.overrides,
  bodyweight: key.bodyweight,
  dayNotes: key.dayNotes,
  gyms: key.gyms.map((g) => ({ id: g.id, name: g.name })),
  countWarmups: key.countWarmups,
  now: Date.now(),
});

// ---------------------------------------------------------------------------
// Runners

type Runner = (input: InsightsInput) => Promise<InsightsView>;

/** Main thread, at an idle moment (the engine is loaded only when needed). */
const idleRunner: Runner = (input) =>
  new Promise((resolve, reject) => {
    whenIdle(() => {
      import('./insightsCompute').then((m) => resolve(m.computeInsights(input)), reject);
    });
  });

let worker: Worker | undefined;
let workerBroken = typeof Worker === 'undefined';
let nextId = 0;
const waiting = new Map<number, { resolve: (v: InsightsView) => void; reject: (e: unknown) => void; input: InsightsInput }>();

function startWorker(): Worker | undefined {
  if (worker || workerBroken) return worker;
  try {
    worker = new Worker(new URL('./insights.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    workerBroken = true;
    return undefined;
  }
  worker.onmessage = (e: MessageEvent<InsightsResponse>) => {
    const r = e.data;
    for (const f of r.failures) reportInvariant(f);
    const w = waiting.get(r.id);
    if (!w) return;
    waiting.delete(r.id);
    if ('view' in r) w.resolve(r.view);
    else w.reject(new Error(r.error));
  };
  // The worker could not load or crashed: finish what was asked on the main thread, and stop using it.
  worker.onerror = (e) => {
    e.preventDefault();
    workerBroken = true;
    worker?.terminate();
    worker = undefined;
    const pending = [...waiting.values()];
    waiting.clear();
    for (const p of pending) idleRunner(p.input).then(p.resolve, p.reject);
  };
  return worker;
}

const workerRunner: Runner = (input) => {
  const w = startWorker();
  if (!w) return idleRunner(input);
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject, input });
    const req: InsightsRequest = { id, input };
    w.postMessage(req);
  });
};

/** Insights for this data: cached, already being computed, or started now. */
export function insightsFor(key: InsightsKey, run: Runner = workerRunner): Promise<InsightsView> {
  const hit = peekInsights(key);
  if (hit) return Promise.resolve(hit);
  if (inflight && sameKey(inflight.key, key)) return inflight.promise;
  const promise = run(inputOf(key)).then(
    (view) => {
      if (inflight?.promise === promise) inflight = undefined;
      cached = { key, view };
      return view;
    },
    (e: unknown) => {
      if (inflight?.promise === promise) inflight = undefined;
      throw e;
    },
  );
  inflight = { key, promise };
  return promise;
}

// ---------------------------------------------------------------------------
// Hook

export function useInsightsKey(): InsightsKey {
  const workouts = useAppStore((s) => s.workouts);
  const exercises = useAppStore((s) => s.exercises);
  const overrides = useAppStore((s) => s.calibrationOverrides);
  const bodyweight = useAppStore((s) => s.bodyweight);
  const dayNotes = useAppStore((s) => s.dayNotes);
  const gyms = useAppStore((s) => s.gyms);
  const countWarmups = useAppStore((s) => s.settings.countWarmupsInStats);
  return { workouts, exercises, overrides, bodyweight, dayNotes, gyms, countWarmups, day: localDay(Date.now()) };
}

export type InsightsState = { status: 'computing' } | { status: 'ready'; view: InsightsView } | { status: 'error'; retry: () => void };

/**
 * Insights for the current data. Never computes during render: a cache miss
 * starts a run (in the worker) and reports 'computing' until it is done.
 * Nothing runs when `enabled` is false.
 */
export function useInsights(enabled = true): InsightsState {
  const key = useInsightsKey();
  const ready = enabled ? peekInsights(key) : undefined;
  const [, setTick] = useState(0);
  const [failed, setFailed] = useState<InsightsKey | undefined>();
  const [attempt, setAttempt] = useState(0);
  const { workouts, exercises, overrides, bodyweight, dayNotes, gyms, countWarmups, day } = key;
  useEffect(() => {
    if (!enabled || ready) return;
    let live = true;
    const k: InsightsKey = { workouts, exercises, overrides, bodyweight, dayNotes, gyms, countWarmups, day };
    insightsFor(k).then(
      () => live && setTick((t) => t + 1),
      (e: unknown) => {
        logThrown(errorLog, 'other', e);
        if (live) setFailed(k);
      },
    );
    return () => {
      live = false;
    };
  }, [enabled, ready, attempt, workouts, exercises, overrides, bodyweight, dayNotes, gyms, countWarmups, day]);
  if (ready) return { status: 'ready', view: ready };
  if (failed && sameKey(failed, key)) return { status: 'error', retry: () => { setFailed(undefined); setAttempt((a) => a + 1); } };
  return { status: 'computing' };
}
