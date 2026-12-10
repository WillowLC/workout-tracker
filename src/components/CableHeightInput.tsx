import { useEffect, useState } from 'react';

/**
 * Small inline box for a cable exercise's pulley height. Free text ("12",
 * "low"); saved when the box loses focus or Enter is pressed.
 */
export function CableHeightInput({ exerciseName, value, onSave, gymLabel }: { exerciseName: string; value?: string; onSave: (v: string) => void; gymLabel?: string }) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => setDraft(value ?? ''), [value]);
  const commit = () => { if (draft.trim() !== (value ?? '')) onSave(draft); };
  return (
    <label className="flex flex-col items-center gap-0.5 text-[9px] font-bold tracking-[.06em] uppercase leading-tight text-muted text-center" title={gymLabel ? `Saved for ${gymLabel}` : 'Saved for workouts without a gym'}>
      <input
        type="text"
        enterKeyHint="done"
        autoComplete="off"
        aria-label={`${exerciseName} cable height`}
        placeholder="—"
        value={draft}
        maxLength={16}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        className="w-11 h-8 px-1 rounded-[8px] border border-border-strong bg-surface-2 text-center text-sm font-semibold tracking-normal normal-case text-text placeholder:text-muted caret-accent focus:outline-none focus:border-accent focus:bg-accent-fill"
      />
      Height
    </label>
  );
}
