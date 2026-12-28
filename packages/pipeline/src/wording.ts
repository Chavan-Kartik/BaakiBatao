import type { CategoryId } from '@fc/contracts';

/**
 * What a policy's wording says about proportionate deduction, read by keyword.
 *
 * This proposes; it does not decide. Whoever has the policy confirms both
 * answers before the engine sees them, because gate A and gate C of step 5 turn
 * on them. Finding nothing is `null`, not "no such clause": the text may be an
 * extract, or badly scanned.
 */
export interface WordingFacts {
  readonly hasProportionateDeductionClause: boolean | null;
  /** The categories its definition of associated medical expenses names. */
  readonly ameDefinitionCategories: CategoryId[];
}

const TERMS: readonly (readonly [string, RegExp])[] = [
  ['SURGEON_FEE', /surgeon/i],
  ['ANAESTHETIST_FEE', /an(a)?esthe(tist|sia)/i],
  ['OT_CHARGE', /operation theat(re|er)|\bot\b/i],
  ['NURSING_CHARGE', /nursing/i],
  ['DOCTOR_VISIT', /consult(ation|ant)|physician|doctor|medical practitioner/i],
  ['PHYSIOTHERAPY', /physiotherapy/i],
  ['OXYGEN', /oxygen/i],
  ['PROCEDURE_CHARGE', /procedure charges/i],
  ['PHARMACY', /pharmacy|medicines?|drugs/i],
  ['CONSUMABLE', /consumables?/i],
  ['IMPLANT_DEVICE', /implants?|medical devices?/i],
  ['DIAGNOSTICS', /diagnostics?|investigations?|patholog/i],
  ['ICU_CHARGE', /\bicu\b|intensive care/i],
];

export function readWording(text: string): WordingFacts {
  const flat = text.replace(/\s+/g, ' ');
  const hasClause = /proportionate(ly)?\s+(deduct|reduc|payment|basis)|in the (same )?proportion/i.test(flat) || null;

  const definition = /associated?\s+medical\s+expenses?"?\s*(\([^)]*\)\s*)?(shall\s+)?(means?|includes?|refers?\s+to|are)\b([^.;]{0,600})/i.exec(flat);
  // "… but does not include pharmacy" names a category to leave out, so the
  // list stops at the first word that turns it around.
  const listed = definition?.[4]?.split(/\b(exclud|except|other than|not includ|does not|do not|shall not)/i)[0] ?? '';

  return {
    hasProportionateDeductionClause: hasClause,
    ameDefinitionCategories: TERMS.filter(([, term]) => term.test(listed)).map(([id]) => id as CategoryId),
  };
}
