import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createErrorLog, type ErrorLog } from './errorLog';
import { connectInvariants, currentReport, errorLog, installErrorReporting, isIgnorableError, logCrash } from './errorReporting';
import { reportInvariant } from './invariants';
import { e1rmForDisplay } from './e1rmDisplay';
import { guardItem } from './analysis';
import { buildBackup } from './backupActions';
import { useAppStore } from '../store/appStore';
import type { ExerciseRecords } from '../domain/records';

let seq = 0;
const memLog = (): ErrorLog => createErrorLog(undefined, {
  now: () => Date.UTC(2026, 11, 13) + ++seq * 120_000,
  route: () => '/test',
  appVersion: 't',
  buildDate: 't',
  userAgent: () => 'ua',
  newId: () => `id-${++seq}`,
});

describe('invariant failures reach the error log', () => {
  let log: ErrorLog;
  let off: () => void;
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    log = memLog();
    off = connectInvariants(log);
  });
  afterEach(() => {
    off();
    vi.restoreAllMocks();
  });

  it('logs reportInvariant calls with sanitised detail', () => {
    reportInvariant({ check: 'test.check', where: 'Somewhere', detail: { exerciseId: 'seed-x', valueKg: 1.5, name: 'Typed Name', run: seq } });
    expect(log.entries()).toHaveLength(1);
    expect(log.entries()[0]).toMatchObject({ kind: 'invariant', message: 'test.check in Somewhere', detail: { exerciseId: 'seed-x', valueKg: 1.5, name: '[text]' } });
  });

  it('the Phase 0 e1RM display guard logs and suppresses', () => {
    // A record whose best e1RM (11.2 kg) is below a weight lifted for 1+ reps (12 kg): the original bug.
    const rec: ExerciseRecords = {
      bestE1RM: 11.2,
      bestE1RMSet: { id: 's1', type: 'normal', weight: 8, reps: 12, completed: true },
      repMaxes: [{ reps: 1, weight: 12 }],
      sessionCount: 3,
    };
    expect(e1rmForDisplay(rec, 'weight_reps', 'BestLine', `seed-lateral-raise-${seq}`)).toBeUndefined();
    const all = log.entries();
    const e = all[all.length - 1];
    expect(e.kind).toBe('invariant');
    expect(e.message).toBe('e1rm.below-heaviest in BestLine');
    expect(e.detail).toMatchObject({ valueKg: 11.2, heaviestKg: 12, fromReps: 12, fromWeightKg: 8 });
  });

  it('the Phase 1 analysis guardItem logs every violation', () => {
    expect(guardItem('Insights.test', [
      { check: 'analysis.share-out-of-range', detail: { value: 1.4, run: seq } },
      { check: 'analysis.not-finite', detail: { value: NaN, run: seq } },
    ])).toBe(false);
    expect(log.entries().map((e) => e.message)).toEqual(['analysis.share-out-of-range in Insights.test', 'analysis.not-finite in Insights.test']);
    expect(log.entries()[1].detail?.value).toBe('NaN');
  });
});

describe('crashes', () => {
  it('logs a crash once per error object, with the component stack', () => {
    const log = memLog();
    const err = new TypeError('boom');
    logCrash(err, '\n    at SetRow\n    at ExerciseCard', log);
    logCrash(err, '\n    at SetRow', log);
    expect(log.entries()).toHaveLength(1);
    expect(log.entries()[0]).toMatchObject({ kind: 'crash', message: 'TypeError: boom' });
    expect(log.entries()[0].stack).toContain('Component stack:');
    expect(log.entries()[0].stack).toContain('at SetRow');
  });

  it('ignores browser ResizeObserver noise', () => {
    expect(isIgnorableError('ResizeObserver loop completed with undelivered notifications.')).toBe(true);
    expect(isIgnorableError('ResizeObserver loop limit exceeded')).toBe(true);
    expect(isIgnorableError('TypeError: x')).toBe(false);
  });
});

describe('global handlers', () => {
  const g = globalThis as unknown as { window?: EventTarget };
  let had: boolean;
  beforeEach(() => {
    had = 'window' in g;
    if (!had) g.window = new EventTarget();
  });
  afterEach(() => {
    if (!had) delete g.window;
  });

  it('logs window errors and unhandled rejections, and uninstalls cleanly', () => {
    const log = memLog();
    const uninstall = installErrorReporting(log);
    expect(installErrorReporting(log)).toBe(uninstall);
    window.dispatchEvent(Object.assign(new Event('error'), { error: new RangeError('bad range'), message: 'bad range' }));
    window.dispatchEvent(Object.assign(new Event('error'), { error: null, message: 'Script error.', filename: 'https://x/app.js', lineno: 3, colno: 9 }));
    window.dispatchEvent(Object.assign(new Event('error'), { error: null, message: 'ResizeObserver loop limit exceeded' }));
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new Error('db closed') }));
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: 'plain' }));
    expect(log.entries().map((e) => [e.kind, e.message])).toEqual([
      ['other', 'RangeError: bad range'],
      ['other', 'Script error.'],
      ['other', 'Unhandled promise rejection: Error: db closed'],
      ['other', 'Unhandled promise rejection: plain'],
    ]);
    expect(log.entries()[1].stack).toBe('at https://x/app.js:3:9');
    uninstall();
    window.dispatchEvent(Object.assign(new Event('error'), { error: new Error('after'), message: 'after' }));
    expect(log.entries()).toHaveLength(4);
  });

  it('does not log a crash twice when the browser also reports it', () => {
    const log = memLog();
    const uninstall = installErrorReporting(log);
    const err = new Error('render failed');
    logCrash(err, undefined, log);
    window.dispatchEvent(Object.assign(new Event('error'), { error: err, message: 'render failed' }));
    expect(log.entries()).toHaveLength(1);
    uninstall();
  });
});

describe('error log and backups', () => {
  it('is not part of a backup', () => {
    errorLog.add({ kind: 'other', message: 'marker-not-in-backup' });
    expect(currentReport()).toContain('marker-not-in-backup');
    const json = JSON.stringify(buildBackup(useAppStore.getState(), Date.now()));
    expect(json).not.toContain('marker-not-in-backup');
    expect(json).not.toContain('errorLog');
    errorLog.clear();
  });
});
