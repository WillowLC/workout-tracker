// Bodyweight log: one entry per local day, weights in kg. Pure helpers for
// validation, backup merge, the analysis lookup, the 30-day change, the
// 12-month chart, the CSV export and relative strength.
import type { BodyweightEntry, Settings } from './types';
import { isIsoDay, isoDay, isoToNoon } from './dayNotes';
import { calendarDaysBetween } from './muscles';
import { toDisplayWeight } from './units';
import { BW_MAX_GAP_DAYS } from '../lib/analysis/config';
import { bodyweightLookup, type BodyweightLookup, type BodyweightPoint } from '../lib/analysis/loads';

/** Plausible bodyweights (kg). Anything outside is refused on entry and dropped on import. */
export const BW_MIN_KG = 20;
export const BW_MAX_KG = 400;
export const BW_NOTE_MAX = 200;
/** The 30-day change compares with the entry nearest 30 days earlier, if one is within this many days of it. */
export const BW_CHANGE_SLACK_DAYS = 7;

export const isValidBodyweightKg = (kg: unknown): kg is number => typeof kg === 'number' && Number.isFinite(kg) && kg >= BW_MIN_KG && kg <= BW_MAX_KG;

/** Newest day first. */
export const newestFirst = (entries: readonly BodyweightEntry[]) => [...entries].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
/** Oldest day first. */
export const oldestFirst = (entries: readonly BodyweightEntry[]) => [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

export function latestEntry(entries: readonly BodyweightEntry[]): BodyweightEntry | undefined {
  let best: BodyweightEntry | undefined;
  for (const e of entries) if (!best || e.date > best.date) best = e;
  return best;
}

/**
 * Keep only well-formed entries from untrusted data (backups): an ID, a real
 * YYYY-MM-DD day, a plausible weight. Notes are trimmed and capped. One entry
 * per day and per ID (the first wins). Never throws.
 */
export function sanitizeBodyweight(raw: unknown): BodyweightEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: BodyweightEntry[] = [];
  const days = new Set<string>();
  const ids = new Set<string>();
  for (const r of raw) {
    if (typeof r !== 'object' || r === null) continue;
    const { id, date, weightKg, note, demo } = r as Record<string, unknown>;
    if (typeof id !== 'string' || !id || ids.has(id) || !isIsoDay(date) || days.has(date) || !isValidBodyweightKg(weightKg)) continue;
    const e: BodyweightEntry = { id, date, weightKg };
    if (typeof note === 'string' && note.trim()) e.note = note.trim().slice(0, BW_NOTE_MAX);
    if (demo === true) e.demo = true;
    out.push(e);
    days.add(date);
    ids.add(id);
  }
  return out;
}

/** Put `entry` in the list, replacing the same ID and any other entry on the same day. */
export function upsertBodyweight(entries: readonly BodyweightEntry[], entry: BodyweightEntry): { entries: BodyweightEntry[]; replaced: BodyweightEntry[] } {
  const replaced = entries.filter((e) => e.id !== entry.id && e.date === entry.date);
  const gone = new Set(replaced.map((e) => e.id));
  return { entries: [...entries.filter((e) => e.id !== entry.id && !gone.has(e.id)), entry], replaced };
}

/**
 * Backup merge: keep every entry already here; add incoming entries whose ID
 * is new and whose day has no entry yet (yours wins on a clash).
 */
export function mergeBodyweight(existing: readonly BodyweightEntry[], incoming: readonly BodyweightEntry[]) {
  const ids = new Set(existing.map((e) => e.id));
  const days = new Set(existing.map((e) => e.date));
  const add: BodyweightEntry[] = [];
  for (const e of incoming) {
    if (ids.has(e.id) || days.has(e.date)) continue;
    add.push(e);
    ids.add(e.id);
    days.add(e.date);
  }
  return { items: [...existing, ...add], add, added: add.length, skipped: incoming.length - add.length };
}

/** Entries as points for the analysis lookup (local noon of each day). */
export function bodyweightPoints(entries: readonly BodyweightEntry[]): BodyweightPoint[] {
  return entries.filter((e) => isIsoDay(e.date) && isValidBodyweightKg(e.weightKg)).map((e) => ({ at: isoToNoon(e.date), kg: e.weightKg }));
}

/** Bodyweight on a date: the nearest entry within `maxGapDays` (default BW_MAX_GAP_DAYS), else undefined. */
export function bodyweightLookupFrom(entries: readonly BodyweightEntry[], maxGapDays = BW_MAX_GAP_DAYS): BodyweightLookup {
  return bodyweightLookup(bodyweightPoints(entries), maxGapDays);
}

export interface BodyweightChange {
  from: BodyweightEntry;
  to: BodyweightEntry;
  deltaKg: number;
  days: number;
}

/**
 * Change over about `days` days up to the latest entry: latest minus the
 * entry nearest `days` days before it, if that one is within
 * BW_CHANGE_SLACK_DAYS of the target. Undefined with too little history.
 */
export function bodyweightChange(entries: readonly BodyweightEntry[], days = 30): BodyweightChange | undefined {
  const to = latestEntry(entries);
  if (!to) return undefined;
  const target = isoToNoon(to.date) - days * 86_400_000;
  let from: BodyweightEntry | undefined;
  let fromGap = Infinity;
  for (const e of entries) {
    if (e.date >= to.date) continue;
    const gap = Math.abs(calendarDaysBetween(target, isoToNoon(e.date)));
    if (gap < fromGap || (gap === fromGap && from && e.date < from.date)) {
      from = e;
      fromGap = gap;
    }
  }
  if (!from || fromGap > BW_CHANGE_SLACK_DAYS) return undefined;
  return { from, to, deltaKg: to.weightKg - from.weightKg, days: calendarDaysBetween(isoToNoon(from.date), isoToNoon(to.date)) };
}

export interface ChartPoint {
  at: number;
  kg: number;
  date: string;
}

export interface BodyweightSeries {
  /** Window start (first day of the month 11 months ago) and end (now), ms. */
  start: number;
  end: number;
  /** Runs of entries with no gap longer than BW_MAX_GAP_DAYS, oldest first. */
  segments: ChartPoint[][];
  points: ChartPoint[];
  minKg?: number;
  maxKg?: number;
}

/** First day of the month `months - 1` months before `now`'s month (local). */
export function windowStart(now: number, months = 12): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth() - (months - 1), 1).getTime();
}

/** Entries in the last `months` calendar months, split where more than `maxGapDays` pass without one. */
export function bodyweightSeries(entries: readonly BodyweightEntry[], now: number, months = 12, maxGapDays = BW_MAX_GAP_DAYS): BodyweightSeries {
  const start = windowStart(now, months);
  const today = isoDay(now);
  const points = oldestFirst(entries)
    .filter((e) => isValidBodyweightKg(e.weightKg) && e.date <= today)
    .map((e) => ({ at: isoToNoon(e.date), kg: e.weightKg, date: e.date }))
    .filter((p) => p.at >= start);
  const segments: ChartPoint[][] = [];
  for (const p of points) {
    const seg = segments[segments.length - 1];
    if (seg && calendarDaysBetween(seg[seg.length - 1].at, p.at) <= maxGapDays) seg.push(p);
    else segments.push([p]);
  }
  const kgs = points.map((p) => p.kg);
  return { start, end: now, segments, points, minKg: kgs.length ? Math.min(...kgs) : undefined, maxKg: kgs.length ? Math.max(...kgs) : undefined };
}

export interface MonthSummary {
  /** First day of the month, local, ms. */
  start: number;
  avgKg: number;
  minKg: number;
  maxKg: number;
  count: number;
}

/** Per-month averages over the last `months` months (months with entries only), oldest first: the chart's text equivalent. */
export function monthlyBodyweight(entries: readonly BodyweightEntry[], now: number, months = 12): MonthSummary[] {
  const { points } = bodyweightSeries(entries, now, months);
  const byMonth = new Map<number, number[]>();
  for (const p of points) {
    const d = new Date(p.at);
    const key = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    const list = byMonth.get(key);
    if (list) list.push(p.kg);
    else byMonth.set(key, [p.kg]);
  }
  return [...byMonth.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([start, kgs]) => ({ start, avgKg: kgs.reduce((a, b) => a + b, 0) / kgs.length, minKg: Math.min(...kgs), maxKg: Math.max(...kgs), count: kgs.length }));
}

/** Plausible relative strength (e1RM ÷ bodyweight); anything outside is treated as an error and not shown. */
export const RELATIVE_STRENGTH_BOUNDS = [0.05, 6] as const;

export interface RelativeStrength {
  ratio: number;
  bodyweightKg: number;
}

/**
 * Best e1RM ÷ bodyweight on the day of that best, when a bodyweight entry
 * exists within BW_MAX_GAP_DAYS (the lookup decides). Undefined otherwise,
 * or when the result is not a plausible finite number.
 */
export function relativeStrength(e1rmKg: number | undefined, at: number | undefined, bodyweight: BodyweightLookup): RelativeStrength | undefined {
  if (e1rmKg === undefined || at === undefined || !Number.isFinite(e1rmKg) || e1rmKg <= 0) return undefined;
  const bw = bodyweight(at);
  if (!isValidBodyweightKg(bw)) return undefined;
  const ratio = e1rmKg / bw;
  if (!Number.isFinite(ratio) || ratio < RELATIVE_STRENGTH_BOUNDS[0] || ratio > RELATIVE_STRENGTH_BOUNDS[1]) return undefined;
  return { ratio, bodyweightKg: bw };
}

/** "1.25 × bodyweight". */
export const formatRelativeStrength = (ratio: number) => `${ratio.toFixed(2)} × bodyweight`;

function esc(v: string | number | undefined): string {
  if (v === undefined) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Separate CSV file: one row per entry, oldest first. Weight in the user's unit, one decimal. */
export function bodyweightToCsv(entries: readonly BodyweightEntry[], unit: Settings['unit']): string {
  const rows = [['Date', `Weight (${unit})`, 'Note'].join(',')];
  for (const e of oldestFirst(entries)) rows.push([e.date, Math.round(toDisplayWeight(e.weightKg, unit) * 10) / 10, e.note].map(esc).join(','));
  return rows.join('\n') + '\n';
}
