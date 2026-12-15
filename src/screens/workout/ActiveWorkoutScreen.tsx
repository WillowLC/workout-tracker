import { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAppStore } from '../../store/appStore';
import { useUiStore } from '../../store/uiStore';
import { usePwaStore } from '../../store/pwaStore';
import { completePendingSets, pendingSetsWithValues } from '../../domain/workoutOps';
import { BACKFILL_SET_MS, backfillFinishAt, backfillTime, lastActivityAt, staleWorkout } from '../../domain/duration';
import { calendarDaysBetween } from '../../domain/muscles';
import { formatDuration } from '../../domain/units';
import { formatDate } from '../../lib/format';
import { GymMenu } from '../../components/GymSelector';
import { AddGymSheet } from '../GymsScreen';
import { workoutMatchesTemplate } from '../../domain/templates';
import { formatClock } from '../../domain/units';
import { useNow } from '../../lib/useNow';
import { ConfirmDialog, Sheet } from '../../components/ui';
import { WorkoutEditor } from './WorkoutEditor';
import { useWorkoutContext } from './useExerciseContext';
import { useIdleCalibration } from '../../lib/calibrationCache';
import { useIdleComeback } from '../../lib/comebackCache';
import { appliedToast, bannerQuestion, breakHeadline, canScale, factorNote, INJURY_LINE, showInjuryLine } from '../../lib/comebackDisplay';
import { ComebackBanner } from '../../components/Comeback';
import { useFinishWorkout } from './useFinishWorkout';
import { RaceHeaderLine, useRace } from './Race';
import { RestStartControl, RestStripControl } from './RestTimerControls';
import { IconChevronDown, IconPin } from '../../components/icons';

export function ActiveWorkoutScreen() {
  const navigate = useNavigate();
  const active = useAppStore((s) => s.active);
  const history = useAppStore((s) => s.workouts);
  const settings = useAppStore((s) => s.settings);
  const templates = useAppStore((s) => s.templates);
  const updateActive = useAppStore((s) => s.updateActive);
  const cancelActive = useAppStore((s) => s.cancelActive);
  const nextInspiration = useAppStore((s) => s.nextInspiration);
  const gyms = useAppStore((s) => s.gyms);
  const setCurrentGym = useAppStore((s) => s.setCurrentGym);
  const [gymSheet, setGymSheet] = useState<'pick' | 'add' | null>(null);
  const { setSummary, setHighlight, staleDismissedId, dismissStale, showToast } = useUiStore();
  const finishWorkout = useFinishWorkout();
  const now = useNow(1000);
  const [dialog, setDialog] = useState<'pending' | 'empty' | 'cancel' | null>(null);

  const template = useMemo(() => templates.find((t) => t.id === active?.templateId), [templates, active?.templateId]);
  // Hooks must run unconditionally; use an inert placeholder when there's no workout.
  // Same calibration lookup as the editor, so finishing fills pending sets with the same (adjusted) ghosts.
  const calibration = useIdleCalibration();
  // Comeback history: looked up only, like calibration (lib/comebackCache).
  const comebackHistory = useIdleComeback(settings.comebackSuggestions);
  const ctx = useWorkoutContext(active ?? { id: '', name: '', startedAt: 0, exercises: [] }, history, settings, template, calibration, comebackHistory);
  // Race your last session: cheap (one scan and one pass), memoised; gym factors only looked up.
  const race = useRace(active ?? undefined, settings.raceLastSession, calibration);

  if (!active) return <Navigate to="/" replace />;
  // Left open for hours (e.g. overnight): offer to finish it when the last set was done.
  const catchingUp = active.backfillFrom !== undefined;
  const stale = staleDismissedId === active.id || catchingUp ? undefined : staleWorkout(active, now);
  const clock = (ts: number) => new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const dayWord = (ts: number) => {
    const days = calendarDaysBetween(ts, now);
    return days === 0 ? 'today' : days === 1 ? 'yesterday' : formatDate(ts, { weekday: 'long' });
  };
  const when = (ts: number) => `${dayWord(ts)} at ${clock(ts)}`;
  const gymName = gyms.find((g) => g.id === active.gymId)?.name;
  // Comeback banner: after a break, until answered. Never applied by itself.
  const brk = !catchingUp && active.comeback === undefined ? ctx.comeback?.break : undefined;
  const answerComeback = (choice: NonNullable<typeof active.comeback>, message: string) => {
    updateActive((w) => ({ ...w, comeback: choice }));
    showToast(message, () => updateActive((w) => { const { comeback: _c, ...rest } = w; return rest; }));
  };

  const complete = async (mode: 'complete' | 'discard', at = Date.now()) => {
    setDialog(null);
    setHighlight(null);
    const placeholderOf = (_we: string, setId: string) => ctx.rows.get(setId)?.placeholder;
    let w = active;
    if (catchingUp) {
      // Sets still to check off follow on 2 minutes apart; the workout ends a minute after the last one.
      if (mode === 'complete') w = completePendingSets(active, ctx.trackingOf, placeholderOf, backfillTime(active), BACKFILL_SET_MS);
      at = backfillFinishAt(w, Date.now());
      mode = 'discard';
    }
    const finished = await finishWorkout(w, { mode, at, placeholderOf });
    if (!finished) {
      setDialog('empty');
      return;
    }
    const templateChanged = !!template && !workoutMatchesTemplate(finished, template);
    setSummary({ workout: finished, templateChanged, inspiration: nextInspiration() });
    navigate('/workout/summary', { replace: true });
  };

  const onFinish = () => {
    if (pendingSetsWithValues(active, ctx.trackingOf) > 0) setDialog('pending');
    else void complete('discard');
  };

  const onCancel = async () => {
    setDialog(null);
    setHighlight(null);
    await cancelActive();
    const pwa = usePwaStore.getState();
    if (pwa.needRefresh) pwa.applyUpdate();
    navigate('/', { replace: true });
  };

  return (
    <div className="min-h-full bg-bg pb-40">
      <header className="sticky top-0 z-20 bg-bg pt-safe">
        <div className={`grid ${settings.restTimer ? 'grid-cols-[96px_minmax(0,1fr)_96px]' : 'grid-cols-[88px_minmax(0,1fr)_88px]'} items-center px-4 pt-1 pb-2 min-h-[56px] max-w-2xl mx-auto`}>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Minimise workout" onClick={() => navigate('/')} className="w-11 h-11 rounded-full bg-surface flex items-center justify-center shrink-0"><IconChevronDown size={20} /></button>
            <RestStartControl workout={active} exMap={ctx.exMap} settings={settings} />
          </div>
          <div className="flex flex-col items-center gap-0.5 min-w-0">
            {catchingUp ? (
              <p className="font-display tabular text-[26px] font-bold leading-none tracking-[-.02em] text-accent" aria-label="Workout length when finished">{formatClock((backfillFinishAt(active, now) - active.startedAt) / 1000)}</p>
            ) : (
              <p className="font-display tabular text-[26px] font-bold leading-none tracking-[-.02em] text-accent" aria-label="Elapsed time">{formatClock((now - active.startedAt) / 1000)}</p>
            )}
            <button type="button" onClick={() => setGymSheet('pick')} className="h-[22px] text-xs text-muted inline-flex items-center gap-1 max-w-full" aria-label={`Gym for this workout: ${gymName ?? 'none'}. Change`}>
              <IconPin size={13} /><span className="truncate">{gymName ?? 'No gym'}</span>
            </button>
          </div>
          <button type="button" onClick={onFinish} className="justify-self-end h-11 px-[18px] rounded-[12px] bg-accent text-accent-contrast text-[15px] font-bold">Finish</button>
        </div>
        {settings.restTimer && <RestStripControl />}
        {/* Comeback day (D3): racing pushes past last time, a comeback deliberately doesn't yet. Hidden
            while a comeback is applied or still being offered; back once it's dismissed or on the next normal workout. */}
        {!(active.comeback?.state === 'applied' || brk) && <RaceHeaderLine race={race} />}
      </header>
      <main className="px-4 pt-1 max-w-2xl mx-auto">
        {catchingUp && (
          <section aria-label="Catching up" className="mb-3 rounded-lg border border-accent-line bg-accent-tint p-3 flex flex-col gap-2">
            <p className="text-sm">
              <b>Catching up.</b> Check off the sets you forgot: each one counts as 2 minutes after the one before
              {lastActivityAt(active) !== undefined ? <> (last: {when(lastActivityAt(active)!)})</> : null}.
              Finish saves it ending {when(backfillFinishAt(active, now))}.
            </p>
            <button type="button" className="self-start text-sm font-semibold text-accent min-h-[36px]"
              onClick={() => updateActive((w) => { const { backfillFrom: _done, ...rest } = w; return rest; })}>
              Use real time instead
            </button>
          </section>
        )}
        {brk && (
          <ComebackBanner
            headline={breakHeadline(brk.gapDays, brk.reason)}
            question={bannerQuestion(brk.factor)}
            note={factorNote(brk.factor)}
            injuryLine={showInjuryLine(brk.reason) ? INJURY_LINE : undefined}
            onApply={canScale(brk.factor) ? () => answerComeback({ state: 'applied', factor: brk.factor.factor }, appliedToast(brk.factor)) : undefined}
            onDismiss={() => answerComeback({ state: 'dismissed' }, canScale(brk.factor) ? 'Comeback suggestions hidden for this workout' : 'Comeback note hidden')}
          />
        )}
        <WorkoutEditor workout={active} onChange={updateActive} mode="active" template={template} beaten={race?.beaten} />
        <button type="button" className="w-full h-11 mt-3 text-sm font-medium text-danger" onClick={() => setDialog('cancel')}>Cancel Workout</button>
      </main>

      <Sheet open={gymSheet === 'pick'} title="Gym for this workout" onClose={() => setGymSheet(null)}>
        <GymMenu gyms={gyms} currentId={active.gymId} allowNone
          onPick={(id) => { updateActive((w) => ({ ...w, gymId: id })); void setCurrentGym(id); setGymSheet(null); }}
          onAdd={() => setGymSheet('add')}
          onManage={() => { setGymSheet(null); navigate('/settings/gyms'); }} />
        <p className="text-xs text-muted mt-2">PREVIOUS uses your last session at this gym. Your next workouts will start here too.</p>
      </Sheet>
      <AddGymSheet open={gymSheet === 'add'} onClose={() => setGymSheet(null)} makeCurrent onAdded={(g) => updateActive((w) => ({ ...w, gymId: g.id }))} />

      <ConfirmDialog
        open={!!stale && dialog === null && !gymSheet}
        title="Forgot to finish?"
        message={stale && (stale.lastActivityAt !== undefined
          ? <>“{active.name}” started {when(active.startedAt)}. Your last set was checked off {when(stale.lastActivityAt)}, {formatDuration(stale.idleMs)} ago. Finish it then, so your stats show the real length? Forgot to check off your last sets? Log them first: each counts as 2 minutes after the one before.</>
          : <>“{active.name}” started {when(active.startedAt)} ({formatDuration(stale.idleMs)} ago) and has no checked-off sets.</>)}
        onClose={() => dismissStale(active.id)}
        cancelLabel="Keep going"
        actions={[
          ...(stale?.finishAt !== undefined ? [{ label: `Finish ${when(stale.finishAt)}`, variant: 'primary' as const, onClick: () => void complete('discard', stale.finishAt) }] : []),
          {
            label: 'Log missed sets, then finish',
            onClick: () => {
              dismissStale(active.id);
              updateActive((w) => ({ ...w, backfillFrom: lastActivityAt(w) ?? w.startedAt }));
            },
          },
          { label: 'Discard workout', variant: 'danger' as const, onClick: () => { dismissStale(active.id); setDialog('cancel'); } },
        ]}
      />
      <ConfirmDialog
        open={dialog === 'pending'}
        title="Unfinished sets"
        message="Some sets have values but aren't checked off."
        onClose={() => setDialog(null)}
        actions={[
          { label: 'Complete them', variant: 'primary', onClick: () => void complete('complete') },
          { label: 'Discard them', onClick: () => void complete('discard') },
        ]}
      />
      <ConfirmDialog
        open={dialog === 'empty'}
        title="No completed sets"
        message="Check off at least one set to save this workout, or cancel it."
        onClose={() => setDialog(null)}
        actions={[{ label: 'Discard workout', variant: 'danger', onClick: () => void onCancel() }]}
      />
      <ConfirmDialog
        open={dialog === 'cancel'}
        title="Cancel workout?"
        message="All sets logged in this workout will be lost."
        onClose={() => setDialog(null)}
        actions={[{ label: 'Cancel workout', variant: 'danger', onClick: () => void onCancel() }]}
      />
    </div>
  );
}
