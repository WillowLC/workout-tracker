import { useEffect, useState } from 'react';

/** Re-renders every `intervalMs` with the current time. */
export function useNow(intervalMs = 1000, enabled = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    // Catch up at once when switched on: the value may be from long ago.
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, enabled]);
  return now;
}

/** The last millisecond of the local day containing `t`. */
export const endOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1;
};

/**
 * The end of today (its last millisecond), changing only when the date does:
 * for memos that work in whole days (plateaus, the day's suggestion,
 * calendars, muscle periods, recaps), so they recompute after midnight without
 * recomputing every render, and still count everything logged today. Checked
 * every minute and when the app comes back to the foreground.
 */
export function useDayNow(): number {
  const [end, setEnd] = useState(() => endOfDay(Date.now()));
  useEffect(() => {
    const check = () => setEnd((prev) => (Date.now() > prev ? endOfDay(Date.now()) : prev));
    check();
    const id = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return end;
}
