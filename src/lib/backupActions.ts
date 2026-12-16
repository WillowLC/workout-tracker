import { useAppStore } from '../store/appStore';
import { makeBackup, type Backup } from '../domain/backup';
import { workoutsToCsv } from '../domain/csv';
import { bodyweightToCsv } from '../domain/bodyweight';
import { saveFile, dateStamp } from './files';
import { useUiStore } from '../store/uiStore';
import { errorLog, logThrown } from './errorReporting';

/** Run an export; if writing or sharing the file fails, log it and say so instead of failing silently. */
async function guarded(what: string, run: () => Promise<void>): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (e) {
    logThrown(errorLog, 'other', e);
    useUiStore.getState().showToast(`${what} didn\u2019t work. Details are in Settings, Error log.`);
    return false;
  }
}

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

/** Returns false if the backup could not be written (already reported to the user). */
export async function exportJsonBackup(): Promise<boolean> {
  return guarded('Backup', async () => {
    const s = useAppStore.getState();
    const backup = buildBackup(s, Date.now());
    await saveFile(`jim-backup-${dateStamp()}.json`, JSON.stringify(backup, null, 1), 'application/json');
    await s.setMeta({ lastBackupAt: Date.now(), backupSnoozedUntil: undefined });
  });
}

export async function exportCsv(): Promise<boolean> {
  return guarded('Export', async () => {
    const s = useAppStore.getState();
    const csv = workoutsToCsv(s.workouts, new Map(s.exercises.map((e) => [e.id, e])), s.settings.unit);
    await saveFile(`jim-workouts-${dateStamp()}.csv`, csv, 'text/csv');
  });
}

/** The bodyweight log as its own CSV file (the workouts CSV keeps Strong's columns). */
export async function exportBodyweightCsv(): Promise<boolean> {
  return guarded('Export', async () => {
    const s = useAppStore.getState();
    await saveFile(`jim-bodyweight-${dateStamp()}.csv`, bodyweightToCsv(s.bodyweight, s.settings.unit), 'text/csv');
  });
}
