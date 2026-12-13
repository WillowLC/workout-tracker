import { useEffect } from 'react';
import { IconCheck, IconChevronDown } from './icons';

export interface FilterMenuItem {
  key: string;
  label: string;
  checked: boolean;
  onToggle: () => void;
  /** Right-aligned note, e.g. "2 of 6". */
  hint?: string;
  /** Finer choices, shown folded out under the item while it's checked. */
  children?: FilterMenuItem[];
}

/**
 * A dropdown of check rows under a filter chip. Multi-select, so it stays open
 * while you pick; tap outside or press Escape to close. `left` / `top` place it
 * inside the nearest positioned ancestor (the chip row can scroll, so the menu
 * can't live inside it).
 */
export function FilterMenu({ label, anyLabel, items, onAny, onClose, left, top }: {
  label: string;
  anyLabel: string;
  items: FilterMenuItem[];
  onAny: () => void;
  onClose: () => void;
  left: number;
  top: number;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const none = !items.some((i) => i.checked);
  const anyChildren = items.some((i) => i.children);
  const row = (it: { key: string; label: string; checked: boolean; onToggle: () => void; hint?: string; children?: FilterMenuItem[] }, nested = false) => (
    <button
      key={it.key}
      type="button"
      role="menuitemcheckbox"
      aria-checked={it.checked}
      aria-expanded={it.children ? it.checked : undefined}
      onClick={it.onToggle}
      className={`w-full flex items-center gap-3 text-left ${nested ? 'min-h-[40px] pl-8 pr-4 text-[14px]' : 'min-h-[44px] px-4 text-[15px]'} ${it.checked ? 'font-semibold text-text' : nested ? 'text-secondary' : 'text-text'}`}
    >
      <span className="flex-1 min-w-0 truncate">{it.label}</span>
      {it.hint && <span className="text-[12px] font-semibold text-muted tabular">{it.hint}</span>}
      {/* Body parts with finer choices say so; the slot stays for the rest, so the ticks line up. */}
      {!nested && anyChildren && (
        <span aria-hidden className="w-4 flex-none flex justify-center text-muted">
          {it.children && <IconChevronDown size={16} className={`transition-transform duration-200 ${it.checked ? 'rotate-180' : ''}`} />}
        </span>
      )}
      <span aria-hidden className="w-[18px] flex-none flex justify-center text-accent">{it.checked && <IconCheck size={nested ? 16 : 18} />}</span>
    </button>
  );

  return (
    <>
      <div aria-hidden className="fixed inset-0 z-20" onClick={onClose} />
      <div
        role="menu"
        aria-label={label}
        className="menu-pop absolute z-30 w-[272px] max-h-[62vh] overflow-y-auto overscroll-contain rounded-[16px] bg-surface border border-border py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.16)]"
        style={{ left, top }}
      >
        {row({ key: 'any', label: anyLabel, checked: none, onToggle: onAny })}
        <div aria-hidden className="mx-4 my-1 border-t border-divider" />
        {items.map((it) => (
          <div key={it.key}>
            {row(it)}
            {it.checked && it.children && (
              <div role="group" aria-label={`${it.label} muscles`} className="menu-pop mx-2 mb-1 rounded-[12px] bg-surface-2 py-1">
                {it.children.map((c) => row(c, true))}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
