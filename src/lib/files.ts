import { IS_NATIVE } from '../platform/native';

/** Browser: download the file. */
export function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Hand a file to the user: a download in the browser, the share sheet in the
 * iPhone app (where downloads don't work). Throws if the native write fails.
 */
export async function saveFile(filename: string, content: string, mime: string): Promise<void> {
  if (!IS_NATIVE) {
    downloadFile(filename, content, mime);
    return;
  }
  const { shareNativeFile } = await import('../platform/nativeFiles');
  await shareNativeFile(filename, content);
}

export function readFileText(file: File): Promise<string> {
  return file.text();
}

export function dateStamp(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}
