// Mounted once, in the iPhone app only (lazy-loaded behind IS_NATIVE):
//  - automatic backups: a full backup file per day, written 15 s after data
//    changes settle and straight away when the app goes to the background;
//  - the restore offer when Jim starts with no workouts but a backup has some;
//  - the rest timer as a local notification, so it still alerts when the
//    phone is locked or Jim is in the background.
import { useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { useRestTimerStore } from '../store/restTimerStore';
import { buildBackup } from '../lib/backupActions';
import { errorLog, logThrown } from '../lib/errorReporting';
import { formatDate } from '../lib/format';
import { ConfirmDialog } from '../components/ui';
import { AUTO_BACKUP_DEBOUNCE_MS, localDay, shouldOfferRestore, shouldWriteSnapshot, autoBackupDay } from '../domain/autoBackup';
import { readNewest, writeSnapshot, type StoredBackup } from './autoBackupNative';
import { declinedRestoreFile, declineRestore, saveAutoBackupStatus } from './autoBackupStatus';
import { cancelRestNotification, scheduleRestNotification } from './restNotification';

type AppState = ReturnType<typeof useAppStore.getState>;
/** The parts of the app state that a backup contains. */
const WATCHED: (keyof AppState)[] = ['workouts', 'active', 'exercises', 'templates', 'settings', 'folders', 'gyms', 'dayNotes', 'bodyweight', 'calibrationOverrides'];

function AutoBackupKeeper() {
  const ready = useAppStore((s) => s.ready);
  const importBackup = useAppStore((s) => s.importBackup);
  const showToast = useUiStore((s) => s.showToast);
  const [offer, setOffer] = useState<StoredBackup | null>(null);
  /** Finished workouts in the newest backup on disk; undefined until read. */
  const newest = useRef<{ loaded: boolean; workouts: number | undefined }>({ loaded: false, workouts: undefined });

  useEffect(() => {
    if (!ready) return;
    let live = true;
    readNewest()
      .then((b) => {
        newest.current = { loaded: true, workouts: b?.workouts };
        if (!live) return;
        const s = useAppStore.getState();
        if (b && shouldOfferRestore(s.workouts.length, !!s.active, b, declinedRestoreFile())) setOffer(b);
      })
      .catch((e: unknown) => {
        newest.current = { loaded: true, workouts: undefined };
        logThrown(errorLog, 'other', e);
      });
    return () => { live = false; };
  }, [ready]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let writing = false;
    const write = async () => {
      timer = undefined;
      const s = useAppStore.getState();
      if (!s.ready || !newest.current.loaded || writing) {
        timer = setTimeout(() => void write(), AUTO_BACKUP_DEBOUNCE_MS);
        return;
      }
      if (!shouldWriteSnapshot(s.workouts.length, newest.current.workouts)) return;
      writing = true;
      try {
        const now = Date.now();
        await writeSnapshot(buildBackup(s, now), localDay(now));
        newest.current = { loaded: true, workouts: s.workouts.length };
        saveAutoBackupStatus({ at: now, workouts: s.workouts.length });
      } catch (e) {
        logThrown(errorLog, 'other', e);
      } finally {
        writing = false;
      }
    };
    const unsubscribe = useAppStore.subscribe((s, prev) => {
      if (!WATCHED.some((k) => s[k] !== prev[k])) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void write(), AUTO_BACKUP_DEBOUNCE_MS);
    });
    // Going to the background: write a pending change now, iOS may suspend Jim at any point after.
    const pause = CapApp.addListener('pause', () => {
      if (!timer) return;
      clearTimeout(timer);
      void write();
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
      void pause.then((h) => h.remove());
    };
  }, []);

  const day = offer ? autoBackupDay(offer.file) : undefined;
  return (
    <ConfirmDialog
      open={!!offer}
      title="Restore your data?"
      message={offer && (
        <span>
          Jim’s storage on this iPhone is empty, but there is an automatic backup from <b>{day ? formatDate(Date.parse(`${day}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long' }) : 'recently'}</b> with <b>{offer.workouts}</b> workouts. iOS can clear an app’s storage when the phone runs low on space.
        </span>
      )}
      cancelLabel="Not now"
      onClose={() => {
        if (offer) declineRestore(offer.file);
        setOffer(null);
      }}
      actions={[
        {
          label: 'Restore',
          variant: 'primary',
          onClick: async () => {
            const b = offer!;
            setOffer(null);
            await importBackup(b.backup, 'replace');
            declineRestore(null);
            showToast(`Restored ${b.workouts} workouts`);
          },
        },
      ]}
    />
  );
}

/** Keeps one pending local notification in step with the running rest timer. */
function RestNotificationKeeper() {
  const timer = useRestTimerStore((s) => s.timer);
  const on = useAppStore((s) => s.settings.restTimer);
  const activeId = useAppStore((s) => s.active?.id);
  useEffect(() => {
    const live = timer && on && timer.workoutId === activeId && timer.endAt > Date.now() + 1000;
    const run = live ? scheduleRestNotification(timer.endAt) : cancelRestNotification();
    run.catch((e: unknown) => logThrown(errorLog, 'other', e));
  }, [timer, on, activeId]);
  return null;
}

export default function NativeKeepers() {
  return (
    <>
      <AutoBackupKeeper />
      <RestNotificationKeeper />
    </>
  );
}
