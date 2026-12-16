// First run: what Jim does with your data, why to back up, and that its
// suggestions are not medical advice, with links to the legal texts. Shown
// once, only while there are no workouts (so existing users never see it).
// Sits below sheets (z-50), so the iPhone app's restore offer appears on top.
import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/appStore';
import { IS_NATIVE } from '../platform/native';
import { Button } from './ui';
import { JimLogo } from './JimLogo';
import { IconAlert, IconCheckCircle, IconDownload } from './icons';

const WELCOMED_KEY = 'jim.welcomed.v1';

function welcomed(): boolean {
  try {
    return localStorage.getItem(WELCOMED_KEY) !== null;
  } catch {
    return false;
  }
}

function Point({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className="text-accent pt-0.5">{icon}</div>
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-muted leading-relaxed">{children}</p>
      </div>
    </div>
  );
}

export function Welcome() {
  const [done, setDone] = useState(welcomed);
  const empty = useAppStore((s) => s.workouts.length === 0 && !s.active);
  const path = useLocation().pathname;
  const navigate = useNavigate();
  // Reading a legal text from here: step aside, and come back after.
  if (done || !empty || path.startsWith('/settings/about')) return null;

  const finish = () => {
    try {
      localStorage.setItem(WELCOMED_KEY, String(Date.now()));
    } catch {
      /* storage blocked: shown again next time */
    }
    setDone(true);
  };
  const link = (to: string, label: string) => (
    <button type="button" className="underline" onClick={() => navigate(to)}>{label}</button>
  );

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="welcome-title" className="fixed inset-0 z-40 bg-bg overflow-y-auto">
      <div className="min-h-full max-w-md mx-auto px-6 pt-safe pb-safe flex flex-col">
        <div className="pt-16 pb-8 flex flex-col items-center gap-3 text-center">
          <JimLogo className="block h-12 w-auto" />
          <h1 id="welcome-title" className="text-xl font-semibold">A workout log that stays on your phone</h1>
        </div>
        <div className="flex flex-col gap-6">
          <Point icon={<IconCheckCircle />} title="Your data stays here">
            No account, no ads, no tracking. Everything you log is stored on this {IS_NATIVE ? 'iPhone' : 'device'} only and never sent anywhere.
          </Point>
          <Point icon={<IconDownload />} title="Back up now and then">
            {IS_NATIVE
              ? 'Jim keeps daily backups on this iPhone. For a copy that survives losing the phone, export a backup to iCloud Drive from Settings, Data.'
              : 'Nobody can restore your data if this device is lost or its storage is cleared. Export a backup from Settings, Data.'}
          </Point>
          <Point icon={<IconAlert />} title="Suggestions are estimates">
            Weight suggestions and insights are worked out from your own logs. They are not medical advice. Choose weights you can lift safely.
          </Point>
        </div>
        <div className="mt-auto pt-10 pb-8 flex flex-col gap-3">
          <Button variant="primary" onClick={finish}>Get started</Button>
          <p className="text-xs text-muted text-center leading-relaxed">
            By continuing you agree to the {link('/settings/about/terms', 'Terms of use')}. Read the {link('/settings/about/privacy', 'Privacy policy')} and {link('/settings/about/safety', 'Health and safety')}.
          </p>
        </div>
      </div>
    </div>
  );
}
