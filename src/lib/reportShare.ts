// Sharing an error report: Web Share (text, or a .txt file when the text is
// very long), falling back to copying, and then to a mailto: link.
// Browser APIs are passed in so the fallback chain can be tested in Node.
import { mailtoUrl } from './errorLog';
import { dateStamp } from './files';

export type ShareOutcome = 'shared' | 'cancelled' | 'copied' | 'emailed' | 'failed';

export interface ShareDeps {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  writeText?: (text: string) => Promise<void>;
  /** Last-resort copy via a hidden textarea; returns false when it didn't work. */
  legacyCopy?: (text: string) => boolean;
  openUrl?: (url: string) => void;
  makeFile?: (text: string, name: string) => File | undefined;
}

/** Above this, a share sheet gets a .txt file instead of a wall of text (when files can be shared). */
export const SHARE_AS_FILE_ABOVE_CHARS = 20_000;

export function browserShareDeps(): ShareDeps {
  if (typeof window === 'undefined') return {};
  const nav = window.navigator;
  return {
    share: nav.share ? (d) => nav.share(d) : undefined,
    canShare: nav.canShare ? (d) => nav.canShare(d) : undefined,
    writeText: nav.clipboard?.writeText ? (t) => nav.clipboard.writeText(t) : undefined,
    legacyCopy: (text) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    },
    openUrl: (url) => {
      window.location.href = url;
    },
    makeFile: (text, name) => {
      try {
        return new File([text], name, { type: 'text/plain' });
      } catch {
        return undefined;
      }
    },
  };
}

export async function copyReport(text: string, deps: ShareDeps = browserShareDeps()): Promise<boolean> {
  if (deps.writeText) {
    try {
      await deps.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy path (e.g. clipboard permission denied).
    }
  }
  return deps.legacyCopy?.(text) ?? false;
}

export async function shareReport(text: string, deps: ShareDeps = browserShareDeps()): Promise<ShareOutcome> {
  if (deps.share) {
    let data: ShareData = { title: 'Jim error report', text };
    if (text.length > SHARE_AS_FILE_ABOVE_CHARS) {
      const file = deps.makeFile?.(text, `jim-error-report-${dateStamp()}.txt`);
      if (file && deps.canShare?.({ files: [file] })) data = { title: 'Jim error report', files: [file] };
    }
    try {
      await deps.share(data);
      return 'shared';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
      // Not allowed or failed: fall back.
    }
  }
  if (await copyReport(text, deps)) return 'copied';
  if (deps.openUrl) {
    try {
      deps.openUrl(mailtoUrl(text));
      return 'emailed';
    } catch {
      // fall through
    }
  }
  return 'failed';
}

/** Short status line for each outcome, shown after Share or Copy. */
export const SHARE_MESSAGE: Record<ShareOutcome, string> = {
  shared: 'Report shared.',
  cancelled: 'Sharing cancelled.',
  copied: 'Report copied. Paste it into a message or email.',
  emailed: 'Opening your mail app with the report.',
  failed: 'Could not share or copy. Select the report text and copy it by hand.',
};
