import { describe, expect, it } from 'vitest';
import {
  buildReport, createErrorLog, describeThrown, ERROR_LOG_KEY, ERROR_LOG_MAX, mailtoUrl, MAILTO_MAX_BODY_CHARS, MAX_MESSAGE_CHARS,
  REPEAT_WINDOW_MS, sanitizeDetail, sanitizeRoute, scrubText, type ErrorLogEnv, type KeyValueStore,
} from './errorLog';
import { hasEmoji } from './noEmoji';

class MemStore implements KeyValueStore {
  data = new Map<string, string>();
  failWrites = false;
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) {
    if (this.failWrites) throw new DOMException('quota', 'QuotaExceededError');
    this.data.set(k, v);
  }
  removeItem(k: string) { this.data.delete(k); }
}

function env(over: Partial<ErrorLogEnv> & { clock?: { t: number } } = {}): ErrorLogEnv {
  const clock = over.clock ?? { t: Date.UTC(2026, 11, 13, 10) };
  let n = 0;
  return {
    now: () => clock.t,
    route: () => '/workout',
    appVersion: '1.1.0',
    buildDate: '2026-12-13T00:00:00.000Z',
    userAgent: () => 'TestAgent/1.0',
    newId: () => `id-${++n}`,
    ...over,
  };
}

describe('error log ring buffer', () => {
  it('keeps the last 50 entries, oldest dropped first', () => {
    const clock = { t: 0 };
    const log = createErrorLog(new MemStore(), env({ clock }));
    for (let i = 0; i < 120; i++) {
      clock.t += REPEAT_WINDOW_MS + 1;
      log.add({ kind: 'other', message: `error ${i}` });
    }
    const e = log.entries();
    expect(e).toHaveLength(ERROR_LOG_MAX);
    expect(e[0].message).toBe('error 70');
    expect(e[e.length - 1].message).toBe('error 119');
  });

  it('records every field the report needs', () => {
    const log = createErrorLog(new MemStore(), env());
    const entry = log.add({ kind: 'crash', message: 'TypeError: x is undefined', stack: 'at A (a.js:1:2)' })!;
    expect(entry).toMatchObject({
      kind: 'crash', message: 'TypeError: x is undefined', stack: 'at A (a.js:1:2)', route: '/workout',
      appVersion: '1.1.0', buildDate: '2026-12-13T00:00:00.000Z', userAgent: 'TestAgent/1.0', count: 1, at: Date.UTC(2026, 11, 13, 10),
    });
  });

  it('survives a reload (persists to the store) and clear empties both', () => {
    const store = new MemStore();
    const a = createErrorLog(store, env());
    a.add({ kind: 'other', message: 'one' });
    a.add({ kind: 'invariant', message: 'two' });
    const b = createErrorLog(store, env());
    expect(b.entries().map((e) => e.message)).toEqual(['one', 'two']);
    b.clear();
    expect(b.entries()).toEqual([]);
    expect(store.getItem(ERROR_LOG_KEY)).toBeNull();
  });

  it('collapses the same error from the same place within a minute', () => {
    const clock = { t: 1_000_000 };
    const log = createErrorLog(new MemStore(), env({ clock }));
    log.add({ kind: 'other', message: 'loop' });
    clock.t += 10_000;
    log.add({ kind: 'other', message: 'loop' });
    clock.t += 50_000;
    log.add({ kind: 'other', message: 'loop' }); // within a minute of the last repeat
    expect(log.entries()).toHaveLength(1);
    expect(log.entries()[0]).toMatchObject({ count: 3, at: 1_000_000, lastAt: 1_060_000 });
    clock.t += REPEAT_WINDOW_MS + 1;
    log.add({ kind: 'other', message: 'loop' });
    log.add({ kind: 'crash', message: 'loop' });
    expect(log.entries().map((e) => e.count)).toEqual([3, 1, 1]);
  });

  it('starts empty from corrupt or foreign data and never throws', () => {
    for (const raw of ['not json', '{"a":1}', '[1, null, {"id": 3}]', JSON.stringify([{ id: 'x', at: 1, kind: 'weird', message: 'm', route: '/' }])]) {
      const store = new MemStore();
      store.setItem(ERROR_LOG_KEY, raw);
      const log = createErrorLog(store, env());
      expect(log.entries()).toEqual([]);
      log.add({ kind: 'other', message: 'after' });
      expect(createErrorLog(store, env()).entries().map((e) => e.message)).toEqual(['after']);
    }
  });

  it('keeps working in memory when storage is full, missing or throws', () => {
    const store = new MemStore();
    store.failWrites = true;
    const full = createErrorLog(store, env());
    expect(() => full.add({ kind: 'other', message: 'kept' })).not.toThrow();
    expect(full.entries().map((e) => e.message)).toEqual(['kept']);

    const none = createErrorLog(undefined, env());
    none.add({ kind: 'other', message: 'memory only' });
    expect(none.entries()).toHaveLength(1);

    const broken = createErrorLog({ getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => {} }, env());
    expect(broken.add({ kind: 'other', message: 'still' })?.message).toBe('still');
    expect(createErrorLog(new MemStore(), env({ route: () => { throw new Error('no route'); } })).add({ kind: 'other', message: 'x' })).toBeUndefined();
  });

  it('merges with entries another tab wrote', () => {
    const store = new MemStore();
    const tab1 = createErrorLog(store, env());
    const tab2 = createErrorLog(store, env({ newId: () => `t2-${Math.random()}` }));
    tab1.add({ kind: 'other', message: 'from tab 1' });
    tab2.add({ kind: 'other', message: 'from tab 2' });
    tab1.refresh();
    expect(tab1.entries().map((e) => e.message)).toEqual(['from tab 1', 'from tab 2']);
  });

  it('notifies subscribers and returns a stable snapshot between changes', () => {
    const log = createErrorLog(new MemStore(), env());
    let calls = 0;
    const off = log.subscribe(() => calls++);
    const before = log.entries();
    expect(log.entries()).toBe(before);
    log.add({ kind: 'other', message: 'a' });
    expect(calls).toBe(1);
    expect(log.entries()).not.toBe(before);
    off();
    log.clear();
    expect(calls).toBe(1);
  });
});

describe('privacy: no workout data in the log', () => {
  it('scrubs quoted text from messages, keeping code identifiers', () => {
    let parseMessage = '';
    try {
      JSON.parse('Bench press heavy day');
    } catch (e) {
      parseMessage = describeThrown(e).message;
    }
    expect(parseMessage).toContain('Bench');
    const scrubbed = scrubText(parseMessage, 500);
    expect(scrubbed).not.toContain('Bench pres');
    expect(scrubText("TypeError: Cannot read properties of undefined (reading 'weight')", 500)).toBe("TypeError: Cannot read properties of undefined (reading 'weight')");
    expect(scrubText("Failed for 'My secret note'", 500)).toBe("Failed for '[text]'");
    expect(scrubText('Name `Pec deck` taken', 500)).toBe('Name `[text]` taken');
    expect(scrubText("can't find \"Sumo deadlift\" and won't retry", 500)).toBe("can't find \"[text]\" and won't retry");
    expect(scrubText('x'.repeat(900), MAX_MESSAGE_CHARS)).toHaveLength(MAX_MESSAGE_CHARS);
    expect(hasEmoji(scrubText('boom \u{1F4AA} done', 500))).toBe(false);
  });

  it('keeps only numbers, booleans and ID-like strings in details', () => {
    expect(sanitizeDetail({
      exerciseId: 'seed-lateral-raise', workoutId: '2b1d0c7e-4f7a-4f52-9a0e-6f1d2c3b4a59', valueKg: 11.2, ok: false,
      bad: NaN, inf: Infinity, missing: undefined, name: 'Bench Press (Barbell)', note: 'felt strong today', capital: 'Deadlift',
      nested: { a: 1 }, 'weird key!': 1,
    })).toEqual({
      exerciseId: 'seed-lateral-raise', workoutId: '2b1d0c7e-4f7a-4f52-9a0e-6f1d2c3b4a59', valueKg: 11.2, ok: false,
      bad: 'NaN', inf: 'Infinity', name: '[text]', note: '[text]', capital: '[text]', nested: '[text]',
    });
  });

  it('removes the base path, query, hash and typed path segments from routes', () => {
    expect(sanitizeRoute('/workout-tracker/history/abc-123/edit?x=1#y', '/workout-tracker/')).toBe('/history/abc-123/edit');
    expect(sanitizeRoute('/workout-tracker/', '/workout-tracker/')).toBe('/');
    expect(sanitizeRoute('/workout-tracker', '/workout-tracker/')).toBe('/');
    expect(sanitizeRoute('/folders/push', '/')).toBe('/folders/:name');
    expect(sanitizeRoute('/folders/My%20PPL%20split', '/')).toBe('/folders/:name');
    expect(sanitizeRoute('/exercises/seed-bench-press', '/')).toBe('/exercises/seed-bench-press');
    expect(sanitizeRoute('/somewhere/Some%20Text', '/')).toBe('/somewhere/:text');
    expect(sanitizeRoute('/bad/%E0%A4%A', '/')).toBe('/bad/:text');
  });

  it('a log fed user text in every field yields a report without it', () => {
    const secrets = ['Bayesian Curl Variation', 'knee hurt after squats', 'Push Pull Legs'];
    const log = createErrorLog(new MemStore(), env({ route: () => sanitizeRoute('/folders/Push%20Pull%20Legs', '/') }));
    let parse = '';
    try { JSON.parse(`${secrets[0]} ${secrets[1]}`); } catch (e) { parse = describeThrown(e).message; }
    log.add({ kind: 'other', message: parse });
    log.add({ kind: 'crash', message: `Error: could not save "${secrets[1]}"`, stack: `Error: could not save "${secrets[1]}"\n    at save (app.js:1:1)` });
    log.add({ kind: 'invariant', message: 'e1rm.below-heaviest in BestLine', detail: { exerciseName: secrets[0], valueKg: 10 } });
    const report = buildReport(log.entries(), { now: 0, appVersion: '1.1.0', buildDate: 'b', userAgent: 'u' });
    for (const s of secrets) {
      expect(report).not.toContain(s);
      expect(report).not.toContain(s.slice(0, 8));
    }
    expect(report).toContain('Route: /folders/:name');
  });
});

describe('describeThrown', () => {
  it('handles errors, strings and odd values', () => {
    expect(describeThrown(new TypeError('boom')).message).toBe('TypeError: boom');
    expect(describeThrown(new Error('x')).stack).toContain('Error: x');
    expect(describeThrown('plain').message).toBe('plain');
    expect(describeThrown(undefined).message).toBe('undefined');
    expect(describeThrown({ status: 500 }).message).toBe('Non-error value thrown: {"status":500}');
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(describeThrown(cyclic).message).toBe('Non-error value thrown');
  });
});

describe('report text', () => {
  const at = Date.UTC(2026, 11, 13, 9, 30);
  const reportEnv = { now: Date.UTC(2026, 11, 13, 10), appVersion: '1.2.0', buildDate: '2026-12-13T08:00:00.000Z', userAgent: 'UA-now' };

  it('lists entries newest first with everything needed to debug', () => {
    const report = buildReport([
      { id: 'a', at, count: 1, kind: 'invariant', message: 'e1rm.below-heaviest in BestLine', route: '/workout', appVersion: '1.2.0', buildDate: '2026-12-13T08:00:00.000Z', userAgent: 'UA-now', detail: { exerciseId: 'seed-lateral-raise', valueKg: 11.2 } },
      { id: 'b', at: at + 60_000, lastAt: at + 120_000, count: 3, kind: 'crash', message: 'TypeError: boom', stack: 'TypeError: boom\n    at X (x.js:1:1)', route: '/history', appVersion: '1.1.0', buildDate: '2026-12-01T00:00:00.000Z', userAgent: 'UA-old' },
    ], reportEnv);
    expect(report).toBe([
      'Jim error report',
      'Created: 2026-12-13T10:00:00.000Z',
      'App: 1.2.0 (built 2026-12-13T08:00:00.000Z)',
      'Device: UA-now',
      'Entries: 2 (newest first)',
      'Contains no workout data, exercise names or notes.',
      '',
      '#1 Crash, 2026-12-13T09:31:00.000Z, 3 times until 2026-12-13T09:32:00.000Z',
      'Route: /history',
      'Message: TypeError: boom',
      'App: 1.1.0 (built 2026-12-01T00:00:00.000Z)',
      'Device: UA-old',
      'Stack:',
      '  TypeError: boom',
      '  at X (x.js:1:1)',
      '',
      '#2 Failed check, 2026-12-13T09:30:00.000Z',
      'Route: /workout',
      'Message: e1rm.below-heaviest in BestLine',
      'Detail: exerciseId=seed-lateral-raise, valueKg=11.2',
      '',
    ].join('\n'));
  });

  it('an empty log still makes a valid report', () => {
    expect(buildReport([], reportEnv)).toContain('Entries: 0\n');
  });
});

describe('mailto fallback', () => {
  it('encodes the report and the placeholder recipient', () => {
    const url = mailtoUrl('Line 1\nA & B ?=', '');
    expect(url).toBe(`mailto:?subject=Jim%20error%20report&body=${encodeURIComponent('Line 1\nA & B ?=')}`);
    expect(mailtoUrl('x', 'help@example.com').startsWith('mailto:help%40example.com?')).toBe(true);
  });

  it('cuts a long report and says where the full text is', () => {
    const body = decodeURIComponent(mailtoUrl('y'.repeat(10_000), '').split('&body=')[1]);
    expect(body.length).toBeLessThan(MAILTO_MAX_BODY_CHARS + 200);
    expect(body).toContain('Use Copy report in Jim for the full text.');
  });
});
