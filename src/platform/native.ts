// Is Jim running inside the native iPhone app (Capacitor) or in a browser?
// Native-only code (files, share sheet, haptics, notifications, automatic
// backups) is loaded with dynamic import() behind this flag, so the web app
// never downloads it.
import { Capacitor } from '@capacitor/core';

export const IS_NATIVE: boolean = (() => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
})();
