// The running rest timer (Phase 6). Kept in localStorage as an end timestamp, so
// it survives backgrounding and reloads. It is live state, not user data: never
// in backups, and cleared when its workout ends or the setting is switched off.
import { create } from 'zustand';
import { adjustRest, sanitizeRestTimer, startRest, type RestTimer } from '../domain/restTimer';

export const REST_TIMER_KEY = 'jim.restTimer.v1';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function browserStorage(): KeyValueStore | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined; // storage blocked (private mode settings)
  }
}

export function loadRestTimer(store: KeyValueStore | undefined): RestTimer | null {
  try {
    const raw = store?.getItem(REST_TIMER_KEY);
    return raw ? sanitizeRestTimer(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveRestTimer(store: KeyValueStore | undefined, t: RestTimer | null) {
  try {
    if (t) store?.setItem(REST_TIMER_KEY, JSON.stringify(t));
    else store?.removeItem(REST_TIMER_KEY);
  } catch {
    /* full or blocked storage: the timer still runs for this page load */
  }
}

interface RestTimerState {
  timer: RestTimer | null;
  start: (now: number, sec: number, meta: Omit<RestTimer, 'startedAt' | 'endAt' | 'durationSec'>) => void;
  adjust: (deltaSec: number, now: number) => void;
  /** Put a timer back (Undo after Skip). */
  restore: (t: RestTimer) => void;
  clear: () => void;
}

export function createRestTimerStore(store: KeyValueStore | undefined) {
  return create<RestTimerState>((set, get) => {
    const put = (timer: RestTimer | null) => {
      saveRestTimer(store, timer);
      set({ timer });
    };
    return {
      timer: loadRestTimer(store),
      start: (now, sec, meta) => put(startRest(now, sec, meta)),
      adjust: (deltaSec, now) => {
        const t = get().timer;
        if (t) put(adjustRest(t, deltaSec, now));
      },
      restore: (t) => put(t),
      clear: () => {
        if (get().timer) put(null);
      },
    };
  });
}

export const useRestTimerStore = createRestTimerStore(browserStorage());
