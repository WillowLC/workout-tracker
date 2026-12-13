// Gym calibration UI (Phase 7B): the Gyms block on Exercise detail and the
// sheet that explains a gym's difference and holds the manual override.
// Visual only: everything comes in through props.
import { useState } from 'react';
import type { GymStatus, OverrideChoice } from '../lib/calibrationDisplay';
import { CUSTOM_MAX, customPercent } from '../lib/calibrationDisplay';
import { NumberInput } from './inputs';
import { Button, MenuList, Tabs } from './ui';
import { IconAdjusted, IconAlert, IconCheckCircle, IconChevronRight, IconLocation, IconTimer } from './icons';

const STATUS_ICON: Record<GymStatus['kind'], typeof IconLocation> = {
  reference: IconLocation,
  same: IconCheckCircle,
  heavier: IconAdjusted,
  lighter: IconAdjusted,
  learning: IconTimer,
  different: IconAlert,
  unresolved: IconAlert,
};

export interface GymRowView {
  key: string;
  name: string;
  status: GymStatus;
}

/**
 * Exercise detail → Gyms: each gym and how this exercise compares there.
 * Status is told by words, with an icon as a second cue.
 */
export function GymsBlock({ referenceName, rows, onOpen }: { referenceName?: string; rows: GymRowView[]; onOpen: (key: string) => void }) {
  return (
    <section aria-labelledby="gyms-block-title" className="bg-surface rounded-tile p-3 flex flex-col gap-1">
      <h3 id="gyms-block-title" className="text-sm font-semibold">Gyms</h3>
      <p className="text-xs text-muted">
        {referenceName
          ? `Machines differ between gyms. Jim learns how this one compares with ${referenceName} and adjusts last time’s weights when you train somewhere else.`
          : 'Log this exercise at more than one gym and Jim learns how the machines compare.'}
      </p>
      {rows.length > 0 && (
        <ul className="flex flex-col -mx-3 mt-1">
          {rows.map((r) => {
            const Icon = STATUS_ICON[r.status.kind];
            return (
              <li key={r.key || 'no-gym'} className="border-t border-border first:border-t-0">
                <button type="button" onClick={() => onOpen(r.key)} className="w-full min-h-[52px] px-3 py-2 flex items-center gap-3 text-left">
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium truncate">{r.name}</span>
                    <span className="flex items-center gap-1 text-xs text-muted">
                      <Icon size={13} className={r.status.converted ? 'text-accent' : r.status.kind === 'different' || r.status.kind === 'unresolved' ? 'text-warning' : 'text-muted'} />
                      <span className="min-w-0">{r.status.label}{r.status.yours ? ' (your setting)' : ''}</span>
                    </span>
                  </span>
                  <IconChevronRight size={16} className="text-muted" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export interface CalibrationPanelProps {
  exerciseName: string;
  gymName: string;
  referenceName?: string;
  isReference: boolean;
  status: GymStatus;
  /** "Leg Press at Hotel reads about 15% heavier than at Downtown (learned from 6 sessions)." */
  sentence?: string;
  /** "46 kg at Downtown ≈ 40 kg here." */
  example?: string;
  /** The user's current setting for this gym (undefined: use what's learned). */
  current?: OverrideChoice;
  /** Learned difference in percent, to start the custom field from. */
  learnedPercent?: number;
  /** Overrides need a reference gym to compare with. */
  canOverride: boolean;
  onChoose: (choice: OverrideChoice | undefined) => void;
  /** From a set row: copy the adjusted values into the set. */
  use?: { label: string; onClick: () => void };
}

/** Body of the calibration sheet. */
export function CalibrationPanel(p: CalibrationPanelProps) {
  const [editing, setEditing] = useState(false);
  const start = p.current?.kind === 'custom' ? p.current.percent : p.learnedPercent;
  const [dir, setDir] = useState<'heavier' | 'lighter'>(start !== undefined && start < 0 ? 'lighter' : 'heavier');
  const [size, setSize] = useState<number | undefined>(start !== undefined && start !== 0 ? Math.abs(start) : undefined);
  const percent = customPercent(size, dir);
  const ref = p.referenceName ?? 'the other gym';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        {p.sentence ? <p className="text-[15px]">{p.sentence}</p> : (
          <p className="text-[15px]"><span className="font-semibold">{p.exerciseName}</span> at {p.gymName}: {p.status.label.charAt(0).toLowerCase() + p.status.label.slice(1)}.</p>
        )}
        {p.example && <p className="text-[15px] font-semibold tabular">{p.example}</p>}
        {/* The sentence already says where a difference comes from. */}
        {!(p.sentence && (p.status.kind === 'heavier' || p.status.kind === 'lighter')) && <p className="text-xs text-muted">{p.status.detail}</p>}
      </div>
      {p.use && <Button variant="primary" onClick={p.use.onClick}>{p.use.label}</Button>}

      {p.isReference && (
        <p className="text-xs text-muted">{p.gymName} is where you’ve done this exercise most, so other gyms are compared with it.</p>
      )}
      {p.canOverride && !p.isReference && (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-bold uppercase tracking-[.06em] text-muted">Your setting</h3>
          <MenuList items={[
            { label: 'Use what Jim learns', active: !p.current && !editing, onClick: () => { setEditing(false); p.onChoose(undefined); } },
            { label: `Same as ${ref}`, active: p.current?.kind === 'same' && !editing, onClick: () => { setEditing(false); p.onChoose({ kind: 'same' }); } },
            {
              label: 'Custom difference',
              active: editing || p.current?.kind === 'custom',
              hint: p.current?.kind === 'custom' && p.current.percent !== undefined && !editing ? `${Math.abs(p.current.percent)}% ${p.current.percent > 0 ? 'heavier' : 'lighter'}` : undefined,
              onClick: () => setEditing(true),
            },
            { label: 'Different machine: don’t convert', active: p.current?.kind === 'different' && !editing, onClick: () => { setEditing(false); p.onChoose({ kind: 'different' }); } },
          ]} />
          {editing && (
            <div className="flex flex-col gap-2 pt-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm">{p.gymName} reads</span>
                <div className="w-20"><NumberInput aria-label="Difference in percent" value={size} onChange={setSize} /></div>
                <span className="text-sm">%</span>
              </div>
              <Tabs<'heavier' | 'lighter'> label="Heavier or lighter" value={dir} onChange={setDir}
                options={[{ value: 'heavier', label: 'Heavier' }, { value: 'lighter', label: 'Lighter' }]} />
              <p className="text-xs text-muted">
                Than at {ref}. Heavier means the same number feels harder here, so you lift less. Up to {CUSTOM_MAX[dir]}% {dir}.
              </p>
              <Button variant="primary" disabled={percent === undefined} onClick={() => percent !== undefined && p.onChoose({ kind: 'custom', percent })}>
                Save {percent !== undefined ? `${Math.abs(percent)}% ${dir}` : ''}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
