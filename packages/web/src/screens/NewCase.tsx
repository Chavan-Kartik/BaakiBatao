import type { DocumentKind } from '@fc/contracts';
import { REQUIRED_DOCUMENT_KINDS } from '@fc/contracts';
import { buildDemoPack } from '@fc/fixtures';
import { Download, Info, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { FileCollectionsShelf, FileUploadCard, type FileSlot } from '../components/extras/file-upload-card';
import { LoadingButton } from '../components/extras/loading-button';
import { Card, Chip, ErrorNote, Page, PillButton } from '../components/primitives';
import { api, ApiError } from '../lib/api';
import { IN_BROWSER } from '../lib/edition';
import { DOCUMENT_LABEL } from '../lib/labels';
import { href, navigate } from '../lib/router';
import { fetchSample, SAMPLE_PACKS, type SamplePack } from '../lib/samples';

const KINDS: readonly DocumentKind[] = [
  'POLICY_SCHEDULE',
  'POLICY_WORDING',
  'ITEMISED_BILL',
  'DEDUCTION_SHEET',
  'SETTLEMENT_LETTER',
  // The confirm step asks about the one rider the rules know, so the browser edition has no use for the paper.
  ...(IN_BROWSER ? [] : (['ENDORSEMENT'] as const)),
];

const HINT: Record<DocumentKind, string> = {
  POLICY_SCHEDULE: 'Sum insured, room rent limit, co-pay, deductible.',
  POLICY_WORDING: 'The full wording. The definition of associated medical expenses is in here.',
  ITEMISED_BILL: 'Every line the hospital charged.',
  DEDUCTION_SHEET: 'What the insurer paid on each line, and why.',
  SETTLEMENT_LETTER: 'The final figure. The deduction sheet usually carries it.',
  ENDORSEMENT: 'A consumables rider or other endorsement, if you bought one.',
};

type Slots = Partial<Record<DocumentKind, FileSlot>>;

/**
 * Typed dropzones. The type is what matters: a pack is not a pile of PDFs but
 * a schedule, a wording, a bill and a sheet, and the pipeline needs to know
 * which is which before it reads a byte. Four are required; the button stays
 * disabled until they are in.
 */
export function NewCase() {
  const [slots, setSlots] = useState<Slots>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const have = REQUIRED_DOCUMENT_KINDS.filter((k) => slots[k]).length;
  const missing = REQUIRED_DOCUMENT_KINDS.length - have;

  function put(kind: DocumentKind, file: File | null) {
    setError(null);
    setSlots((s) => {
      const next = { ...s };
      if (file) next[kind] = { file, contentType: file.type || 'application/octet-stream' };
      else delete next[kind];
      return next;
    });
  }

  /** The worked example as JSON, which is what a server with no Textract can read. */
  function loadStructured() {
    const next: Slots = {};
    for (const p of buildDemoPack()) {
      next[p.kind] = { file: new File([p.body], p.filename, { type: p.contentType }), contentType: p.contentType };
    }
    setSlots(next);
    setError(null);
  }

  async function run(pack: Slots) {
    setError(null);
    const entries = KINDS.flatMap((kind) => (pack[kind] ? [{ kind, ...pack[kind] }] : []));
    try {
      setBusy('Opening the case…');
      const { caseId, uploads } = await api.createCase({
        docs: entries.map((e) => ({ kind: e.kind, filename: e.file.name, contentType: e.contentType })),
      });
      for (const target of uploads) {
        const entry = entries.find((e) => e.kind === target.kind)!;
        setBusy(`${IN_BROWSER ? 'Adding' : 'Uploading'} the ${DOCUMENT_LABEL[target.kind].toLowerCase()}…`);
        const bytes = await entry.file.arrayBuffer().catch(() => {
          throw new ApiError(400, `${entry.file.name} could not be opened. It may have been moved or renamed. Add it again.`);
        });
        await api.upload(target, new Blob([bytes], { type: entry.contentType }));
      }
      // Pages have to be read, and what was read has to be confirmed, before anything is calculated.
      if (IN_BROWSER && entries.some((e) => !e.file.name.toLowerCase().endsWith('.json'))) {
        navigate({ name: 'case', caseId, tab: 'confirm' });
        return;
      }
      setBusy('Starting…');
      await api.submit(caseId);
      navigate({ name: 'case', caseId, tab: 'pipeline' });
    } catch (e) {
      setBusy(null);
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
    }
  }

  async function runSample(sample: SamplePack) {
    setError(null);
    setBusy('Fetching the sample…');
    try {
      const pack: Slots = {};
      await Promise.all(
        sample.files.map(async ({ kind, path }) => {
          const file = await fetchSample(path);
          pack[kind] = { file, contentType: file.type };
        }),
      );
      setSlots(pack);
      await run(pack);
    } catch (e) {
      setBusy(null);
      setError(e instanceof Error ? e.message : 'The sample could not be loaded.');
    }
  }

  return (
    <>
      <AppHeader
        title="New case"
        subtitle="Start with a sample, or add your own four documents"
        actions={
          !IN_BROWSER && (
            <PillButton variant="outline" size="sm" onClick={loadStructured} disabled={busy !== null}>
              <Wand2 />
              Fill with the worked example
            </PillButton>
          )
        }
      />

      <Page className="space-y-6">
        {error && <ErrorNote>{error}</ErrorNote>}
        {IN_BROWSER && <Samples busy={busy !== null} onRun={runSample} />}

        <section aria-labelledby="own-papers" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="own-papers" className="text-[14px] font-semibold tracking-[-0.025em]">
              Your own papers
            </h2>
            {IN_BROWSER && <Chip tone="unresolved">Experimental</Chip>}
            <Chip tone={missing === 0 ? 'brand' : 'quiet'}>
              {have} of {REQUIRED_DOCUMENT_KINDS.length} required
            </Chip>
          </div>

          {IN_BROWSER && (
            <div className="flex gap-2.5 rounded-xl border border-border bg-surface px-3.5 py-3">
              <Info className="mt-0.5 size-3.5 shrink-0 text-text-3" strokeWidth={1.75} />
              <p className="text-[12.5px] leading-relaxed text-text-2">
                <span className="font-medium text-text">Your files stay on this device.</span> They are read in this
                browser, never uploaded, and deleted after a day. Reading has only been tested on made-up documents, in
                English, so you check what it read before anything is calculated.
              </p>
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2">
            {KINDS.map((kind) => (
              <FileUploadCard
                key={kind}
                kind={kind}
                hint={HINT[kind]}
                slot={slots[kind] ?? null}
                required={REQUIRED_DOCUMENT_KINDS.includes(kind)}
                disabled={busy !== null}
                onFile={(f) => put(kind, f)}
              />
            ))}
          </div>

          <FileCollectionsShelf slots={slots} onClear={() => setSlots({})} disabled={busy !== null} />

          {!IN_BROWSER && (
            <div className="flex gap-2.5 rounded-xl border border-border bg-surface px-3.5 py-3">
              <Info className="mt-px size-3.5 shrink-0 text-text-3" strokeWidth={1.75} />
              <p className="text-[12px] leading-relaxed text-text-2">
                <span className="font-medium text-text">What this deployment can read.</span> Claim packs in the
                structured format that "fill with the worked example" produces. A scanned PDF uploads and is
                stored, but reading it needs Textract — until that is wired in it fails with a reason, rather
                than inventing a bill.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pb-2">
            <span className="text-[12px] text-text-3" role="status">
              {busy ?? (missing === 0 ? 'The pack is complete.' : `${missing} still missing.`)}
            </span>
            <LoadingButton
              type="button"
              disabled={missing > 0 || busy !== null}
              loading={busy !== null}
              loadingText="Working…"
              onClick={() => run(slots)}
            >
              {IN_BROWSER ? 'Read these documents' : 'Reconstruct the settlement'}
            </LoadingButton>
          </div>
        </section>
      </Page>
    </>
  );
}

function Samples({ busy, onRun }: { busy: boolean; onRun: (s: SamplePack) => void }) {
  return (
    <section aria-labelledby="samples" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="samples" className="text-[14px] font-semibold tracking-[-0.025em]">
          Sample claims
        </h2>
        <Chip tone="unresolved">Made-up data</Chip>
      </div>
      <Card className="divide-y divide-border">
        {SAMPLE_PACKS.map((s) => (
          <article key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3.5">
            <div className="min-w-[220px] flex-1">
              <h3 className="text-[13px] font-semibold tracking-[-0.02em]">{s.title}</h3>
              <p className="mt-0.5 max-w-[60ch] text-[12.5px] leading-relaxed text-text-2">{s.blurb}</p>
              <details className="mt-1.5">
                <summary className="inline-flex cursor-pointer items-center gap-1 text-[12px] text-text-3 hover:text-text">
                  <Download className="size-3" />
                  Download the four documents
                </summary>
                <ul className="mt-1.5 flex flex-wrap gap-x-3.5 gap-y-1">
                  {s.files.map((f) => (
                    <li key={f.kind}>
                      <a
                        href={`${import.meta.env.BASE_URL}${f.path}`}
                        download={`sample-${s.id}-${f.path.split('/').at(-1)}`}
                        className="text-[12px] font-medium text-text underline underline-offset-2"
                      >
                        {DOCUMENT_LABEL[f.kind]}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
            <PillButton disabled={busy} onClick={() => onRun(s)} aria-label={`Run the sample "${s.title}"`}>
              Run this claim
            </PillButton>
          </article>
        ))}
      </Card>
      <p className="px-1 text-[12px] text-text-3">
        Prefer to look first?{' '}
        <PillLinkInline href={href({ name: 'demo' })}>The first claim is already worked out here</PillLinkInline>.
      </p>
    </section>
  );
}

function PillLinkInline(props: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...props} className="font-medium text-text underline underline-offset-2" />;
}
