// Error log UI: the crash screen, the report preview (the user always sees the
// full text before it is shared), the list of logged entries, and the error
// boundaries that show the crash screen.
//
// The crash screen must work when the rest of the app is broken: it uses no
// store, no router and no data, only the error log and plain primitives.
import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { useNavigate, useRouteError } from 'react-router-dom';
import { KIND_LABEL, type ErrorEntry, type ErrorKind } from '../lib/errorLog';
import { currentReport, logCrash } from '../lib/errorReporting';
import { copyReport, shareReport, SHARE_MESSAGE } from '../lib/reportShare';
import { formatDateTime } from '../lib/format';
import { Button, EmptyState } from './ui';
import { IconAlert, IconBug, IconGauge } from './icons';

const PRIVACY_NOTE = 'It has no workout data, exercise names or notes.';

/** The full report text, read-only and scrollable. */
export function ReportText({ report, className = '' }: { report: string; className?: string }) {
  return (
    <pre tabIndex={0} role="region" aria-label="Report text" className={`font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] text-left bg-surface-2 border border-border rounded p-3 overflow-y-auto ${className}`}>
      {report}
    </pre>
  );
}

/** Preview before sharing: the full report, then Share and Copy. */
export function ReportPreview({ report, onCancel }: { report: string; onCancel?: () => void }) {
  const [status, setStatus] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">This is the full report. {PRIVACY_NOTE}</p>
      <ReportText report={report} className="max-h-[45vh]" />
      <div className="flex gap-2 flex-wrap">
        <Button variant="primary" className="flex-1" onClick={async () => setStatus(SHARE_MESSAGE[await shareReport(report)])}>Share now</Button>
        <Button className="flex-1" onClick={async () => setStatus(SHARE_MESSAGE[(await copyReport(report)) ? 'copied' : 'failed'])}>Copy</Button>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
      </div>
      <p role="status" className="text-sm text-muted min-h-[1.25rem]">{status}</p>
    </div>
  );
}

/**
 * "Something went wrong." Reload, Share report (shows the report first) and
 * Copy report. `onHome` adds a way out when the same page keeps crashing.
 */
export function CrashScreen({ report, onReload, onHome, className = '' }: { report: () => string; onReload: () => void; onHome?: () => void; className?: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  return (
    <div role="alert" className={`flex flex-col items-center justify-center gap-4 px-6 py-10 text-center ${className}`}>
      <IconAlert size={40} className="text-warning" />
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">Something went wrong.</h1>
        <p className="text-sm text-muted max-w-xs">Your data is safe on this phone. Reload to carry on. If it keeps happening, share the report so it can be fixed.</p>
      </div>
      {preview === null ? (
        <div className="flex flex-col gap-2 w-full max-w-xs">
          <Button variant="primary" size="lg" onClick={onReload}>Reload</Button>
          <Button onClick={() => { setStatus(null); setPreview(report()); }}>Share report</Button>
          <Button onClick={async () => setStatus(SHARE_MESSAGE[(await copyReport(report())) ? 'copied' : 'failed'])}>Copy report</Button>
          {onHome && <Button variant="ghost" onClick={onHome}>Open the Workout tab</Button>}
          <p role="status" className="text-sm text-muted min-h-[1.25rem]">{status}</p>
        </div>
      ) : (
        <div className="w-full max-w-md">
          <ReportPreview report={preview} onCancel={() => setPreview(null)} />
        </div>
      )}
    </div>
  );
}

const KIND_ICON: Record<ErrorKind, ReactNode> = {
  crash: <IconAlert size={20} />,
  invariant: <IconGauge size={20} />,
  other: <IconBug size={20} />,
};

/** Logged entries, newest first. */
export function ErrorLogList({ entries }: { entries: readonly ErrorEntry[] }) {
  const newestFirst = [...entries].reverse();
  return (
    <ul className="bg-surface rounded-lg border border-border">
      {newestFirst.map((e) => (
        <li key={e.id} className="flex gap-3 px-3 py-3 border-b border-border last:border-0">
          <span className={`mt-0.5 ${e.kind === 'crash' ? 'text-warning' : 'text-muted'}`}>{KIND_ICON[e.kind]}</span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold">
              {KIND_LABEL[e.kind]}
              {e.count > 1 && <span className="font-normal text-muted">, {e.count} times</span>}
            </p>
            <p className="text-xs text-muted">
              <time dateTime={new Date(e.at).toISOString()}>{formatDateTime(e.at)}</time>
              {' on '}
              <span className="font-mono [overflow-wrap:anywhere]">{e.route}</span>
            </p>
            <p className="mt-1 font-mono text-xs [overflow-wrap:anywhere]">{e.message}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The Settings → Error log body: actions and list, or an empty state. */
export function ErrorLogView({ entries, onShare, onCopy, onClear }: { entries: readonly ErrorEntry[]; onShare: () => void; onCopy: () => void; onClear: () => void }) {
  if (!entries.length) {
    return (
      <EmptyState
        title="No errors logged"
        message="Nothing to do. If Jim ever crashes or a number fails a check, it is recorded here so you can share a report."
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">The last {entries.length === 1 ? 'problem' : `${entries.length} problems`} on this phone, newest first. Reports never include workout data, exercise names or notes.</p>
      <div className="flex gap-2">
        <Button variant="primary" className="flex-1" onClick={onShare}>Share report</Button>
        <Button className="flex-1" onClick={onCopy}>Copy</Button>
        <Button variant="ghost" className="!text-danger" onClick={onClear}>Clear</Button>
      </div>
      <ErrorLogList entries={entries} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Boundaries

const reload = () => window.location.reload();
const goHome = () => window.location.assign(import.meta.env.BASE_URL || '/');

/** Outermost boundary (outside the router): catches anything the route boundary can't. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: unknown; failed: boolean }> {
  state = { error: undefined as unknown, failed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    logCrash(error, info.componentStack ?? undefined);
  }

  render() {
    if (this.state.failed) return <CrashScreen className="min-h-screen pt-safe pb-safe" report={() => currentReport()} onReload={reload} onHome={goHome} />;
    return this.props.children;
  }
}

/** The router's errorElement: render errors in any screen, and failed lazy route loads. */
export function RouteErrorScreen() {
  const error = useRouteError();
  const navigate = useNavigate();
  useEffect(() => {
    logCrash(error);
  }, [error]);
  return <CrashScreen className="min-h-screen pt-safe pb-safe" report={() => currentReport()} onReload={reload} onHome={() => navigate('/')} />;
}
