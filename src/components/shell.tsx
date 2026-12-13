// App-shell visual pieces: tab bar, resume bar, toast, banners.
import { NavLink } from 'react-router-dom';
import { Banner, Button } from './ui';
import { IconAlert, IconChevronUp, IconClose, IconExercises, IconHistory, IconSettings, IconWorkout } from './icons';

const TABS = [
  { to: '/', label: 'Workout', icon: <IconWorkout /> },
  { to: '/history', label: 'History', icon: <IconHistory /> },
  { to: '/exercises', label: 'Exercises', icon: <IconExercises /> },
  { to: '/settings', label: 'Settings', icon: <IconSettings /> },
];

export function TabBar() {
  return (
    <nav aria-label="Main" className="fixed bottom-0 inset-x-0 z-30 bg-bg border-t border-border pb-safe">
      <ul className="flex max-w-2xl mx-auto">
        {TABS.map((t) => (
          <li key={t.to} className="flex-1">
            <NavLink
              to={t.to}
              end={t.to === '/'}
              className={({ isActive }) => `flex flex-col items-center justify-center gap-1 min-h-[56px] text-[10px] uppercase tracking-[.1em] ${isActive ? 'text-accent font-bold' : 'text-muted font-semibold'}`}
            >
              {t.icon}
              {t.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Collapsed mini-bar for an in-progress workout, shown on every tab. */
export function ResumeBar({ name, elapsed, onClick, stale = false, rest }: { name: string; elapsed: string; onClick: () => void; stale?: boolean; rest?: string }) {
  return (
    <button type="button" onClick={onClick} className="w-full bg-accent text-accent-contrast rounded-lg px-4 py-2 flex items-center gap-3 shadow-lg text-left">
      <span className="flex-1 min-w-0">
        <span className={`block text-xs ${stale || rest ? 'font-semibold' : 'opacity-70'} ${rest ? 'tabular truncate' : ''}`}>{stale ? 'Left open? Tap to finish it' : rest ?? 'Workout in progress'}</span>
        <span className="block font-semibold truncate">{name}</span>
      </span>
      <span className="tabular font-semibold">{elapsed}</span>
      <IconChevronUp size={20} />
    </button>
  );
}

export function ToastView({ message, onUndo, onDismiss }: { message: string; onUndo?: () => void; onDismiss: () => void }) {
  return (
    <div role="status" className="bg-accent text-accent-contrast rounded-lg px-4 py-2 flex items-center gap-3 shadow-lg">
      <span className="flex-1 text-sm">{message}</span>
      {onUndo && (
        <button type="button" className="font-semibold min-h-[40px] px-2 underline" onClick={onUndo}>
          Undo
        </button>
      )}
      <button type="button" aria-label="Dismiss" className="min-h-[40px] px-2 flex items-center" onClick={onDismiss}><IconClose size={18} /></button>
    </div>
  );
}

export function UpdateBanner({ duringWorkout, onReload }: { duringWorkout: boolean; onReload: () => void }) {
  return (
    <Banner action={duringWorkout ? undefined : <Button size="sm" variant="primary" onClick={onReload}>Reload</Button>}>
      {duringWorkout ? 'Update available — it will be applied when you finish or cancel this workout.' : 'Update available'}
    </Banner>
  );
}

export function InstallHint({ ios, onDismiss }: { ios: boolean; onDismiss: () => void }) {
  return (
    <Banner onDismiss={onDismiss}>
      <p className="font-semibold">Install Jim on your home screen</p>
      <p className="text-muted">
        {ios ? 'In Safari tap Share → Add to Home Screen.' : 'Open the browser menu and tap “Install app”.'} It then works offline like a normal app
        {ios ? ', and on iPhone installed apps keep their data more reliably than browser tabs.' : '.'}
      </p>
    </Banner>
  );
}

/** Amber reminder on History. Dismissing it waits `snoozeDays` before reminding again. */
export function BackupBanner({ onBackup, onDismiss, daysSinceBackup, snoozeDays }: {
  onBackup: () => void;
  onDismiss: () => void;
  /** Undefined: never backed up. */
  daysSinceBackup?: number;
  snoozeDays: number;
}) {
  return (
    <div role="status" className="mx-4 mt-1 mb-3 min-h-16 rounded-[18px] bg-warning-soft py-1.5 pr-1 pl-3.5 flex items-center gap-2.5">
      <IconAlert size={20} className="text-warning" />
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="text-[13px] font-semibold leading-[17px]">Back up your data</span>
        <span className="text-xs leading-4 text-secondary">
          {daysSinceBackup === undefined ? 'Your workouts are stored only on this device' : `Last backup ${daysSinceBackup} day${daysSinceBackup === 1 ? '' : 's'} ago`}
        </span>
      </span>
      <button type="button" onClick={onBackup} className="flex-none h-11 px-3.5 rounded-[14px] bg-warning text-accent-contrast text-[13px] font-bold">Back up</button>
      <button type="button" onClick={onDismiss} aria-label={`Dismiss. Reminds you again in ${snoozeDays} days without a backup`} title="Dismiss"
        className="flex-none w-11 h-11 flex items-center justify-center text-secondary">
        <IconClose size={18} />
      </button>
    </div>
  );
}
