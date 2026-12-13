// Component gallery: gym calibration (Phase 7B). Statuses come from the real
// engine on synthetic sessions, so the words match what the app shows.
import type { ReactNode } from 'react';
import { makeOverride } from '../../domain/calibrationOverrides';
import { calibrateExercise, type CalibrationSession, type GymCalibration } from '../../lib/analysis/calibration';
import { mulberry32 } from '../../lib/analysis/random';
import { calibrationSentence, gymStatus } from '../../lib/calibrationDisplay';
import { CalibrationPanel, GymsBlock, type GymRowView } from '../../components/GymCalibration';
import { PreviousCell } from '../../components/PreviousCell';
import { SetRow, type SetColumn } from '../../components/SetRow';
import { ExerciseCard } from '../../components/ExerciseCard';
import { columnsFor } from '../../lib/format';

const noop = () => {};
const DAY = 86_400_000;
const T0 = new Date(2026, 0, 5, 18).getTime();
const cols: SetColumn[] = [{ key: 'weight', label: 'KG' }, { key: 'reps', label: 'REPS' }];

/** Reference gym A every 3 days; `gym` every `every` days, reading `heavier` times heavier. */
function synth(gym: string, heavier: number, opts: { every?: number; days?: number; noise?: number; seed?: number } = {}): CalibrationSession[] {
  const rng = mulberry32(opts.seed ?? 5);
  const out: CalibrationSession[] = [];
  const add = (g: string, day: number, f: number) =>
    out.push({ workoutId: `${g}${day}`, gymKey: g, day, at: T0 + day * DAY, e1rmKg: (100 / f) * (1 + (opts.noise ?? 0.01) * (rng() - 0.5)), reps: 8 });
  for (let d = 0; d < (opts.days ?? 300); d += 3) add('A', d, 1);
  for (let d = 1; d < (opts.days ?? 300); d += opts.every ?? 10) add(gym, d, heavier);
  return out;
}

const REF = 'Iron Works Downtown';
type Example = { name: string; g: GymCalibration };
const examples = (): Example[] => {
  const base = synth('B', 1.15);
  return [
    { name: REF, g: calibrateExercise('x', base).gym('A') },
    { name: 'Hotel Gym', g: calibrateExercise('x', base).gym('B') },
    { name: 'Uni Sports Centre', g: calibrateExercise('x', synth('C', 0.88)).gym('C') },
    { name: 'Garage', g: calibrateExercise('x', synth('D', 1.01)).gym('D') },
    { name: 'Beach Gym', g: calibrateExercise('x', synth('E', 1.15, { days: 20, every: 14 })).gym('E') },
    { name: 'Office Gym', g: calibrateExercise('x', synth('F', 1.15, { noise: 0.6 })).gym('F') },
    { name: 'Climbing Wall Gym', g: calibrateExercise('x', synth('G', 2.5)).gym('G') },
    { name: 'Mum’s Place', g: calibrateExercise('x', base, [makeOverride('x', 'H', 'A', 'custom', 20, 1)]).gym('H') },
    { name: 'Work Gym (a very long gym name that wraps)', g: calibrateExercise('x', base, [makeOverride('x', 'I', 'A', 'different', undefined, 1)]).gym('I') },
    { name: 'Old Gym', g: calibrateExercise('x', base, [makeOverride('x', 'J', 'nowhere', 'custom', 10, 1)]).gym('J') },
    { name: 'New Gym', g: calibrateExercise('x', base).gym('new') },
  ];
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xs font-bold uppercase text-muted border-b border-border pb-1">{title}</h2>
      {children}
    </section>
  );
}

const row = (label: string, extra: Partial<Parameters<typeof SetRow>[0]> = {}) => (
  <SetRow key={label} label={label} type="normal" values={{}} placeholder={{ weight: 45, reps: 10 }} previousText="40 kg × 10" previousAdjusted columns={cols} unit="kg" showRpe={false} completed={false}
    onChange={noop} onToggleComplete={noop} onTypeClick={noop} onPreviousClick={noop} {...extra} />
);

export function CalibrationGallery() {
  const ex = examples();
  const rows: GymRowView[] = ex.map((e, i) => ({ key: String(i), name: e.name, status: gymStatus(e.g, REF) }));
  const hotel = ex[1];
  const sideCols = columnsFor('weight_reps', 'kg', true);
  return (
    <>
      <Section title="Gym calibration: PreviousCell adjusted / plain / long / wrapped (left and right)">
        <div className="w-40"><PreviousCell text="40 kg × 10" adjusted /></div>
        <div className="w-40"><PreviousCell text="40 kg × 10" /></div>
        <div className="w-[88px]"><PreviousCell text="317.5 kg × 10" adjusted /></div>
        <div className="w-[88px]"><PreviousCell text="102.5 kg × 12 / 11" adjusted wrap /></div>
      </Section>
      <Section title="Gym calibration: card with adjusted ghosts (PREVIOUS shows what was lifted; ghosts are this gym's)">
        <ExerciseCard name="Leg Press" best="180 kg × 10" e1rm="240 kg" columns={cols} showRpe={false} onMenu={noop} onAddSet={noop}
          hint={{ kind: 'increase', text: 'Try 50 kg × 8', onApply: noop }} previousNote="other gym">
          {row('1')}
          {row('2', { values: { weight: 45, reps: 10 }, completed: true })}
          {row('3', { previousText: '40 kg × 8', placeholder: { weight: 45, reps: 8 } })}
        </ExerciseCard>
        <ExerciseCard name="Seated Row (Cable)" best="70 kg × 10" columns={sideCols} showRpe previousNote="other gym" superset={{ letter: 'A', colorIndex: 0 }}>
          {row('1', { columns: sideCols, showRpe: true, narrow: true, previousText: '102.5 kg × 12 / 11', placeholder: { weight: 90, repsLeft: 12, repsRight: 11, reps: 11 } })}
        </ExerciseCard>
      </Section>
      <Section title="Gyms block (Exercise detail → Records): every status">
        <GymsBlock referenceName={REF} rows={rows} onOpen={noop} />
      </Section>
      <Section title="Gyms block: nothing to compare yet">
        <GymsBlock rows={[]} onOpen={noop} />
      </Section>
      <Section title="Calibration sheet: learned, opened from a set row">
        <div className="bg-surface rounded-tile p-4">
          <CalibrationPanel exerciseName="Leg Press" gymName={hotel.name} referenceName={REF} isReference={false} status={gymStatus(hotel.g, REF)}
            sentence={calibrationSentence('Leg Press', hotel.name, REF, hotel.g)} example={`46 kg at ${REF} ≈ 40 kg here.`}
            canOverride onChoose={noop} use={{ label: 'Use 40 kg × 10 for set 2', onClick: noop }} />
        </div>
      </Section>
      <Section title="Calibration sheet: still learning / different machine / reference">
        {[ex[4], ex[6], ex[0]].map((e, i) => (
          <div key={e.name} className="bg-surface rounded-tile p-4">
            <CalibrationPanel exerciseName="Lat Pulldown (Cable)" gymName={e.name} referenceName={REF} isReference={i === 2} status={gymStatus(e.g, REF)}
              sentence={calibrationSentence('Lat Pulldown (Cable)', e.name, REF, e.g)} canOverride onChoose={noop} />
          </div>
        ))}
      </Section>
      <Section title="Calibration sheet: your custom setting (editing)">
        <div className="bg-surface rounded-tile p-4">
          <CalibrationPanel exerciseName="Leg Press" gymName={ex[7].name} referenceName={REF} isReference={false} status={gymStatus(ex[7].g, REF)}
            sentence={calibrationSentence('Leg Press', ex[7].name, REF, ex[7].g)} current={{ kind: 'custom', percent: 20 }} canOverride onChoose={noop} />
        </div>
      </Section>
    </>
  );
}
