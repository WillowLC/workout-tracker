import { IS_NATIVE } from '../platform/native';

// In the iPhone app, real iOS haptics (Capacitor). Loaded once at startup so a
// tap can use it synchronously; until it has loaded the web fallbacks apply.
type HapticsModule = typeof import('@capacitor/haptics');
let native: HapticsModule | undefined;
if (IS_NATIVE) {
  import('@capacitor/haptics').then((m) => { native = m; }).catch(() => { /* web fallbacks */ });
}

/**
 * A short haptic tick (e.g. when a set is completed). Must be called from a
 * user gesture.
 * - Android / Chrome: the Vibration API.
 * - iOS (no Vibration API): toggling a native `<input type="checkbox" switch>`
 *   plays the system haptic on iOS 18+. Older iOS silently does nothing.
 */
export function haptic() {
  if (native) {
    native.Haptics.impact({ style: native.ImpactStyle.Light }).catch(() => {});
    return;
  }
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(12);
      return;
    }
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.appendChild(input);
    document.body.appendChild(label);
    label.click();
    label.remove();
  } catch {
    /* haptics unsupported */
  }
}

// Rest timer alarm (Phase 6). iOS only lets audio start inside a user gesture,
// so primeAudio() runs on the check-off tap (and the header's timer buttons);
// the beep at zero then plays through the already running context.
let audio: AudioContext | undefined;

export function primeAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    audio ??= new AC();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    /* audio unsupported */
  }
}

function beep() {
  if (!audio || audio.state !== 'running') return;
  const t0 = audio.currentTime;
  for (const [i, f] of [880, 880, 1320].entries()) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = f;
    osc.connect(gain);
    gain.connect(audio.destination);
    const start = t0 + i * 0.22;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.3, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
    osc.start(start);
    osc.stop(start + 0.2);
  }
}

/**
 * Rest is over: vibrate (Android), the haptic switch workaround (iOS, which
 * may stay silent outside a tap), and a short beep if sound is on.
 */
export function restFinishedAlert({ sound }: { sound: boolean }) {
  if (native) {
    native.Haptics.notification({ type: native.NotificationType.Success }).catch(() => {});
  } else {
    try {
      if (typeof navigator.vibrate === 'function') navigator.vibrate([200, 100, 200]);
      else haptic();
    } catch {
      /* haptics unsupported */
    }
  }
  if (sound) {
    try {
      beep();
    } catch {
      /* audio unsupported */
    }
  }
}
