// Native iPhone app only (loaded with import() when IS_NATIVE): reads and
// writes the automatic backups in Documents/Automatic backups, which the Files
// app shows under On My iPhone, Jim (UIFileSharingEnabled in Info.plist).
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { validateBackup, type Backup } from '../domain/backup';
import { AUTO_BACKUP_DIR, autoBackupFiles, planSnapshot } from '../domain/autoBackup';

const dir = Directory.Documents;

async function listFiles(): Promise<string[]> {
  try {
    const { files } = await Filesystem.readdir({ path: AUTO_BACKUP_DIR, directory: dir });
    return files.map((f) => f.name);
  } catch {
    return []; // folder not created yet
  }
}

export interface StoredBackup {
  file: string;
  backup: Backup;
  /** Finished workouts in it. */
  workouts: number;
}

/** The newest automatic backup that reads and validates; a damaged file is skipped for the one before it. */
export async function readNewest(): Promise<StoredBackup | undefined> {
  for (const file of autoBackupFiles(await listFiles())) {
    try {
      const { data } = await Filesystem.readFile({ path: `${AUTO_BACKUP_DIR}/${file}`, directory: dir, encoding: Encoding.UTF8 });
      const res = validateBackup(JSON.parse(typeof data === 'string' ? data : await data.text()));
      if (res.ok) return { file, backup: res.backup, workouts: res.backup.workouts.filter((w) => w.finishedAt).length };
    } catch {
      /* unreadable: try the previous day */
    }
  }
  return undefined;
}

/** Write today's backup and drop the oldest beyond the kept days. Returns the file name. */
export async function writeSnapshot(backup: Backup, today: string): Promise<string> {
  const plan = planSnapshot(await listFiles(), today);
  await Filesystem.writeFile({ path: `${AUTO_BACKUP_DIR}/${plan.write}`, data: JSON.stringify(backup), directory: dir, encoding: Encoding.UTF8, recursive: true });
  for (const f of plan.remove) {
    await Filesystem.deleteFile({ path: `${AUTO_BACKUP_DIR}/${f}`, directory: dir }).catch(() => {});
  }
  return plan.write;
}

/** Reset all data also removes the automatic backups. */
export async function deleteAll(): Promise<void> {
  await Filesystem.rmdir({ path: AUTO_BACKUP_DIR, directory: dir, recursive: true }).catch(() => {});
}
