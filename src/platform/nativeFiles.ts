// Native iPhone app only (loaded with import() when IS_NATIVE): files go out
// through the iOS share sheet (Save to Files, AirDrop, Mail...), because a web
// "download" link does nothing inside the app's web view.
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export type ShareResult = 'shared' | 'failed';

/** iOS reports a dismissed share sheet as an error; that is not a failure. */
export function isShareCancel(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /cancel/i.test(msg);
}

/** Write a temporary copy to the app's cache folder and open the share sheet for it. */
export async function shareNativeFile(filename: string, data: string, opts: { base64?: boolean; title?: string } = {}): Promise<ShareResult> {
  const { uri } = await Filesystem.writeFile({
    path: `share/${filename}`,
    data,
    directory: Directory.Cache,
    recursive: true,
    ...(opts.base64 ? {} : { encoding: Encoding.UTF8 }),
  });
  try {
    await Share.share({ title: opts.title ?? filename, files: [uri] });
  } catch (e) {
    if (!isShareCancel(e)) throw e;
  }
  return 'shared';
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
