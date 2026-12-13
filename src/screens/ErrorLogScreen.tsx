// Settings → App → Error log: what went wrong on this phone, with Share, Copy and Clear.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, ConfirmDialog, PageHeader, Sheet } from '../components/ui';
import { IconChevronLeft } from '../components/icons';
import { ErrorLogView, ReportPreview } from '../components/ErrorReport';
import { currentReport, errorLog, useErrorLog } from '../lib/errorReporting';
import { copyReport, SHARE_MESSAGE } from '../lib/reportShare';
import { useUiStore } from '../store/uiStore';

export function ErrorLogScreen() {
  const navigate = useNavigate();
  const entries = useErrorLog();
  const showToast = useUiStore((s) => s.showToast);
  const [preview, setPreview] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="pb-8">
      <PageHeader title="Error log" left={<Button variant="ghost" aria-label="Back" onClick={() => navigate(-1)}><IconChevronLeft size={20} /></Button>} />
      <main className="px-4 flex flex-col gap-3">
        <ErrorLogView
          entries={entries}
          onShare={() => setPreview(currentReport(entries))}
          onCopy={async () => showToast(SHARE_MESSAGE[(await copyReport(currentReport(entries))) ? 'copied' : 'failed'])}
          onClear={() => setConfirmClear(true)}
        />
      </main>

      <Sheet open={preview !== null} title="Error report" onClose={() => setPreview(null)}>
        {preview !== null && <ReportPreview report={preview} />}
      </Sheet>
      <ConfirmDialog
        open={confirmClear}
        title="Clear the error log?"
        message={`This removes ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} from this phone. Your workouts are not affected.`}
        onClose={() => setConfirmClear(false)}
        actions={[{ label: 'Clear log', variant: 'danger', onClick: () => { setConfirmClear(false); errorLog.clear(); showToast('Error log cleared'); } }]}
      />
    </div>
  );
}
