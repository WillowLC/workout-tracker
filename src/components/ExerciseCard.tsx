import type { ReactNode } from 'react';
import { BestLine } from './BestLine';
import { SetTableHeader, type SetColumn } from './SetRow';
import { SupersetTag } from './SupersetBracket';
import { ProgressionHint, type HintKind } from './ProgressionHint';
import { PlateauTag } from './Plateau';
import { CableHeightInput } from './CableHeightInput';
import { IconMore } from './icons';

export interface ExerciseCardProps {
  name: string;
  best?: string;
  e1rm?: string;
  /** The e1RM comes from a set of more than 12 reps. */
  e1rmHighRep?: boolean;
  exerciseNote?: string;
  /** Pulley height box, shown on every cable exercise. */
  cableHeight?: { value?: string; gymLabel?: string; onSave: (v: string) => void };
  sessionNote?: string;
  superset?: { letter: string; colorIndex: number };
  columns: SetColumn[];
  showRpe: boolean;
  /** Progression suggestion chip under the BEST line. */
  hint?: { kind: HintKind; text: string; label?: string; onApply?: () => void };
  /** Weeks without a new record (shows the plateau tag). */
  plateauWeeks?: number;
  onPlateau?: () => void;
  /** Note under the PREVIOUS header, e.g. "other gym". */
  previousNote?: string;
  children: ReactNode; // SetRows
  onMenu?: () => void;
  onNameClick?: () => void;
  onAddSet?: () => void;
}

export function ExerciseCard(p: ExerciseCardProps) {
  return (
    <article className="bg-surface rounded-tile overflow-hidden" aria-label={p.name}>
      <div className="flex items-start gap-2 pl-4 pr-1.5 pt-4 pb-2.5">
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex items-center gap-[7px] min-w-0">
            {p.superset && <SupersetTag {...p.superset} />}
            <button type="button" onClick={p.onNameClick} className="min-w-0 truncate text-left font-display text-[19px] leading-6 font-semibold tracking-[-.01em]">
              {p.name}
            </button>
          </div>
          <BestLine best={p.best} e1rm={p.e1rm} e1rmHighRep={p.e1rmHighRep} />
          {(p.hint || p.plateauWeeks !== undefined) && (
            <div className="flex flex-wrap gap-1.5">
              {p.hint && <ProgressionHint {...p.hint} />}
              {p.plateauWeeks !== undefined && <PlateauTag weeks={p.plateauWeeks} onClick={p.onPlateau} />}
            </div>
          )}
          {p.exerciseNote && <p className="text-xs text-muted">{p.exerciseNote}</p>}
          {p.sessionNote && <p className="text-xs text-secondary">{p.sessionNote}</p>}
        </div>
        {(p.onMenu || p.cableHeight) && (
          <div className="flex flex-col items-center gap-0.5 shrink-0">
            {p.onMenu && (
              <button type="button" aria-label={`${p.name} options`} title={`${p.name} options`} onClick={p.onMenu}
                className="-mt-2.5 w-11 h-11 flex items-center justify-center text-muted">
                <IconMore size={20} />
              </button>
            )}
            {p.cableHeight && <CableHeightInput exerciseName={p.name} {...p.cableHeight} />}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-0.5 px-1 pb-1.5">
        <SetTableHeader columns={p.columns} showRpe={p.showRpe} previousNote={p.previousNote} narrow={!!p.superset} />
        {p.children}
      </div>
      {p.onAddSet && (
        <button type="button" onClick={p.onAddSet} className="w-full h-12 border-t border-border text-sm font-semibold text-accent">
          + Add Set
        </button>
      )}
    </article>
  );
}
