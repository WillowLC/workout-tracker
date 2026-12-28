// Each page keeps its own scroll position. The app scrolls the window, which
// every page shares, so without this a page opens wherever the last one was
// left. Positions are kept per path for this visit (a reload starts fresh): a
// page seen before opens where it was left, a new one at the top.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const saved = new Map<string, number>();

/** Whether this page was scrolled before in this visit. Pages with their own opening position (Calendar) use it only the first time. */
export function hasSavedScroll(pathname: string): boolean {
  return saved.has(pathname);
}

/** Content that loads a moment later (lazy screens, charts) may make the page too short at first: keep trying this long. */
const RETRY_MS = 1000;

/**
 * Render before the page (before <Outlet />): its layout effect then runs
 * before the page's own, so a page can still choose where it opens.
 */
export function PageScrollKeeper() {
  const { pathname } = useLocation();
  const current = useRef(pathname);

  useEffect(() => {
    const onScroll = () => saved.set(current.current, window.scrollY);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    if (current.current === pathname) return; // first render: the browser decides
    current.current = pathname;
    const target = saved.get(pathname) ?? 0;
    window.scrollTo(0, target);
    if (window.scrollY >= target - 1) return;
    // Too short for now: retry while content arrives, unless the person scrolls first.
    let frame = 0;
    const until = performance.now() + RETRY_MS;
    const stop = () => {
      cancelAnimationFrame(frame);
      for (const e of ['wheel', 'touchstart', 'keydown', 'mousedown'] as const) window.removeEventListener(e, stop);
    };
    for (const e of ['wheel', 'touchstart', 'keydown', 'mousedown'] as const) window.addEventListener(e, stop, { passive: true });
    const retry = () => {
      window.scrollTo(0, target);
      if (window.scrollY >= target - 1 || performance.now() > until) stop();
      else frame = requestAnimationFrame(retry);
    };
    frame = requestAnimationFrame(retry);
    return stop;
  }, [pathname]);

  return null;
}
