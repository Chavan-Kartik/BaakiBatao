import type { CategoryId, Paise, ReconstructInput } from '@fc/contracts';

/** The policy terms a visitor can change to see what each one is worth. */
export interface WhatIf {
  readonly roomRentCapPerDay: Paise | null;
  readonly copayPercent: number | null;
  readonly coverLeft: Paise | null;
  readonly consumablesRider: boolean;
  readonly differentialBilling: boolean | null;
}

const RIDER = 'CONSUMABLES_RIDER';

export const termsOf = ({ policy, admission }: ReconstructInput): WhatIf => ({
  roomRentCapPerDay: policy.roomRentCapPerDay,
  copayPercent: policy.copayPercent,
  coverLeft: policy.sumInsuredRemaining ?? policy.sumInsured,
  consumablesRider: policy.riders.some((r) => r.riderId === RIDER),
  differentialBilling: admission.hospitalUsesDifferentialBilling,
});

export const sameTerms = (a: WhatIf, b: WhatIf): boolean =>
  (Object.keys(a) as (keyof WhatIf)[]).every((k) => a[k] === b[k]);

/**
 * The same claim under other terms. The bill, and what the insurer paid, stay
 * as they are: the question is what the policy would have owed, not what the
 * insurer would have done.
 */
export function withTerms(input: ReconstructInput, terms: WhatIf): ReconstructInput {
  const { policy, admission } = input;
  const others = policy.riders.filter((r) => r.riderId !== RIDER);
  const rider = policy.riders.find((r) => r.riderId === RIDER) ?? {
    riderId: RIDER,
    label: 'Consumables cover',
    // Held since the policy began, so it was in force on the day of admission.
    effectiveFrom: policy.policyStartDate ?? admission.admissionDate ?? '2000-01-01',
    coversCategories: ['CONSUMABLE' as CategoryId],
  };
  return {
    ...input,
    policy: {
      ...policy,
      roomRentCapPerDay: terms.roomRentCapPerDay,
      copayPercent: terms.copayPercent,
      sumInsuredRemaining: terms.coverLeft,
      riders: terms.consumablesRider ? [...others, rider] : others,
    },
    admission: { ...admission, hospitalUsesDifferentialBilling: terms.differentialBilling },
  };
}
