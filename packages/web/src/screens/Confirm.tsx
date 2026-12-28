import type { BBox, CategoryId, DocumentKind, Paise, RoomCategory } from '@fc/contracts';
import type { ExtractedPack } from '@fc/pipeline';
import { CircleCheck, FileText, Loader, Plus, TriangleAlert } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { Field, fromYesNo, NumberInput, Select, TextInput, toYesNo, YES_NO, type YesNo } from '../components/fields';
import { Card, Chip, ErrorNote, FilterChip, Page, Panel, PillButton, PillLink } from '../components/primitives';
import { ProgressBar } from '../components/extras/progress-bar';
import { Skeleton } from '../components/ui/skeleton';
import type { Entry, Unit } from '../lib/amounts';
import { inr } from '../lib/format';
import { DOCUMENT_LABEL, ROOM_LABEL } from '../lib/labels';
import { confirmAndSubmit, openDocument, readPack, type PackDocument, type PackReading, type SavedFile } from '../lib/local/api';
import { href, navigate } from '../lib/router';
import { cn } from '../lib/utils';

const PagePreview = lazy(() => import('../components/PagePreview').then((m) => ({ default: m.PagePreview })));

/** Below this, a figure recognised in a photo is worth a second look. */
const SURE = 85;

/**
 * Between reading and calculating: what was read, put to the person who has
 * the papers. The engine is exact, so a wrong limit gives an exactly wrong
 * answer. Nothing found is left blank, and a blank stays "not known".
 */
export function Confirm({ caseId }: { caseId: string }) {
  const [progress, setProgress] = useState<{ message: string; fraction: number | null }>({ message: 'Opening the case', fraction: null });
  const [read, setRead] = useState<PackReading | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    readPack(caseId, (message, fraction) => !gone && setProgress({ message, fraction })).then(
      (r) => !gone && setRead(r),
      (e: Error) => !gone && setError(e.message),
    );
    return () => {
      gone = true;
    };
  }, [caseId]);

  const problems = read?.docs.filter((d) => d.problem !== null) ?? [];

  return (
    <>
      <AppHeader
        title="Check what was read"
        subtitle="Compare it with your papers. Nothing has been calculated yet."
      />
      {error ? (
        <Page className="space-y-3">
          <ErrorNote>{error}</ErrorNote>
          {/* What was already read is kept, so this carries on from there. */}
          <PillButton type="button" size="sm" onClick={() => window.location.reload()}>
            Try again
          </PillButton>
        </Page>
      ) : !read ? (
        <Page>
          <Card className="px-5 py-8" >
            <div className="mx-auto max-w-[420px]" role="status">
              <p className="mb-3 flex items-center gap-2 text-[13px] font-medium">
                <Loader className="size-4 animate-spin text-brand" />
                {progress.message}
              </p>
              <ProgressBar value={(progress.fraction ?? 0) * 100} indeterminate={progress.fraction === null} />
              <p className="mt-3 text-[12px] leading-relaxed text-text-3">
                This happens on your device. PDFs take a moment; a photo takes a few seconds a page.
              </p>
            </div>
          </Card>
        </Page>
      ) : read.pack === null ? (
        <Page className="space-y-3">
          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-disputed">
              <TriangleAlert className="size-4" />
              {problems.length === 1 ? 'One document could not be read' : `${problems.length} documents could not be read`}
            </h2>
            <ul className="mt-2.5 space-y-2 text-[13px] leading-relaxed">
              {problems.map((d) => (
                <li key={d.kind}>
                  <span className="font-medium">{DOCUMENT_LABEL[d.kind]}</span>{' '}
                  <span className="text-text-3">({d.filename})</span>: {sentence(d.problem!)}
                </li>
              ))}
            </ul>
            <PillLink href={href({ name: 'new' })} className="mt-4">
              Start again with better copies
            </PillLink>
          </Card>
        </Page>
      ) : (
        <ConfirmForm caseId={caseId} docs={read.docs} pack={read.pack} />
      )}
    </>
  );
}

const sentence = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1).replace(/\.$/, '')}.`;

/* ------------------------------------------------------------------- form */

/** Every number on the form, with the unit it is in and the answer it was read from. */
const NUMBERS = {
  printedTotal: { unit: 'rupees' },
  actualPaid: { unit: 'rupees', from: ['DEDUCTION_SHEET', 'AMOUNT_PAID'] },
  sumInsured: { unit: 'rupees', from: ['POLICY_SCHEDULE', 'SUM_INSURED'] },
  sumInsuredRemaining: { unit: 'rupees', from: ['POLICY_SCHEDULE', 'SUM_INSURED_LEFT'] },
  roomRentCapPerDay: { unit: 'rupees', from: ['POLICY_SCHEDULE', 'ROOM_RENT_CAP_PER_DAY'] },
  roomRentCapPercent: { unit: 'percent', from: ['POLICY_SCHEDULE', 'ROOM_RENT_CAP_PERCENT'] },
  icuCapPerDay: { unit: 'rupees', from: ['POLICY_SCHEDULE', 'ICU_CAP_PER_DAY'] },
  copayPercent: { unit: 'percent', from: ['POLICY_SCHEDULE', 'COPAY_PERCENT'] },
  deductible: { unit: 'rupees', from: ['POLICY_SCHEDULE', 'DEDUCTIBLE'] },
  ambulanceCap: { unit: 'rupees' },
  roomRentPerDay: { unit: 'rupees', from: ['ITEMISED_BILL', 'ROOM_RENT_PER_DAY'] },
  roomDays: { unit: 'count', from: ['ITEMISED_BILL', 'ROOM_DAYS'] },
  icuDays: { unit: 'count', from: ['ITEMISED_BILL', 'ICU_DAYS'] },
} as const satisfies Record<string, { unit: Unit; from?: readonly [DocumentKind, string] }>;
type NumberKey = keyof typeof NUMBERS;

const DATES = {
  policyStartDate: ['POLICY_SCHEDULE', 'POLICY_START'],
  policyEndDate: ['POLICY_SCHEDULE', 'POLICY_END'],
  productFiledOn: ['POLICY_SCHEDULE', 'PRODUCT_FILED'],
  lastRenewedOn: ['POLICY_SCHEDULE', 'LAST_RENEWED'],
  admissionDate: ['ITEMISED_BILL', 'ADMISSION_DATE'],
  dischargeDate: ['ITEMISED_BILL', 'DISCHARGE_DATE'],
} as const satisfies Record<string, readonly [DocumentKind, string]>;
type DateKey = keyof typeof DATES;

/** What a policy's definition of associated medical expenses commonly names. */
const AME: readonly (readonly [string, string])[] = [
  ['SURGEON_FEE', 'Surgeon'],
  ['ANAESTHETIST_FEE', 'Anaesthetist'],
  ['OT_CHARGE', 'Operation theatre'],
  ['NURSING_CHARGE', 'Nursing'],
  ['DOCTOR_VISIT', 'Doctor visits'],
  ['PHYSIOTHERAPY', 'Physiotherapy'],
  ['OXYGEN', 'Oxygen'],
  ['PROCEDURE_CHARGE', 'Procedure charges'],
  ['PHARMACY', 'Pharmacy'],
  ['CONSUMABLE', 'Consumables'],
  ['IMPLANT_DEVICE', 'Implants'],
  ['DIAGNOSTICS', 'Diagnostics'],
  ['ICU_CHARGE', 'ICU'],
];

const AMBULANCE = 'LIMIT.AMBULANCE';
const ROOMS = [['', 'Not known'], ...Object.entries(ROOM_LABEL)] as readonly (readonly [RoomCategory | '', string])[];

interface Source {
  readonly kind: DocumentKind;
  readonly box: BBox | null;
}

function ConfirmForm({ caseId, docs, pack }: { caseId: string; docs: readonly PackDocument[]; pack: ExtractedPack }) {
  const { policy, admission } = pack;
  const [numbers, setNumbers] = useState<Readonly<Record<NumberKey, Entry>>>(() => ({
    printedTotal: pack.billTable.printedTotal,
    actualPaid: pack.actualPaid,
    sumInsured: policy.sumInsured,
    sumInsuredRemaining: policy.sumInsuredRemaining,
    roomRentCapPerDay: policy.roomRentCapPerDay,
    roomRentCapPercent: policy.roomRentCapPercentOfSumInsured,
    icuCapPerDay: policy.icuCapPerDay,
    copayPercent: policy.copayPercent,
    deductible: policy.deductible,
    ambulanceCap: policy.subLimits.find((s) => s.clauseId === AMBULANCE)?.capAmount ?? null,
    roomRentPerDay: admission.actualRoomRentPerDay,
    roomDays: admission.roomDays,
    icuDays: admission.icuDays,
  }));
  const [dates, setDates] = useState<Readonly<Record<DateKey, string | null>>>(() => ({
    policyStartDate: policy.policyStartDate,
    policyEndDate: policy.policyEndDate,
    productFiledOn: policy.productFiledOn,
    lastRenewedOn: policy.lastRenewedOn,
    admissionDate: admission.admissionDate,
    dischargeDate: admission.dischargeDate,
  }));
  const [insurer, setInsurer] = useState(policy.insurerWordingId === 'unknown' ? '' : policy.insurerWordingId);
  const [eligibleRoom, setEligibleRoom] = useState<RoomCategory | ''>(policy.eligibleRoomCategory ?? '');
  const [occupiedRoom, setOccupiedRoom] = useState<RoomCategory | ''>(admission.occupiedRoomCategory ?? '');
  const [rider, setRider] = useState(policy.riders.length > 0);
  const [clause, setClause] = useState<YesNo>(toYesNo(policy.hasProportionateDeductionClause));
  const [billing, setBilling] = useState<YesNo>(toYesNo(admission.hospitalUsesDifferentialBilling));
  const [ame, setAme] = useState<ReadonlySet<string>>(new Set(policy.ameDefinitionCategories));
  const [added, setAdded] = useState<readonly { description: string; amount: Entry }[]>([]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<Source>({ kind: 'ITEMISED_BILL', box: null });

  const answers = useMemo(() => new Map(docs.map((d) => [d.kind, d.reading?.parsed.answers ?? null])), [docs]);
  const billRead = docs.some((d) => d.kind === 'ITEMISED_BILL' && d.reading);

  // A bill read off a page is only as good as its total: without one, a missed line would go unnoticed.
  const required: readonly NumberKey[] = billRead ? ['printedTotal', 'actualPaid'] : ['actualPaid'];
  const missing = required.filter((k) => numbers[k] === null);
  const invalid = (Object.keys(numbers) as NumberKey[]).filter((k) => numbers[k] === 'invalid');
  const backwards =
    dates.admissionDate !== null && dates.dischargeDate !== null && dates.dischargeDate < dates.admissionDate;
  // A row left wholly empty was opened by mistake.
  const addedLines = added.filter((l) => l.description.trim() !== '' || l.amount !== null);
  const unfinished = addedLines.some((l) => l.description.trim() === '' || typeof l.amount !== 'number');
  const blocked = missing.length + invalid.length > 0 || backwards || unfinished;

  /** What to say under a field: where it came from, or that nobody found it. */
  function origin(from: readonly [DocumentKind, string] | undefined, blank: boolean) {
    const answer = from && answers.get(from[0])?.[from[1]];
    if (!answer) return {};
    if (blank) return { hint: answer.text === null ? 'Not found. Leave it blank if your papers do not say.' : 'Not clear. Please check.', tone: answer.text === null ? ('quiet' as const) : ('warn' as const) };
    return answer.confidence < SURE ? { hint: 'Read from a photo and not certain. Please check.', tone: 'warn' as const } : {};
  }
  const look = (from: readonly [DocumentKind, string] | undefined) => () => {
    if (from) setSource({ kind: from[0], box: answers.get(from[0])?.[from[1]]?.bbox ?? null });
  };

  function number(key: NumberKey, label: string, help?: string) {
    const spec: { unit: Unit; from?: readonly [DocumentKind, string] } = NUMBERS[key];
    const value = numbers[key];
    const state =
      value === 'invalid'
        ? { hint: spec.unit === 'percent' ? 'Enter a number from 0 to 100.' : 'That is not a number.', tone: 'wrong' as const }
        : tried && missing.includes(key)
          ? { hint: 'This one is needed.', tone: 'wrong' as const }
          : { ...(help ? { hint: help } : {}), ...origin(spec.from, value === null) };
    return (
      <Field key={key} label={label} {...state}>
        {(ids) => (
          <NumberInput
            {...ids}
            unit={spec.unit}
            value={value}
            onFocus={look(spec.from ?? (key === 'printedTotal' ? ['ITEMISED_BILL', ''] : undefined))}
            onChange={(v) => setNumbers((n) => ({ ...n, [key]: v }))}
          />
        )}
      </Field>
    );
  }

  function date(key: DateKey, label: string, help?: string) {
    return (
      <Field key={key} label={label} {...(help ? { hint: help } : {})} {...origin(DATES[key], dates[key] === null)}>
        {(ids) => (
          <TextInput
            {...ids}
            type="date"
            value={dates[key] ?? ''}
            onFocus={look(DATES[key])}
            onChange={(e) => setDates((d) => ({ ...d, [key]: e.target.value || null }))}
          />
        )}
      </Field>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (blocked) {
      setError(
        backwards
          ? 'The discharge date is before the admission date.'
          : unfinished
            ? 'A line you added needs both a name and an amount.'
          : invalid.length > 0
            ? 'One of the numbers cannot be read. It is marked in red.'
            : billRead && numbers.printedTotal === null
              ? 'The total printed on the bill and the amount the insurer paid are both needed.'
              : 'The amount the insurer paid is needed.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    const n = numbers as Readonly<Record<NumberKey, Paise | null>>;
    try {
      await confirmAndSubmit(caseId, {
        printedTotal: n.printedTotal,
        actualPaid: n.actualPaid!,
        addedLines: addedLines.map((l) => ({ description: l.description.trim(), amount: l.amount as Paise })),
        policy: {
          ...policy,
          insurerWordingId: insurer.trim() || 'unknown',
          policyStartDate: dates.policyStartDate,
          policyEndDate: dates.policyEndDate,
          productFiledOn: dates.productFiledOn,
          lastRenewedOn: dates.lastRenewedOn,
          sumInsured: n.sumInsured,
          sumInsuredRemaining: n.sumInsuredRemaining,
          roomRentCapPerDay: n.roomRentCapPerDay,
          roomRentCapPercentOfSumInsured: n.roomRentCapPercent,
          eligibleRoomCategory: eligibleRoom || null,
          icuCapPerDay: n.icuCapPerDay,
          copayPercent: n.copayPercent,
          deductible: n.deductible,
          subLimits: [
            ...policy.subLimits.filter((s) => s.clauseId !== AMBULANCE),
            ...(n.ambulanceCap === null
              ? []
              : [
                  {
                    clauseId: AMBULANCE as never,
                    label: 'Ambulance',
                    appliesToCategories: ['AMBULANCE' as CategoryId],
                    capAmount: n.ambulanceCap,
                    capPercentOfSumInsured: null,
                    perDay: false,
                  },
                ]),
          ],
          riders: !rider
            ? []
            : policy.riders.length > 0
              ? policy.riders
              : [
                  {
                    riderId: 'CONSUMABLES_RIDER',
                    label: 'Consumables cover',
                    effectiveFrom: dates.policyStartDate ?? dates.admissionDate ?? '2000-01-01',
                    coversCategories: ['CONSUMABLE' as CategoryId],
                  },
                ],
          hasProportionateDeductionClause: fromYesNo(clause),
          ameDefinitionCategories: [...ame] as CategoryId[],
        },
        admission: {
          admissionDate: dates.admissionDate,
          dischargeDate: dates.dischargeDate,
          occupiedRoomCategory: occupiedRoom || null,
          actualRoomRentPerDay: n.roomRentPerDay,
          roomDays: n.roomDays,
          icuDays: n.icuDays,
          hospitalUsesDifferentialBilling: fromYesNo(billing),
        },
      });
      navigate({ name: 'case', caseId, tab: 'pipeline' });
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    }
  }

  return (
    <Page wide className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)]">
      <form onSubmit={submit} noValidate className="min-w-0 space-y-3">
        <WhatWasRead docs={docs} pack={pack} printedTotal={numbers.printedTotal} added={added} onAdded={setAdded} />

        <Section title="The two totals" note="Everything else is checked against these.">
          {number('printedTotal', 'Total printed on the bill')}
          {number('actualPaid', 'Amount the insurer paid')}
        </Section>

        <Section title="Your policy" note="From the policy schedule.">
          <Field label="Insurer" {...origin(['POLICY_SCHEDULE', 'INSURER'], insurer === '')}>
            {(ids) => (
              <TextInput {...ids} value={insurer} onFocus={look(['POLICY_SCHEDULE', 'INSURER'])} onChange={(e) => setInsurer(e.target.value)} />
            )}
          </Field>
          {number('sumInsured', 'Sum insured')}
          {number('sumInsuredRemaining', 'Cover left before this claim')}
          {number('roomRentCapPerDay', 'Room rent limit a day')}
          {number('roomRentCapPercent', 'Room rent limit, % of sum insured')}
          {number('icuCapPerDay', 'ICU limit a day')}
          <Field label="Room you are entitled to" {...origin(['POLICY_SCHEDULE', 'ELIGIBLE_ROOM'], eligibleRoom === '')}>
            {(ids) => (
              <Select {...ids} value={eligibleRoom} onFocus={look(['POLICY_SCHEDULE', 'ELIGIBLE_ROOM'])} onChange={setEligibleRoom} options={ROOMS} />
            )}
          </Field>
          {number('copayPercent', 'Co-pay')}
          {number('deductible', 'Deductible')}
          {number('ambulanceCap', 'Ambulance limit', 'Blank means the policy sets none.')}
          <Field label="Consumables cover (rider)">
            {(ids) => (
              <Select {...ids} value={rider ? 'yes' : 'no'} onFocus={look(['POLICY_SCHEDULE', 'CONSUMABLES_RIDER'])} onChange={(v) => setRider(v === 'yes')} options={[['yes', 'Yes'], ['no', 'No']]} />
            )}
          </Field>
          {date('policyStartDate', 'Policy year starts')}
          {date('policyEndDate', 'Policy year ends')}
          {date('productFiledOn', 'Product filed with the regulator', 'Decides whether the 2020 rules apply.')}
          {date('lastRenewedOn', 'Last renewed', 'The 2020 rules reach older products once renewed.')}
        </Section>

        <Section title="The hospital stay" note="From the bill.">
          {date('admissionDate', 'Admitted')}
          {date('dischargeDate', 'Discharged')}
          <Field label="Room you stayed in" {...origin(['ITEMISED_BILL', 'ROOM_TYPE'], occupiedRoom === '')}>
            {(ids) => (
              <Select {...ids} value={occupiedRoom} onFocus={look(['ITEMISED_BILL', 'ROOM_TYPE'])} onChange={setOccupiedRoom} options={ROOMS} />
            )}
          </Field>
          {number('roomRentPerDay', 'Room rent charged a day')}
          {number('roomDays', 'Days in the room')}
          {number('icuDays', 'Days in ICU')}
          <Field label="Does the hospital charge more in better rooms?" hint="For the same surgery or visit. If it does not, a cut in proportion to the room is not allowed.">
            {(ids) => (
              <Select {...ids} value={billing} onFocus={look(['ITEMISED_BILL', 'DIFFERENTIAL_BILLING'])} onChange={setBilling} options={YES_NO} />
            )}
          </Field>
        </Section>

        <Section title="The policy wording" note="Suggested from keywords in the wording. Please check both.">
          <Field label="Does it allow proportionate deductions?" hint="Cutting other charges because the room was above the limit.">
            {(ids) => (
              <Select {...ids} value={clause} onFocus={() => setSource({ kind: 'POLICY_WORDING', box: null })} onChange={setClause} options={YES_NO} />
            )}
          </Field>
          <fieldset className="sm:col-span-2 xl:col-span-3" onFocus={() => setSource({ kind: 'POLICY_WORDING', box: null })}>
            <legend className="mb-1.5 text-[12px] font-medium">
              Which charges does it call “associated medical expenses”?
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {AME.map(([id, label]) => (
                <label
                  key={id}
                  className={cn(
                    'flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] has-focus-visible:outline-2 has-focus-visible:outline-brand',
                    ame.has(id) ? 'border-brand/40 bg-brand-soft text-text' : 'border-border text-text-2',
                  )}
                >
                  <input
                    type="checkbox"
                    className="accent-brand outline-none"
                    checked={ame.has(id)}
                    onChange={() =>
                      setAme((s) => {
                        const next = new Set(s);
                        if (!next.delete(id)) next.add(id);
                        return next;
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </Section>

        <p className="px-1 text-[12px] leading-relaxed text-text-2">
          Not covered here: limits for a particular illness or procedure, such as a cataract limit, and waiting periods. If
          your policy has one and the insurer used it, that cut may be marked disputed when it is fair.
        </p>

        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end pb-2">
          <PillButton type="submit" variant="brand" size="lg" disabled={busy}>
            {busy ? 'Starting…' : 'This matches my papers. Check the settlement'}
          </PillButton>
        </div>
      </form>

      <SourceView caseId={caseId} docs={docs} source={source} onKind={(kind) => setSource({ kind, box: null })} />
    </Page>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <Card>
      <header className="border-b border-border px-4 py-2.5">
        <h2 className="text-[13px] font-semibold tracking-[-0.02em]">{title}</h2>
        <p className="mt-0.5 text-[12px] text-text-3">{note}</p>
      </header>
      <div className="grid gap-x-3 gap-y-3.5 p-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
    </Card>
  );
}

type AddedLine = { readonly description: string; readonly amount: Entry };

function WhatWasRead({
  docs,
  pack,
  printedTotal,
  added,
  onAdded,
}: {
  docs: readonly PackDocument[];
  pack: ExtractedPack;
  printedTotal: Entry;
  added: readonly AddedLine[];
  onAdded: (lines: readonly AddedLine[]) => void;
}) {
  const sum =
    pack.billTable.rows.reduce((s, r) => s + r.amountClaimed, 0) +
    added.reduce((s, l) => s + (typeof l.amount === 'number' ? l.amount : 0), 0);
  const edit = (at: number, change: Partial<AddedLine>) =>
    onAdded(added.map((l, i) => (i === at ? { ...l, ...change } : l)));
  const off = typeof printedTotal === 'number' ? sum - printedTotal : null;
  const notes = docs.flatMap((d) => (d.reading?.note ? [d.reading.note] : []));
  return (
    <Card>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 border-b border-border px-4 py-3">
        {docs.map((d) => (
          <li key={d.kind} className="flex items-center gap-1.5 text-[12.5px]">
            <FileText className="size-3.5 text-text-3" strokeWidth={1.75} />
            {DOCUMENT_LABEL[d.kind]}
            <Chip tone={d.reading?.method === 'photo' ? 'unresolved' : 'neutral'}>
              {d.reading === null ? 'Data' : d.reading.method === 'photo' ? 'Photo' : 'Exact text'}
            </Chip>
          </li>
        ))}
      </ul>
      <div className="px-4 py-3 text-[13px] leading-relaxed">
        <p>
          {pack.billTable.rows.length} bill lines found, adding up to <b className="font-semibold">{inr(sum)}</b>.{' '}
          {pack.deductionTable.rows.length} rows on the deduction sheet.
        </p>
        {off !== null && (
          <p className={cn('mt-1 flex items-center gap-1.5 font-medium', off === 0 ? 'text-brand' : 'text-unresolved')}>
            {off === 0 ? <CircleCheck className="size-4" /> : <TriangleAlert className="size-4 shrink-0" />}
            {off === 0
              ? 'That matches the total printed on the bill.'
              : `The bill prints ${inr(printedTotal as number)}. If a line is missing, add it here. If one was read wrongly, you can correct it next.`}
          </p>
        )}
        {notes.map((n) => (
          <p key={n} className="mt-1 text-unresolved">
            {n}
          </p>
        ))}
        <details className="mt-2">
          <summary className="cursor-pointer text-[12.5px] font-medium text-text-2 hover:text-text">See the lines</summary>
          <ul className="mt-1.5 divide-y divide-border">
            {pack.billTable.rows.map((r) => (
              <li key={r.lineRef} className="flex justify-between gap-4 py-1 text-[12.5px]">
                <span>{r.rawDescription}</span>
                <span data-numeric>{inr(r.amountClaimed)}</span>
              </li>
            ))}
          </ul>
        </details>

        {added.length > 0 && (
          <ul className="mt-2.5 space-y-2">
            {added.map((l, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_132px] gap-2">
                <TextInput
                  aria-label={`Name of added line ${i + 1}`}
                  placeholder="As printed on the bill"
                  value={l.description}
                  onChange={(e) => edit(i, { description: e.target.value })}
                />
                <NumberInput
                  aria-label={`Amount of added line ${i + 1}`}
                  unit="rupees"
                  value={l.amount}
                  onChange={(amount) => edit(i, { amount })}
                />
              </li>
            ))}
          </ul>
        )}
        <PillButton
          type="button"
          variant="outline"
          size="sm"
          className="mt-2.5"
          onClick={() => onAdded([...added, { description: '', amount: null }])}
        >
          <Plus />
          Add a line it missed
        </PillButton>
      </div>
    </Card>
  );
}

/** The document a field came from, following whichever field is being checked. */
function SourceView({
  caseId,
  docs,
  source,
  onKind,
}: {
  caseId: string;
  docs: readonly PackDocument[];
  source: Source;
  onKind: (kind: DocumentKind) => void;
}) {
  const [files, setFiles] = useState<Partial<Record<DocumentKind, SavedFile | null>>>({});
  const file = files[source.kind];

  useEffect(() => {
    if (file !== undefined) return;
    let gone = false;
    void openDocument(caseId, source.kind)
      .catch(() => null)
      .then((f) => !gone && setFiles((all) => ({ ...all, [source.kind]: f })));
    return () => {
      gone = true;
    };
  }, [caseId, source.kind, file]);

  return (
    <Panel title="Your document" subtitle="Marks where the field you are in was read" className="lg:sticky lg:top-[68px]">
      <div className="flex flex-wrap gap-0.5 border-b border-border px-2 py-1.5">
        {docs.map((d) => (
          <FilterChip key={d.kind} active={d.kind === source.kind} onClick={() => onKind(d.kind)}>
            {DOCUMENT_LABEL[d.kind]}
          </FilterChip>
        ))}
      </div>
      {file ? (
        <Suspense fallback={<Skeleton className="h-[320px] rounded-none" />}>
          <PagePreview key={source.kind} file={file} mark={source.box} label={DOCUMENT_LABEL[source.kind]} />
        </Suspense>
      ) : file === null ? (
        <p className="px-4 py-8 text-center text-[12px] text-text-2">This document could not be opened.</p>
      ) : (
        <Skeleton className="h-[320px] rounded-none" />
      )}
    </Panel>
  );
}
