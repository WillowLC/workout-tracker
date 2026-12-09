import { useEffect, useState } from 'react';
import type { DayNote, DayNoteCategory } from '../domain/types';
import { DAY_NOTE_CATEGORIES, categoryLabel, formatDayRange, isIsoDay, noteCategory, orderRange, rangeLength } from '../domain/dayNotes';
import { newId } from '../domain/ids';
import { Button, Chip, Field, Sheet, inputClass } from './ui';

/** What the sheet edits: a saved note (has `id`) or a new range. */
export interface DayNoteDraft {
  id?: string;
  from: string;
  to: string;
  text: string;
  category?: DayNoteCategory;
}

/**
 * Write or edit a note on a range of days: pick a reason, write what happened,
 * or both. "Other" needs a written note. The range can be changed with the
 * date fields.
 */
export function DayNoteSheet({
  draft,
  notes,
  onSave,
  onDelete,
  onClose,
  onRangeChange,
}: {
  draft: DayNoteDraft | null;
  notes: DayNote[];
  onSave: (n: DayNote) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  /** Called as the dates change, so the calendar can highlight the range. */
  onRangeChange?: (from: string, to: string) => void;
}) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [text, setText] = useState('');
  const [category, setCategory] = useState<DayNoteCategory | undefined>();
  useEffect(() => {
    if (!draft) return;
    setFrom(draft.from);
    setTo(draft.to);
    // Notes from before categories kept the chip's label as their text.
    const cat = noteCategory(draft);
    setCategory(cat);
    setText(!draft.category && cat ? '' : draft.text);
  }, [draft]);

  if (!draft) return null;
  const valid = isIsoDay(from) && isIsoDay(to);
  const [a, b] = valid ? orderRange(from, to) : [draft.from, draft.to];
  const days = rangeLength(a, b);
  const title = `${formatDayRange(a, b, new Date().getFullYear())}${days > 1 ? ` (${days} days)` : ''}`;
  const existing = draft.id ? notes.find((n) => n.id === draft.id) : undefined;
  const written = text.trim().length > 0;
  const canSave = valid && (written || (!!category && category !== 'other'));

  const setDate = (which: 'from' | 'to', v: string) => {
    if (which === 'from') setFrom(v);
    else setTo(v);
    const f = which === 'from' ? v : from;
    const t = which === 'to' ? v : to;
    if (isIsoDay(f) && isIsoDay(t)) onRangeChange?.(...orderRange(f, t));
  };

  const save = () => {
    if (!canSave) return;
    const now = Date.now();
    onSave({ id: existing?.id ?? newId(), from: a, to: b, text: text.trim(), ...(category ? { category } : {}), createdAt: existing?.createdAt ?? now, updatedAt: now });
  };

  return (
    <Sheet
      open
      title={title}
      onClose={onClose}
      footer={
        <>
          {existing && <Button variant="danger" onClick={() => onDelete(existing.id)}>Delete</Button>}
          <Button variant="primary" className="flex-1" disabled={!canSave} onClick={save}>{existing ? 'Save note' : 'Add note'}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="From"><input type="date" className={inputClass} value={from} onChange={(e) => setDate('from', e.target.value)} /></Field>
          <Field label="To"><input type="date" className={inputClass} value={to} onChange={(e) => setDate('to', e.target.value)} /></Field>
        </div>
        <div role="group" aria-label="Reason" className="flex flex-wrap gap-2">
          {DAY_NOTE_CATEGORIES.map((c) => (
            <Chip key={c.id} selected={category === c.id} onClick={() => setCategory(category === c.id ? undefined : c.id)}>{c.label}</Chip>
          ))}
        </div>
        <Field label={category && category !== 'other' ? 'Note (optional)' : 'Note'}>
          <textarea
            className={`${inputClass} py-2 min-h-[96px] resize-y`}
            value={text}
            placeholder={category === 'other' ? 'What happened?' : category ? `${categoryLabel(category)}: add details if you like` : 'Why you missed these days, or anything else worth remembering'}
            maxLength={500}
            autoFocus={!existing}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        {category === 'other' && !written && <p className="text-xs text-muted -mt-1">Write a note to save "Other".</p>}
      </div>
    </Sheet>
  );
}
