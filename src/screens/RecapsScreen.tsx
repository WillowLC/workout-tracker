import { useEffect, useMemo, useRef, useState } from 'react';
import { errorLog, logThrown } from '../lib/errorReporting';
import { useDayNow } from '../lib/useNow';
import { createPortal } from 'react-dom';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { useExerciseMap, useTrackingOf } from '../store/selectors';
import { availableRecaps, computeRecap, monthSummaries, parseRecapKey, recapKey, recapTitle } from '../domain/recap';
import { workoutVolume } from '../domain/records';
import { seededRng } from '../domain/volumeComparison';
import { buildRecapDisplay, compactWeight } from '../lib/recapDisplay';
import { shareElementAsPng } from '../lib/share';
import { formatDate } from '../lib/format';
import { ChangeBadge, RecapCards, RecapPoster } from '../components/RecapCards';
import { Button, Card, EmptyState, MenuList, PageHeader } from '../components/ui';
import { IconChevronLeft, IconChevronRight } from '../components/icons';

/** History → Recaps: every month and year with data. */
export function RecapsScreen() {
  const navigate = useNavigate();
  const workouts = useAppStore((s) => s.workouts);
  const settings = useAppStore((s) => s.settings);
  const trackingOf = useTrackingOf();
  const { months, years } = useMemo(() => availableRecaps(workouts), [workouts]);
  const summaries = useMemo(() => monthSummaries(workouts, trackingOf, settings.countWarmupsInStats), [workouts, trackingOf, settings.countWarmupsInStats]);
  const now = Date.now();
  return (
    <div className="pb-8">
      <PageHeader title="Recaps" left={<Button variant="ghost" aria-label="Back" onClick={() => navigate('/history')}><IconChevronLeft size={20} /></Button>} />
      <main className="px-4 flex flex-col gap-4">
        {!months.length && <Card><EmptyState title="No recaps yet" message="Finish a workout and your month in lifting appears here." /></Card>}
        {years.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-muted uppercase mb-2">Year in lifting</h2>
            <Card className="px-4"><MenuList items={years.map((r) => ({ label: recapTitle(r, now), onClick: () => navigate(`/history/recaps/${recapKey(r)}`) }))} /></Card>
          </section>
        )}
        {months.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-muted uppercase mb-2">Months</h2>
            <Card className="px-4">
              <ul className="flex flex-col -mx-4 divide-y divide-divider">
                {months.map((r) => {
                  const sum = summaries.get(recapKey(r));
                  return (
                    <li key={recapKey(r)}>
                      <button type="button" onClick={() => navigate(`/history/recaps/${recapKey(r)}`)} className="w-full text-left px-4 min-h-[56px] py-2 flex items-center gap-3">
                        <span className="flex-1 min-w-0">
                          <span className="block">{formatDate(new Date(r.year, r.month!, 1).getTime(), { month: 'long', year: 'numeric' })}</span>
                          {sum && <span className="block text-xs text-muted tabular">{sum.partial ? 'So far: ' : ''}{sum.workouts} workout{sum.workouts === 1 ? '' : 's'} · {compactWeight(sum.volumeKg, settings.unit)}</span>}
                        </span>
                        {sum && <ChangeBadge change={sum.change} />}
                        <IconChevronRight size={18} className="text-muted" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </section>
        )}
      </main>
    </div>
  );
}

/** One recap as swipeable cards, with Share (PNG). */
export function RecapScreen() {
  const { key } = useParams();
  const navigate = useNavigate();
  const { workouts, personalRecords, gyms, settings } = useAppStore();
  const showToast = useUiStore((s) => s.showToast);
  const exMap = useExerciseMap();
  const trackingOf = useTrackingOf();
  const ref = useMemo(() => (key ? parseRecapKey(key) : undefined), [key]);
  const now = useDayNow();
  // A new seed each time the recap is opened: a different time comparison each visit, stable while it's open.
  const [seed] = useState(() => String(Math.random()));
  const display = useMemo(() => {
    if (!ref) return undefined;
    const data = computeRecap(ref, { workouts, exMap, prs: personalRecords, gyms, settings }, now);
    const lifetime = ref.kind === 'year' ? workouts.reduce((a, w) => a + workoutVolume(w, trackingOf, settings.countWarmupsInStats), 0) : undefined;
    return { data, view: buildRecapDisplay(data, exMap, settings, now, lifetime, workouts, seededRng(seed)) };
  }, [ref, now, workouts, personalRecords, gyms, settings, exMap, trackingOf, seed]);

  // "Share full recap": render every card stacked off-screen, capture it, then remove it.
  const [poster, setPoster] = useState(false);
  const posterRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!poster) return;
    let cancelled = false;
    void (async () => {
      let r: Awaited<ReturnType<typeof shareElementAsPng>> | 'failed' = 'failed';
      try {
        // Two frames for layout (the trend charts measure their width), then fonts.
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        await document.fonts?.ready;
        const el = posterRef.current;
        if (el) r = await shareElementAsPng(el, `jim-recap-${key}-full`, { backgroundColor: '#0f0e13' });
      } catch (e) {
        // Never leave the screen stuck in "sharing".
        logThrown(errorLog, 'other', e);
      }
      if (cancelled) return;
      if (r === 'downloaded') showToast('Full recap saved as an image');
      if (r === 'failed') showToast('Couldn’t create the image');
      setPoster(false);
    })();
    return () => { cancelled = true; };
  }, [poster, key, showToast]);

  return (
    <div className="min-h-full bg-bg pb-10">
      <PageHeader title={display?.view.title ?? 'Recap'} left={<Button variant="ghost" aria-label="Back" onClick={() => navigate(-1)}><IconChevronLeft size={20} /></Button>} />
      <main className="px-4 max-w-2xl mx-auto">
        {!display || display.data.workouts === 0 ? (
          <EmptyState title="Nothing to recap" message="No workouts in this period." />
        ) : (
          <RecapCards
            display={display.view}
            sharingAll={poster}
            onShareAll={() => setPoster(true)}
            onShare={async (card) => {
              const r = await shareElementAsPng(card, `jim-recap-${key}`, { backgroundColor: 'rgba(0,0,0,0)' });
              if (r === 'downloaded') showToast('Recap card saved as an image');
              if (r === 'failed') showToast('Couldn’t create the image');
            }}
          />
        )}
      </main>
      {poster && display && createPortal(
        <div aria-hidden className="fixed top-0 pointer-events-none" style={{ left: -10000 }}>
          <RecapPoster ref={posterRef} display={display.view} />
        </div>,
        document.body,
      )}
    </div>
  );
}
