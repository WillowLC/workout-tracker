import { describe, expect, it } from 'vitest';
import { formatDayRange, isoDay, isoToNoon, noteCategory, noteLabel, noteSegments, notedDays, notesInMonth, notesOn, orderRange, rangeLength, sanitizeDayNotes } from './dayNotes';
import type { DayNote } from './types';

const note = (id: string, from: string, to: string, createdAt = 0): DayNote => ({ id, from, to, text: id, createdAt, updatedAt: createdAt });

describe('day notes', () => {
  it('isoDay and isoToNoon round-trip local dates', () => {
    expect(isoDay(new Date(2026, 0, 5, 23, 30).getTime())).toBe('2026-01-05');
    expect(isoDay(isoToNoon('2026-03-29'))).toBe('2026-03-29');
    expect(new Date(isoToNoon('2026-12-09')).getHours()).toBe(12);
  });

  it('orders ranges and counts days across month ends', () => {
    expect(orderRange('2026-12-07', '2026-12-03')).toEqual(['2026-12-03', '2026-12-07']);
    expect(rangeLength('2026-11-28', '2026-12-02')).toBe(5);
    expect(rangeLength('2026-12-09', '2026-12-09')).toBe(1);
  });

  const notes = [note('flu', '2026-11-28', '2026-12-02', 2), note('trip', '2026-12-01', '2026-12-01', 1), note('old', '2026-10-01', '2026-10-03')];

  it('finds notes by day and by month', () => {
    expect(notesOn(notes, '2026-12-01').map((n) => n.id)).toEqual(['trip', 'flu']);
    expect(notesOn(notes, '2026-12-03')).toEqual([]);
    expect(notesInMonth(notes, 2026, 10).map((n) => n.id)).toEqual(['flu']);
    expect(notesInMonth(notes, 2026, 11).map((n) => n.id)).toEqual(['flu', 'trip']);
  });

  it('expands notes into covered days', () => {
    const days = notedDays(notes);
    expect([...days].sort()).toEqual(['2026-10-01', '2026-10-02', '2026-10-03', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  });

  it('formats ranges compactly, in the order of the locale', () => {
    // Intl uses thin and narrow no-break spaces, and ICU versions differ on
    // spacing around the range dash ("3–7 Dec" vs "3 – 7 Dec"): compare with
    // plain spaces and none around the dash.
    const f = (a: string, b: string, locale: string) => formatDayRange(a, b, 2026, locale).replace(/\s/g, ' ').replace(/ *– */g, '–');
    expect(f('2026-12-03', '2026-12-03', 'en-GB')).toBe('3 Dec');
    expect(f('2026-12-03', '2026-12-07', 'en-GB')).toBe('3–7 Dec');
    expect(f('2026-11-28', '2026-12-02', 'en-GB')).toBe('28 Nov–2 Dec');
    expect(f('2025-12-30', '2026-01-02', 'en-GB')).toBe('30 Dec 2025–2 Jan 2026');
    expect(f('2026-11-10', '2026-11-13', 'en-US')).toBe('Nov 10–13');
  });

  it('sanitizes untrusted notes', () => {
    expect(sanitizeDayNotes('x')).toEqual([]);
    const ok = sanitizeDayNotes([
      { id: 'a', from: '2026-12-07', to: '2026-12-03', text: 'sick', createdAt: 5 },
      { id: 'b', from: '2026-13-40', to: '2026-12-03', text: 'bad date' },
      { id: 'c', from: '2026-12-01', to: '2026-12-01', text: '   ' },
      null,
    ]);
    expect(ok).toEqual([{ id: 'a', from: '2026-12-03', to: '2026-12-07', text: 'sick', createdAt: 5, updatedAt: 5 }]);
  });

  it('keeps categories, and notes that are only a category (not "Other")', () => {
    const ok = sanitizeDayNotes([
      { id: 'a', from: '2026-12-01', to: '2026-12-01', text: '', category: 'holiday' },
      { id: 'b', from: '2026-12-01', to: '2026-12-01', text: '', category: 'other' },
      { id: 'c', from: '2026-12-01', to: '2026-12-01', text: 'Wedding', category: 'other' },
      { id: 'd', from: '2026-12-01', to: '2026-12-01', text: 'x', category: 'nonsense' },
    ]);
    expect(ok.map((n) => [n.id, n.category])).toEqual([['a', 'holiday'], ['c', 'other'], ['d', undefined]]);
  });

  it('labels notes by their own words, falling back to the category', () => {
    expect(noteLabel({ text: 'Flu, stayed in bed', category: 'sick' })).toBe('Flu, stayed in bed');
    expect(noteLabel({ text: '  ', category: 'travel' })).toBe('Travelling');
    expect(noteCategory({ text: 'Busy at work' })).toBe('work');
    expect(noteCategory({ text: 'Busy with stuff' })).toBeUndefined();
  });

  it('splits notes into per-week bar segments', () => {
    const week = [null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
    const segs = noteSegments(notes, week);
    expect(segs.map((s) => [s.note.id, s.start, s.end])).toEqual([['flu', 2, 3], ['trip', 2, 2]]);
    expect(noteSegments(notes, ['2026-12-07', null])).toEqual([]);
  });
});
