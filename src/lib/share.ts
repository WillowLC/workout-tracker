// Export a DOM element (a recap card) as a PNG, fully offline.
import { dateStamp } from './files';
import { IS_NATIVE } from '../platform/native';

/** Mobile browsers cap canvas size (iOS: about 16.7M pixels, 16,384 px a side). */
const MAX_CANVAS_PIXELS = 16_000_000;
const MAX_CANVAS_SIDE = 16_000;

/** Highest pixel ratio, up to `wanted`, that keeps a w × h element inside the canvas limits. */
export function safePixelRatio(w: number, h: number, wanted = 2): number {
  if (w <= 0 || h <= 0) return wanted;
  return Math.max(0.5, Math.min(wanted, Math.sqrt(MAX_CANVAS_PIXELS / (w * h)), MAX_CANVAS_SIDE / Math.max(w, h)));
}

export async function shareElementAsPng(el: HTMLElement, name: string, opts: { backgroundColor?: string } = {}): Promise<'shared' | 'downloaded' | 'failed'> {
  try {
    const { toBlob } = await import('html-to-image');
    const bg = opts.backgroundColor ?? getComputedStyle(document.body).backgroundColor;
    const pixelRatio = safePixelRatio(el.scrollWidth, el.scrollHeight);
    const blob = await toBlob(el, { pixelRatio, backgroundColor: bg, cacheBust: true });
    if (!blob) return 'failed';
    const filename = `${name}-${dateStamp()}.png`;
    if (IS_NATIVE) {
      // The iPhone app: the iOS share sheet via a temporary file (Web Share with files is unreliable in the web view).
      const { blobToBase64, shareNativeFile } = await import('../platform/nativeFiles');
      return await shareNativeFile(filename, await blobToBase64(blob), { base64: true, title: 'Jim recap' });
    }
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Jim recap' });
        return 'shared';
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return 'shared';
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
