import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The text with the magnitude letter of a compact number ("110.9k kg",
 * "1.24M kg") in the accent colour, so big numbers pop.
 */
export function Magnitude({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const re = /(\d)([kM])(?=\s|$)/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const at = m.index + 1;
    out.push(text.slice(last, at), <span key={at} data-magnitude className="text-accent">{m[2]}</span>);
    last = at + 1;
  }
  if (!out.length) return <>{text}</>;
  out.push(text.slice(last));
  return <>{out}</>;
}

// "1,128", "110.9k kg", "+22.4%": prefix, number, suffix. Only a suffix
// without digits counts ("9h 46m" and "4/4" are shown as they are).
const NUM = /^([^\d]*?)(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(\D*)$/;

/** The text with its number at `p` (0..1) of the way from zero, formatted like the original. */
export function countUpFrame(text: string, p: number): string {
  const m = NUM.exec(text);
  if (!m) return text;
  const [, pre, num, post] = m;
  const decimals = (num.split('.')[1] ?? '').length;
  const v = parseFloat(num.replace(/,/g, '')) * p;
  const body = num.includes(',')
    ? v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : v.toFixed(decimals);
  return pre + body + post;
}

export const canCountUp = (text: string) => NUM.test(text);

/**
 * A number that counts up from zero each time its recap story card becomes
 * the active one. Outside a story card (the share poster), or with reduced
 * motion, it is plain text.
 */
export function CountUp({ text, ms = 900 }: { text: string; ms?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(text);
  useEffect(() => {
    setShown(text);
    const el = ref.current;
    const slide = el?.closest('[data-story-slide]');
    if (!el || !slide || !canCountUp(text) || el.closest('.wrap-static') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const run = () => {
      cancelAnimationFrame(raf);
      const t0 = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / ms);
        setShown(p < 1 ? countUpFrame(text, 1 - Math.pow(1 - p, 3)) : text);
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const watch = new MutationObserver(() => {
      if (slide.hasAttribute('data-active')) run();
    });
    watch.observe(slide, { attributes: true, attributeFilter: ['data-active'] });
    if (slide.hasAttribute('data-active')) run();
    return () => {
      watch.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [text, ms]);
  return (
    <>
      <span ref={ref} aria-hidden><Magnitude text={shown} /></span>
      <span className="sr-only">{text}</span>
    </>
  );
}
