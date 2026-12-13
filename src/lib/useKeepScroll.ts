// Something appearing in the sticky workout header (the rest strip, the race
// line) pushes the sets down. Scroll anchoring (Chrome, Firefox) keeps them
// still; elsewhere (Safari) the page is scrolled by hand.
import { useLayoutEffect, type RefObject } from 'react';

const nativeAnchoring = () => typeof CSS !== 'undefined' && !!CSS.supports?.('overflow-anchor', 'auto');

/** While `shown`, scroll by the element's height so the content under the header stays where it was. */
export function useKeepScroll(shown: boolean, ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    if (!shown || nativeAnchoring()) return;
    const h = ref.current?.offsetHeight ?? 0;
    // Absolute targets: when the element goes, the browser may already have
    // clamped the scroll (shorter page), so a relative scroll would double up.
    let y = window.scrollY;
    if (y > 0) window.scrollTo(0, (y += h));
    const track = () => { y = window.scrollY; };
    window.addEventListener('scroll', track, { passive: true });
    return () => {
      window.removeEventListener('scroll', track);
      if (y > 0) window.scrollTo(0, Math.max(0, y - h));
    };
  }, [shown, ref]);
}
