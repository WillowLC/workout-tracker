// When the last automatic backup was written (iPhone app), for Settings. Kept
// in localStorage: it is only a display hint, the files themselves are the truth.

const STATUS_KEY = 'jim.autoBackup.v1';
const DECLINED_KEY = 'jim.autoBackup.declined';

export interface AutoBackupStatus {
  at: number;
  workouts: number;
}

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function put(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage blocked: display only */
  }
}

export function readAutoBackupStatus(): AutoBackupStatus | null {
  try {
    const v = JSON.parse(get(STATUS_KEY) ?? 'null') as AutoBackupStatus | null;
    return v && Number.isFinite(v.at) && Number.isFinite(v.workouts) ? v : null;
  } catch {
    return null;
  }
}

export function saveAutoBackupStatus(s: AutoBackupStatus | null) {
  put(STATUS_KEY, s ? JSON.stringify(s) : null);
}

/** The backup file the user chose not to restore, so it isn't offered again. */
export function declinedRestoreFile(): string | null {
  return get(DECLINED_KEY);
}

export function declineRestore(file: string | null) {
  put(DECLINED_KEY, file);
}
