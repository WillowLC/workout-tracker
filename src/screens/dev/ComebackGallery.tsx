// Component gallery: comeback cues (Phase 8). Factors come from the real
// chooser and the words from lib/comebackDisplay, so they match the app.
import type { ReactNode } from 'react';
import type { DayNoteCategory } from '../../domain/types';
import { chooseFactor, type ComebackBreak, type ComebackFactor } from '../../lib/analysis/comeback';
import {
  bannerQuestion, breakHeadline, canScale, comebackHintLabel, comebackHintText, factorNote, INJURY_LINE, progressText, showInjuryLine,
} from '../../lib/comebackDisplay';
import { ComebackBanner, ComebackSummaryLine } from '../../components/Comeback';
import { ProgressionHint } from '../../components/ProgressionHint';
import { ExerciseCard } from '../../components/ExerciseCard';
import { SetRow, type SetColumn } from '../../components/SetRow';

const noop = () => {};
const cols: SetColumn[] = [{ key: 'weight', label: 'KG' }, { key: 'reps', label: 'REPS' }];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xs font-bold uppercase text-muted border-b border-border pb-1">{title}</h2>
      {children}
    </section>
  );
}

const pastBreak = (gapDays: number, ratios: number[], reason?: DayNoteCategory): ComebackBreak => ({
  lastDay: 0, returnDay: gapDays, lastWorkoutId: 'a', returnWorkoutId: 'b', returnAt: 0, gapDays, reason, trackUntilDay: gapDays + 56,
  lifts: ratios.map((r, i) => ({ exerciseId: `e${i}`, baselineKg: 100, baselineWorkoutIds: [], restartRatio: r, sessionsTracked: 1 })),
});
const HISTORY = [pastBreak(23, [0.9, 0.93, 0.92]), pastBreak(25, [0.91, 0.95, 0.9, 0.94]), pastBreak(12, [1.02, 1.0, 1.01]), pastBreak(15, [0.99, 1.03, 1.0])];

function Banner({ gapDays, reason, factor }: { gapDays: number; reason?: DayNoteCategory; factor?: ComebackFactor }) {
  const f = factor ?? chooseFactor(HISTORY, gapDays, reason);
  return (
    <ComebackBanner
      headline={breakHeadline(gapDays, reason)}
      question={bannerQuestion(f)}
      note={factorNote(f)}
      injuryLine={showInjuryLine(reason) ? INJURY_LINE : undefined}
      onApply={canScale(f) ? noop : undefined}
      onDismiss={noop}
    />
  );
}

export function ComebackGallery() {
  const chip = (w: string, gap = 25) => <ProgressionHint kind="comeback" text={comebackHintText(w)} label={comebackHintLabel(w, gap, { factor: 0.9 })} onApply={noop} />;
  return (
    <>
      <Section title="Comeback banner: cautious default (sick, 16 days)">
        <Banner gapDays={16} reason="sick" />
      </Section>
      <Section title="Comeback banner: personal (travel, 24 days), no reason (45 days), injury (30 days)">
        <Banner gapDays={24} reason="travel" />
        <Banner gapDays={45} />
        <Banner gapDays={30} reason="injured" />
      </Section>
      <Section title="Comeback banner: you usually pick up where you left off (personal 100%), long reason">
        <Banner gapDays={13} reason="work" />
        <Banner gapDays={120} reason="holiday" />
      </Section>
      <Section title="Comeback chip (replaces the normal hint): kg, lb, weighted (+), long weight">
        <div className="flex flex-wrap gap-1.5">
          {chip('72.5 kg')}
          {chip('160 lb')}
          {chip('+7.5 kg')}
          {chip('317.5 kg', 90)}
        </div>
      </Section>
      <Section title="Comeback chip on a card, ghosts scaled after Apply (90% of 80 kg = 72, rounded down to 70 kg)">
        <ExerciseCard name="Bench Press (Barbell)" best="80 kg × 8" e1rm="101.3 kg" columns={cols} showRpe={false}
          hint={{ kind: 'comeback', text: comebackHintText('70 kg'), label: comebackHintLabel('70 kg', 19, { factor: 0.9 }), onApply: noop }}
          onMenu={noop} onAddSet={noop}>
          {['1', '2', '3'].map((l) => (
            <SetRow key={l} setId={`cb${l}`} label={l} type="normal" values={{}} placeholder={{ weight: 70, reps: 8 }} previousText="80 kg × 8"
              columns={cols} unit="kg" showRpe={false} completed={false} weightStepKg={2.5}
              onTypeClick={noop} onPreviousClick={noop} onChange={noop} onToggleComplete={noop} onDelete={noop} />
          ))}
        </ExerciseCard>
      </Section>
      <Section title="Workout summary: comeback progress (0 of 5, 3 of 5, all back, one lift, 17 lifts)">
        {[[0, 5], [3, 5], [5, 5], [0, 1], [11, 17]].map(([back, total]) => (
          <ComebackSummaryLine key={`${back}/${total}`} text={progressText({ back, total })} back={back} total={total} />
        ))}
      </Section>
    </>
  );
}
