// Generic visual primitives. No data fetching; everything via props.
import { useEffect, useRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { IconCheck, IconClose } from './icons';
import { errorLog, logThrown } from '../lib/errorReporting';
import { useUiStore } from '../store/uiStore';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-accent-contrast',
  secondary: 'bg-surface-2 text-text border border-border',
  ghost: 'bg-transparent text-text',
  danger: 'bg-danger text-accent-contrast',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const sz = size === 'sm' ? 'min-h-[36px] px-3 text-sm' : size === 'lg' ? 'min-h-[52px] px-5 text-base font-semibold' : 'min-h-[44px] px-4 text-sm font-medium';
  return <button type="button" className={`rounded ${sz} ${VARIANT[variant]} disabled:opacity-40 ${className}`} {...rest} />;
}

export function IconButton({ label, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} className={`min-w-[44px] min-h-[44px] rounded flex items-center justify-center text-muted ${className}`} {...rest} />;
}

export function Sheet({ open, title, onClose, children, footer }: { open: boolean; title?: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    // Focus the dialog once on open — but never steal focus from an autofocused
    // field inside it (that would close the phone keyboard).
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative bg-surface w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-lg sm:rounded-lg pb-safe outline-none"
      >
        {title && (
          <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-border">
            <h2 className="font-semibold text-base">{title}</h2>
            <IconButton label="Close" onClick={onClose}><IconClose size={20} /></IconButton>
          </div>
        )}
        <div className="overflow-y-auto p-4 flex-1">{children}</div>
        {footer && <div className="p-4 pt-0 flex gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export interface ConfirmAction {
  label: string;
  variant?: Variant;
  /** May be async (import, delete, reset): a failure is logged and a toast says so. */
  onClick: () => void | Promise<unknown>;
}

/** Run a dialog action; if it returns a promise that fails, log it and tell the person. */
function runAction(a: ConfirmAction) {
  const r = a.onClick();
  if (r instanceof Promise) {
    r.catch((e: unknown) => {
      logThrown(errorLog, 'other', e);
      useUiStore.getState().showToast(`“${a.label}” didn’t work. Details are in Settings, Error log.`);
    });
  }
}

export function ConfirmDialog({ open, title, message, actions, onClose, cancelLabel = 'Cancel' }: { open: boolean; title: string; message?: ReactNode; actions: ConfirmAction[]; onClose: () => void; cancelLabel?: string }) {
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      {message && <div className="text-sm text-muted mb-4">{message}</div>}
      <div className="flex flex-col gap-2">
        {actions.map((a) => (
          <Button key={a.label} variant={a.variant ?? 'secondary'} onClick={() => runAction(a)}>
            {a.label}
          </Button>
        ))}
        <Button variant="ghost" onClick={onClose}>{cancelLabel}</Button>
      </div>
    </Sheet>
  );
}

export function MenuList({ items }: { items: { label: string; onClick: () => void; danger?: boolean; active?: boolean; hint?: string; icon?: ReactNode }[] }) {
  return (
    <ul className="flex flex-col -mx-4">
      {items.map((it) => (
        <li key={it.label}>
          <button
            type="button"
            onClick={it.onClick}
            className={`w-full text-left px-4 min-h-[48px] flex items-center justify-between ${it.danger ? 'text-danger' : ''} ${it.active ? 'font-semibold' : ''}`}
          >
            <span className="flex items-center gap-3">
              {it.icon !== undefined && <span aria-hidden className="w-5 flex justify-center text-muted">{it.icon}</span>}
              {it.label}
            </span>
            {it.hint && <span className="text-muted text-sm">{it.hint}</span>}
            {it.active && <IconCheck size={18} className="text-accent" />}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** On/off switch. The 44 px tap area is wider than the drawn track. */
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className="min-h-[44px] min-w-[48px] flex items-center justify-center shrink-0 disabled:opacity-50">
      <span aria-hidden className={`w-12 h-7 rounded-full relative ${checked ? 'bg-accent' : 'bg-border-strong'}`}>
        <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all motion-reduce:transition-none ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

export function Chip({ selected, children, onClick }: { selected?: boolean; children: ReactNode; onClick?: (e: MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`shrink-0 rounded-full px-3.5 h-[34px] text-sm border ${selected ? 'bg-accent-soft text-accent border-accent-line font-semibold' : 'bg-surface border-border text-secondary font-medium'}`}
    >
      {children}
    </button>
  );
}

export function EmptyState({ title, message, action }: { title: string; message?: string; action?: ReactNode }) {
  return (
    <div className="text-center py-12 px-6 flex flex-col items-center gap-2">
      <p className="font-semibold">{title}</p>
      {message && <p className="text-sm text-muted max-w-xs">{message}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/**
 * Pick one of a few views. `segmented` (default): grey track, raised selection.
 * `contrast`: a light pill on a dark track (Muscles "Shade by"). `split`: two
 * or more separate bordered buttons (History views).
 */
export function Tabs<T extends string>({ value, options, onChange, variant = 'segmented', label }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  variant?: 'segmented' | 'contrast' | 'split';
  label?: string;
}) {
  const wrap = variant === 'split' ? 'grid gap-1.5' : variant === 'contrast' ? 'grid p-[3px] h-11 rounded-[12px] bg-row-done' : 'flex bg-surface-2 rounded p-1 gap-1';
  const tab = (on: boolean) =>
    variant === 'split'
      ? `h-11 rounded-[12px] border text-sm ${on ? 'bg-selected border-border-strong font-semibold' : 'bg-surface border-border text-muted font-medium'}`
      : variant === 'contrast'
        ? `h-[38px] rounded-[9px] text-[13px] font-semibold ${on ? 'bg-text text-bg' : 'text-muted'}`
        : `flex-1 min-h-[36px] rounded text-sm ${on ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`;
  return (
    <div role="tablist" aria-label={label} className={wrap} style={variant === 'segmented' ? undefined : { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} onClick={() => onChange(o.value)} className={tab(o.value === value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Small capitalised label above a group, e.g. "PERIOD". */
export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`text-[11px] font-bold tracking-[.12em] uppercase text-muted ${className}`}>{children}</span>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`bg-surface rounded-lg border border-border ${className}`}>{children}</div>;
}

/** `large`: the big display title of a top-level tab (History). */
export function PageHeader({ title, left, right, large }: { title: ReactNode; left?: ReactNode; right?: ReactNode; large?: boolean }) {
  return (
    <header className="sticky top-0 z-20 bg-bg pt-safe">
      <div className={`flex items-center gap-2 px-4 ${large ? 'min-h-[56px]' : 'min-h-[52px]'}`}>
        {left}
        <h1 className={`flex-1 truncate ${large ? 'font-display text-[36px] font-bold leading-none tracking-[-.04em]' : 'text-xl font-bold'}`}>{title}</h1>
        {right}
      </div>
    </header>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass = 'w-full min-h-[44px] rounded border border-border bg-surface px-3 text-base';

export function Banner({ children, action, onDismiss, tone = 'neutral' }: { children: ReactNode; action?: ReactNode; onDismiss?: () => void; tone?: 'neutral' | 'warning' }) {
  return (
    <div role="status" className={`mx-4 my-2 rounded border px-3 py-2 flex items-center gap-2 text-sm ${tone === 'warning' ? 'border-warning bg-surface' : 'border-border bg-surface'}`}>
      <div className="flex-1">{children}</div>
      {action}
      {onDismiss && <IconButton label="Dismiss" onClick={onDismiss}><IconClose size={18} /></IconButton>}
    </div>
  );
}
