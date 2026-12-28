import type { Bucket } from '@fc/contracts';
import { ArrowRight, CircleCheck, TriangleAlert } from 'lucide-react';
import { BRAND } from '../lib/brand';
import type { CaseView } from '../lib/case';
import { inr } from '../lib/format';
import { href } from '../lib/router';
import { cn } from '../lib/utils';
import { Badge, Card, Chip, Money, PillLink } from './primitives';

/** What the visitor is looking at, before the figures. */
export function SampleIntro({ view }: { view: CaseView }) {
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
        <div className="mt-3.5 flex flex-wrap gap-2">
          <PillLink href={href({ name: 'new' })}>
            Try it with documents
            <ArrowRight />
          </PillLink>
          <PillLink href={href({ name: 'lab' })} variant="outline">
            See how it was tested
          </PillLink>
        </div>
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
