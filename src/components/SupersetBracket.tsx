import type { ReactNode } from 'react';

// Static class lists so Tailwind can see them.
const BG = ['bg-ss1', 'bg-ss2', 'bg-ss3', 'bg-ss4'];
const TEXT = ['text-ss1', 'text-ss2', 'text-ss3', 'text-ss4'];

/** Groups adjacent exercises of one superset: a "SUPERSET A" label and a coloured bar down the left. */
export function SupersetBracket({ letter, colorIndex, children }: { letter: string; colorIndex: number; children: ReactNode }) {
  const i = colorIndex % 4;
  return (
    <section aria-label={`Superset ${letter}`} className="grid grid-cols-[14px_minmax(0,1fr)] gap-x-2 gap-y-2">
      <p className={`col-span-2 flex items-center gap-2 h-5 text-[11px] font-extrabold uppercase tracking-[.12em] ${TEXT[i]}`}>
        <SupersetTag letter={letter} colorIndex={colorIndex} />
        Superset {letter}
      </p>
      <div aria-hidden className={`w-1 justify-self-center rounded-sm ${BG[i]}`} />
      <div className="min-w-0 flex flex-col gap-2.5">{children}</div>
    </section>
  );
}

/** Filled letter square next to an exercise name. */
export function SupersetTag({ letter, colorIndex }: { letter: string; colorIndex: number }) {
  return (
    <span aria-hidden className={`flex-none w-5 h-5 rounded-[6px] flex items-center justify-center text-xs font-extrabold tracking-normal text-bg ${BG[colorIndex % 4]}`}>
      {letter}
    </span>
  );
}
