// Local error log: the last ERROR_LOG_MAX crashes, failed invariant checks and
// other errors, kept in localStorage on this device only. Never sent anywhere
// unless the user shares a report themselves.
//
// Privacy rule: no workout data, no exercise names the user typed, no notes.
// Callers already pass only IDs and numbers (lib/invariants.ts), but error
// messages from the browser can quote data (a JSON parse error quotes the
// start of the file), so everything stored is scrubbed here as well:
//  - quoted text in messages and stacks becomes "[text]";
//  - invariant details keep numbers, booleans and ID-like strings only;
//  - routes keep only ID-like segments (a folder name in /folders/:name is typed text).
//
// The log is not part of backups.
import { stripEmoji } from './noEmoji';

export type ErrorKind = 'crash' | 'invariant' | 'other';

export type DetailValue = string | number | boolean | null;

export interface ErrorEntry {
  id: string;
  /** First time this error was seen (ms since epoch). */
  at: number;
  /** Last time it was seen, when it repeated. */
  lastAt?: number;
  /** How many times it happened in a row (repeats within REPEAT_WINDOW_MS collapse into one entry). */
  count: number;
  kind: ErrorKind;
  message: string;
  stack?: string;
  /** Sanitised route, without the deploy base path. */
  route: string;
  appVersion: string;
  buildDate: string;
  userAgent: string;
  /** Invariant failures: which check, and the numbers and IDs to debug it. */
  detail?: Record<string, DetailValue>;
}

export interface ErrorInput {
  kind: ErrorKind;
  message: string;
  stack?: string;
  detail?: Record<string, unknown>;
}

/** The storage key. Versioned so a future format change can start fresh. */
export const ERROR_LOG_KEY = 'jim.errorLog.v1';
export const ERROR_LOG_MAX = 50;
/** The same error from the same place within this window bumps `count` instead of adding a row. */
export const REPEAT_WINDOW_MS = 60_000;
export const MAX_MESSAGE_CHARS = 500;
export const MAX_STACK_CHARS = 4000;

/**
 * PLACEHOLDER (author): the address "Share report" falls back to emailing when
 * the phone can neither share nor copy. Empty means the mail app opens with no
 * recipient filled in, so the user picks one.
 */
export const SUPPORT_EMAIL = '';

/** A mailto: link must stay short enough for every mail app; the full text is in Copy. */
export const MAILTO_MAX_BODY_CHARS = 1800;

// ---------------------------------------------------------------------------
// Scrubbing

/** IDs in Jim are UUIDs or lowercase slugs (seed-plank, e1rm.below-heaviest, 2026-09). */
const ID_LIKE = /^[a-z0-9][a-z0-9_.:-]{0,79}$/;
const DETAIL_KEY = /^[A-Za-z0-9_]{1,40}$/;
const CODE_IDENT = /^[A-Za-z_$][\w$.-]*$/;

export const REMOVED = '[text]';

function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

/**
 * Remove anything quoted from a browser error message or stack, since it may
 * be user data. Single-quoted code identifiers (`reading 'weight'`) are kept:
 * they help debugging and are never typed by the user.
 */
export function scrubText(s: string, max: number): string {
  const out = stripEmoji(s)
    .replace(/"(?:[^"\\\n]|\\.)*"/g, `"${REMOVED}"`)
    .replace(/`[^`]*`/g, `\`${REMOVED}\``)
    .replace(/(?<![\w])'([^'\n]*)'(?![\w])/g, (m, inner: string) => (CODE_IDENT.test(inner) ? m : `'${REMOVED}'`))
    // Control characters other than newline and tab.
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '');
  return truncate(out, max);
}

/** Keep numbers, booleans, null and ID-like strings. Anything else may be typed text. */
export function sanitizeDetail(d: Record<string, unknown> | undefined): Record<string, DetailValue> | undefined {
  if (!d) return undefined;
  const out: Record<string, DetailValue> = {};
  for (const [k, v] of Object.entries(d)) {
    if (!DETAIL_KEY.test(k) || v === undefined) continue;
    if (typeof v === 'number') out[k] = Number.isFinite(v) ? v : String(v);
    else if (typeof v === 'boolean' || v === null) out[k] = v;
    else if (typeof v === 'string') out[k] = ID_LIKE.test(v) ? v : REMOVED;
    else out[k] = REMOVED;
  }
  return out;
}

/**
 * The route without the deploy base path, query or hash. Path segments that
 * don't look like IDs become ":text"; folder names always do.
 */
export function sanitizeRoute(pathname: string, base = '/'): string {
  let p = pathname.split(/[?#]/)[0] || '/';
  if (base !== '/' && base.length > 1) {
    const b = base.endsWith('/') ? base : `${base}/`;
    if (p.startsWith(b)) p = `/${p.slice(b.length)}`;
    else if (`${p}/` === b) p = '/';
  }
  const segs = p.split('/').map((seg, i, all) => {
    if (!seg) return seg;
    if (i > 0 && all[i - 1] === 'folders') return ':name';
    let decoded = seg;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      return ':text';
    }
    return ID_LIKE.test(decoded) ? decoded : ':text';
  });
  return truncate(segs.join('/') || '/', 200);
}

/** "TypeError: x is undefined" from anything that was thrown. */
export function describeThrown(e: unknown): { message: string; stack?: string } {
  if (e instanceof Error) {
    const name = e.name || 'Error';
    const message = e.message ? `${name}: ${e.message}` : name;
    return { message, stack: typeof e.stack === 'string' ? e.stack : undefined };
  }
  if (typeof e === 'string') return { message: e };
  if (e === undefined) return { message: 'undefined' };
  try {
    const json = JSON.stringify(e);
    return { message: json === undefined ? String(e) : `Non-error value thrown: ${json}` };
  } catch {
    return { message: 'Non-error value thrown' };
  }
}

// ---------------------------------------------------------------------------
// The log

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ErrorLogEnv {
  now(): number;
  route(): string;
  appVersion: string;
  buildDate: string;
  userAgent(): string;
  newId(): string;
}

export interface ErrorLog {
  /** Oldest first. The same array is returned until the log changes. */
  entries(): readonly ErrorEntry[];
  add(input: ErrorInput): ErrorEntry | undefined;
  clear(): void;
  /** Re-read storage (another tab may have written). */
  refresh(): void;
  subscribe(listener: () => void): () => void;
}

function isEntry(x: unknown): x is ErrorEntry {
  if (!x || typeof x !== 'object') return false;
  const e = x as Record<string, unknown>;
  return typeof e.id === 'string' && typeof e.at === 'number' && typeof e.message === 'string'
    && (e.kind === 'crash' || e.kind === 'invariant' || e.kind === 'other') && typeof e.route === 'string';
}

function read(store: KeyValueStore | undefined): ErrorEntry[] | undefined {
  if (!store) return undefined;
  try {
    const raw = store.getItem(ERROR_LOG_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isEntry).map((e) => ({ ...e, count: typeof e.count === 'number' && e.count >= 1 ? e.count : 1 })).slice(-ERROR_LOG_MAX);
  } catch {
    // Corrupt or unreadable: start again rather than fail.
    return [];
  }
}

/**
 * The log over a key-value store (localStorage in the app). Without a store,
 * or when the store fails (private mode, quota), it keeps entries in memory
 * for this page load. It never throws: logging an error must not cause one.
 */
export function createErrorLog(store: KeyValueStore | undefined, env: ErrorLogEnv): ErrorLog {
  let cache: readonly ErrorEntry[] = read(store) ?? [];
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => {
    try { l(); } catch { /* a listener must not break logging */ }
  });

  const write = (next: ErrorEntry[]) => {
    cache = next;
    try {
      if (next.length) store?.setItem(ERROR_LOG_KEY, JSON.stringify(next));
      else store?.removeItem(ERROR_LOG_KEY);
    } catch {
      // Keep the in-memory copy.
    }
    emit();
  };

  return {
    entries: () => cache,
    add(input) {
      try {
        const now = env.now();
        const route = env.route();
        const message = scrubText(input.message || 'Unknown error', MAX_MESSAGE_CHARS);
        const stack = input.stack ? scrubText(input.stack, MAX_STACK_CHARS) : undefined;
        const detail = sanitizeDetail(input.detail);
        // Start from what is stored, so two tabs don't overwrite each other's entries.
        const current = [...(read(store) ?? cache)];
        const last = current[current.length - 1];
        if (last && last.kind === input.kind && last.message === message && last.route === route
          && now - (last.lastAt ?? last.at) <= REPEAT_WINDOW_MS) {
          const bumped: ErrorEntry = { ...last, count: last.count + 1, lastAt: now };
          current[current.length - 1] = bumped;
          write(current);
          return bumped;
        }
        const entry: ErrorEntry = {
          id: env.newId(),
          at: now,
          count: 1,
          kind: input.kind,
          message,
          ...(stack ? { stack } : {}),
          route,
          appVersion: env.appVersion,
          buildDate: env.buildDate,
          userAgent: truncate(env.userAgent(), 300),
          ...(detail && Object.keys(detail).length ? { detail } : {}),
        };
        current.push(entry);
        write(current.slice(-ERROR_LOG_MAX));
        return entry;
      } catch {
        return undefined;
      }
    },
    clear() {
      write([]);
    },
    refresh() {
      const next = read(store);
      if (next) {
        cache = next;
        emit();
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

// ---------------------------------------------------------------------------
// The report

export const KIND_LABEL: Record<ErrorKind, string> = {
  crash: 'Crash',
  invariant: 'Failed check',
  other: 'Error',
};

export interface ReportEnv {
  now: number;
  appVersion: string;
  buildDate: string;
  userAgent: string;
}

function iso(ts: number): string {
  return Number.isFinite(ts) ? new Date(ts).toISOString() : String(ts);
}

/** Plain-text report, newest entry first. This is exactly what the user sees before sharing. */
export function buildReport(entries: readonly ErrorEntry[], env: ReportEnv): string {
  const lines: string[] = [
    'Jim error report',
    `Created: ${iso(env.now)}`,
    `App: ${env.appVersion} (built ${env.buildDate})`,
    `Device: ${env.userAgent}`,
    `Entries: ${entries.length}${entries.length ? ' (newest first)' : ''}`,
    'Contains no workout data, exercise names or notes.',
  ];
  const newestFirst = [...entries].reverse();
  newestFirst.forEach((e, i) => {
    lines.push('', `#${i + 1} ${KIND_LABEL[e.kind]}, ${iso(e.at)}${e.count > 1 ? `, ${e.count} times until ${iso(e.lastAt ?? e.at)}` : ''}`);
    lines.push(`Route: ${e.route}`);
    lines.push(`Message: ${e.message}`);
    if (e.detail) lines.push(`Detail: ${Object.entries(e.detail).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    if (e.appVersion !== env.appVersion || e.buildDate !== env.buildDate) lines.push(`App: ${e.appVersion} (built ${e.buildDate})`);
    if (e.userAgent !== env.userAgent) lines.push(`Device: ${e.userAgent}`);
    if (e.stack) lines.push('Stack:', ...e.stack.split('\n').map((l) => `  ${l.trim()}`));
  });
  return `${lines.join('\n')}\n`;
}

/** mailto: link with the report as the body, cut to fit; Copy always has the full text. */
export function mailtoUrl(report: string, to = SUPPORT_EMAIL, maxBody = MAILTO_MAX_BODY_CHARS): string {
  const body = report.length <= maxBody
    ? report
    : `${report.slice(0, maxBody)}\n\n(Report cut short to fit in an email link. Use Copy report in Jim for the full text.)`;
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent('Jim error report')}&body=${encodeURIComponent(body)}`;
}
