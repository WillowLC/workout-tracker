import { useEffect, useMemo, useState } from 'react';
import { useDayNow } from '../lib/useNow';
import { useNavigate } from 'react-router-dom';
import type { Template, Workout } from '../domain/types';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { useExerciseMap } from '../store/selectors';
import { duplicateTemplate, groupTemplatesByFolder, moveItem, renumberTemplates, reorderFolders } from '../domain/templates';
import { currentFolder, suggestForFolder, type DaySuggestion } from '../domain/schedule';
import { sortedExercises } from '../domain/superset';
import { daysAgo } from '../lib/format';
import { isIOS, isStandalone } from '../pwa/storage';
import { IS_NATIVE } from '../platform/native';
import { Button, Card, ConfirmDialog, EmptyState, Sheet } from '../components/ui';
import { InstallHint } from '../components/shell';
import { JimLogo } from '../components/JimLogo';
import { ReorderList } from '../components/ReorderList';
import { GymMenu } from '../components/GymSelector';
import { BodyweightSheet } from '../components/Bodyweight';
import { IconClose, IconEdit, IconFolder, IconPlus, IconReset } from '../components/icons';
import { PlateauIdeas } from '../components/Plateau';
import { MuscleSelect } from '../components/MuscleSelect';
import { untaggedCustomExercises } from '../domain/muscles';
import { detectPlateaus, recentExerciseIds } from '../domain/plateau';
import { staleWorkout } from '../domain/duration';
import { DEFAULT_LAYOUT, addTile, hiddenTiles, isDefaultLayout, removeTile, resolveLayout, toggleTileSize, type HomeTile, type TileKind } from '../domain/homeLayout';
import { TILE_COMPONENTS, type HomeCtx } from './home/tiles';
import { TILE_INFO } from './home/tileInfo';
import { TileGrid } from './home/TileGrid';
import { useFinishWorkout } from './workout/useFinishWorkout';
import type { Exercise } from '../domain/types';

export function WorkoutHome() {
  const navigate = useNavigate();
  const exMap = useExerciseMap();
  const { templates, folders, workouts, active, startWorkout, cancelActive, saveTemplate, saveTemplates, saveFolders, deleteTemplate, meta, setMeta,
    settings, exercises, snoozePlateau, saveExercises, gyms, setCurrentGym } = useAppStore();
  const [plateauFor, setPlateauFor] = useState<string | null>(null);
  const [tagging, setTagging] = useState<Exercise[] | null>(null);
  const now = Date.now();
  // Whole days only (plateaus, today's suggestion): changes after midnight, not every render.
  const dayNow = useDayNow();
  const plateaus = useMemo(
    () => detectPlateaus(recentExerciseIds(workouts, dayNow), (id) => exMap.get(id)?.trackingType, workouts, settings.countWarmupsInStats, dayNow, meta.plateauSnoozes),
    [workouts, exMap, settings.countWarmupsInStats, meta.plateauSnoozes, dayNow],
  );
  const untagged = useMemo(() => untaggedCustomExercises(exercises), [exercises]);
  const showToast = useUiStore((s) => s.showToast);
  const [preview, setPreview] = useState<Template | null>(null);
  const [pendingStart, setPendingStart] = useState<{ template?: Template } | null>(null);
  const finishWorkout = useFinishWorkout();
  const staleActive = active ? staleWorkout(active, now) : undefined;
  const [confirmDelete, setConfirmDelete] = useState<Template | null>(null);
  const [reordering, setReordering] = useState(false);
  const [gymSheet, setGymSheet] = useState(false);
  const [bwSheet, setBwSheet] = useState(false);
  const groups = useMemo(() => groupTemplatesByFolder(templates, folders), [templates, folders]);
  const folderList = groups.map(([f]) => f).filter(Boolean);
  const byId = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  // Today's workout per folder, and the one to suggest: from the folder you last trained from.
  const suggestion = useMemo((): DaySuggestion | undefined => {
    const f = currentFolder(groups, folders, workouts);
    if (f === undefined) return undefined;
    const list = groups.find(([g]) => g === f)?.[1] ?? [];
    return suggestForFolder(f, folders.find((x) => x.name === f), list, workouts, dayNow);
  }, [groups, folders, workouts, dayNow]);

  const lastPerformed = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of workouts) if (w.templateId) m.set(w.templateId, Math.max(m.get(w.templateId) ?? 0, w.startedAt));
    return m;
  }, [workouts]);

  const doStart = (from?: { template?: Template; repeat?: Workout }) => {
    startWorkout(from);
    navigate('/workout');
  };
  const start = (template?: Template) => {
    setPreview(null);
    if (active) setPendingStart({ template });
    else doStart({ template });
  };

  // Customising the tiles.
  const layout = useMemo(() => resolveLayout(meta.homeTiles), [meta.homeTiles]);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [scrollTo, setScrollTo] = useState<TileKind | null>(null);
  const saveLayout = (l: HomeTile[]) => void setMeta({ homeTiles: l });
  const hidden = hiddenTiles(layout);
  const remove = (kind: TileKind) => {
    const before = layout;
    saveLayout(removeTile(layout, kind));
    showToast(`Removed ${TILE_INFO[kind].name}`, () => saveLayout(before));
  };
  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !adding && !confirmReset && !document.querySelector('[role="dialog"]')) setEditing(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, adding, confirmReset]);
  useEffect(() => {
    if (!scrollTo || adding) return;
    document.querySelector(`[data-tile="${scrollTo}"]`)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    setScrollTo(null);
  }, [scrollTo, adding]);

  const ctx: HomeCtx = {
    now, editing, suggestion, byId, lastPerformed, plateaus,
    openPreview: setPreview,
    start,
    openPlateau: setPlateauFor,
    openGym: () => setGymSheet(true),
    openBodyweight: () => setBwSheet(true),
    openReorder: () => setReordering(true),
  };
  const showInstall = !IS_NATIVE && !editing && !meta.installHintDismissed && !isStandalone();

  return (
    <div>
      <header className="sticky top-0 z-20 bg-bg pt-safe">
        {editing ? (
          <div className="px-4 py-2 min-h-[61px] flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setAdding(true)} className="flex items-center gap-1.5 !px-2"><IconPlus size={18} />Add tile</Button>
            <h1 className="flex-1 text-center font-semibold">Customise</h1>
            <Button size="sm" variant="primary" onClick={() => setEditing(false)} className="min-w-[72px]">Done</Button>
          </div>
        ) : (
          <div className="relative px-4 pt-2 pb-4">
            <h1 aria-label="Jim"><JimLogo className="block mx-auto h-[37px] w-auto" /></h1>
            <button type="button" onClick={() => setEditing(true)} aria-label="Customise home" title="Customise home"
              className="absolute right-2 top-1 w-11 h-11 rounded-full flex items-center justify-center text-muted"><IconEdit size={20} /></button>
          </div>
        )}
      </header>
      {showInstall && <InstallHint ios={isIOS()} onDismiss={() => void setMeta({ installHintDismissed: true })} />}
      <main className="px-4 flex flex-col gap-3 pb-4">
        {editing && <p className="text-xs text-muted text-center -mt-1">Hold and drag a tile to move it. Use the corner buttons to remove it or change its width.</p>}
        {!editing && untagged.length > 0 && !meta.tagPromptDismissed && (
          <Card className="p-3 flex items-center gap-2">
            <button type="button" className="flex-1 text-left" onClick={() => setTagging(untagged)}>
              <p className="font-semibold text-sm">Tag your custom exercises</p>
              <p className="text-xs text-muted">{untagged.length} exercise{untagged.length === 1 ? '' : 's'} without muscles won’t count toward weekly sets.</p>
            </button>
            <button type="button" aria-label="Dismiss" className="min-w-[40px] min-h-[40px] flex items-center justify-center text-muted" onClick={() => void setMeta({ tagPromptDismissed: true })}><IconClose size={18} /></button>
          </Card>
        )}

        {layout.length === 0 ? (
          <Card className="rounded-tile">
            <EmptyState title="Your home is empty" message="Add tiles for the numbers you care about. You can move and resize them any time."
              action={<Button variant="primary" onClick={() => { setEditing(true); setAdding(true); }}>Add tiles</Button>} />
          </Card>
        ) : (
          <TileGrid
            layout={layout}
            editing={editing}
            render={(t) => { const C = TILE_COMPONENTS[t.kind]; return <C size={t.size} ctx={ctx} />; }}
            onChange={saveLayout}
            onRemove={remove}
            onToggleSize={(k) => saveLayout(toggleTileSize(layout, k))}
            onLongPress={() => setEditing(true)}
          />
        )}

        {editing ? (
          <div className="flex flex-col items-center gap-1 pt-3">
            {hidden.length > 0 && <Button variant="secondary" onClick={() => setAdding(true)} className="w-full flex items-center justify-center gap-2"><IconPlus size={18} />Add tile ({hidden.length} hidden)</Button>}
            {!isDefaultLayout(layout) && <Button variant="ghost" className="!text-muted flex items-center gap-1.5" onClick={() => setConfirmReset(true)}><IconReset size={16} />Reset to default layout</Button>}
          </div>
        ) : (
          <button type="button" onClick={() => start()} className="mt-2 min-h-[52px] rounded-[16px] border border-border text-muted text-sm font-medium">Start empty workout</button>
        )}
      </main>

      <Sheet open={adding} title="Add tile" onClose={() => setAdding(false)} footer={<Button variant="primary" className="flex-1" onClick={() => setAdding(false)}>Done</Button>}>
        {hidden.length === 0 ? (
          <p className="text-sm text-muted">Every tile is already on your home screen.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {hidden.map((k) => (
              <li key={k}>
                <button type="button" onClick={() => { saveLayout(addTile(layout, k)); setScrollTo(k); showToast(`Added ${TILE_INFO[k].name}`); }}
                  className="w-full min-h-[60px] flex items-center gap-3 text-left rounded-lg bg-surface-2 px-3 py-2">
                  <span className="w-9 h-9 shrink-0 rounded-full bg-surface flex items-center justify-center text-accent">{TILE_INFO[k].icon}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-sm">{TILE_INFO[k].name}</span>
                    <span className="block text-xs text-muted">{TILE_INFO[k].description}</span>
                  </span>
                  <IconPlus size={20} className="text-accent" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      <ConfirmDialog
        open={confirmReset}
        title="Reset the home screen?"
        message="Every tile goes back to its original place and size, and hidden tiles come back."
        onClose={() => setConfirmReset(false)}
        actions={[{
          label: 'Reset layout', variant: 'danger', onClick: () => {
            const before = layout;
            setConfirmReset(false);
            saveLayout(DEFAULT_LAYOUT.map((t) => ({ ...t })));
            showToast('Home layout reset', () => saveLayout(before));
          },
        }]}
      />

      <BodyweightSheet open={bwSheet} onClose={() => setBwSheet(false)} />
      <Sheet open={gymSheet} title="Current gym" onClose={() => setGymSheet(false)}>
        <GymMenu gyms={gyms} currentId={settings.currentGymId} allowNone
          onPick={(id) => { void setCurrentGym(id); setGymSheet(false); }}
          onAdd={() => { setGymSheet(false); navigate('/settings/gyms'); }}
          onManage={() => { setGymSheet(false); navigate('/settings/gyms'); }} />
      </Sheet>

      <Sheet
        open={!!preview}
        title={preview?.name}
        onClose={() => setPreview(null)}
        footer={preview && <Button variant="primary" size="lg" className="flex-1" onClick={() => start(preview)}>Start Workout</Button>}
      >
        {preview && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted">
              {lastPerformed.get(preview.id) ? `Last done: ${daysAgo(lastPerformed.get(preview.id)!).toLowerCase()}` : 'Never performed'}
              {preview.folder ? ` · ${preview.folder}` : ''}
            </p>
            <ul className="flex flex-col gap-1">
              {sortedExercises(preview).map((te) => (
                <li key={te.order} className="flex justify-between text-sm border-b border-border py-1">
                  <span>{te.sets.length} × {exMap.get(te.exerciseId)?.name ?? 'Unknown'}</span>
                  {te.supersetGroupId && <span className="text-muted">superset</span>}
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => { const id = preview.id; setPreview(null); navigate(`/templates/${id}`); }}>Edit</Button>
              <Button size="sm" onClick={async () => { await saveTemplate(duplicateTemplate(preview)); setPreview(null); showToast('Template duplicated'); }}>Duplicate</Button>
              <Button size="sm" className="!text-danger" onClick={() => { setConfirmDelete(preview); setPreview(null); }}>Delete</Button>
            </div>
          </div>
        )}
      </Sheet>

      <Sheet open={reordering} title="Reorder" onClose={() => setReordering(false)} footer={<Button variant="primary" className="flex-1" onClick={() => setReordering(false)}>Done</Button>}>
        <div className="flex flex-col gap-5">
          {folderList.length > 1 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-bold text-muted uppercase">Folders</h3>
              <ReorderList
                items={folderList.map((f) => ({ id: `folder:${f}`, title: f, icon: <IconFolder size={16} /> }))}
                onMove={(from, to) => void saveFolders(reorderFolders(folders, moveItem(folderList, from, to)))}
              />
            </section>
          )}
          {groups.filter(([, list]) => list.length > 1).map(([folder, list]) => (
            <section key={folder || '_'} className="flex flex-col gap-2">
              <h3 className="text-xs font-bold text-muted uppercase flex items-center gap-1.5">{folder ? <><IconFolder size={15} />{folder}</> : 'Templates'}</h3>
              <ReorderList
                items={list.map((t) => ({ id: t.id, title: t.name }))}
                onMove={(from, to) => void saveTemplates(renumberTemplates(moveItem(list, from, to)))}
              />
            </section>
          ))}
        </div>
      </Sheet>

      <Sheet open={!!plateauFor} title="Plateau" onClose={() => setPlateauFor(null)}>
        {plateauFor && (
          <div className="flex flex-col gap-2">
            <PlateauIdeas exercise={exMap.get(plateauFor)?.name ?? ''} weeks={plateaus.find((p) => p.exerciseId === plateauFor)?.weeks ?? 6}
              onSnooze={() => { void snoozePlateau(plateauFor); setPlateauFor(null); showToast('Plateau alert hidden for 4 weeks'); }} />
            <Button variant="ghost" onClick={() => { const id = plateauFor; setPlateauFor(null); navigate(`/exercises/${id}`); }}>View exercise history</Button>
          </div>
        )}
      </Sheet>

      <Sheet open={!!tagging} title="Tag your custom exercises" onClose={() => setTagging(null)}
        footer={tagging && <Button variant="primary" className="flex-1" onClick={async () => {
          const done = tagging.filter((e) => e.primaryMuscles?.length);
          await saveExercises(done);
          setTagging(null);
          showToast(`Tagged ${done.length} exercise${done.length === 1 ? '' : 's'}`);
          if (done.length === tagging.length) void setMeta({ tagPromptDismissed: true });
        }}>Save</Button>}>
        {tagging && (
          <div className="flex flex-col gap-5">
            <p className="text-sm text-muted">Pick at least one primary muscle for each, so they count toward weekly sets and the muscle map.</p>
            {tagging.map((e, i) => (
              <div key={e.id} className="flex flex-col gap-1">
                <p className="font-semibold">{e.name}</p>
                <MuscleSelect label="Muscles" primary={e.primaryMuscles ?? []} secondary={e.secondaryMuscles ?? []}
                  onChange={(p, s) => setTagging((cur) => cur && cur.map((x, j) => (j === i ? { ...x, primaryMuscles: p, secondaryMuscles: s } : x)))} />
              </div>
            ))}
          </div>
        )}
      </Sheet>

      <ConfirmDialog
        open={!!pendingStart}
        title="Workout in progress"
        message={staleActive?.finishAt !== undefined
          ? `“${active?.name}” is still open, last set at ${new Date(staleActive.finishAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}. Save it as finished then, or resume or discard it?`
          : 'You already have a workout in progress. Resume it, or discard it and start a new one?'}
        onClose={() => setPendingStart(null)}
        actions={[
          ...(staleActive?.finishAt !== undefined && active ? [{
            label: 'Finish it then and start new', variant: 'primary' as const, onClick: async () => {
              const p = pendingStart;
              setPendingStart(null);
              const saved = await finishWorkout(active, { mode: 'discard', at: staleActive.finishAt });
              if (!saved) await cancelActive();
              showToast(saved ? `Saved “${saved.name}”` : 'Discarded the empty workout');
              doStart(p ?? undefined);
            },
          }] : []),
          { label: 'Resume current workout', variant: staleActive?.finishAt !== undefined ? 'secondary' as const : 'primary' as const, onClick: () => { setPendingStart(null); navigate('/workout'); } },
          { label: 'Discard and start new', variant: 'danger', onClick: async () => { const p = pendingStart; setPendingStart(null); await cancelActive(); doStart(p ?? undefined); } },
        ]}
      />
      <ConfirmDialog
        open={!!confirmDelete}
        title={`Delete “${confirmDelete?.name}”?`}
        onClose={() => setConfirmDelete(null)}
        actions={[{
          label: 'Delete template', variant: 'danger', onClick: async () => {
            const t = confirmDelete!;
            setConfirmDelete(null);
            await deleteTemplate(t.id);
            showToast('Template deleted', () => void saveTemplate(t));
          },
        }]}
      />
    </div>
  );
}

