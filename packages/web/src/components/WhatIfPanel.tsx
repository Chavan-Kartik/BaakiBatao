import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type { Entry } from '../lib/amounts';
import type { CaseView } from '../lib/case';
import { inr } from '../lib/format';
import { sameTerms, type WhatIf } from '../lib/what-if';
import { cn } from '../lib/utils';
import { Field, fromYesNo, NumberInput, Select, toYesNo, YES_NO } from './fields';
import { Card, PillButton } from './primitives';

/**
 * "What if my policy had said something else?" Each change runs the whole
 * engine again in this tab and the screen redraws from the new result, so the
 * bill, the reasons and the total always belong to one set of terms.
 */
export function WhatIfPanel({
  actual,
  shown,
  terms,
  baseline,
  tookMs,
  onChange,
}: {
  /** The case as it really is. */
  actual: CaseView;
  /** The case under `terms`. */
  shown: CaseView;
  terms: WhatIf;
  baseline: WhatIf;
  tookMs: number;
  onChange: (terms: WhatIf) => void;
}) {
  const [open, setOpen] = useState(false);
  const [wrong, setWrong] = useState<ReadonlySet<keyof WhatIf>>(new Set());
  const changed = !sameTerms(terms, baseline);

  const set = <K extends keyof WhatIf>(key: K, value: WhatIf[K]) => onChange({ ...terms, [key]: value });
  // A half-typed number leaves the last good result on screen instead of recalculating with a blank.
  const number = (key: 'roomRentCapPerDay' | 'copayPercent' | 'coverLeft') => (entry: Entry) => {
    setWrong((w) => {
      const next = new Set(w);
      if (entry === 'invalid') next.add(key);
      else next.delete(key);
      return next;
    });
    if (entry !== 'invalid') set(key, entry as never);
  };

  return (
    <Card className={cn('overflow-hidden print:hidden', changed && 'border-unresolved/40')}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-[12.5px] font-semibold tracking-[-0.02em]">
            <SlidersHorizontal className="size-3.5 shrink-0 text-brand" strokeWidth={2} />
            What if the policy had been different?
          </h2>
          <p className="mt-0.5 text-[11.5px] text-text-3" role="status">
            {changed
              ? `The figures, the bill and the reasons now use your changed terms. Recalculated in ${tookMs < 1 ? 'under 1' : Math.round(tookMs)} ms.`
              : 'Change a term and the whole claim is worked out again.'}
          </p>
        </div>
        <div className="flex gap-1.5">
          {changed && (
            <PillButton
              variant="outline"
              size="sm"
              onClick={() => {
                setWrong(new Set());
                onChange(baseline);
              }}
            >
              <RotateCcw />
              Back to the real terms
            </PillButton>
          )}
          <PillButton variant={open ? 'paper' : 'ink'} size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Close' : 'Try it'}
          </PillButton>
        </div>
      </div>

      {open && (
        <div className="grid gap-3 border-t border-border px-3.5 py-3.5 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Room rent limit a day" {...hint(wrong.has('roomRentCapPerDay'))}>
            {(ids) => (
              <NumberInput {...ids} unit="rupees" value={terms.roomRentCapPerDay} onChange={number('roomRentCapPerDay')} />
            )}
          </Field>
          <Field label="Co-pay" {...hint(wrong.has('copayPercent'))}>
            {(ids) => <NumberInput {...ids} unit="percent" value={terms.copayPercent} onChange={number('copayPercent')} />}
          </Field>
          <Field label="Cover left this year" {...hint(wrong.has('coverLeft'))}>
            {(ids) => <NumberInput {...ids} unit="rupees" value={terms.coverLeft} onChange={number('coverLeft')} />}
          </Field>
          <Field label="Consumables rider">
            {(ids) => (
              <Select
                {...ids}
                value={terms.consumablesRider ? 'yes' : 'no'}
                onChange={(v) => set('consumablesRider', v === 'yes')}
                options={[
                  ['yes', 'Bought'],
                  ['no', 'Not bought'],
                ]}
              />
            )}
          </Field>
          <Field label="Hospital charges more in better rooms">
            {(ids) => (
              <Select
                {...ids}
                value={toYesNo(terms.differentialBilling)}
                onChange={(v) => set('differentialBilling', fromYesNo(v))}
                options={YES_NO}
              />
            )}
          </Field>
        </div>
      )}

      {changed && (
        <dl className="grid gap-px border-t border-border bg-border sm:grid-cols-3">
          <Change label="The policy owed" before={actual.expectedPayable} after={shown.expectedPayable} />
          <Change label="Disputed" before={actual.disputedGross} after={shown.disputedGross} />
          <Change label="Recoverable" before={actual.recoverable} after={shown.recoverable} />
        </dl>
      )}
    </Card>
  );
}

const hint = (wrong: boolean) => (wrong ? { hint: 'That is not a number.', tone: 'wrong' as const } : {});

function Change({ label, before, after }: { label: string; before: number; after: number }) {
  return (
    <div className="bg-surface px-3.5 py-2.5">
      <dt className="text-[11px] font-medium text-text-3">{label}</dt>
      <dd data-numeric className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-[13px]">
        <s className="text-text-3" aria-label={`was ${inr(before)}`}>
          {inr(before)}
        </s>
        <span className="font-semibold">{inr(after)}</span>
        <span className={cn('text-[11.5px]', after === before ? 'text-text-3' : 'text-text-2')}>
          {after === before ? 'no change' : `${after > before ? '+' : '−'} ${inr(Math.abs(after - before))}`}
        </span>
      </dd>
    </div>
  );
}
