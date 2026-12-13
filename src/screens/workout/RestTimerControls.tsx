// Wiring for the rest timer (Phase 6). Each piece ticks on its own, so the
// countdown re-renders only itself, never the workout cards.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Exercise, Settings, Workout } from '../../domain/types';
import {
  canShorten, manualRestSeconds, overrunSec, remainingSec, restPhase, restProgress, shouldAlarm,
  REST_ADJUST_SEC, type RestTimer,
} from '../../domain/restTimer';
import { useAppStore } from '../../store/appStore';
import { useUiStore } from '../../store/uiStore';
import { useRestTimerStore } from '../../store/restTimerStore';
import { useNow } from '../../lib/useNow';
import { primeAudio, restFinishedAlert } from '../../lib/feedback';
import { RestStartButton, RestTimerStrip, restStatusText } from '../../components/RestTimer';

/** The running timer for the active workout, or null (also null whenever the setting is off). */
export function useActiveRestTimer(): RestTimer | null {
  const on = useAppStore((s) => s.settings.restTimer);
  const activeId = useAppStore((s) => s.active?.id);
  const timer = useRestTimerStore((s) => s.timer);
  return on && timer && timer.workoutId === activeId ? timer : null;
}

const TICK_MS = 250;

/**
 * The tick's time, never earlier than the timer's start: just after a start,
 * the last tick can be from before it (it would read 0:31 for a 0:30 rest).
 */
const clockFor = (t: RestTimer | null, tick: number) => (t ? Math.max(tick, t.startedAt) : tick);

/** Header button to start a rest by hand. Hidden while one is shown. */
export function RestStartControl({ workout, exMap, settings }: { workout: Workout; exMap: Map<string, Exercise>; settings: Settings }) {
  const timer = useActiveRestTimer();
  const start = useRestTimerStore((s) => s.start);
  const now = clockFor(timer, useNow(1000, !!timer));
  if (!settings.restTimer || workout.backfillFrom !== undefined) return null;
  if (timer && restPhase(timer, now) !== 'expired') return null;
  const { sec, exerciseId } = manualRestSeconds(workout, exMap, settings);
  return (
    <RestStartButton sec={sec} onClick={() => {
      if (settings.restSound) primeAudio();
      start(Date.now(), sec, { workoutId: workout.id, exerciseId });
    }} />
  );
}

// Scroll anchoring (Chrome, Firefox) keeps the sets still when the strip
// appears above them; elsewhere (Safari) the page is scrolled by hand.
const nativeAnchoring = () => typeof CSS !== 'undefined' && !!CSS.supports?.('overflow-anchor', 'auto');

/** The strip under the header: countdown, ±15 s, Skip; then "Rest ended 0:40 ago". */
export function RestStripControl() {
  const timer = useActiveRestTimer();
  const { adjust, clear, restore } = useRestTimerStore();
  const sound = useAppStore((s) => s.settings.restSound);
  const showToast = useUiStore((s) => s.showToast);
  const now = clockFor(timer, useNow(TICK_MS, !!timer));
  const phase = timer ? restPhase(timer, now) : 'expired';
  const shown = !!timer && phase !== 'expired';
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!shown || nativeAnchoring()) return;
    const h = ref.current?.offsetHeight ?? 0;
    // Absolute targets: when the strip goes, the browser may already have
    // clamped the scroll (shorter page), so a relative scroll would double up.
    let y = window.scrollY;
    if (y > 0) window.scrollTo(0, (y += h));
    const track = () => { y = window.scrollY; };
    window.addEventListener('scroll', track, { passive: true });
    return () => {
      window.removeEventListener('scroll', track);
      if (y > 0) window.scrollTo(0, Math.max(0, y - h));
    };
  }, [shown]);

  if (!timer || !shown) return null;
  const t = timer;
  const tap = () => { if (sound) primeAudio(); };
  return (
    <div ref={ref} className="px-4 pb-2 max-w-2xl mx-auto">
      <RestTimerStrip
        phase={phase}
        remainingSec={remainingSec(t, now)}
        overrunSec={overrunSec(t, now)}
        progress={restProgress(t, now)}
        canShorten={canShorten(t, now)}
        onMinus={() => { tap(); adjust(-REST_ADJUST_SEC, Date.now()); }}
        onPlus={() => { tap(); adjust(REST_ADJUST_SEC, Date.now()); }}
        onSkip={() => { clear(); showToast('Rest skipped', () => restore(t)); }}
        onDismiss={clear}
      />
    </div>
  );
}

/** "Rest 1:32" for the ResumeBar on other tabs; undefined when there is nothing to show. */
export function useRestStatus(): string | undefined {
  const timer = useActiveRestTimer();
  const now = clockFor(timer, useNow(TICK_MS, !!timer));
  if (!timer) return undefined;
  return restStatusText(restPhase(timer, now), remainingSec(timer, now), overrunSec(timer, now));
}

/**
 * Mounted once for the whole app: sounds the alarm at zero on any screen, and
 * drops the timer when its workout ends or the setting is switched off.
 */
export function RestTimerKeeper() {
  const on = useAppStore((s) => s.settings.restTimer);
  const sound = useAppStore((s) => s.settings.restSound);
  const activeId = useAppStore((s) => s.active?.id);
  const timer = useRestTimerStore((s) => s.timer);
  const clear = useRestTimerStore((s) => s.clear);

  useEffect(() => {
    if (timer && (!on || timer.workoutId !== activeId)) clear();
  }, [timer, on, activeId, clear]);

  const soundRef = useRef(sound);
  soundRef.current = sound;
  useEffect(() => {
    if (!timer || !on || timer.workoutId !== activeId) return;
    const wait = timer.endAt - Date.now();
    if (wait < -1000) return; // already over (a reload, or back from the background): no alarm
    const id = setTimeout(() => {
      if (shouldAlarm(timer, Date.now(), document.visibilityState === 'visible')) restFinishedAlert({ sound: soundRef.current });
    }, Math.max(0, wait));
    return () => clearTimeout(id);
  }, [timer, on, activeId]);

  return null;
}
