import { useEffect, useState } from 'react';
import type { DayNote } from '../domain/types';
import { formatDayRange, isIsoDay, orderRange, rangeLength } from '../domain/dayNotes';
import { newId } from '../domain/ids';
import { Button, Chip, Field, Sheet, inputClass } from './ui';

/** What the sheet edits: a saved note (has `id`) or a new range. */
export interface DayNoteDraft {
  id?: string;
  from: string;
  to: string;
  text: string;
}

const QUICK = ['Sick', 'Injured', 'Travelling', 'Holiday', 'Busy at work', 'Planned rest'];

/** Write or edit a note on a range of days. The range can be changed with the date fields. */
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
  useEffect(() => {
    if (!draft) return;
    setFrom(draft.from);
    setTo(draft.to);
    setText(draft.text);
  }, [draft]);

  if (!draft) return null;
  const valid = isIsoDay(from) && isIsoDay(to);
  const [a, b] = valid ? orderRange(from, to) : [draft.from, draft.to];
  const days = rangeLength(a, b);
  const title = `${formatDayRange(a, b, new Date().getFullYear())}${days > 1 ? ` (${days} days)` : ''}`;
  const existing = draft.id ? notes.find((n) => n.id === draft.id) : undefined;
  const canSave = valid && text.trim().length > 0;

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
    onSave({ id: existing?.id ?? newId(), from: a, to: b, text: text.trim(), createdAt: existing?.createdAt ?? now, updatedAt: now });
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
        <Field label="Note">
          <textarea
            className={`${inputClass} py-2 min-h-[96px] resize-y`}
            value={text}
            placeholder="Why you missed these days, or anything else worth remembering"
            maxLength={500}
            autoFocus={!existing}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <div className="flex flex-wrap gap-2" aria-label="Quick notes">
          {QUICK.map((q) => <Chip key={q} selected={text.trim() === q} onClick={() => setText(q)}>{q}</Chip>)}
        </div>
      </div>
    </Sheet>
  );
}
