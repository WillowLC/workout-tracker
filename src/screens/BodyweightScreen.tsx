// Bodyweight log: latest value and 30-day change, the 12-month chart (with a
// table as its text equivalent), and every entry, newest first. Reached from
// Settings → Workout and from the Bodyweight tile.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { BodyweightEntry } from '../domain/types';
import { bodyweightChange, latestEntry, newestFirst } from '../domain/bodyweight';
import { useAppStore } from '../store/appStore';
import { formatKg, daysAgo } from '../lib/format';
import { isoToNoon } from '../domain/dayNotes';
import { Button, Card, EmptyState, PageHeader } from '../components/ui';
import { IconChevronLeft, IconChevronRight, IconNote, IconPlus } from '../components/icons';
import { BodyweightChart, BodyweightSheet, BodyweightTable, ChangeLine, formatBwDay } from '../components/Bodyweight';

export function BodyweightScreen() {
  const navigate = useNavigate();
  const entries = useAppStore((s) => s.bodyweight);
  const unit = useAppStore((s) => s.settings.unit);
  const [sheet, setSheet] = useState<{ entry?: BodyweightEntry } | null>(null);
  const [asTable, setAsTable] = useState(false);
  const now = Date.now();
  const sorted = useMemo(() => newestFirst(entries), [entries]);
  const latest = latestEntry(entries);
  const change = useMemo(() => bodyweightChange(entries), [entries]);

  return (
    <div className="pb-8">
      <PageHeader title="Bodyweight" left={<Button variant="ghost" aria-label="Back" onClick={() => navigate(-1)}><IconChevronLeft size={20} /></Button>}
        right={<Button size="sm" variant="primary" onClick={() => setSheet({})}><span className="inline-flex items-center gap-1"><IconPlus size={16} />Log</span></Button>} />
      <main className="px-4 flex flex-col gap-3">
        {!latest ? (
          <Card>
            <EmptyState title="No bodyweight logged yet" message="Log your weight now and then, ideally at the same time of day. You’ll see your trend here and your strength relative to bodyweight on each lift."
              action={<Button variant="primary" onClick={() => setSheet({})}>Log your weight</Button>} />
          </Card>
        ) : (
          <>
            <Card className="p-4 flex flex-col gap-1">
              <p className="text-xs font-semibold uppercase text-muted">Latest</p>
              <p className="flex items-baseline gap-2 flex-wrap">
                <span className="font-display font-bold text-[40px] leading-none tracking-[-0.03em] tabular">{formatKg(latest.weightKg, unit)}</span>
                <span className="text-sm text-muted">{daysAgo(isoToNoon(latest.date), now)}</span>
              </p>
              {change ? <ChangeLine change={change} unit={unit} /> : <p className="text-[13px] text-muted">{entries.length === 1 ? 'Log again to see how it changes.' : 'Change shows with an entry from about 30 days before the latest.'}</p>}
            </Card>

            <Card className="p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase text-muted">Last 12 months ({unit})</h2>
                <Button size="sm" variant="ghost" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>{asTable ? 'Show chart' : 'Show as table'}</Button>
              </div>
              {asTable ? <BodyweightTable entries={entries} now={now} unit={unit} /> : <BodyweightChart entries={entries} now={now} unit={unit} />}
              {!asTable && <p className="text-[11px] text-muted">The line breaks where more than two weeks pass without an entry.</p>}
            </Card>

            <section aria-labelledby="bw-entries">
              <h2 id="bw-entries" className="text-sm font-semibold text-muted uppercase mb-2">All entries ({entries.length})</h2>
              <Card>
                <EntryList entries={sorted} unit={unit} onEdit={(entry) => setSheet({ entry })} />
              </Card>
            </section>
          </>
        )}
      </main>
      <BodyweightSheet open={!!sheet} entry={sheet?.entry} onClose={() => setSheet(null)} />
    </div>
  );
}

const PAGE = 60;

/** Entries newest first, tap to edit. Long logs show in pages so the screen stays quick. */
function EntryList({ entries, unit, onEdit }: { entries: BodyweightEntry[]; unit: 'kg' | 'lb'; onEdit: (e: BodyweightEntry) => void }) {
  const [shownCount, setShownCount] = useState(PAGE);
  return (
    <>
      <ul>
        {entries.slice(0, shownCount).map((e) => (
          <li key={e.id} className="border-b border-border last:border-0">
            <button type="button" onClick={() => onEdit(e)} aria-label={`${formatBwDay(e.date)}, ${formatKg(e.weightKg, unit)}${e.note ? `, note: ${e.note}` : ''}${e.demo ? ', demo' : ''}. Edit`}
              className="w-full flex items-center gap-3 px-3 min-h-[52px] py-2 text-left">
              <span className="flex-1 min-w-0">
                <span className="block text-sm">{formatBwDay(e.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}{e.demo ? <span className="text-muted"> · demo</span> : null}</span>
                {e.note && <span className="flex items-center gap-1 text-xs text-muted min-w-0"><IconNote size={12} /><span className="truncate">{e.note}</span></span>}
              </span>
              <span className="font-semibold tabular whitespace-nowrap">{formatKg(e.weightKg, unit)}</span>
              <IconChevronRight size={16} className="text-muted" />
            </button>
          </li>
        ))}
      </ul>
      {shownCount < entries.length && (
        <div className="p-2 border-t border-border">
          <Button size="sm" variant="ghost" className="w-full" onClick={() => setShownCount((n) => n + PAGE * 2)}>Show more ({entries.length - shownCount} older)</Button>
        </div>
      )}
    </>
  );
}
