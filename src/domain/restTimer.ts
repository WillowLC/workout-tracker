// Rest timer rules (Phase 6). Pure: no clock, storage or DOM access here.
// The timer is stored as an end timestamp, so it survives backgrounding and
// reloads; everything shown is derived from (timer, now).
import type { Exercise, Settings, Workout } from './types';
import { rounds, sortedExercises } from './superset';

/** Bounds for any rest length, in seconds (settings, per-exercise overrides, ± buttons). */
export const REST_MIN_SEC = 5;
export const REST_MAX_SEC = 30 * 60;
export const REST_DEFAULT_SEC = 120;
/** ± buttons in the header. */
export const REST_ADJUST_SEC = 15;
/** Step for the default-rest stepper in Settings. */
export const REST_SETTING_STEP_SEC = 15;
/** The last seconds count as "ending" (time shown in the accent colour). */
export const REST_ENDING_SEC = 10;
/** After this long past zero the strip quietly goes away. */
export const REST_OVERRUN_HIDE_SEC = 15 * 60;
/** The alarm only sounds if the app notices zero within this long; later means it was in the background. */
export const REST_ALARM_LATE_MS = 2000;
/** Choices in the exercise menu ("Rest: 2:00"). 0 = no timer for this exercise. */
export const REST_PRESETS_SEC = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];

export interface RestTimer {
  /** The active workout this rest belongs to; a timer for any other workout is ignored. */
  workoutId: string;
  startedAt: number;
  /** When rest is over (ms since epoch). */
  endAt: number;
  /** Total length including ± adjustments, for the progress bar. */
  durationSec: number;
  /** The set whose check-off started it (unchecking that set cancels it). Absent when started by hand. */
  setId?: string;
  /** The exercise whose rest length was used. */
  exerciseId?: string;
}

export type RestPhase = 'running' | 'ending' | 'overrun' | 'expired';

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clampRest = (sec: number) => Math.min(REST_MAX_SEC, Math.max(REST_MIN_SEC, Math.round(sec)));

/** A valid rest length in seconds, or undefined. */
export function sanitizeRestSec(v: unknown): number | undefined {
  return isFiniteNum(v) && v >= REST_MIN_SEC && v <= REST_MAX_SEC ? Math.round(v) : undefined;
}

/** A per-exercise override: 0 (off) or a valid rest length; anything else is dropped. */
export function sanitizeExerciseRest(v: unknown): number | undefined {
  return v === 0 ? 0 : sanitizeRestSec(v);
}

/** Rest for an exercise: its own override (0 = off), else the default from Settings. */
export function restSecondsFor(ex: Pick<Exercise, 'defaultRestSeconds'> | undefined, settings: Pick<Settings, 'defaultRestSeconds'>): number {
  const own = sanitizeExerciseRest(ex?.defaultRestSeconds);
  if (own !== undefined) return own;
  return sanitizeRestSec(settings.defaultRestSeconds) ?? REST_DEFAULT_SEC;
}

export interface RestAfterSet {
  start: boolean;
  /** WorkoutExercise whose exercise sets the length. */
  weId?: string;
}

/**
 * Should checking off this set start rest?
 * - Not when the next set of the same exercise is an open drop set (you go straight into it).
 * - In a superset, only after the last exercise of the round: while another
 *   member still has an open set in the same round, you move to it instead.
 * - Warm-ups start rest too (they are not superset rounds).
 */
export function restAfterSet(w: Workout, weId: string, setId: string): RestAfterSet {
  const all = sortedExercises(w);
  const we = all.find((e) => e.id === weId);
  const idx = we ? we.sets.findIndex((s) => s.id === setId) : -1;
  if (!we || idx < 0) return { start: false };
  const set = we.sets[idx];
  const following = we.sets[idx + 1];
  if (following && following.type === 'drop' && !following.completed) return { start: false };
  if (set.type !== 'warmup' && we.supersetGroupId) {
    const roundIdx = rounds(we.sets).findIndex((r) => r.some((s) => s.id === setId));
    const others = all.filter((e) => e.supersetGroupId === we.supersetGroupId && e.id !== we.id);
    if (others.some((m) => rounds(m.sets)[roundIdx]?.some((s) => !s.completed))) return { start: false };
  }
  return { start: true, weId: we.id };
}

export function startRest(now: number, sec: number, meta: Omit<RestTimer, 'startedAt' | 'endAt' | 'durationSec'>): RestTimer {
  const d = clampRest(sec);
  return { ...meta, startedAt: now, endAt: now + d * 1000, durationSec: d };
}

/** Seconds left, rounded up (shows 0:01 until the very end). */
export function remainingSec(t: RestTimer, now: number): number {
  return Math.max(0, Math.ceil((t.endAt - now) / 1000));
}

/** Whole seconds since rest ended (0 while running). */
export function overrunSec(t: RestTimer, now: number): number {
  return Math.max(0, Math.floor((now - t.endAt) / 1000));
}

export function restPhase(t: RestTimer, now: number): RestPhase {
  if (now < t.endAt) return remainingSec(t, now) <= REST_ENDING_SEC ? 'ending' : 'running';
  return overrunSec(t, now) >= REST_OVERRUN_HIDE_SEC ? 'expired' : 'overrun';
}

/** Share of the rest still to go, 1 → 0. */
export function restProgress(t: RestTimer, now: number): number {
  const total = t.durationSec * 1000;
  if (!(total > 0)) return 0;
  return Math.min(1, Math.max(0, (t.endAt - now) / total));
}

/** −15 s is offered only while more than 15 s are left (Skip ends it). */
export const canShorten = (t: RestTimer, now: number) => remainingSec(t, now) > REST_ADJUST_SEC;

/** ±15 s. Never moves the end into the past and never past the maximum. */
export function adjustRest(t: RestTimer, deltaSec: number, now: number): RestTimer {
  if (now >= t.endAt) return t;
  const endAt = Math.min(now + REST_MAX_SEC * 1000, Math.max(now + 1000, t.endAt + deltaSec * 1000));
  const durationSec = Math.max(1, Math.round((endAt - t.startedAt) / 1000));
  return { ...t, endAt, durationSec };
}

/**
 * Sound and vibrate only when zero is noticed on time, with the app in front.
 * Coming back from the background later shows "Rest ended 0:40 ago" instead.
 */
export function shouldAlarm(t: RestTimer, now: number, visible: boolean): boolean {
  return visible && now >= t.endAt && now - t.endAt <= REST_ALARM_LATE_MS;
}

/** A stored timer, checked field by field; anything malformed is dropped. */
export function sanitizeRestTimer(raw: unknown): RestTimer | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.workoutId !== 'string' || !r.workoutId) return null;
  if (!isFiniteNum(r.startedAt) || !isFiniteNum(r.endAt) || !isFiniteNum(r.durationSec)) return null;
  if (r.endAt < r.startedAt || r.durationSec <= 0 || r.durationSec > REST_MAX_SEC) return null;
  const out: RestTimer = { workoutId: r.workoutId, startedAt: r.startedAt, endAt: r.endAt, durationSec: r.durationSec };
  if (typeof r.setId === 'string') out.setId = r.setId;
  if (typeof r.exerciseId === 'string') out.exerciseId = r.exerciseId;
  return out;
}

/** "Rest 1:32" style clock; rest lengths stay under an hour. */
export function formatRest(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Spoken form for screen readers: "1 minute 30 seconds". */
export function spokenRest(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  const parts = [m ? `${m} minute${m === 1 ? '' : 's'}` : '', r || !m ? `${r} second${r === 1 ? '' : 's'}` : ''];
  return parts.filter(Boolean).join(' ');
}

/** Label for an exercise's rest in its menu: "2:00", "Off". */
export const restLabel = (sec: number) => (sec === 0 ? 'Off' : formatRest(sec));

/**
 * Rest for the header's start button: the exercise of the last set checked
 * off (if it has a timer), else the default from Settings.
 */
export function manualRestSeconds(
  w: Workout,
  exMap: Map<string, Pick<Exercise, 'defaultRestSeconds'>>,
  settings: Pick<Settings, 'defaultRestSeconds'>,
): { sec: number; exerciseId?: string } {
  let last: { at: number; exerciseId: string } | undefined;
  for (const we of w.exercises) {
    for (const s of we.sets) {
      if (s.completed && s.completedAt !== undefined && (!last || s.completedAt > last.at)) last = { at: s.completedAt, exerciseId: we.exerciseId };
    }
  }
  const own = last ? restSecondsFor(exMap.get(last.exerciseId), settings) : 0;
  if (last && own > 0) return { sec: own, exerciseId: last.exerciseId };
  return { sec: restSecondsFor(undefined, settings) };
}
