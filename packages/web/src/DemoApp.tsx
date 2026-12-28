import type { Bucket } from '@fc/contracts';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { Badge, Card, Chip, Money, PillLink, Square } from './components/primitives';
import { BRAND, TAGLINE } from './lib/brand';
import { buildDemoCaseView, type CaseView } from './lib/case';
import { inr } from './lib/format';
import { cn } from './lib/utils';
import { Workspace } from './screens/Review';

const REPO = 'https://github.com/Chavan-Kartik/BaakiBatao';

/**
 * The static demo: one made-up claim, settled in the browser by @fc/engine.
 *
 * It replaces the product shell rather than disabling parts of it. Uploads,
 * the case list, the live pipeline and signed certificates all need the
 * server, so none of them is offered here, and the footer says so.
 */
export function DemoApp() {
  const view = useMemo(() => buildDemoCaseView(), []);

  return (
    <div className="flex min-h-dvh flex-col bg-canvas font-geist tracking-[-0.01em] text-text">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-[52px] w-full max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Square size={12} className="shrink-0 rounded-[2px]" />
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-semibold leading-none tracking-[-0.035em]">
                {BRAND}
              </span>
              <span className="mt-1 block truncate text-[10.5px] leading-none text-text-2">
                {TAGLINE}
              </span>
            </span>
          </div>
          <PillLink href={REPO} target="_blank" rel="noreferrer" variant="outline" size="sm">
            Code on GitHub
          </PillLink>
        </div>
      </header>

      <main className="flex-1">
        <Workspace view={view} demo intro={<Intro view={view} />} />
      </main>

      <Footer />
    </div>
  );
}

function Intro({ view }: { view: CaseView }) {
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.72fr)]">
      <Card className="p-4 sm:p-5">
        <Chip tone="unresolved">Sample claim · made-up data</Chip>
        <h2 className="mt-3 max-w-[24ch] text-[22px] font-semibold leading-[1.1] tracking-[-0.04em] sm:text-[26px]">
          Which of the insurer&apos;s cuts hold up?
        </h2>
        <p className="mt-2.5 max-w-[62ch] text-[13.5px] leading-relaxed text-text-2">
          A hospital billed {inr(view.billTotal)}. The insurer paid {inr(view.actualPaid)}. {BRAND}{' '}
          rechecks every deduction against the policy and the regulator&apos;s rules, and gives each
          one a verdict. Select any line of the bill to read the working and the clause.
        </p>
        <p className="mt-2.5 max-w-[62ch] text-[12.5px] leading-relaxed text-text-2">
          The patient, hospital, insurer and amounts are invented. The calculation is real: it ran
          in your browser when this page opened.
        </p>
        <dl className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-3">
          <Verdict bucket="INCORRECTLY_APPLIED">The rules do not support this cut.</Verdict>
          <Verdict bucket="CORRECTLY_APPLIED">The policy allows this cut.</Verdict>
          <Verdict bucket="UNRESOLVED">
            No reason was given, so it asks instead of guessing.
          </Verdict>
        </dl>
      </Card>

      <SumCheck view={view} />
    </div>
  );
}

function Verdict({ bucket, children }: { bucket: Bucket; children: string }) {
  return (
    <div>
      <dt>
        <Badge bucket={bucket} />
      </dt>
      <dd className="mt-1.5 text-[12.5px] leading-snug text-text-2">{children}</dd>
    </div>
  );
}

/** The reconciliation as a sum a reader can redo, down to the difference. */
function SumCheck({ view }: { view: CaseView }) {
  const withheld = view.billTotal - view.actualPaid;
  const placed = view.disputedGross + view.defendedTotal + view.unexplained;
  const difference = withheld - placed;
  const balances = difference === 0 && view.result.reconciliation.invariantHeld;

  return (
    <Card className="p-4">
      <h2 className="text-[13px] font-semibold tracking-[-0.02em]">Do the deductions add up?</h2>
      <dl className="mt-2">
        <SumRow label="Hospital billed" value={inr(view.billTotal)} />
        <SumRow label="Insurer paid" value={`− ${inr(view.actualPaid)}`} />
        <SumRow label="Withheld" value={inr(withheld)} total />
        <SumRow label="Disputed" value={inr(view.disputedGross)} className="mt-3" />
        <SumRow label="Lawful" value={`+ ${inr(view.defendedTotal)}`} />
        <SumRow label="Unresolved" value={`+ ${inr(view.unexplained)}`} />
        <SumRow label="Placed by the engine" value={inr(placed)} total />
      </dl>
      <p
        className={cn(
          'mt-3 flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-medium',
          balances ? 'bg-brand-soft text-brand' : 'bg-disputed-soft text-disputed',
        )}
      >
        {balances ? (
          <CircleCheck className="size-4 shrink-0" />
        ) : (
          <TriangleAlert className="size-4 shrink-0" />
        )}
        {balances ? `Yes, exactly. Difference: ${inr(0)}` : `No. Difference: ${inr(difference)}`}
      </p>
    </Card>
  );
}

function SumRow({
  label,
  value,
  total = false,
  className,
}: {
  label: string;
  value: string;
  total?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-4 py-1',
        total && 'border-t border-border-strong',
        className,
      )}
    >
      <dt className={cn('text-[12.5px]', total ? 'font-semibold' : 'text-text-2')}>{label}</dt>
      <dd>
        <Money value={value} className={cn('text-[13px]', total && 'font-semibold')} />
      </dd>
    </div>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto grid w-full max-w-[1400px] gap-5 px-4 py-6 text-[12.5px] leading-relaxed text-text-2 sm:px-6 md:grid-cols-3">
        <div>
          <h2 className="font-semibold text-text">Not legal advice</h2>
          <p className="mt-1">
            This page shows arithmetic and the clauses behind it. It does not advise you on your
            rights.
          </p>
        </div>
        <div>
          <h2 className="font-semibold text-text">What this demo leaves out</h2>
          <p className="mt-1">
            Uploading your own papers, reading scanned documents and signed certificates need a
            server. They are in the code, but not on this page.
          </p>
        </div>
        <div>
          <h2 className="font-semibold text-text">Built by</h2>
          <p className="mt-1">
            <FooterLink href="https://github.com/Chavan-Kartik">Kartik Chavan</FooterLink> and{' '}
            <FooterLink href="https://github.com/Eshan05">Eshan05</FooterLink>, for Bharat Builds
            Tour: First Commit, September 2026.
          </p>
        </div>
      </div>
    </footer>
  );
}

function FooterLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-text underline underline-offset-2"
    >
      {children}
    </a>
  );
}
