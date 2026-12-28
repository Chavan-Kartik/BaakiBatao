/**
 * Turns a reconstruction into what the review screen renders.
 *
 * Two callers: the demo case, which settles the reference claim in the
 * browser (this import of `reconstruct` from @fc/engine is the architectural
 * argument in one line — the same module the API runs, with no fetch), and a
 * case that came back from the API, whose input and result are already
 * computed. Both produce the same view, so the screen does not know which.
 */
import type {
  Finding,
  LineRef,
  Paise,
  ReconstructInput,
  Reconstruction,
  Rulepack,
} from '@fc/contracts';
import { unsafePaise } from '@fc/contracts';
import { matchDeductionSheet, normaliseDescription, reconstruct } from '@fc/engine';
import { AS_OF, sampleClaim, samplePack } from '@fc/fixtures';
import { buildLexicon, createNormaliser } from '@fc/normalise';
import { copayOn, engineInput, readStructured, redactPack, sha256Of } from '@fc/pipeline';
import { loadRulepackV1 } from '@fc/rulepack';

export interface LedgerRow {
  readonly index: number;
  readonly lineRef: LineRef;
  readonly desc: string;
  readonly category: string | null;
  readonly tier: string;
  readonly claimed: Paise;
  /** Null when the deduction sheet had no row for this line. */
  readonly insurerPaid: Paise | null;
  /** What the insurer withheld on this line, as a positive magnitude. */
  readonly insurerCut: Paise;
  /** The deduction-sheet row this line was matched to, for showing it on the page. */
  readonly sheetRow: number | null;
  readonly findings: readonly Finding[];
  /** Positive magnitudes, for display against a column header that carries the sign. */
  readonly disputed: Paise;
  readonly defended: Paise;
  readonly unresolved: Paise;
}

export interface CaseView {
  readonly input: ReconstructInput;
  readonly result: Reconstruction;
  readonly rulepack: Rulepack;
  readonly rows: readonly LedgerRow[];
  /** Findings with no line of their own: the deductible, the co-pay, the residual. */
  readonly claimLevel: readonly Finding[];
  readonly billTotal: Paise;
  readonly actualPaid: Paise;
  readonly expectedPayable: Paise;
  /** expectedPayable − actualPaid. What the policyholder is short. */
  readonly shortfall: Paise;
  /** The gross unlawful deduction, before the co-pay that rides on it. */
  readonly disputedGross: Paise;
  /** Null when the schedule carries no co-pay, in which case nothing rides on a restored cut. */
  readonly copayPercent: number | null;
  readonly copayOnRestored: Paise;
  /** What we will actually argue for, with a clause attached to every rupee. */
  readonly recoverable: Paise;
  readonly defendedTotal: Paise;
  /** Withheld with no reason stated. We ask, rather than assert. */
  readonly unexplained: Paise;
}

function sumWhere(findings: readonly Finding[], bucket: Finding['bucket']): Paise {
  return unsafePaise(
    findings.filter((f) => f.bucket === bucket).reduce((sum, f) => sum + Math.abs(f.amount), 0),
  );
}

export function buildCaseView(
  input: ReconstructInput,
  result: Reconstruction,
  rulepack: Rulepack,
): CaseView {
  const byLine = new Map<LineRef, Finding[]>();
  const claimLevel: Finding[] = [];
  for (const finding of result.findings) {
    if (finding.lineRef === null) {
      claimLevel.push(finding);
      continue;
    }
    const bucketed = byLine.get(finding.lineRef) ?? [];
    bucketed.push(finding);
    byLine.set(finding.lineRef, bucketed);
  }

  const insurer = matchDeductionSheet(
    input.billTable,
    input.deductionTable,
    rulepack.rounding.matchTolerancePaise,
  ).byLine;
  const normalised = new Map(input.normalisedLines.map((n) => [n.lineRef, n]));

  const sheetTaken = new Set<number>();
  const rows: LedgerRow[] = input.billTable.rows.map((row, index) => {
    const findings = byLine.get(row.lineRef) ?? [];
    const theirs = insurer.get(row.lineRef);
    const norm = normalised.get(row.lineRef);
    // The match reports amounts, not which row they came from. Taking the first
    // unused row with the same name and figures walks the sheet the way it did.
    const sheetRow = theirs
      ? input.deductionTable.rows.findIndex(
          (r, i) =>
            !sheetTaken.has(i) &&
            (r.amountPaid ?? 0) === theirs.paid &&
            Math.abs(r.amountClaimed - row.amountClaimed) <= rulepack.rounding.matchTolerancePaise &&
            normaliseDescription(r.rawDescription) === normaliseDescription(row.rawDescription),
        )
      : -1;
    if (sheetRow >= 0) sheetTaken.add(sheetRow);
    return {
      index,
      lineRef: row.lineRef,
      desc: row.rawDescription,
      category: norm?.categoryId ?? null,
      tier: norm?.tier ?? 'UNRESOLVED',
      claimed: row.amountClaimed,
      insurerPaid: theirs?.paid ?? null,
      insurerCut: theirs?.deducted ?? unsafePaise(0),
      sheetRow: sheetRow >= 0 ? sheetRow : null,
      findings,
      disputed: sumWhere(findings, 'INCORRECTLY_APPLIED'),
      defended: sumWhere(findings, 'CORRECTLY_APPLIED'),
      unresolved: sumWhere(findings, 'UNRESOLVED'),
    };
  });

  const { byBucket } = result.reconciliation;
  const disputedGross = unsafePaise(Math.abs(byBucket.INCORRECTLY_APPLIED));
  const copayPercent = input.policy.copayPercent;

  // The headline number is net: an insurer would be right to refuse the gross.
  const copayOnRestored = copayOn(disputedGross, copayPercent);

  return {
    input,
    result,
    rulepack,
    rows,
    claimLevel,
    billTotal: result.billTotal,
    actualPaid: result.actualPaid,
    expectedPayable: result.expectedPayable,
    shortfall: unsafePaise(result.expectedPayable - result.actualPaid),
    disputedGross,
    copayPercent,
    copayOnRestored,
    recoverable: unsafePaise(disputedGross - copayOnRestored),
    defendedTotal: unsafePaise(Math.abs(byBucket.CORRECTLY_APPLIED)),
    unexplained: unsafePaise(Math.abs(byBucket.UNRESOLVED)),
  };
}

/** The claim the site opens on. It carries the worked example's amounts. */
export const OPENING_SAMPLE = 'overcut';

/**
 * That claim, settled here in the browser: the same extraction, redaction,
 * normalisation and engine an uploaded pack goes through, without the storage.
 */
export function buildDemoCaseView(): CaseView {
  const rulepack = loadRulepackV1();
  const docs = samplePack(sampleClaim(OPENING_SAMPLE)).map((f) => {
    const bytes = new TextEncoder().encode(f.body);
    const { kind, filename, contentType } = f;
    return { doc: { kind, filename, contentType, byteLength: bytes.length, sha256: sha256Of(bytes), key: kind }, bytes };
  });
  const pack = readStructured(docs);
  const { billTable, deductionTable, wordingText } = redactPack(pack);
  const extracted = {
    billTable,
    deductionTable,
    wordingText,
    policy: pack.policy,
    admission: pack.admission,
    actualPaid: pack.actualPaid ?? unsafePaise(0),
  };
  const input = engineInput('case-sample', extracted, rulepack, createNormaliser(buildLexicon(rulepack)));
  return buildCaseView(input, reconstruct({ input, rulepack, now: AS_OF }), rulepack);
}

/** A finding's line, for the panel. */
export function describeLine(view: CaseView, ref: LineRef | null): string | null {
  if (ref === null) return null;
  return view.rows.find((r) => r.lineRef === ref)?.desc ?? null;
}
