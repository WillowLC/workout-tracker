import type { BodyweightEntry, DayNote, Exercise, FolderInfo, Gym, GymCalibrationOverride, Settings, Template, Workout } from './types';
import { sanitizeBodyweight } from './bodyweight';
import { sanitizeCalibrationOverrides } from './calibrationOverrides';
import { sanitizeInventory } from './inventory';
import { sanitizeDayNotes } from './dayNotes';
import { sanitizeWorkoutComeback } from './comebackWeights';
import { sanitizeRepeatOf } from './race';
import { sanitizeSetSides } from './unilateral';
import { sanitizeExerciseRest } from './restTimer';
import { sanitizeLayout, type HomeTile } from './homeLayout';
import { mergeHiddenInsights, sanitizeHiddenInsights } from './hiddenInsights';

export const BACKUP_FORMAT = 'jim-backup';
export const BACKUP_VERSION = 1;

/**
 * App state kept between sessions that isn't a workout, template or setting,
 * so a restore on a new device carries on exactly where you left off. Only
 * device-specific rows stay out (storage permission, install hint, backup
 * reminder timing), and the PR history, which is rebuilt from the workouts
 * and comes out identical.
 */
export interface BackupAppState {
  /** Remaining shuffle bag of post-workout quotes and facts, and the last one shown. */
  inspirationDeck?: number[];
  lastInspiration?: number;
  /** Plateau alerts dismissed until (ms), by exercise ID. */
  plateauSnoozes?: Record<string, number>;
  /** Dismissed recap cards on the Workout tab. */
  dismissedRecaps?: string[];
  /** Volume comparisons used most recently, to avoid repeats. */
  recentComparisons?: string[];
  /** The one-time "Tag your custom exercises" card was dismissed. */
  tagPromptDismissed?: boolean;
  /** Tiles on the Workout tab, in order, with their sizes. */
  homeTiles?: HomeTile[];
  /** Insights hidden on "What works for you" ("real:<id>" or "demo:<id>"); older backups have none. */
  hiddenInsights?: string[];
}

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: number;
  appVersion?: string;
  exercises: Exercise[];
  workouts: Workout[];
  templates: Template[];
  settings?: Settings;
  folders?: FolderInfo[];
  /** Added in v3 of the database; older backups have none. */
  gyms?: Gym[];
  /** Calendar notes on day ranges; older backups have none. */
  dayNotes?: DayNote[];
  /** Older backups have none. */
  appState?: BackupAppState;
  /** Bodyweight log (v2); older backups have none. */
  bodyweight?: BodyweightEntry[];
  /** Manual gym calibration per exercise and gym (v2); older backups have none. */
  calibrationOverrides?: GymCalibrationOverride[];
}

const isNumArr = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x));
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Keep only well-formed app-state fields (anything else is dropped, never fatal). */
export function sanitizeAppState(raw: unknown): BackupAppState | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: BackupAppState = {};
  if (isNumArr(r.inspirationDeck)) out.inspirationDeck = r.inspirationDeck;
  if (typeof r.lastInspiration === 'number' && Number.isFinite(r.lastInspiration)) out.lastInspiration = r.lastInspiration;
  if (typeof r.plateauSnoozes === 'object' && r.plateauSnoozes !== null && !Array.isArray(r.plateauSnoozes)) {
    const s = Object.entries(r.plateauSnoozes as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]));
    out.plateauSnoozes = Object.fromEntries(s);
  }
  if (isStrArr(r.dismissedRecaps)) out.dismissedRecaps = r.dismissedRecaps;
  if (isStrArr(r.recentComparisons)) out.recentComparisons = r.recentComparisons;
  if (typeof r.tagPromptDismissed === 'boolean') out.tagPromptDismissed = r.tagPromptDismissed;
  const tiles = sanitizeLayout(r.homeTiles);
  if (tiles) out.homeTiles = tiles;
  const hidden = sanitizeHiddenInsights(r.hiddenInsights);
  if (hidden) out.hiddenInsights = hidden;
  return out;
}

/** Merge mode: keep both sides' dismissals, hidden insights and the later snooze of each plateau; a home layout of your own wins. */
export function mergeAppState(cur: BackupAppState, inc: BackupAppState | undefined): BackupAppState {
  if (!inc) return cur;
  const snoozes = { ...cur.plateauSnoozes };
  for (const [k, v] of Object.entries(inc.plateauSnoozes ?? {})) snoozes[k] = Math.max(snoozes[k] ?? 0, v);
  return {
    ...cur,
    plateauSnoozes: snoozes,
    dismissedRecaps: [...new Set([...(cur.dismissedRecaps ?? []), ...(inc.dismissedRecaps ?? [])])],
    tagPromptDismissed: cur.tagPromptDismissed || inc.tagPromptDismissed || undefined,
    homeTiles: cur.homeTiles ?? inc.homeTiles,
    hiddenInsights: mergeHiddenInsights(cur.hiddenInsights, inc.hiddenInsights),
  };
}

export function makeBackup(data: Omit<Backup, 'format' | 'version' | 'exportedAt'>, now: number): Backup {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now, ...data };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export type ValidationResult = { ok: true; backup: Backup } | { ok: false; error: string };

/** Validate an untrusted parsed JSON value as a backup file. */
export function validateBackup(raw: unknown): ValidationResult {
  if (!isObj(raw)) return { ok: false, error: 'Not a JSON object.' };
  if (raw.format !== BACKUP_FORMAT) return { ok: false, error: 'This is not a Jim backup file.' };
  if (!isNum(raw.version) || raw.version > BACKUP_VERSION) return { ok: false, error: 'Backup was made by a newer version of the app.' };
  for (const k of ['exercises', 'workouts', 'templates'] as const) {
    if (!Array.isArray(raw[k])) return { ok: false, error: `Missing "${k}" list.` };
  }
  const exercises = raw.exercises as unknown[];
  const workouts = raw.workouts as unknown[];
  const templates = raw.templates as unknown[];
  for (const [i, e] of exercises.entries()) {
    if (!isObj(e) || !isStr(e.id) || !isStr(e.name) || !isStr(e.trackingType)) return { ok: false, error: `Exercise #${i + 1} is invalid.` };
  }
  for (const [i, w] of workouts.entries()) {
    if (!isObj(w) || !isStr(w.id) || !isNum(w.startedAt) || !Array.isArray(w.exercises)) return { ok: false, error: `Workout #${i + 1} is invalid.` };
    for (const we of w.exercises as unknown[]) {
      if (!isObj(we) || !isStr(we.id) || !isStr(we.exerciseId) || !Array.isArray(we.sets)) return { ok: false, error: `Workout #${i + 1} has an invalid exercise.` };
      for (const s of we.sets as unknown[]) if (!isObj(s) || !isStr(s.id)) return { ok: false, error: `Workout #${i + 1} has an invalid set.` };
    }
  }
  if (raw.gyms !== undefined) {
    if (!Array.isArray(raw.gyms)) return { ok: false, error: 'Invalid "gyms" list.' };
    for (const [i, g] of (raw.gyms as unknown[]).entries()) if (!isObj(g) || !isStr(g.id) || typeof g.name !== 'string') return { ok: false, error: `Gym #${i + 1} is invalid.` };
  }
  for (const [i, t] of templates.entries()) {
    if (!isObj(t) || !isStr(t.id) || !Array.isArray(t.exercises)) return { ok: false, error: `Template #${i + 1} is invalid.` };
  }
  if (raw.dayNotes !== undefined && !Array.isArray(raw.dayNotes)) return { ok: false, error: 'Invalid "dayNotes" list.' };
  if (raw.bodyweight !== undefined && !Array.isArray(raw.bodyweight)) return { ok: false, error: 'Invalid "bodyweight" list.' };
  if (raw.calibrationOverrides !== undefined && !Array.isArray(raw.calibrationOverrides)) return { ok: false, error: 'Invalid "calibrationOverrides" list.' };
  // Malformed calendar notes are dropped rather than failing the whole import.
  const dayNotes = raw.dayNotes === undefined ? undefined : sanitizeDayNotes(raw.dayNotes);
  const appState = raw.appState === undefined ? undefined : sanitizeAppState(raw.appState);
  // Malformed or implausible bodyweight entries are dropped the same way.
  const bodyweight = raw.bodyweight === undefined ? undefined : sanitizeBodyweight(raw.bodyweight);
  // And malformed gym calibration overrides (one per exercise and gym).
  const calibrationOverrides = raw.calibrationOverrides === undefined ? undefined : sanitizeCalibrationOverrides(raw.calibrationOverrides);
  // A broken plate inventory falls back to the standard set rather than failing the import.
  const gyms = raw.gyms === undefined ? undefined : (raw.gyms as Gym[]).map(sanitizeGym);
  // Left/right values that aren't plain counts are dropped; reps stay the weaker side.
  // So is a malformed comeback answer on a workout in progress (the banner just asks again),
  // and a "repeated from" link that isn't a workout ID (the race just has nothing to compare).
  const sanitizedWorkouts = (workouts as Workout[]).map(sanitizeWorkoutSides).map(sanitizeWorkoutComeback).map(sanitizeRepeatOf);
  // A non-boolean side flag or an invalid rest length is dropped (the exercise uses the defaults).
  const sanitizedExercises = (exercises as Exercise[]).map((e) => {
    let out = e;
    if (out.unilateral !== undefined && typeof out.unilateral !== 'boolean') {
      const { unilateral: _u, ...rest } = out;
      out = rest;
    }
    if (out.defaultRestSeconds !== undefined) {
      const sec = sanitizeExerciseRest(out.defaultRestSeconds);
      if (sec === undefined) {
        const { defaultRestSeconds: _r, ...rest } = out;
        out = rest;
      } else if (sec !== out.defaultRestSeconds) out = { ...out, defaultRestSeconds: sec };
    }
    return out;
  });
  return { ok: true, backup: { ...(raw as unknown as Backup), exercises: sanitizedExercises, workouts: sanitizedWorkouts, dayNotes, appState, bodyweight, gyms, calibrationOverrides } };
}

function sanitizeWorkoutSides(w: Workout): Workout {
  let changed = false;
  const exercises = w.exercises.map((we) => {
    const sets = we.sets.map((s) => {
      const out = sanitizeSetSides(s as unknown as Record<string, unknown>) as unknown as typeof s;
      if (out !== s) changed = true;
      return out;
    });
    return sets.some((s, i) => s !== we.sets[i]) ? { ...we, sets } : we;
  });
  return changed ? { ...w, exercises } : w;
}

function sanitizeGym(g: Gym): Gym {
  if (g.inventory === undefined) return g;
  const inventory = sanitizeInventory(g.inventory);
  const out: Gym = { ...g, inventory };
  if (!inventory) delete out.inventory;
  return out;
}

export interface MergeResult<T> {
  items: T[];
  added: number;
  skipped: number;
}

/** Merge: keep existing rows, add incoming rows whose ID doesn't exist yet. */
export function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): MergeResult<T> {
  const ids = new Set(existing.map((e) => e.id));
  const add = incoming.filter((i) => !ids.has(i.id));
  return { items: [...existing, ...add], added: add.length, skipped: incoming.length - add.length };
}

export function backupSummary(b: Backup) {
  return {
    workouts: b.workouts.filter((w) => w.finishedAt).length,
    exercises: b.exercises.length,
    customExercises: b.exercises.filter((e) => e.isCustom).length,
    templates: b.templates.length,
    bodyweight: b.bodyweight?.length ?? 0,
  };
}

/** Show the backup reminder? Workouts exist and last export > 14 days ago (or never), not snoozed. */
export function shouldRemindBackup(opts: { workoutCount: number; lastBackupAt?: number; snoozedUntil?: number; now: number }): boolean {
  const DAY = 86_400_000;
  if (opts.workoutCount === 0) return false;
  if (opts.snoozedUntil && opts.now < opts.snoozedUntil) return false;
  return !opts.lastBackupAt || opts.now - opts.lastBackupAt > 14 * DAY;
}
