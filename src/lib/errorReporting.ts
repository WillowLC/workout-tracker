// Wires the error log into the app: the app-wide log instance, the global
// error and unhandledrejection handlers, and the invariant reporter (so the
// Phase 0 e1RM display guard and the analysis guardItem land in the log).
import { useSyncExternalStore } from 'react';
import { newId } from '../domain/ids';
import { setInvariantReporter } from './invariants';
import { buildReport, createErrorLog, describeThrown, sanitizeRoute, type ErrorEntry, type ErrorLog, type KeyValueStore } from './errorLog';

function browserStore(): KeyValueStore | undefined {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : undefined;
  } catch {
    // Some private modes throw on access.
    return undefined;
  }
}

const BASE = import.meta.env.BASE_URL ?? '/';

export const errorLog: ErrorLog = createErrorLog(browserStore(), {
  now: () => Date.now(),
  route: () => (typeof location !== 'undefined' ? sanitizeRoute(location.pathname, BASE) : '/'),
  appVersion: __APP_VERSION__,
  buildDate: __BUILD_DATE__,
  userAgent: () => (typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown'),
  newId,
});

/** Browser noise that is not a fault in Jim. */
export function isIgnorableError(message: string): boolean {
  return /ResizeObserver loop (limit exceeded|completed with undelivered notifications)/.test(message);
}

/** Log something thrown, e.g. from an error boundary. Never throws. */
export function logThrown(log: ErrorLog, kind: 'crash' | 'other', e: unknown, extraStack?: string): ErrorEntry | undefined {
  const { message, stack } = describeThrown(e);
  if (isIgnorableError(message)) return undefined;
  return log.add({ kind, message, stack: [stack, extraStack].filter(Boolean).join('\n') || undefined });
}

/** Errors already logged by a boundary, so the same object isn't logged twice (StrictMode, re-renders). */
const loggedCrashes = new WeakSet<object>();

export function logCrash(e: unknown, componentStack?: string, log: ErrorLog = errorLog): void {
  if (e && typeof e === 'object') {
    if (loggedCrashes.has(e)) return;
    loggedCrashes.add(e);
  }
  logThrown(log, 'crash', e, componentStack ? `Component stack:${componentStack}` : undefined);
}

/** Route invariant failures into a log. Returns a function that unregisters. */
export function connectInvariants(log: ErrorLog): () => void {
  return setInvariantReporter((f) => {
    log.add({ kind: 'invariant', message: `${f.check} in ${f.where}`, detail: f.detail });
  });
}

let installed: (() => void) | undefined;

/** Call once at startup, before the first render. */
export function installErrorReporting(log: ErrorLog = errorLog): () => void {
  if (installed) return installed;
  const offInvariants = connectInvariants(log);
  const onError = (ev: ErrorEvent) => {
    if (ev.error && typeof ev.error === 'object' && loggedCrashes.has(ev.error)) return;
    if (ev.error !== undefined && ev.error !== null) logThrown(log, 'other', ev.error);
    else if (!isIgnorableError(ev.message ?? '')) log.add({ kind: 'other', message: ev.message || 'Script error', stack: ev.filename ? `at ${ev.filename}:${ev.lineno}:${ev.colno}` : undefined });
  };
  const onRejection = (ev: PromiseRejectionEvent) => {
    const r = describeThrown(ev.reason);
    log.add({ kind: 'other', message: `Unhandled promise rejection: ${r.message}`, stack: r.stack });
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === null || ev.key.startsWith('jim.errorLog')) log.refresh();
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('storage', onStorage);
  installed = () => {
    offInvariants();
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    window.removeEventListener('storage', onStorage);
    installed = undefined;
  };
  return installed;
}

/** The current report text for the app-wide log. */
export function currentReport(entries: readonly ErrorEntry[] = errorLog.entries()): string {
  return buildReport(entries, {
    now: Date.now(),
    appVersion: __APP_VERSION__,
    buildDate: __BUILD_DATE__,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
  });
}

/** Live entries of the app-wide log (oldest first). */
export function useErrorLog(log: ErrorLog = errorLog): readonly ErrorEntry[] {
  return useSyncExternalStore(log.subscribe, log.entries, log.entries);
}
