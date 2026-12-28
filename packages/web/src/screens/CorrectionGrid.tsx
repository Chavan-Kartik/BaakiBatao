import type { ExtractedTable, LineRef, SubmitCorrectionsRequest } from '@fc/contracts';
import { PenLine } from 'lucide-react';
import { useMemo, useState } from 'react';
import { NumberInput, TextInput } from '../components/fields';
import { PaperPanel } from '../components/PaperPanel';
import { Chip, ErrorNote, Panel, PillButton } from '../components/primitives';
import type { Entry } from '../lib/amounts';
import { api, ApiError } from '../lib/api';
import { inr } from '../lib/format';
import { casePaper } from '../lib/paper';
import { navigate } from '../lib/router';
import { cn } from '../lib/utils';

interface Edit {
  readonly rawDescription?: string;
  readonly amountClaimed?: Entry;
}

/**
 * Editable cells for the rows a human has to settle: a description the
 * lexicon could not place, or a bill that does not add up to its printed
 * total. Submitting resumes the pipeline from normalisation; nothing is
 * adjudicated on the edited rows until the engine has re-run over them.
 *
 * The bill itself sits beside the grid, because the paper is what settles it.
 */
export function CorrectionGrid({
  caseId,
  taskToken,
  bill,
  flagged,
  reason,
}: {
  caseId: string;
  taskToken: string;
  bill: ExtractedTable;
  /** Rows worth the reviewer's attention first; the rest are editable too. */
  flagged: ReadonlySet<LineRef>;
  reason: string;
}) {
  const [edits, setEdits] = useState<Readonly<Record<string, Edit>>>({});
  const [focused, setFocused] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paper = useMemo(() => casePaper(caseId, { billTable: bill, deductionTable: bill }), [caseId, bill]);

  const edit = (ref: LineRef, change: Edit) => setEdits((all) => ({ ...all, [ref]: { ...all[ref], ...change } }));

  const rows: SubmitCorrectionsRequest['rows'] = [];
  let invalid = false;
  let sum = 0;
  for (const row of bill.rows) {
    const { rawDescription, amountClaimed } = edits[row.lineRef] ?? {};
    if (rawDescription?.trim() && rawDescription.trim() !== row.rawDescription) {
      rows.push({ lineRef: row.lineRef, field: 'rawDescription', value: rawDescription.trim() });
    }
    if (amountClaimed === 'invalid') invalid = true;
    // An emptied box means "as it was read", which is what its placeholder shows.
    const amount = typeof amountClaimed === 'number' ? amountClaimed : row.amountClaimed;
    if (amount !== row.amountClaimed) rows.push({ lineRef: row.lineRef, field: 'amountClaimed', value: String(amount) });
    sum += amount;
  }
  const changed = new Set(rows.map((r) => r.lineRef)).size;
  const off = bill.printedTotal === null ? 0 : sum - bill.printedTotal;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api.corrections(caseId, { taskToken, rows });
      navigate({ name: 'case', caseId, tab: 'pipeline' });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'The correction could not be submitted.');
      setBusy(false);
    }
  }

  const grid = (
    <Panel
      title={
        <span className="flex items-center gap-1.5">
          <PenLine className="size-3.5 text-unresolved" strokeWidth={2} />
          Your turn
        </span>
      }
      action={
        <PillButton
          variant={changed > 0 ? 'brand' : 'outline'}
          size="sm"
          disabled={busy || invalid || changed === 0}
          onClick={submit}
        >
          {busy
            ? 'Resuming…'
            : changed === 0
              ? 'No edits yet'
              : off !== 0
                ? 'Continue even so'
                : `Apply ${changed} and re-run`}
        </PillButton>
      }
      className="border-unresolved/30"
    >
      <p className="px-3.5 pt-3 text-[12.5px] leading-relaxed text-text-2">Paused because {reason}.</p>

      {bill.printedTotal !== null && (
        <p
          role="status"
          className={cn(
            'mx-3.5 mt-2.5 rounded-lg px-3 py-2 text-[12.5px]',
            off === 0 ? 'bg-brand-soft text-brand' : 'bg-unresolved-soft text-unresolved',
          )}
        >
          Lines add up to {inr(sum)}. The bill prints {inr(bill.printedTotal)}.{' '}
          <span className="font-semibold">
            {off === 0 ? 'They agree.' : `${inr(Math.abs(off))} ${off < 0 ? 'missing' : 'too much'}.`}
          </span>
        </p>
      )}
      {error && <ErrorNote className="m-3">{error}</ErrorNote>}

      <ul className="mt-3 divide-y divide-border border-t border-border">
        {bill.rows.map((row, i) => {
          const hot = flagged.has(row.lineRef);
          const e = edits[row.lineRef] ?? {};
          return (
            <li
              key={row.lineRef}
              onFocus={() => setFocused(i)}
              className={cn(
                'grid grid-cols-[minmax(0,1fr)_132px] items-center gap-x-2.5 gap-y-1.5 px-3.5 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_140px]',
                hot && 'bg-unresolved-soft/60',
                focused === i && 'bg-selected',
              )}
            >
              <div className="col-span-2 text-[12.5px] text-text sm:col-span-1">
                {row.rawDescription}
                {hot && (
                  <Chip tone="unresolved" className="ml-2">
                    Needs a category
                  </Chip>
                )}
              </div>
              <TextInput
                aria-label={`What "${row.rawDescription}" should say`}
                value={e.rawDescription ?? ''}
                placeholder={hot ? 'e.g. Toiletries' : 'Rename'}
                onChange={(ev) => edit(row.lineRef, { rawDescription: ev.target.value })}
              />
              <NumberInput
                aria-label={`Amount for "${row.rawDescription}"`}
                unit="rupees"
                value={e.amountClaimed ?? null}
                placeholder={inr(row.amountClaimed).replace('₹', '')}
                onChange={(amountClaimed) => edit(row.lineRef, { amountClaimed })}
              />
            </li>
          );
        })}
      </ul>

      <p className="border-t border-border px-3.5 py-3 text-[11.5px] leading-relaxed text-text-3">
        Type only what is wrong. Names it knows include Room rent, ICU charges, Laboratory, Pharmacy, Toiletries and
        Administrative charges. Each edit is recorded as made by hand.
      </p>
    </Panel>
  );

  if (!paper) return grid;
  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(340px,1fr)]">
      {grid}
      <PaperPanel
        source={paper}
        billRow={focused}
        sheetRow={null}
        kinds={['ITEMISED_BILL']}
        startOpen={bill.printedTotal !== null && flagged.size === 0}
      />
    </div>
  );
}
