// Select a range of calendar days by dragging across them. Cells carry
// `data-day="YYYY-MM-DD"` (see Calendar.tsx).
//
// Mouse: press and drag to another day. Touch: hold a day for a moment (so a
// normal swipe still scrolls), then drag. While selecting, page scrolling is
// blocked and the page scrolls itself when the finger nears the top or bottom.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { orderRange } from '../domain/dayNotes';

const HOLD_MS = 400;
const MOVE_SLOP = 10;
/** Edge zones that scroll the page while selecting (below the sticky header, above the tab bar). */
const TOP_ZONE = 150;
const BOTTOM_ZONE = 140;

interface Gesture {
  anchor: string;
  end: string;
  active: boolean;
  touch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  timer?: number;
  raf?: number;
}

function dayAt(x: number, y: number): string | undefined {
  return document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-day]')?.dataset.day;
}

export function useDayRangeDrag(onDone: (from: string, to: string) => void) {
  const [range, setRange] = useState<[string, string] | null>(null);
  const g = useRef<Gesture | null>(null);
  const suppressUntil = useRef(0);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const stop = useCallback(() => {
    const st = g.current;
    if (st?.timer) clearTimeout(st.timer);
    if (st?.raf) cancelAnimationFrame(st.raf);
    g.current = null;
  }, []);

  const track = useCallback((st: Gesture) => {
    const day = dayAt(st.x, st.y);
    if (day && day !== st.end) {
      st.end = day;
      setRange(orderRange(st.anchor, day));
    }
  }, []);

  const begin = useCallback(
    (st: Gesture) => {
      st.active = true;
      setRange(orderRange(st.anchor, st.end));
      if (st.touch) navigator.vibrate?.(10);
      const tick = () => {
        if (g.current !== st) return;
        const h = window.innerHeight;
        const dy = st.y < TOP_ZONE ? -Math.min(18, (TOP_ZONE - st.y) / 5 + 2) : st.y > h - BOTTOM_ZONE ? Math.min(18, (st.y - (h - BOTTOM_ZONE)) / 5 + 2) : 0;
        if (dy) {
          window.scrollBy(0, dy);
          track(st);
        }
        st.raf = requestAnimationFrame(tick);
      };
      st.raf = requestAnimationFrame(tick);
    },
    [track],
  );

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const st = g.current;
      if (!st) return;
      st.x = e.clientX;
      st.y = e.clientY;
      if (st.active) return track(st);
      if (st.touch) {
        // Moving before the hold finishes means the user is scrolling.
        if (Math.hypot(e.clientX - st.startX, e.clientY - st.startY) > MOVE_SLOP) stop();
        return;
      }
      const day = dayAt(e.clientX, e.clientY);
      if (day && day !== st.anchor) {
        st.end = day;
        begin(st);
      }
    };
    const up = () => {
      const st = g.current;
      stop();
      if (!st?.active) return;
      suppressUntil.current = Date.now() + 500;
      setRange(null);
      const [from, to] = orderRange(st.anchor, st.end);
      doneRef.current(from, to);
    };
    const cancel = () => {
      if (g.current?.active) setRange(null);
      stop();
    };
    // Must be non-passive so a selecting finger doesn't scroll the page.
    const touchMove = (e: TouchEvent) => {
      if (g.current?.active && e.cancelable) e.preventDefault();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('touchmove', touchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', touchMove);
      stop();
    };
  }, [begin, stop, track]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      const day = (e.target as Element).closest<HTMLElement>('[data-day]')?.dataset.day;
      if (!day) return;
      stop();
      const touch = e.pointerType !== 'mouse';
      const st: Gesture = { anchor: day, end: day, active: false, touch, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY };
      g.current = st;
      if (touch) st.timer = window.setTimeout(() => g.current === st && begin(st), HOLD_MS);
      else e.preventDefault(); // no text selection while dragging with a mouse
    },
    [begin, stop],
  );

  return {
    /** The range being dragged, ordered, or null. */
    range,
    /** Spread onto the element holding the day cells. */
    bind: {
      onPointerDown,
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    },
    /** True right after a drag, when the trailing click should be ignored. */
    justDragged: () => Date.now() < suppressUntil.current,
  };
}
