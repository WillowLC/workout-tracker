// The "Import from Strong" sheet: what's in the file, what each exercise Jim
// doesn't know becomes, the weight unit, then a question if the weights look
// like the other unit. The reading and building is in domain/strongImport.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Exercise, Settings } from '../domain/types';
import { BODY_PARTS } from '../domain/types';
import { buildImport, checkWeightUnit, defaultChoices, findByName, type ExerciseChoice, type StrongFile, type UnitCheck } from '../domain/strongImport';
import { newId } from '../domain/ids';
import { formatDate } from '../lib/format';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { errorLog, logThrown } from '../lib/errorReporting';
import { Button, Chip, ConfirmDialog, Sheet, Tabs, inputClass } from './ui';

type Unit = Settings['unit'];
const NEW = '__new__';
const n = (x: number) => x.toLocaleString('en-US');
const plural = (x: number, one: string, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;

type Group = Exercise['bodyPart'] | typeof NEW;

/**
 * What one Strong name becomes. Body-part buttons first, then a dropdown of
 * just that body part's exercises (opened straight away where the browser
 * allows), so nobody scrolls through the whole library. "New exercise" shows
 * a name field instead.
 */
function ExerciseChoiceRow({ name, sets, choice, exercises, onChange }: {
  name: string; sets: number; choice: ExerciseChoice; exercises: Exercise[]; onChange: (c: ExerciseChoice) => void;
}) {
  const byPart = useMemo(
    () => BODY_PARTS.map((bp) => [bp, exercises.filter((e) => e.bodyPart === bp && !e.archived).sort((a, b) => a.name.localeCompare(b.name))] as const).filter(([, es]) => es.length),
    [exercises],
  );
  const current = choice.kind === 'existing' ? exercises.find((e) => e.id === choice.exerciseId) : undefined;
  const chosenGroup: Group = current?.bodyPart ?? NEW;
  const [group, setGroup] = useState<Group>(chosenGroup);
  // A pre-filled suggestion asks to be checked until the person picks something themselves.
  const [touched, setTouched] = useState(false);
  const change = (c: ExerciseChoice) => { setTouched(true); onChange(c); };
  const selectRef = useRef<HTMLSelectElement>(null);
  const openPicker = useRef(false);
  useEffect(() => {
    if (!openPicker.current) return;
    openPicker.current = false;
    try {
      selectRef.current?.showPicker();
    } catch {
      /* not supported or not allowed here: the dropdown is right there to tap */
    }
  }, [group]);
  const pick = (g: Group) => {
    if (g === NEW) {
      setGroup(NEW);
      if (choice.kind !== 'new') change({ kind: 'new', name });
      return;
    }
    openPicker.current = true;
    setGroup(g);
  };
  const list = byPart.find(([bp]) => bp === group)?.[1] ?? [];
  return (
    <li className="flex flex-col gap-2 border-b border-border pb-3 last:border-0">
      <p><span className="font-medium">{name}</span> <span className="text-muted">({plural(sets, 'set')})</span></p>
      <p className="text-muted">
        Becomes <span className="text-text font-medium">{current ? current.name : `a new exercise${choice.kind === 'new' && choice.name.trim() ? `: ${choice.name.trim()}` : ''}`}</span>
        {current && !touched && <span className="text-xs"> (suggested, please check)</span>}
      </p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Body part for ${name}`}>
        {byPart.map(([bp]) => <Chip key={bp} selected={group === bp} onClick={() => pick(bp)}>{bp}</Chip>)}
        <Chip selected={group === NEW} onClick={() => pick(NEW)}>New exercise</Chip>
      </div>
      {group === NEW ? (
        <input aria-label={`Name of the new exercise for ${name}`} className={inputClass} value={choice.kind === 'new' ? choice.name : name}
          onChange={(e) => change({ kind: 'new', name: e.target.value })} />
      ) : (
        <select ref={selectRef} aria-label={`${group} exercise for ${name}`} className={inputClass}
          value={current?.bodyPart === group ? current.id : ''}
          onChange={(e) => e.target.value && change({ kind: 'existing', exerciseId: e.target.value })}>
          {current?.bodyPart !== group && <option value="" disabled>Choose {/^[AEIOU]/.test(group) ? 'an' : 'a'} {group} exercise</option>}
          {list.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      )}
    </li>
  );
}

export function StrongImportSheet({ file, onClose }: { file: StrongFile; onClose: () => void }) {
  const { exercises, workouts, settings, active, importWorkouts } = useAppStore();
  const showToast = useUiStore((s) => s.showToast);
  const [choices, setChoices] = useState(() => defaultChoices(file, exercises));
  const [unit, setUnit] = useState<Unit>(file.weightUnit ?? settings.unit);
  const [question, setQuestion] = useState<Extract<UnitCheck, { ok: false }> | null>(null);
  const [busy, setBusy] = useState(false);

  // Names Jim already has are settled; the rest are listed so the person can check them.
  const toReview = useMemo(() => file.exercises.filter(({ name }) => !findByName(name, exercises)), [file, exercises]);
  const existing = useMemo(() => ({ workouts: active ? [...workouts, active] : workouts, exercises }), [workouts, active, exercises]);
  const plan = useMemo(() => buildImport(file, choices, unit, existing, newId), [file, choices, unit, existing]);
  const first = file.workouts[0].startedAt;
  const last = file.workouts[file.workouts.length - 1].startedAt;
  const fileSets = file.workouts.reduce((k, w) => k + w.blocks.reduce((j, b) => j + b.sets.length, 0), 0);

  const setChoice = (name: string, c: ExerciseChoice) => setChoices((prev) => new Map(prev).set(name, c));

  const run = async (u: Unit) => {
    setQuestion(null);
    setBusy(true);
    try {
      const final = u === unit ? plan : buildImport(file, choices, u, existing, newId);
      await importWorkouts(final.workouts, final.newExercises);
      const left = final.alreadyImported + final.overlapping;
      showToast(`Imported ${plural(final.workouts.length, 'workout')} from Strong${left ? `, ${n(left)} left out` : ''}`);
      onClose();
    } catch (e) {
      logThrown(errorLog, 'other', e);
      showToast('The import didn’t work, nothing was added. Details are in Settings, Error log.');
    } finally {
      setBusy(false);
    }
  };

  const onImport = () => {
    // A unit stated in the file needs no second guess.
    const check = file.weightUnit ? ({ ok: true } as const) : checkWeightUnit(file, choices, unit, workouts, exercises);
    if (check.ok) void run(unit);
    else setQuestion(check);
  };

  return (
    <>
      <Sheet
        open={!question}
        title="Import from Strong"
        onClose={onClose}
        footer={<>
          <Button variant="ghost" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button variant="primary" className="flex-1" disabled={busy || !plan.workouts.length} onClick={onImport}>
            {busy ? 'Importing' : `Import ${plural(plan.workouts.length, 'workout')}`}
          </Button>
        </>}
      >
        <div className="flex flex-col gap-4 text-sm">
          <p>
            This file has <b>{plural(file.workouts.length, 'workout')}</b> and <b>{plural(fileSets, 'set')}</b>, from {formatDate(first, { day: 'numeric', month: 'short', year: 'numeric' })} to {formatDate(last, { day: 'numeric', month: 'short', year: 'numeric' })}.
            {file.emptySets > 0 && <> {plural(file.emptySets, 'set')} with no reps or time are left out.</>}
          </p>
          {(plan.alreadyImported > 0 || plan.overlapping > 0) && (
            <p className="text-muted">
              {plan.alreadyImported > 0 && <>{plural(plan.alreadyImported, 'workout')} {plan.alreadyImported === 1 ? 'was' : 'were'} imported before. </>}
              {plan.overlapping > 0 && <>{plural(plan.overlapping, 'workout')} {plan.overlapping === 1 ? 'overlaps a workout' : 'overlap workouts'} already in Jim. </>}
              {plan.alreadyImported + plan.overlapping === 1 ? 'It’s' : 'They’re'} left out, so nothing is doubled.
            </p>
          )}
          {plan.estimatedLength > 0 && (
            <p className="text-muted">
              {plural(plan.estimatedLength, 'workout')} ran 3 hours or more in Strong, most likely a timer left running. {plan.estimatedLength === 1 ? 'Its length is' : 'Their lengths are'} estimated from your usual time per set.
            </p>
          )}
          <p className="text-muted">Your workouts in Jim are kept as they are. This only adds.</p>

          <div>
            <p className="font-semibold mb-1">Weights in this file</p>
            <Tabs label="Weight unit in the file" value={unit} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} onChange={setUnit} />
            <p className="text-xs text-muted mt-1">{file.weightUnit ? `The file says ${file.weightUnit}.` : 'Strong exports in the unit you used there. Jim checks the numbers before importing.'}</p>
          </div>

          <div>
            <p className="font-semibold mb-1">Exercises</p>
            <p className="text-muted mb-2">
              {file.exercises.length - toReview.length} of {file.exercises.length} have the same name in Jim.
              {toReview.length > 0 && ' Choose what the others become. Their history goes with them.'}
            </p>
            <ul className="flex flex-col gap-3">
              {toReview.map(({ name, sets }) => (
                <ExerciseChoiceRow key={name} name={name} sets={sets} exercises={exercises}
                  choice={choices.get(name) ?? { kind: 'new', name }} onChange={(c) => setChoice(name, c)} />
              ))}
            </ul>
            {plan.newExercises.length > 0 && (
              <p className="text-xs text-muted mt-2">New: {plan.newExercises.map((e) => `${e.name} (${e.bodyPart})`).join(', ')}. Edit them later in Exercises.</p>
            )}
          </div>
        </div>
      </Sheet>
      <ConfirmDialog
        open={!!question}
        title="Check the weight unit"
        message={question && <>{question.reason}<br /><br />Which unit are the weights in this file?</>}
        onClose={() => setQuestion(null)}
        cancelLabel="Back"
        actions={[question?.likely ?? 'kg', question?.likely === 'kg' ? 'lb' : 'kg'].map((u, i) => ({
          label: `They’re in ${u}`, variant: i === 0 ? 'primary' : 'secondary',
          onClick: () => { setUnit(u as Unit); void run(u as Unit); },
        }))}
      />
    </>
  );
}
