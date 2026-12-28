import type { ClauseId, ExtractedTable, Paise, ReconstructInput, Reconstruction, Rulepack } from '@fc/contracts';
import { unsafePaise } from '@fc/contracts';

/**
 * The reconsideration letter, as data. No model writes any of it: every figure
 * is the engine's and every rule is quoted from the rulepack as it stands.
 */
export interface LetterItem {
  readonly line: string;
  readonly amount: Paise;
  readonly clauseId: ClauseId;
  /** Verbatim. */
  readonly rule: string;
  /** Null when the rule is the policy's own wording. */
  readonly source: string | null;
}

export interface Letter {
  readonly insurer: string;
  readonly billTotal: Paise;
  readonly paid: Paise;
  readonly withheld: Paise;
  readonly items: readonly LetterItem[];
  readonly disputed: Paise;
  readonly copayPercent: number | null;
  /** The disputed amount, less the co-pay that would lawfully come off it. */
  readonly asked: Paise;
  /** Withheld with no reason on the sheet. The letter asks why; it does not claim it. */
  readonly unexplained: Paise;
  /** Findings we could not decide, and so left out of the letter. */
  readonly leftOut: number;
}

export function buildLetter(input: ReconstructInput, result: Reconstruction, rulepack: Rulepack): Letter {
  const disputes = result.findings.filter((f) => f.bucket === 'INCORRECTLY_APPLIED');
  const items = disputes.map((f): LetterItem => {
    const clause = rulepack.clauses[f.clauseId!]!;
    return {
      line: describe(input.billTable, f.lineRef) ?? 'The claim as a whole',
      amount: unsafePaise(Math.abs(f.amount)),
      clauseId: clause.clauseId,
      rule: clause.text,
      source:
        clause.source === 'POLICY_WORDING' ? null : `${clause.source}${clause.paragraph ? `, ${paragraph(clause.paragraph)}` : ''}`,
    };
  });
  const disputed = unsafePaise(items.reduce((s, i) => s + i.amount, 0));
  const copayPercent = input.policy.copayPercent;
  const undecided = result.findings.filter((f) => f.bucket === 'UNRESOLVED' && f.unresolvedReason !== 'ROUNDING');

  return {
    insurer: input.policy.insurerWordingId,
    billTotal: result.billTotal,
    paid: result.actualPaid,
    withheld: unsafePaise(result.billTotal - result.actualPaid),
    items,
    disputed,
    copayPercent,
    asked: unsafePaise(disputed - copayOn(disputed, copayPercent)),
    unexplained: unsafePaise(
      undecided.filter((f) => f.unresolvedReason === 'RESIDUAL_UNATTRIBUTED').reduce((s, f) => s + Math.abs(f.amount), 0),
    ),
    leftOut: undecided.filter((f) => f.unresolvedReason !== 'RESIDUAL_UNATTRIBUTED').length,
  };
}

/**
 * Restoring an unlawful deduction also restores the lawful co-pay that would
 * have applied to it. Asking for the gross figure would overstate the claim.
 */
export const copayOn = (restored: number, percent: number | null): Paise =>
  unsafePaise(percent === null ? 0 : Math.round((restored * percent) / 100));

const paragraph = (p: string): string => (/^\d/.test(p) ? `paragraph ${p}` : p);

const describe = (bill: ExtractedTable, ref: string | null): string | null =>
  ref === null ? null : (bill.rows.find((r) => r.lineRef === ref)?.rawDescription ?? null);
