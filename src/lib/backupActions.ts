import { useAppStore } from '../store/appStore';
import { makeBackup, type Backup } from '../domain/backup';
import { workoutsToCsv } from '../domain/csv';
import { bodyweightToCsv } from '../domain/bodyweight';
import { downloadFile, dateStamp } from './files';

/** Everything the app keeps, as one backup. The workout in progress is included. */
export function buildBackup(s: ReturnType<typeof useAppStore.getState>, now: number): Backup {
  const workouts = s.active ? [...s.workouts, s.active] : s.workouts;
  const { inspirationDeck, lastInspiration, plateauSnoozes, dismissedRecaps, recentComparisons, tagPromptDismissed, homeTiles, hiddenInsights } = s.meta;
  return makeBackup({
    appVersion: __APP_VERSION__,
    exercises: s.exercises,
    workouts,
    templates: s.templates,
    settings: s.settings,
    folders: s.folders,
    gyms: s.gyms,
    dayNotes: s.dayNotes,
    bodyweight: s.bodyweight,
    calibrationOverrides: s.calibrationOverrides,
    appState: { inspirationDeck, lastInspiration, plateauSnoozes, dismissedRecaps, recentComparisons, tagPromptDismissed, homeTiles, hiddenInsights },
  }, now);
}

export async function exportJsonBackup() {
  const s = useAppStore.getState();
  const backup = buildBackup(s, Date.now());
  downloadFile(`jim-backup-${dateStamp()}.json`, JSON.stringify(backup, null, 1), 'application/json');
  await s.setMeta({ lastBackupAt: Date.now(), backupSnoozedUntil: undefined });
}

export function exportCsv() {
  const s = useAppStore.getState();
  const csv = workoutsToCsv(s.workouts, new Map(s.exercises.map((e) => [e.id, e])), s.settings.unit);
  downloadFile(`jim-workouts-${dateStamp()}.csv`, csv, 'text/csv');
}

/** The bodyweight log as its own CSV file (the workouts CSV keeps Strong's columns). */
export function exportBodyweightCsv() {
  const s = useAppStore.getState();
  downloadFile(`jim-bodyweight-${dateStamp()}.csv`, bodyweightToCsv(s.bodyweight, s.settings.unit), 'text/csv');
}
