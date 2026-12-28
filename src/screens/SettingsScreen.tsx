import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EQUIPMENT, MUSCLES, type Muscle, type RepRange, type WarmupScheme } from '../domain/types';
import { WARMUP_SCHEMES, describeScheme } from '../domain/warmup';
import { MUSCLE_LABELS } from '../domain/muscles';
import { defaultWeightSteps } from '../domain/weightSteps';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { usePwaStore } from '../store/pwaStore';
import { backupSummary, validateBackup, type Backup } from '../domain/backup';
import { fromDisplayWeight, toDisplayWeight } from '../domain/units';
import { formatDateTime, formatKg, relativeDays } from '../lib/format';
import { exportBodyweightCsv, exportCsv, exportJsonBackup } from '../lib/backupActions';
import { latestEntry } from '../domain/bodyweight';
import { checkForUpdates } from '../pwa/PwaManager';
import { useErrorLog } from '../lib/errorReporting';
import { Button, Card, ConfirmDialog, PageHeader, Toggle } from '../components/ui';
import { NumberInput } from '../components/inputs';
import { RestStepper } from '../components/RestTimer';
import { primeAudio } from '../lib/feedback';
import { REST_SETTING_STEP_SEC } from '../domain/restTimer';
import { IconAlert, IconCheckCircle, IconChevronDown, IconChevronRight } from '../components/icons';
import { IS_NATIVE } from '../platform/native';
import { parseStrongCsv, type StrongFile } from '../domain/strongImport';
import { StrongImportSheet } from '../components/StrongImport';
import { readAutoBackupStatus, saveAutoBackupStatus } from '../platform/autoBackupStatus';

/** Developer tools (demo data, component gallery) stay out of sight unless unlocked: tap the version 7 times. */
const DEV_KEY = 'jim.devTools';
function devToolsUnlocked(): boolean {
  try {
    return import.meta.env.DEV || localStorage.getItem(DEV_KEY) === '1';
  } catch {
    return import.meta.env.DEV;
  }
}

function Row({ label, children, hint }: { label: React.ReactNode; children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex items-center gap-3 px-3 min-h-[52px] py-2 border-b border-border last:border-0">
      <div className="flex-1">
        <p className="text-sm">{label}</p>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function RangeInputs({ label, value, onChange, placeholder }: { label: string; value?: RepRange; placeholder?: RepRange; onChange: (r: RepRange | undefined) => void }) {
  const [min, setMin] = useState<number | undefined>(value?.min);
  const [max, setMax] = useState<number | undefined>(value?.max);
  const commit = (a: number | undefined, b: number | undefined) => {
    if (a === undefined && b === undefined) onChange(undefined);
    else if (a !== undefined && b !== undefined && a <= b) onChange({ min: a, max: b });
  };
  return (
    <div className="flex items-center gap-1.5">
      <div className="w-14"><NumberInput aria-label={`${label} minimum`} decimals={false} value={min} placeholder={placeholder?.min} onChange={(v) => { setMin(v); commit(v, max); }} /></div>
      <span className="text-muted">–</span>
      <div className="w-14"><NumberInput aria-label={`${label} maximum`} decimals={false} value={max} placeholder={placeholder?.max} onChange={(v) => { setMax(v); commit(min, v); }} /></div>
    </div>
  );
}

export function SettingsScreen() {
  const navigate = useNavigate();
  const { settings, updateSettings, meta, workouts, importBackup, resetAll, gyms, loadDemoData, clearDemoData } = useAppStore();
  const [perMuscle, setPerMuscle] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const demoCount = workouts.filter((w) => w.demo).length;
  const showToast = useUiStore((s) => s.showToast);
  const { needRefresh, applyUpdate } = usePwaStore();
  const active = useAppStore((s) => s.active);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<Backup | null>(null);
  const strongRef = useRef<HTMLInputElement>(null);
  const [strongFile, setStrongFile] = useState<StrongFile | null>(null);
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const unit = settings.unit;
  const errorCount = useErrorLog().length;
  const bodyweight = useAppStore((s) => s.bodyweight);
  const latestBw = latestEntry(bodyweight);
  const [devTools, setDevTools] = useState(devToolsUnlocked);
  const devTaps = useRef(0);
  const autoBackup = IS_NATIVE ? readAutoBackupStatus() : null;
  const tapVersion = () => {
    devTaps.current += 1;
    if (devTaps.current < 7) return;
    devTaps.current = 0;
    const next = !devTools;
    try {
      if (next) localStorage.setItem(DEV_KEY, '1');
      else localStorage.removeItem(DEV_KEY);
    } catch {
      /* storage blocked: this visit only */
    }
    setDevTools(next);
    showToast(next ? 'Developer options shown' : 'Developer options hidden');
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const res = validateBackup(JSON.parse(await f.text()));
      if (!res.ok) showToast(`Import failed: ${res.error}`);
      else setPendingImport(res.backup);
    } catch {
      showToast('Import failed: the file is not valid JSON.');
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const onStrongFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const res = parseStrongCsv(await f.text());
      if (!res.ok) showToast(`Import failed: ${res.error}`);
      else setStrongFile(res.file);
    } catch {
      showToast('Import failed: the file couldn’t be read.');
    }
    if (strongRef.current) strongRef.current.value = '';
  };

  const summary = pendingImport ? backupSummary(pendingImport) : null;

  return (
    <div className="pb-8">
      <PageHeader title="Settings" />
      <main className="px-4 flex flex-col gap-4 max-w-2xl mx-auto">
        <section>
          <h2 className="text-sm font-semibold text-muted uppercase mb-2">Workout</h2>
          <Card>
            <Row label="Units">
              <div className="flex bg-surface-2 rounded p-1 gap-1" role="radiogroup" aria-label="Units">
                {(['kg', 'lb'] as const).map((u) => (
                  <button key={u} type="button" role="radio" aria-checked={unit === u} onClick={() => void updateSettings({ unit: u })}
                    className={`px-4 min-h-[36px] rounded text-sm ${unit === u ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`}>{u}</button>
                ))}
              </div>
            </Row>
            <Row label="Barbell weight" hint={`Workouts with no gym, and new gyms (${unit}). Each gym has its own bars.`}>
              <div className="w-20"><NumberInput aria-label="Barbell weight" value={toDisplayWeight(settings.barWeightKg, unit)} onChange={(v) => v !== undefined && void updateSettings({ barWeightKg: fromDisplayWeight(v, unit) })} /></div>
            </Row>
            <Row label="Warm-up sets" hint={describeScheme(settings.warmupScheme)}>
              <div className="flex bg-surface-2 rounded p-1 gap-1" role="radiogroup" aria-label="Warm-up sets">
                {(Object.keys(WARMUP_SCHEMES) as WarmupScheme[]).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={settings.warmupScheme === k} onClick={() => void updateSettings({ warmupScheme: k })}
                    className={`px-3 min-h-[36px] rounded text-sm ${settings.warmupScheme === k ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`}>{WARMUP_SCHEMES[k].label}</button>
                ))}
              </div>
            </Row>
            <Row label="Count warm-ups in stats" hint="Best sets, PRs and volume">
              <Toggle label="Count warm-ups in stats" checked={settings.countWarmupsInStats} onChange={(v) => void updateSettings({ countWarmupsInStats: v })} />
            </Row>
            <Row label="Show RPE column">
              <Toggle label="Show RPE column" checked={settings.showRpe} onChange={(v) => void updateSettings({ showRpe: v })} />
            </Row>
            <Row label="Progression hints" hint="“↑ Try 82.5 kg × 8” under each exercise">
              <Toggle label="Progression hints" checked={settings.progressionHints} onChange={(v) => void updateSettings({ progressionHints: v })} />
            </Row>
            <Row label="Comeback suggestions" hint="After a break: a lighter start and how fast you get back">
              <Toggle label="Comeback suggestions" checked={settings.comebackSuggestions} onChange={(v) => void updateSettings({ comebackSuggestions: v })} />
            </Row>
            <Row label="Race your last session" hint="“4% ahead of last Push Day” as you go, and a mark on each set that beats last time">
              <Toggle label="Race your last session" checked={settings.raceLastSession} onChange={(v) => void updateSettings({ raceLastSession: v })} />
            </Row>
            <Row label="Celebrations" hint="Confetti and a toast when you set a PR">
              <Toggle label="Celebrations" checked={settings.celebrations} onChange={(v) => void updateSettings({ celebrations: v })} />
            </Row>
            <Row label="Rest timer" hint={settings.restTimer ? 'Counts down in the workout header, with ±15 s and Skip' : 'Off: no timer anywhere in the app'}>
              <Toggle label="Rest timer" checked={settings.restTimer} onChange={(v) => void updateSettings({ restTimer: v })} />
            </Row>
            {settings.restTimer && (
              <>
                <Row label="Default rest" hint="Change it for one exercise from its ⋯ menu in a workout">
                  <RestStepper sec={settings.defaultRestSeconds} step={REST_SETTING_STEP_SEC} min={REST_SETTING_STEP_SEC} max={10 * 60} onChange={(v) => void updateSettings({ defaultRestSeconds: v })} />
                </Row>
                <Row label="Start automatically" hint="When you check off a set. In a superset, after the round">
                  <Toggle label="Start rest automatically" checked={settings.autoStartRestTimer} onChange={(v) => void updateSettings({ autoStartRestTimer: v })} />
                </Row>
                <Row label="Sound" hint="A short beep when rest is over. The phone also vibrates where it can">
                  <Toggle label="Rest timer sound" checked={settings.restSound} onChange={(v) => { if (v) primeAudio(); void updateSettings({ restSound: v }); }} />
                </Row>
              </>
            )}
            <Row label="Bodyweight" hint={latestBw ? `Latest ${formatKg(latestBw.weightKg, unit)} · ${bodyweight.length} ${bodyweight.length === 1 ? 'entry' : 'entries'}` : 'Log it for your trend and relative strength'}>
              <Button size="sm" onClick={() => navigate('/settings/bodyweight')}>Open</Button>
            </Row>
            <Row label="Gyms" hint={gyms.length ? `${gyms.length} gym${gyms.length === 1 ? '' : 's'} · current: ${gyms.find((g) => g.id === settings.currentGymId)?.name ?? 'none'}` : 'PREVIOUS per gym'}>
              <Button size="sm" onClick={() => navigate('/settings/gyms')}>Manage</Button>
            </Row>
          </Card>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-muted uppercase mb-2">Weight steps ({unit})</h2>
          <Card>
            {EQUIPMENT.map((eq) => (
              <Row key={eq} label={eq}>
                <div className="w-20"><NumberInput aria-label={`${eq} weight step`} value={toDisplayWeight(settings.weightStepsKg[eq], unit)}
                  onChange={(v) => v && void updateSettings({ weightStepsKg: { ...settings.weightStepsKg, [eq]: fromDisplayWeight(v, unit) } })} /></div>
              </Row>
            ))}
            <div className="px-3 py-2 flex items-center gap-2">
              <p className="flex-1 text-xs text-muted">Used by the ± buttons and progression hints. Override one exercise from its ⋯ menu in a workout.</p>
              <Button size="sm" variant="ghost" onClick={() => void updateSettings({ weightStepsKg: defaultWeightSteps(unit) })}>Reset</Button>
            </div>
          </Card>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-muted uppercase mb-2">Weekly sets per muscle</h2>
          <Card>
            <Row label="Target range" hint="Working sets per muscle per week (secondary muscles count ½)">
              <RangeInputs label="Weekly target" value={settings.weeklySetTarget} onChange={(r) => r && void updateSettings({ weeklySetTarget: r })} />
            </Row>
            <button type="button" aria-expanded={perMuscle} onClick={() => setPerMuscle((v) => !v)} className="w-full flex items-center gap-2 px-3 min-h-[44px] text-sm text-left">
              {perMuscle ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
              Per-muscle targets {settings.muscleTargets && Object.keys(settings.muscleTargets).length ? `(${Object.keys(settings.muscleTargets).length} set)` : ''}
            </button>
            {perMuscle && MUSCLES.map((m: Muscle) => (
              <Row key={m} label={MUSCLE_LABELS[m]}>
                <RangeInputs label={MUSCLE_LABELS[m]} value={settings.muscleTargets?.[m]} placeholder={settings.weeklySetTarget}
                  onChange={(r) => {
                    const next = { ...settings.muscleTargets };
                    if (r) next[m] = r; else delete next[m];
                    void updateSettings({ muscleTargets: next });
                  }} />
              </Row>
            ))}
          </Card>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-muted uppercase mb-2">Data</h2>
          <Card>
            <Row label="Export JSON backup" hint={`Last backup: ${meta.lastBackupAt ? `${formatDateTime(meta.lastBackupAt)} (${relativeDays(meta.lastBackupAt)})` : 'never'}`}>
              <Button size="sm" onClick={() => void exportJsonBackup()}>Export</Button>
            </Row>
            <Row label="Import JSON backup">
              <Button size="sm" onClick={() => fileRef.current?.click()}>Import</Button>
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label="Backup file" onChange={(e) => void onFile(e.target.files?.[0])} />
            </Row>
            <Row label="Import from Strong" hint="The CSV from Strong’s Export data. Adds to your workouts here.">
              <Button size="sm" onClick={() => strongRef.current?.click()}>Import</Button>
              <input ref={strongRef} type="file" accept=".csv,text/csv,text/comma-separated-values,text/plain,.txt" className="hidden" aria-label="Strong export file" onChange={(e) => void onStrongFile(e.target.files?.[0])} />
            </Row>
            <Row label="Export CSV" hint={`${workouts.length} workouts, Strong-style columns`}>
              <Button size="sm" onClick={() => void exportCsv()}>Export</Button>
            </Row>
            <Row label="Export bodyweight CSV" hint={bodyweight.length ? `${bodyweight.length} ${bodyweight.length === 1 ? 'entry' : 'entries'}, a separate file` : 'Nothing logged yet'}>
              <Button size="sm" disabled={!bodyweight.length} onClick={() => void exportBodyweightCsv()}>Export</Button>
            </Row>
            {IS_NATIVE ? (
              <Row label="Automatic backups" hint={`${autoBackup ? `Last saved ${formatDateTime(autoBackup.at)} (${autoBackup.workouts} workouts). ` : 'Saved after every change. '}The last 7 days are kept in the Files app, On My iPhone, Jim. Deleting the app deletes them too, so export a backup to iCloud Drive now and then.`}>
                {autoBackup ? <IconCheckCircle className="text-success" /> : <IconAlert className="text-warning" />}
              </Row>
            ) : (
              <Row label="Persistent storage" hint={meta.persistGranted === true ? 'Granted — the browser won’t evict your data.' : meta.persistGranted === false ? 'Not granted — install the app to the home screen and back up regularly.' : 'Not supported by this browser — back up regularly.'}>
                {meta.persistGranted ? <IconCheckCircle className="text-success" /> : <IconAlert className="text-warning" />}
              </Row>
            )}
          </Card>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-muted uppercase mb-2">App</h2>
          <Card>
            <Row label={<button type="button" className="text-left" onClick={tapVersion}>Version {__APP_VERSION__}</button>} hint={`Built ${formatDateTime(Date.parse(__BUILD_DATE__))}`}>
              {IS_NATIVE ? null : needRefresh ? (
                active ? <span className="text-xs text-muted text-right">Update ready after workout</span> : <Button size="sm" variant="primary" onClick={applyUpdate}>Reload</Button>
              ) : (
                <Button size="sm" onClick={async () => setUpdateMsg(await checkForUpdates())}>Check for updates</Button>
              )}
            </Row>
            {updateMsg && <p role="status" className="px-3 py-2 text-xs text-muted border-b border-border">{updateMsg}</p>}
            <Row label={`Error log (${errorCount})`} hint="Crashes and failed checks on this phone. Never includes workout data.">
              <Button size="sm" onClick={() => navigate('/settings/errors')}>Open</Button>
            </Row>
            <Row label="About Jim" hint="Privacy, terms, health and safety, credits and licences, help">
              <Button size="sm" onClick={() => navigate('/settings/about')}>Open</Button>
            </Row>
          </Card>
        </section>

        {devTools && <section>
          <h2 className="text-sm font-semibold text-muted uppercase mb-2">Developer</h2>
          <Card>
            <Row label="Load demo data" hint="~14 months of tagged demo workouts at two demo gyms. They mix into your stats until cleared.">
              <Button size="sm" disabled={demoBusy} onClick={async () => { setDemoBusy(true); const n = await loadDemoData(); setDemoBusy(false); showToast(`Loaded ${n} demo workouts`); }}>Load</Button>
            </Row>
            <Row label="Clear demo data" hint={demoCount ? `${demoCount} demo workouts. Your own workouts are never touched.` : 'No demo data loaded'}>
              <Button size="sm" disabled={demoBusy || !demoCount} onClick={async () => { setDemoBusy(true); const n = await clearDemoData(); setDemoBusy(false); showToast(`Removed ${n} demo workouts`); }}>Clear</Button>
            </Row>
            <Row label="Component gallery">
              <Button size="sm" onClick={() => navigate('/dev/components')}>Open</Button>
            </Row>
          </Card>
        </section>}

        <Button className="!text-danger" onClick={() => setResetStep(1)}>Reset all data</Button>
        <p className="text-xs text-muted text-center">{IS_NATIVE
          ? 'Jim stores everything on this iPhone only. Deleting the app erases it, including the automatic backups — export a backup first.'
          : 'Jim stores everything on this device only. Deleting the home-screen app (iOS) or clearing site data erases it — export a backup first.'}</p>
      </main>

      {strongFile && <StrongImportSheet file={strongFile} onClose={() => setStrongFile(null)} />}
      <ConfirmDialog
        open={!!pendingImport}
        title="Import backup"
        message={summary && (
          <span>
            This file contains <b>{summary.workouts}</b> workouts, <b>{summary.exercises}</b> exercises ({summary.customExercises} custom) and <b>{summary.templates}</b> templates{summary.bodyweight ? <>, plus <b>{summary.bodyweight}</b> bodyweight entries</> : null}.
            <br />Replace deletes everything currently in the app. Merge adds only items that aren’t already here.
          </span>
        )}
        onClose={() => setPendingImport(null)}
        actions={[
          { label: 'Merge', variant: 'primary', onClick: async () => { const b = pendingImport!; setPendingImport(null); const r = await importBackup(b, 'merge'); showToast(`Merged: ${r.added} added, ${r.skipped} already present`); } },
          { label: 'Replace all data', variant: 'danger', onClick: async () => { const b = pendingImport!; setPendingImport(null); await importBackup(b, 'replace'); showToast('Backup restored'); } },
        ]}
      />
      <ConfirmDialog open={resetStep === 1} title="Reset all data?" message="This deletes every workout, template and custom exercise on this device." onClose={() => setResetStep(0)}
        actions={[{ label: 'Continue', variant: 'danger', onClick: () => setResetStep(2) }]} />
      <ConfirmDialog open={resetStep === 2} title="Are you absolutely sure?" message="This cannot be undone. Consider exporting a backup first." onClose={() => setResetStep(0)}
        actions={[
          { label: 'Export backup first', onClick: () => void exportJsonBackup() },
          {
            label: 'Delete everything', variant: 'danger', onClick: async () => {
              setResetStep(0);
              await resetAll();
              if (IS_NATIVE) {
                // Everything means everything: the automatic backup files too.
                const { deleteAll } = await import('../platform/autoBackupNative');
                await deleteAll();
                saveAutoBackupStatus(null);
              }
              showToast('All data reset');
            },
          },
        ]} />
    </div>
  );
}
