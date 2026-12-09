// Notes on ranges of calendar days (e.g. "sick", "holiday"). Days are local
// dates written YYYY-MM-DD, so they sort as strings and survive time zones.
import type { DayNote } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date of `ts` as YYYY-MM-DD. */
export function isoDay(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isIsoDay(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && isoDay(isoToNoon(s)) === s;
}

/** Local noon of a YYYY-MM-DD day (stable across DST). */
export function isoToNoon(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}

/** The two days as an ordered [from, to] pair. */
export function orderRange(a: string, b: string): [string, string] {
  return a <= b ? [a, b] : [b, a];
}

/** Number of days in the range, both ends included. */
export function rangeLength(from: string, to: string): number {
  return Math.round((isoToNoon(to) - isoToNoon(from)) / 86_400_000) + 1;
}

/** Notes covering the day, oldest first. */
export function notesOn(notes: DayNote[], day: string): DayNote[] {
  return notes.filter((n) => n.from <= day && day <= n.to).sort((a, b) => a.createdAt - b.createdAt);
}

/** Notes overlapping a month (0-based), by start day. */
export function notesInMonth(notes: DayNote[], year: number, month: number): DayNote[] {
  const first = `${year}-${pad(month + 1)}-01`;
  const last = `${year}-${pad(month + 1)}-${pad(new Date(year, month + 1, 0).getDate())}`;
  return notes.filter((n) => n.from <= last && n.to >= first).sort((a, b) => (a.from === b.from ? a.createdAt - b.createdAt : a.from < b.from ? -1 : 1));
}

/** Every day covered by at least one note. Long ranges are capped at ~10 years. */
export function notedDays(notes: DayNote[]): Set<string> {
  const out = new Set<string>();
  for (const n of notes) {
    const d = new Date(isoToNoon(n.from));
    for (let i = 0; i < 3660 && isoDay(d.getTime()) <= n.to; i++) {
      out.add(isoDay(d.getTime()));
      d.setDate(d.getDate() + 1);
    }
  }
  return out;
}

/**
 * Compact, locale-aware range: "3 Dec", "3–7 Dec", "28 Nov – 2 Dec" (en-GB) or
 * "Dec 3 – 7" (en-US), adding the year when it isn't `currentYear`.
 */
export function formatDayRange(from: string, to: string, currentYear: number, locale?: string): string {
  const a = new Date(isoToNoon(from));
  const b = new Date(isoToNoon(to));
  const withYear = a.getFullYear() !== currentYear || b.getFullYear() !== currentYear;
  const fmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
  return from === to ? fmt.format(a) : fmt.formatRange(a, b);
}

/** Keep well-formed notes from an untrusted list (backups), with from <= to. */
export function sanitizeDayNotes(raw: unknown): DayNote[] {
  if (!Array.isArray(raw)) return [];
  const out: DayNote[] = [];
  for (const n of raw) {
    if (typeof n !== 'object' || n === null) continue;
    const r = n as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id || !isIsoDay(r.from) || !isIsoDay(r.to) || typeof r.text !== 'string' || !r.text.trim()) continue;
    const [from, to] = orderRange(r.from, r.to);
    const createdAt = typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : 0;
    const updatedAt = typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : createdAt;
    out.push({ id: r.id, from, to, text: r.text, createdAt, updatedAt });
  }
  return out;
}
