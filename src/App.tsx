import { lazy, Suspense, useEffect } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from './store/appStore';
import { useUiStore } from './store/uiStore';
import { usePwaStore } from './store/pwaStore';
import { formatClock } from './domain/units';
import { useNow } from './lib/useNow';
import { PwaManager } from './pwa/PwaManager';
import { requestPersistentStorage } from './pwa/storage';
import { IS_NATIVE } from './platform/native';

// iPhone app only: automatic backups, restore offer, rest notifications.
const NativeKeepers = IS_NATIVE ? lazy(() => import('./platform/NativeKeepers')) : null;
import { TabBar, ResumeBar, ToastView, UpdateBanner } from './components/shell';
import { PRToast } from './components/PRToast';
import { Welcome } from './components/Welcome';
import { RestTimerKeeper, useRestStatus } from './screens/workout/RestTimerControls';
import { CalibrationKeeper } from './lib/calibrationCache';
import { ComebackKeeper } from './lib/comebackCache';
import { WorkoutHome } from './screens/WorkoutHome';
import { ActiveWorkoutScreen } from './screens/workout/ActiveWorkoutScreen';
import { SummaryScreen } from './screens/workout/SummaryScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { CalendarScreen } from './screens/CalendarScreen';
import { EditWorkoutScreen, WorkoutDetailScreen } from './screens/WorkoutDetailScreen';
import { ExercisesScreen } from './screens/ExercisesScreen';
import { TemplateEditorScreen } from './screens/TemplateEditorScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { FolderPlanScreen } from './screens/FolderPlanScreen';
import { GymDetailScreen } from './screens/GymDetailScreen';
import { GymsScreen } from './screens/GymsScreen';
import { ErrorLogScreen } from './screens/ErrorLogScreen';
import { BodyweightScreen } from './screens/BodyweightScreen';
import { RouteErrorScreen } from './components/ErrorReport';
import { RecapScreen, RecapsScreen } from './screens/RecapsScreen';
import { TrophiesScreen } from './screens/TrophiesScreen';
import { EmptyState, Button } from './components/ui';
import { staleWorkout } from './domain/duration';
import { PageScrollKeeper } from './lib/pageScroll';

function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const active = useAppStore((s) => s.active);
  const { toast, dismissToast, prToast, dismissPRToast } = useUiStore();
  const { needRefresh, applyUpdate } = usePwaStore();
  const now = useNow(1000, !!active);

  const path = location.pathname;
  const fullScreen = path.startsWith('/workout') || path.startsWith('/dev') || path.startsWith('/templates/') || path.endsWith('/edit') || /^\/history\/recaps\/./.test(path);
  const onWorkoutTab = path === '/';
  // Never interrupt an active workout: during one, the banner shows only on the Workout tab
  // and the update is applied after finish/cancel.
  const showUpdate = needRefresh && (!active || onWorkoutTab) && path !== '/workout';

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(dismissToast, 5000);
    return () => clearTimeout(id);
  }, [toast, dismissToast]);

  useEffect(() => {
    if (!prToast) return;
    const id = setTimeout(dismissPRToast, 4500);
    return () => clearTimeout(id);
  }, [prToast, dismissPRToast]);

  return (
    <div className={`min-h-full ${fullScreen ? '' : 'pb-[calc(var(--tabbar-height)+env(safe-area-inset-bottom)+72px)]'}`}>
      {/* Before the page, so a page can still choose where it opens (see lib/pageScroll). */}
      <PageScrollKeeper />
      {showUpdate && <div className="pt-safe"><UpdateBanner duringWorkout={!!active} onReload={applyUpdate} /></div>}
      <div className="max-w-2xl mx-auto">
        <Outlet />
      </div>
      <div className={`fixed inset-x-0 z-40 px-3 flex flex-col gap-2 max-w-2xl mx-auto ${fullScreen ? 'bottom-3 pb-safe' : 'bottom-[calc(var(--tabbar-height)+env(safe-area-inset-bottom)+8px)]'}`}>
        {prToast && <PRToast key={prToast.id} exercise={prToast.exercise} lines={prToast.lines} onDismiss={dismissPRToast} />}
        {toast && <ToastView key={toast.id} message={toast.message} onUndo={toast.undo && (() => { toast.undo!(); dismissToast(); })} onDismiss={dismissToast} />}
        {active && !fullScreen && (
          <LiveResumeBar name={active.name} elapsed={formatClock((now - active.startedAt) / 1000)} stale={!!staleWorkout(active, now)} onClick={() => navigate('/workout')} />
        )}
      </div>
      <RestTimerKeeper />
      <CalibrationKeeper />
      <ComebackKeeper />
      {!fullScreen && <TabBar />}
      <Welcome />
    </div>
  );
}

/** ResumeBar plus the rest countdown, which ticks on its own. */
function LiveResumeBar(props: Omit<Parameters<typeof ResumeBar>[0], 'rest'>) {
  return <ResumeBar {...props} rest={useRestStatus()} />;
}

function NotFound() {
  const navigate = useNavigate();
  return <EmptyState title="Page not found" action={<Button onClick={() => navigate('/')}>Go home</Button>} />;
}

const router = createBrowserRouter(
  [
    {
      element: <Layout />,
      // Render errors in any screen and failed lazy loads: crash screen + error log.
      errorElement: <RouteErrorScreen />,
      children: [
        { path: '/', element: <WorkoutHome /> },
        { path: '/workout', element: <ActiveWorkoutScreen /> },
        { path: '/workout/summary', element: <SummaryScreen /> },
        { path: '/history', element: <HistoryScreen /> },
        { path: '/history/calendar', element: <CalendarScreen /> },
        { path: '/history/recaps', element: <RecapsScreen /> },
        { path: '/history/recaps/:key', element: <RecapScreen /> },
        { path: '/history/records', element: <TrophiesScreen /> },
        { path: '/history/insights', lazy: () => import('./screens/InsightsScreen').then((m) => ({ Component: m.InsightsScreen })) },
        { path: '/history/trophies', element: <Navigate to="/history/records" replace /> },
        { path: '/history/:id', element: <WorkoutDetailScreen /> },
        { path: '/history/:id/edit', element: <EditWorkoutScreen /> },
        { path: '/exercises', element: <ExercisesScreen /> },
        { path: '/exercises/:id', lazy: () => import('./screens/ExerciseDetailScreen').then((m) => ({ Component: m.ExerciseDetailScreen })) },
        { path: '/templates/new', element: <TemplateEditorScreen /> },
        { path: '/templates/:id', element: <TemplateEditorScreen /> },
        { path: '/folders/:name', element: <FolderPlanScreen /> },
        { path: '/settings', element: <SettingsScreen /> },
        { path: '/settings/gyms', element: <GymsScreen /> },
        { path: '/settings/gyms/:id', element: <GymDetailScreen /> },
        { path: '/settings/errors', element: <ErrorLogScreen /> },
        { path: '/settings/bodyweight', element: <BodyweightScreen /> },
        { path: '/settings/about', lazy: () => import('./screens/AboutScreen').then((m) => ({ Component: m.AboutScreen })) },
        { path: '/settings/about/credits', lazy: () => import('./screens/AboutScreen').then((m) => ({ Component: m.CreditsScreen })) },
        { path: '/settings/about/:doc', lazy: () => import('./screens/AboutScreen').then((m) => ({ Component: m.LegalDocScreen })) },
        { path: '/dev/components', lazy: () => import('./screens/DevComponentsScreen').then((m) => ({ Component: m.DevComponentsScreen })) },
        { path: '*', element: <NotFound /> },
      ],
    },
  ],
  // Must match Vite's `base` so deep links work under a sub-path (GitHub Pages).
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' },
);

export function App() {
  const ready = useAppStore((s) => s.ready);
  const init = useAppStore((s) => s.init);
  const setMeta = useAppStore((s) => s.setMeta);

  useEffect(() => {
    void init().then(async () => {
      // The iPhone app keeps its own automatic backups instead (platform/NativeKeepers.tsx).
      if (IS_NATIVE) return;
      const granted = await requestPersistentStorage();
      await setMeta({ persistGranted: granted });
    });
  }, [init, setMeta]);

  return (
    <>
      {/* The App Store updates the iPhone app; the service worker is for the web app only. */}
      {!IS_NATIVE && <PwaManager />}
      {ready ? <RouterProvider router={router} /> : <p className="p-8 text-center text-muted">Loading…</p>}
      {NativeKeepers && ready && <Suspense fallback={null}><NativeKeepers /></Suspense>}
    </>
  );
}
