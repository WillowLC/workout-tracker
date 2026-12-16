// Settings -> About: privacy policy, terms of use, health and safety, credits
// and licences, and how to get help. Texts live in src/legal/documents.ts.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Card, PageHeader } from '../components/ui';
import { IconChevronLeft, IconChevronRight } from '../components/icons';
import { JimLogo } from '../components/JimLogo';
import { COPYRIGHT_LINE, LEGAL_DOC_IDS, LEGAL_UPDATED, legalDocuments, type Block, type LegalDocId } from '../legal/documents';
import { SUPPORT_EMAIL } from '../lib/errorLog';
import { creditedPhotos } from '../db/exerciseMedia';
import { useAppStore } from '../store/appStore';
import { formatDateTime } from '../lib/format';
import { logThrown, errorLog } from '../lib/errorReporting';
import oflText from '../assets/fonts/OFL-SpaceGrotesk.txt?raw';

const DOCS = legalDocuments(SUPPORT_EMAIL);

function BackHeader({ title }: { title: string }) {
  const navigate = useNavigate();
  return <PageHeader title={title} left={<Button variant="ghost" aria-label="Back" onClick={() => navigate(-1)}><IconChevronLeft size={20} /></Button>} />;
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-sm font-semibold text-muted uppercase mb-2">{children}</h2>;
}

function LinkRow({ label, hint, onClick }: { label: string; hint?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-3 min-h-[52px] py-2 border-b border-border last:border-0 text-left">
      <span className="flex-1">
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <IconChevronRight size={18} className="text-muted" />
    </button>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className="underline" href={href} target="_blank" rel="noreferrer">{children}</a>;
}

export function AboutScreen() {
  const navigate = useNavigate();
  return (
    <div className="pb-8">
      <BackHeader title="About" />
      <main className="px-4 flex flex-col gap-4 max-w-2xl mx-auto">
        <Card className="p-4 flex flex-col items-center gap-1 text-center">
          <JimLogo className="block h-9 w-auto" />
          <p className="text-sm">Version {__APP_VERSION__}</p>
          <p className="text-xs text-muted">Built {formatDateTime(Date.parse(__BUILD_DATE__))}</p>
          <p className="text-xs text-muted">{COPYRIGHT_LINE}</p>
        </Card>

        <section>
          <SectionTitle>Your data</SectionTitle>
          <Card className="p-3 flex flex-col gap-2 text-sm">
            <p>Everything you log stays on this device. Jim has no accounts, no ads, no analytics and no tracking.</p>
            <p className="text-muted">Nothing leaves the device unless you export a file or share a report yourself. That also means nobody can restore your data if it is lost, so export a backup regularly.</p>
          </Card>
        </section>

        <section>
          <SectionTitle>Legal</SectionTitle>
          <Card>
            {LEGAL_DOC_IDS.map((id) => (
              <LinkRow key={id} label={DOCS[id].title} hint={DOCS[id].summary} onClick={() => navigate(`/settings/about/${id}`)} />
            ))}
            <LinkRow label="Credits and licences" hint="Photos, font and open-source software" onClick={() => navigate('/settings/about/credits')} />
          </Card>
        </section>

        <section>
          <SectionTitle>Help</SectionTitle>
          <Card>
            <LinkRow label="Report a problem" hint="See what went wrong on this phone, then share the report" onClick={() => navigate('/settings/errors')} />
            {SUPPORT_EMAIL && (
              <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Jim')}`} className="flex items-center gap-3 px-3 min-h-[52px] py-2">
                <span className="flex-1">
                  <span className="block text-sm">Contact</span>
                  <span className="block text-xs text-muted">{SUPPORT_EMAIL}</span>
                </span>
                <IconChevronRight size={18} className="text-muted" />
              </a>
            )}
          </Card>
        </section>
      </main>
    </div>
  );
}

function BlockView({ block }: { block: Block }) {
  if (typeof block === 'string') return <p className="text-sm leading-relaxed">{block}</p>;
  return (
    <ul className="list-disc pl-5 text-sm leading-relaxed flex flex-col gap-1">
      {block.list.map((item) => <li key={item}>{item}</li>)}
    </ul>
  );
}

export function LegalDocScreen() {
  const { doc } = useParams();
  const d = LEGAL_DOC_IDS.includes(doc as LegalDocId) ? DOCS[doc as LegalDocId] : undefined;
  if (!d) return <div><BackHeader title="Not found" /><p className="px-4 text-sm text-muted">This page does not exist.</p></div>;
  return (
    <div className="pb-8">
      <BackHeader title={d.title} />
      <main className="px-4 flex flex-col gap-5 max-w-2xl mx-auto">
        <p className="text-sm leading-relaxed">{d.intro}</p>
        {d.sections.map((s) => (
          <section key={s.heading} className="flex flex-col gap-2">
            <h2 className="font-semibold">{s.heading}</h2>
            {s.body.map((b, i) => <BlockView key={i} block={b} />)}
          </section>
        ))}
        <p className="text-xs text-muted">Last updated {LEGAL_UPDATED}.</p>
      </main>
    </div>
  );
}

interface LicenseEntry { name: string; version: string; license: string; text: string }

function LicenseText({ summary, text }: { summary: ReactNode; text: string }) {
  return (
    <details className="border-b border-border last:border-0">
      <summary className="px-3 min-h-[48px] py-2 flex items-center gap-2 cursor-pointer text-sm">{summary}</summary>
      <pre className="px-3 pb-3 text-xs text-muted whitespace-pre-wrap break-words font-mono">{text}</pre>
    </details>
  );
}

export function CreditsScreen() {
  const exercises = useAppStore((s) => s.exercises);
  const photos = useMemo(() => {
    const name = (id: string) => exercises.find((e) => e.id === id)?.name ?? id.replace(/^seed-/, '').replace(/-/g, ' ');
    return creditedPhotos().map((p) => ({ ...p, name: name(p.exerciseId) })).sort((a, b) => a.name.localeCompare(b.name));
  }, [exercises]);
  const [packages, setPackages] = useState<LicenseEntry[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let live = true;
    import('../data/licenses.generated.json')
      .then((m) => { if (live) setPackages(m.default); })
      .catch((e: unknown) => { logThrown(errorLog, 'other', e); if (live) setLoadFailed(true); });
    return () => { live = false; };
  }, []);

  return (
    <div className="pb-8">
      <BackHeader title="Credits and licences" />
      <main className="px-4 flex flex-col gap-5 max-w-2xl mx-auto">
        <p className="text-sm leading-relaxed">{COPYRIGHT_LINE} Jim’s code, design, icons, body illustrations and exercise guides are original work. The photos, font and software below are made by others and used under their licences.</p>

        <section>
          <SectionTitle>Exercise photos and muscle data</SectionTitle>
          <Card className="p-3 flex flex-col gap-2 text-sm">
            <p>
              Most exercise photos and the muscle data come from <ExternalLink href="https://github.com/yuhonas/free-exercise-db">free-exercise-db</ExternalLink>, released into the public domain under <ExternalLink href="https://unlicense.org/">the Unlicense</ExternalLink>.
            </p>
            <p className="text-muted">The photos below are by the people named, under the licence shown. Jim shows them resized and recompressed, with no other changes. Photos under a CC BY-SA licence are shared, in that resized form, under the same licence.</p>
          </Card>
          <Card className="mt-2">
            {photos.map((p) => (
              <div key={p.exerciseId} className="px-3 py-2 border-b border-border last:border-0 text-sm">
                <p className="font-medium capitalize">{p.name}</p>
                {p.credits.map((c, i) => (
                  <p key={i} className="text-xs text-muted">
                    Photo: <ExternalLink href={c.source}>{c.author}</ExternalLink>,{' '}
                    {c.licenseUrl ? <ExternalLink href={c.licenseUrl}>{c.license}</ExternalLink> : c.license}
                  </p>
                ))}
                {p.note && <p className="text-xs text-muted">Photo shows {p.note}.</p>}
              </div>
            ))}
          </Card>
        </section>

        <section>
          <SectionTitle>Font</SectionTitle>
          <Card>
            <LicenseText summary={<span className="flex-1">Space Grotesk, SIL Open Font License 1.1</span>} text={oflText.trim()} />
          </Card>
        </section>

        <section>
          <SectionTitle>Open-source software</SectionTitle>
          <p className="text-xs text-muted mb-2">Jim is built with these packages. Tap one to read its licence.</p>
          <Card>
            {packages ? packages.map((p) => (
              <LicenseText key={`${p.name}@${p.version}`} text={p.text}
                summary={<><span className="flex-1">{p.name} <span className="text-muted">{p.version}</span></span><span className="text-xs text-muted">{p.license}</span></>} />
            )) : <p className="px-3 py-3 text-sm text-muted">{loadFailed ? 'Couldn’t load the list. Try again when online.' : 'Loading…'}</p>}
          </Card>
        </section>
      </main>
    </div>
  );
}
