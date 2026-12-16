import { describe, expect, it } from 'vitest';
import { autoBackupFiles, autoBackupName, localDay, planSnapshot, shouldOfferRestore, shouldWriteSnapshot } from './autoBackup';

const days = (...d: string[]) => d.map(autoBackupName);

describe('automatic backups', () => {
  it('names files by local day and lists only its own files, newest first', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
    expect(autoBackupFiles(['notes.txt', ...days('2026-01-02', '2026-01-09', '2026-01-05'), 'jim-backup-2026-01-01.json'])).toEqual(days('2026-01-09', '2026-01-05', '2026-01-02'));
  });

  it('overwrites today and keeps the newest seven days', () => {
    const existing = days('2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06', '2026-01-07');
    expect(planSnapshot(existing, '2026-01-08')).toEqual({ write: autoBackupName('2026-01-08'), remove: days('2026-01-01') });
    expect(planSnapshot(existing, '2026-01-07')).toEqual({ write: autoBackupName('2026-01-07'), remove: [] });
    expect(planSnapshot([], '2026-01-08').remove).toEqual([]);
  });

  it('never replaces a backup that has workouts with an empty one', () => {
    expect(shouldWriteSnapshot(0, 120)).toBe(false);
    expect(shouldWriteSnapshot(0, 0)).toBe(true);
    expect(shouldWriteSnapshot(0, undefined)).toBe(true);
    expect(shouldWriteSnapshot(3, 120)).toBe(true);
  });

  it('offers a restore only to an empty app, once per backup file', () => {
    const b = { file: autoBackupName('2026-01-08'), workouts: 40 };
    expect(shouldOfferRestore(0, false, b, null)).toBe(true);
    expect(shouldOfferRestore(0, false, b, b.file)).toBe(false);
    expect(shouldOfferRestore(0, false, b, autoBackupName('2026-01-01'))).toBe(true);
    expect(shouldOfferRestore(1, false, b, null)).toBe(false);
    expect(shouldOfferRestore(0, true, b, null)).toBe(false);
    expect(shouldOfferRestore(0, false, { ...b, workouts: 0 }, null)).toBe(false);
    expect(shouldOfferRestore(0, false, undefined, null)).toBe(false);
  });
});
