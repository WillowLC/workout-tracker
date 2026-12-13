// Component gallery: race your last session (Phase 9). The words come from
// lib/raceDisplay, so they match the app.
import type { ReactNode } from 'react';
import type { RaceResult } from '../../domain/race';
import { fromDisplayWeight } from '../../domain/units';
import { raceLine, raceSummaryText, raceVisible } from '../../lib/raceDisplay';
import { RaceLine, RaceSummaryLine } from '../../components/Race';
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

const result = (p: Partial<RaceResult>): RaceResult => ({
  comparedId: 'w1', comparedName: 'Push Day', matched: 17, beat: 11, extra: 0, todayKg: 8450, lastKg: 7970,
  change: 8450 / 7970 - 1, beaten: new Set(), notConverted: [], ...p,
});

const STATES: [string, RaceResult][] = [
  ['ahead', result({})],
  ['behind', result({ todayKg: 7570, change: 7570 / 7970 - 1, beat: 3 })],
  ['level, 2 extra sets', result({ todayKg: 7980, change: 7980 / 7970 - 1, extra: 2 })],
  ['bodyweight only (no volume)', result({ change: undefined, todayKg: 0, lastKg: 0, matched: 3, beat: 2 })],
  ['long name, big change, extra', result({ comparedName: 'Upper Body Hypertrophy with Extra Arms and Calves', change: 1.24, extra: 12 })],
  ['hidden: no set done yet', result({ matched: 0, beat: 0, todayKg: 0, lastKg: 0, change: undefined })],
];

/** The header as the workout screen draws it, with the line under it. */
function Header({ r }: { r: RaceResult }) {
  const words = raceVisible(r) ? raceLine(r) : undefined;
  return (
    <div className="rounded-lg border border-border bg-bg overflow-hidden">
      <div className="h-[56px] px-4 flex items-center justify-between">
        <span className="w-11 h-11 rounded-full bg-surface" />
        <span className="font-display tabular text-[26px] font-bold text-accent">12:04</span>
        <span className="h-11 px-[18px] rounded-[12px] bg-accent text-accent-contrast text-[15px] font-bold flex items-center">Finish</span>
      </div>
      {words ? <RaceLine standing={words.standing} text={words.text} extra={words.extra} /> : <p className="px-4 pb-1 text-[11px] text-muted">(nothing shown)</p>}
    </div>
  );
}

export function RaceGallery() {
  const row = (label: string, p: Partial<Parameters<typeof SetRow>[0]>) => (
    <SetRow label={label} type="normal" values={{}} previousText="80 kg × 8" placeholder={{ weight: 80, reps: 8 }} columns={cols} unit="kg" showRpe={false} completed={false}
      onToggleComplete={noop} onChange={noop} {...p} />
  );
  return (
    <>
      <Section title="Race line under the header: ahead / behind / level + extra / no volume / long name / hidden">
        {STATES.map(([k, r]) => (
          <div key={k} className="flex flex-col gap-1">
            <p className="text-[11px] text-muted">{k}</p>
            <Header r={r} />
          </div>
        ))}
      </Section>
      <Section title="Beat last time: set marks (beat / beat + PR / not beaten / not done / superset / RPE on)">
        <div className="bg-surface rounded-lg border border-border py-2 flex flex-col gap-1">
          {row('1', { values: { weight: 82.5, reps: 8 }, completed: true, beat: true })}
          {row('2', { values: { weight: 85, reps: 8 }, completed: true, beat: true, prKinds: ['weight', 'e1rm'] })}
          {row('3', { values: { weight: 80, reps: 7 }, completed: true })}
          {row('4', { beat: true })}
          {row('5', { values: { weight: 317.5, reps: 12 }, completed: true, beat: true, previousText: '315 kg × 12', narrow: true })}
          {row('6', { values: { weight: 82.5, reps: 8, rpe: 8.5 }, completed: true, beat: true, showRpe: true })}
        </div>
      </Section>
      <Section title="Summary line: ahead / behind / level + extra / lb / no volume">
        {[
          result({}),
          result({ todayKg: 7570, change: 7570 / 7970 - 1, beat: 3 }),
          result({ todayKg: 7980, change: 7980 / 7970 - 1, extra: 1 }),
          result({ todayKg: fromDisplayWeight(18630, 'lb'), lastKg: fromDisplayWeight(17570, 'lb'), change: 18630 / 17570 - 1, comparedName: 'Leg Day' }),
          result({ change: undefined, todayKg: 0, lastKg: 0, matched: 4, beat: 1, extra: 2, comparedName: 'Calisthenics' }),
        ].map((r, i) => (
          <RaceSummaryLine key={i} standing={raceLine(r).standing} text={raceSummaryText(r, i === 3 ? 'lb' : 'kg')!} />
        ))}
      </Section>
    </>
  );
}
