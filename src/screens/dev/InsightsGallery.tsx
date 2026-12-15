// Component gallery: "What works for you" (Phase 11). Hand-built insights in
// the engine's shape (insightFixtures.ts); words from lib/insightsDisplay, so
// they match the app. Local state only: nothing here touches your data.
import { useState, type ReactNode } from 'react';
import type { InsightAction } from '../../lib/analysis/insights';
import { emptyText, learningItems, groupInsights } from '../../lib/insightsDisplay';
import type { InsightsView } from '../../lib/insightsCompute';
import { AdoptTargetSheet, HiddenList, InsightCard, InsightsSkeleton, StillLearning } from '../../components/Insights';
import { Card, EmptyState } from '../../components/ui';
import { InsightsTileView } from '../home/tiles';
import {
  FIX_COMEBACK, FIX_GOOD_DAY, FIX_GOOD_DAY_LIFT, FIX_INSIGHTS, FIX_REP_RANGE, FIX_SET_RANGE, FIX_SET_RANGE_MERGED,
  FIX_VIEW_EMPTY, FIX_VIEW_NEW, FIX_VIEW_NOTHING, FIX_VIEW_SOME, fixName,
} from './insightFixtures';

const noop = () => {};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xs font-bold uppercase text-muted border-b border-border pb-1">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ view }: { view: InsightsView }) {
  const t = emptyText(view);
  return (
    <>
      <Card><EmptyState title={t.title} message={t.message} /></Card>
      <StillLearning items={learningItems(view)} />
    </>
  );
}

export function InsightsGallery() {
  const [targets, setTargets] = useState({ weeklySetTarget: { min: 10, max: 20 }, muscleTargets: {} as Record<string, { min: number; max: number }> });
  const [adopting, setAdopting] = useState<InsightAction | undefined>();
  const [hidden, setHidden] = useState<string[]>([FIX_REP_RANGE.id, FIX_GOOD_DAY_LIFT.id]);
  const shown = FIX_INSIGHTS.filter((i) => !hidden.includes(i.id));
  const card = (i: (typeof FIX_INSIGHTS)[number], open = false, unit: 'kg' | 'lb' = 'kg') => (
    <InsightCard key={i.id} insight={i} names={fixName} unit={unit} targets={targets} onAdopt={setAdopting} onHide={() => setHidden([...hidden, i.id])} defaultOpen={open} />
  );
  return (
    <>
      <Section title="Insight cards, grouped as on the screen: strong and moderate of every kind (Hide this works here)">
        {groupInsights(shown).map((g) => (
          <div key={g.kind} className="flex flex-col gap-2">
            <h3 className="text-[11px] font-bold tracking-[0.12em] uppercase text-muted">{g.heading}</h3>
            {g.insights.map((i) => card(i))}
          </div>
        ))}
        <HiddenList items={FIX_INSIGHTS.filter((i) => hidden.includes(i.id)).map((i) => ({ id: i.id, title: i.title, sentence: i.sentence }))}
          onShow={(id) => setHidden(hidden.filter((h) => h !== id))} defaultOpen />
      </Section>
      <Section title="How we worked this out: set ranges (suspects, high-rep lifts, dropped blocks) / lb">
        {card(FIX_SET_RANGE, true)}
        {card(FIX_SET_RANGE_MERGED, true, 'lb')}
      </Section>
      <Section title="How we worked this out: rep ranges / good days, pooled and a long lift name / comeback history">
        {card(FIX_REP_RANGE, true)}
        {card(FIX_GOOD_DAY, true)}
        {card(FIX_GOOD_DAY_LIFT, true)}
        {card(FIX_COMEBACK, true)}
      </Section>
      <Section title="Target already adopted">
        <InsightCard insight={FIX_SET_RANGE} names={fixName} unit="kg" targets={{ weeklySetTarget: { min: 10, max: 20 }, muscleTargets: { chest_mid: { min: 12, max: 16 } } }} onHide={noop} />
      </Section>
      <Section title="Computing (skeleton)">
        <InsightsSkeleton />
      </Section>
      <Section title="Empty: no workouts / two weeks in / a few months in (Still learning) / everything checked, nothing clear">
        <Empty view={FIX_VIEW_EMPTY} />
        <Empty view={FIX_VIEW_NEW} />
        <StillLearning items={learningItems(FIX_VIEW_SOME)} />
        <Empty view={FIX_VIEW_NOTHING} />
      </Section>
      <Section title="Home tile: computing / top insight (small, wide) / nothing yet / error / demo data">
        <div className="grid grid-cols-2 gap-2.5">
          <InsightsTileView size="small" status="computing" onOpen={noop} />
          <InsightsTileView size="small" status="ready" insight={FIX_GOOD_DAY_LIFT} onOpen={noop} />
          <div className="col-span-2"><InsightsTileView size="wide" status="ready" insight={FIX_SET_RANGE} onOpen={noop} /></div>
          <InsightsTileView size="small" status="ready" onOpen={noop} />
          <InsightsTileView size="small" status="error" onOpen={noop} />
          <div className="col-span-2"><InsightsTileView size="wide" status="ready" insight={FIX_COMEBACK} demo onOpen={noop} /></div>
        </div>
      </Section>
      <AdoptTargetSheet action={adopting} targets={targets} onClose={() => setAdopting(undefined)}
        onConfirm={() => {
          const a = adopting!;
          setTargets({ ...targets, muscleTargets: { ...targets.muscleTargets, ...Object.fromEntries(a.muscles.map((m) => [m, { min: a.min, max: a.max }])) } });
          setAdopting(undefined);
        }} />
    </>
  );
}
