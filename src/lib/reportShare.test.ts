import { describe, expect, it, vi } from 'vitest';
import { copyReport, SHARE_AS_FILE_ABOVE_CHARS, SHARE_MESSAGE, shareReport } from './reportShare';
import { hasEmoji } from './noEmoji';

const abort = () => Promise.reject(new DOMException('cancelled', 'AbortError'));
const notAllowed = () => Promise.reject(new DOMException('no', 'NotAllowedError'));

describe('share report', () => {
  it('shares short reports as text', async () => {
    const share = vi.fn(() => Promise.resolve());
    expect(await shareReport('report', { share })).toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: 'Jim error report', text: 'report' });
  });

  it('shares very long reports as a .txt file when files can be shared', async () => {
    const share = vi.fn((_d: ShareData) => Promise.resolve());
    const file = { name: 'f.txt' } as File;
    const long = 'z'.repeat(SHARE_AS_FILE_ABOVE_CHARS + 1);
    await shareReport(long, { share, canShare: () => true, makeFile: (_t, name) => (expect(name).toMatch(/^jim-error-report-\d{4}-\d{2}-\d{2}\.txt$/), file) });
    expect(share.mock.calls[0][0]).toEqual({ title: 'Jim error report', files: [file] });
    await shareReport(long, { share, canShare: () => false, makeFile: () => file });
    expect(share.mock.calls[1][0]).toEqual({ title: 'Jim error report', text: long });
  });

  it('treats closing the share sheet as cancelled, not as a failure', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    expect(await shareReport('r', { share: abort, writeText })).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('falls back to copy, then to legacy copy, then to mailto', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    expect(await shareReport('r', { share: notAllowed, writeText })).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('r');

    expect(await shareReport('r', { writeText: () => Promise.reject(new Error('denied')), legacyCopy: () => true })).toBe('copied');

    const openUrl = vi.fn();
    expect(await shareReport('hello report', { writeText: () => Promise.reject(new Error('denied')), legacyCopy: () => false, openUrl })).toBe('emailed');
    expect(openUrl.mock.calls[0][0]).toMatch(/^mailto:\?subject=Jim%20error%20report&body=hello%20report$/);

    expect(await shareReport('r', {})).toBe('failed');
    expect(await shareReport('r', { openUrl: () => { throw new Error('blocked'); } })).toBe('failed');
  });

  it('copy reports whether it worked', async () => {
    expect(await copyReport('r', { writeText: () => Promise.resolve() })).toBe(true);
    expect(await copyReport('r', { writeText: () => Promise.reject(new Error('x')) })).toBe(false);
    expect(await copyReport('r', {})).toBe(false);
  });

  it('every outcome has a plain message', () => {
    for (const m of Object.values(SHARE_MESSAGE)) {
      expect(m.length).toBeGreaterThan(5);
      expect(hasEmoji(m)).toBe(false);
    }
  });
});
