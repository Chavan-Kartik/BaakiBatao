import type { LineRef } from '@fc/contracts';
import { reconstruct } from '@fc/engine';
import { AS_OF } from '@fc/fixtures';
import { ArrowRight, Mail, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { BillTable, type LineFilter } from '../components/BillTable';
import { CaseSummary } from '../components/CaseSummary';
import { FindingPanel } from '../components/FindingPanel';
import { PaperPanel } from '../components/PaperPanel';
import { SampleIntro } from '../components/SampleIntro';
import { StepsRail } from '../components/StepsRail';
import { WhatIfPanel } from '../components/WhatIfPanel';
import { Chip, ErrorNote, Page, PillLink } from '../components/primitives';
import { Skeleton } from '../components/ui/skeleton';
import { buildCaseView, buildDemoCaseView, type CaseView } from '../lib/case';
import { STATUS_LABEL } from '../lib/labels';
import { casePaper, samplePaper, type PaperSource } from '../lib/paper';
import { href, type Route } from '../lib/router';
import { useCase } from '../lib/use-case';
import { useIsDesktop } from '../lib/use-media-query';
import { sameTerms, termsOf, withTerms } from '../lib/what-if';
import { CorrectionGrid } from './CorrectionGrid';

/**
 * The workspace: the four figures, the bill they came from, and the reasoning
 * for whichever line is selected. Three surfaces on one screen — an argument
 * is not something a reader should have to navigate.
 */
function Workspace({
  view: actual,
  title = 'Case review',
  subtitle,
  origin,
  correction,
  intro,
  letter,
  paper,
}: {
  view: CaseView;
  title?: string;
  subtitle?: string;
  origin?: React.ReactNode;
  correction?: React.ReactNode;
  /** Sits above the figures. */
  intro?: React.ReactNode;
  /** Where "Draft reconsideration" goes. */
  letter: Route;
  /** The documents themselves, where this edition can show them. */
  paper?: PaperSource;
}) {
  const baseline = useMemo(() => termsOf(actual.input), [actual]);
  const [terms, setTerms] = useState(baseline);
  const { view, tookMs } = useMemo(() => {
    if (sameTerms(terms, baseline)) return { view: actual, tookMs: 0 };
    const started = performance.now();
    const input = withTerms(actual.input, terms);
    const result = reconstruct({ input, rulepack: actual.rulepack, now: AS_OF });
    return { view: buildCaseView(input, result, actual.rulepack), tookMs: performance.now() - started };
  }, [actual, baseline, terms]);
  const imagined = view !== actual;

  const [selectedIndex, setSelectedIndex] = useState(() => {
    const firstDisputed = actual.rows.findIndex((r) => r.disputed > 0);
    return firstDisputed >= 0 ? firstDisputed : 0;
  });
  const [filter, setFilter] = useState<LineFilter>('all');
  const held = view.result.reconciliation.invariantHeld;

  // Side by side, the reasoning is already in view. Stacked, it sits below the
  // bill, so choosing a line has to take the reader there.
  const isDesktop = useIsDesktop();
  const reasoning = useRef<HTMLDivElement>(null);
  const select = (index: number) => {
    setSelectedIndex(index);
    if (isDesktop) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    reasoning.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <>
      <AppHeader
        title={title}
        subtitle={subtitle}
        chips={
          <>
            {origin}
            {imagined && <Chip tone="unresolved">Changed terms</Chip>}
            <Chip tone={held ? 'neutral' : 'disputed'}>
              {held ? <ShieldCheck className="size-3" /> : <TriangleAlert className="size-3" />}
              {held ? 'Every rupee accounted for' : 'Ledger does not balance'}
            </Chip>
          </>
        }
        actions={
          // The letter is about the claim as it is, so it is not offered while the terms are imagined.
          !imagined && (
            <PillLink href={href(letter)} size="sm">
              <Mail />
              Draft reconsideration
            </PillLink>
          )
        }
      />

      <Page wide className="space-y-3">
        {intro}

        <CaseSummary view={view} />

        {correction}

        <WhatIfPanel
          actual={actual}
          shown={view}
          terms={terms}
          baseline={baseline}
          tookMs={tookMs}
          onChange={setTerms}
        />

        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(340px,0.8fr)]">
          <div className="flex min-w-0 flex-col gap-3 max-lg:contents">
            <BillTable
              view={view}
              selectedIndex={selectedIndex}
              filter={filter}
              onSelect={select}
              onFilter={setFilter}
            />
            <div className="max-lg:order-last">
              <StepsRail view={view} />
            </div>
          </div>

          <div ref={reasoning} className="min-w-0 scroll-mt-[68px] space-y-3">
            <FindingPanel view={view} selectedIndex={selectedIndex} />
            {paper && (
              <PaperPanel
                source={paper}
                billRow={selectedIndex >= 0 ? selectedIndex : null}
                sheetRow={view.rows[selectedIndex]?.sheetRow ?? null}
              />
            )}
          </div>
        </div>
      </Page>
    </>
  );
}

/** The sample claim, settled in this browser by the module the API runs. */
export function DemoReview() {
  const view = useMemo(() => buildDemoCaseView(), []);
  return (
    <Workspace
      view={view}
      title="Sample claim"
      subtitle="Settled in your browser when this page opened"
      origin={<Chip tone="unresolved">Made-up data</Chip>}
      intro={<SampleIntro view={view} />}
      letter={{ name: 'demo-letter' }}
      paper={samplePaper}
    />
  );
}

export function CaseReview({ caseId }: { caseId: string }) {
  const { data, view, error } = useCase(caseId);
  const paper = useMemo(() => (view ? casePaper(caseId, view.input) : undefined), [caseId, view]);

  if (error) {
    return (
      <>
        <AppHeader title="Case review" />
        <Page>
          <ErrorNote>{error}</ErrorNote>
        </Page>
      </>
    );
  }

  if (!data) return <ReviewSkeleton />;

  if (data.status === 'AWAITING_CORRECTION' && data.extractedBill && data.correctionTaskToken) {
    return (
      <>
        <AppHeader
          title="Correction needed"
          subtitle="Paused until these rows are right"
          chips={<Chip tone="unresolved">Paused</Chip>}
        />
        <Page wide>
          <CorrectionGrid
            caseId={caseId}
            taskToken={data.correctionTaskToken}
            bill={data.extractedBill}
            flagged={new Set<LineRef>()}
            reason="the lines do not add up to the total printed on the bill"
          />
        </Page>
      </>
    );
  }

  if (!view) {
    const status = (STATUS_LABEL[data.status] ?? data.status).toLowerCase();
    return (
      <>
        <AppHeader title="Case review" chips={<Chip tone="quiet">{STATUS_LABEL[data.status] ?? data.status}</Chip>} />
        <Page>
          <div className="rounded-xl border border-border bg-surface px-5 py-8 text-center">
            <h2 className="text-[16px] font-semibold tracking-[-0.03em] text-text">
              Nothing to review yet — this case is {status}.
            </h2>
            <p className="mx-auto mt-2 max-w-[46ch] text-[12.5px] leading-relaxed text-text-2">
              Nothing is adjudicated until the pack has been read, checksummed and normalised. A wrong
              number stated confidently is worse than no number.
            </p>
            <PillLink
              href={href({ name: 'case', caseId, tab: data.status === 'AWAITING_UPLOAD' ? 'confirm' : 'pipeline' })}
              className="mt-5"
            >
              See where this case is
              <ArrowRight />
            </PillLink>
          </div>
        </Page>
      </>
    );
  }

  const unresolved = new Set<LineRef>(
    view.input.normalisedLines.filter((l) => l.categoryId === null).map((l) => l.lineRef),
  );
  const correction =
    unresolved.size > 0 && data.correctionTaskToken && data.extractedBill ? (
      <CorrectionGrid
        caseId={caseId}
        taskToken={data.correctionTaskToken}
        bill={data.extractedBill}
        flagged={unresolved}
        reason={`${unresolved.size} line${unresolved.size === 1 ? '' : 's'} could not be categorised, so ${unresolved.size === 1 ? 'it was' : 'they were'} not adjudicated`}
      />
    ) : undefined;

  return (
    <Workspace
      view={view}
      correction={correction}
      letter={{ name: 'case', caseId, tab: 'letter' }}
      paper={paper}
    />
  );
}

function ReviewSkeleton() {
  return (
    <>
      <AppHeader title="Case review" subtitle="Loading" />
      <Page wide className="space-y-3">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.72fr)]">
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[86px] rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-[86px] rounded-xl lg:h-full" />
        </div>
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(340px,0.8fr)]">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </Page>
    </>
  );
}
