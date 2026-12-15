// History → What works for you (Phase 11): personal training insights.
// Computed lazily when this screen (or the optional home tile) asks, in a Web
// Worker, cached by data version (lib/insightsCache). A quiet skeleton shows
// until then; navigation never waits for it.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { useExerciseMap } from '../store/selectors';
import { isInsightHidden } from '../domain/hiddenInsights';
import type { InsightAction } from '../lib/analysis/insights';
import { useInsights } from '../lib/insightsCache';
import type { InsightsView } from '../lib/insightsCompute';
import { DEMO_NOTE, INTRO, adoptedTargets, emptyText, groupInsights, learningItems } from '../lib/insightsDisplay';
import { AdoptTargetSheet, HiddenList, InsightCard, InsightsSkeleton, StillLearning } from '../components/Insights';
import { Button, Card, EmptyState, PageHeader } from '../components/ui';
import { IconChevronLeft } from '../components/icons';

export function InsightsScreen() {
  const navigate = useNavigate();
  const state = useInsights(true);
  return (
    <div>
      <PageHeader title="What works for you" left={<Button variant="ghost" aria-label="Back" onClick={() => navigate('/history')}><IconChevronLeft size={20} /></Button>} />
      <main className="px-4 pb-6 flex flex-col gap-4">
        <p className="text-sm text-secondary text-pretty">{INTRO}</p>
        {state.status === 'computing' && <InsightsSkeleton />}
        {state.status === 'error' && (
          <Card>
            <EmptyState title="Couldn’t work this out" message="Something went wrong while looking at your history. It has been added to the error log."
              action={<Button variant="primary" onClick={state.retry}>Try again</Button>} />
          </Card>
        )}
        {state.status === 'ready' && <InsightsBody view={state.view} />}
      </main>
    </div>
  );
}

/** The ready screen: groups of cards, Still learning, the hidden list, or the empty state. */
export function InsightsBody({ view }: { view: InsightsView }) {
  const navigate = useNavigate();
  const settings = useAppStore((s) => s.settings);
  const hidden = useAppStore((s) => s.meta.hiddenInsights);
  const setInsightHidden = useAppStore((s) => s.setInsightHidden);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const showToast = useUiStore((s) => s.showToast);
  const exMap = useExerciseMap();
  const [adopting, setAdopting] = useState<InsightAction | undefined>();

  const source = view.source === 'demo' ? 'demo' : 'real';
  const names = (id: string) => exMap.get(id)?.name ?? 'Deleted exercise';
  const shown = view.insights.filter((i) => !isInsightHidden(hidden, source, i.id));
  const hiddenNow = view.insights.filter((i) => isInsightHidden(hidden, source, i.id));
  const groups = groupInsights(shown);
  const learning = learningItems(view);

  const hide = (id: string) => {
    void setInsightHidden(source, id, true);
    showToast('Hidden. It’s under Show hidden at the bottom.', () => void setInsightHidden(source, id, false));
  };
  const adopt = () => {
    const a = adopting;
    if (!a) return;
    setAdopting(undefined);
    const before = settings.muscleTargets;
    void updateSettings({ muscleTargets: adoptedTargets(a, before) });
    showToast(`Weekly target set to ${a.min}–${a.max}`, () => void updateSettings({ muscleTargets: before }));
  };

  const empty = emptyText(view);
  return (
    <>
      {view.source === 'demo' && <p className="text-xs text-muted">{DEMO_NOTE}</p>}
      {!view.insights.length && (
        <Card>
          <EmptyState title={empty.title} message={empty.message}
            action={!view.workoutCount ? <Button variant="primary" onClick={() => navigate('/')}>Start a workout</Button> : undefined} />
        </Card>
      )}
      {view.insights.length > 0 && !shown.length && (
        <p className="text-sm text-secondary">You’ve hidden every insight. They’re listed under Show hidden below.</p>
      )}
      {groups.map((g) => (
        <section key={g.kind} aria-labelledby={`kind-${g.kind}`} className="flex flex-col gap-2">
          <h2 id={`kind-${g.kind}`} className="text-[11px] font-bold tracking-[0.12em] uppercase text-muted">{g.heading}</h2>
          {g.insights.map((i) => (
            <InsightCard key={i.id} insight={i} names={names} unit={settings.unit} targets={settings} onAdopt={setAdopting} onHide={() => hide(i.id)} />
          ))}
        </section>
      ))}
      <StillLearning items={learning} />
      <HiddenList items={hiddenNow.map((i) => ({ id: i.id, title: i.title, sentence: i.sentence }))} onShow={(id) => void setInsightHidden(source, id, false)} />
      <AdoptTargetSheet action={adopting} targets={settings} onConfirm={adopt} onClose={() => setAdopting(undefined)} />
    </>
  );
}
