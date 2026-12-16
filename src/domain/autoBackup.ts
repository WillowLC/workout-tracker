// Automatic backups in the iPhone app: rules only, no I/O (see
// platform/autoBackupNative.ts for the files and platform/AutoBackup.tsx for
// when they are written and offered back).
//
// Why: iOS may clear a web view's storage (IndexedDB) when the phone runs low on
// space, and has had bugs that drop the connection. Jim keeps one full JSON
// backup per day, for the last AUTO_BACKUP_KEEP days, in its Documents folder
// (visible in the Files app). If the app ever starts with no workouts while a
// backup has some, it offers to restore it.

export const AUTO_BACKUP_DIR = 'Automatic backups';
export const AUTO_BACKUP_KEEP = 7;
/** Wait this long after the last change before writing (a workout changes often). */
export const AUTO_BACKUP_DEBOUNCE_MS = 15_000;

const FILE = /^jim-auto-(\d{4}-\d{2}-\d{2})\.json$/;

/** Local calendar day, YYYY-MM-DD. */
export function localDay(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function autoBackupName(day: string): string {
  return `jim-auto-${day}.json`;
}

/** Automatic backup files in a folder listing, newest first. Other files are ignored. */
export function autoBackupFiles(names: string[]): string[] {
  return names.filter((n) => FILE.test(n)).sort().reverse();
}

export function autoBackupDay(name: string): string | undefined {
  return FILE.exec(name)?.[1];
}

/** Today's file (written or overwritten) and the old ones to delete so that `keep` days remain. */
export function planSnapshot(existing: string[], today: string, keep = AUTO_BACKUP_KEEP): { write: string; remove: string[] } {
  const write = autoBackupName(today);
  const all = [...new Set([...autoBackupFiles(existing), write])].sort().reverse();
  return { write, remove: all.slice(Math.max(1, keep)) };
}

/**
 * Never let an empty database replace a backup that has workouts: that is
 * exactly the copy needed after iOS clears the app's storage.
 */
export function shouldWriteSnapshot(workouts: number, newestBackupWorkouts: number | undefined): boolean {
  return workouts > 0 || !newestBackupWorkouts;
}

/** Offer a restore when the app has no workouts at all but the newest backup does, unless already declined for that file. */
export function shouldOfferRestore(appWorkouts: number, hasActive: boolean, backup: { file: string; workouts: number } | undefined, declinedFile: string | null): boolean {
  return !!backup && appWorkouts === 0 && !hasActive && backup.workouts > 0 && declinedFile !== backup.file;
}
