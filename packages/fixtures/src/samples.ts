/**
 * Four made-up claims, as documents.
 *
 * The worked example proves the arithmetic. These prove the rest of the
 * pipeline: each one exists as a structured pack here, and as PDFs or photos
 * under `packages/web/public/samples`, drawn from this same data by
 * `packages/web/scripts/build-samples.ts`. So reading a PDF can be checked
 * against the data it was printed from, to the paise.
 *
 * Every name is invented and every page says so.
 */
import type { AdmissionFacts, CategoryId, DocumentKind, Paise, PolicySchedule } from '@fc/contracts';
import { rupeesToPaise } from '@fc/contracts';
import type { PackFile } from './worked-example-pack';

const R = (rupees: number): Paise => rupeesToPaise(rupees);

export interface SampleLine {
  readonly desc: string;
  readonly claimed: number;
  readonly paid: number;
  readonly reason?: string;
  /** What the bill prints, where that is a misprint of `claimed`. */
  readonly printedAs?: number;
}

export interface SampleClaim {
  readonly id: string;
  readonly title: string;
  /** What the reader will see happen. */
  readonly blurb: string;
  readonly patient: string;
  readonly reason: string;
  readonly policy: PolicySchedule;
  readonly admission: AdmissionFacts;
  readonly wording: string;
  readonly lines: readonly SampleLine[];
  readonly claimLevel: readonly { readonly desc: string; readonly amount: number; readonly reason?: string }[];
}

const AME_BROAD =
  'Associated medical expenses means the fees of the surgeon, the anaesthetist, the operation theatre, nursing, doctor consultation, pharmacy, consumables, implants, diagnostics and ICU charges.';
const AME_NARROW =
  'Associated medical expenses means the fees of the surgeon, the anaesthetist, the operation theatre, nursing and doctor consultation.';
const PROPORTION =
  'Where the insured person occupies a room above the eligible room rent, the associated medical expenses are payable in the same proportion as the eligible room rent bears to the room rent charged. This is a proportionate deduction.';
const NON_PAYABLE =
  'Items on the list of non-payable items are not covered, unless an endorsement on this policy covers them.';
const CONTACT = 'Questions about this sample wording: help@example.com. Sample identity on file: PAN ABCDE1234F.';

const BROAD = ['SURGEON_FEE', 'ANAESTHETIST_FEE', 'OT_CHARGE', 'NURSING_CHARGE', 'DOCTOR_VISIT', 'PHARMACY', 'CONSUMABLE', 'IMPLANT_DEVICE', 'DIAGNOSTICS', 'ICU_CHARGE'] as CategoryId[];
const NARROW = ['SURGEON_FEE', 'ANAESTHETIST_FEE', 'OT_CHARGE', 'NURSING_CHARGE', 'DOCTOR_VISIT'] as CategoryId[];

const RIDER: PolicySchedule['riders'] = [
  {
    riderId: 'CONSUMABLES_RIDER',
    label: 'Consumables cover',
    effectiveFrom: '2026-04-01',
    coversCategories: ['CONSUMABLE' as CategoryId],
  },
];

const policy = (over: Partial<PolicySchedule>): PolicySchedule => ({
  insurerWordingId: 'Example Health Insurance',
  policyStartDate: '2026-04-01',
  policyEndDate: '2027-03-31',
  productFiledOn: '2021-06-01',
  lastRenewedOn: '2026-04-01',
  sumInsured: R(500_000),
  sumInsuredRemaining: R(500_000),
  restoreBenefitGranted: false,
  noClaimBonus: null,
  roomRentCapPerDay: R(5_000),
  roomRentCapPercentOfSumInsured: null,
  eligibleRoomCategory: 'SINGLE_PRIVATE',
  icuCapPerDay: R(10_000),
  copayPercent: 10,
  deductible: null,
  subLimits: [],
  waitingPeriods: [],
  riders: [],
  hasProportionateDeductionClause: true,
  ameDefinitionCategories: NARROW,
  ...over,
});

export const SAMPLES: readonly SampleClaim[] = [
  {
    id: 'overcut',
    title: 'Cuts taken too far',
    blurb: 'A room above the limit, and the insurer cut the whole bill for it. Five of its cuts break the rules.',
    patient: 'Asha Sample',
    reason: 'Heart stent',
    policy: policy({
      roomRentCapPerDay: R(6_000),
      icuCapPerDay: R(15_000),
      deductible: R(10_000),
      riders: RIDER,
      ameDefinitionCategories: BROAD,
    }),
    admission: {
      admissionDate: '2026-08-10',
      dischargeDate: '2026-08-17',
      occupiedRoomCategory: 'DELUXE',
      actualRoomRentPerDay: R(10_000),
      roomDays: 5,
      icuDays: 2,
      hospitalUsesDifferentialBilling: true,
    },
    wording: `${AME_BROAD} ${PROPORTION} ${NON_PAYABLE} ${CONTACT}`,
    // The worked example's amounts, under the plainer names a bill would print.
    lines: [
      { desc: 'Room Rent', claimed: 50_000, paid: 30_000, reason: 'ROOM RENT LIMIT' },
      { desc: 'ICU Charges', claimed: 24_000, paid: 14_400, reason: 'PROP-DEDUCT' },
      { desc: 'Surgeon Fee', claimed: 35_000, paid: 21_000, reason: 'PROP-DEDUCT' },
      { desc: 'Anaesthetist Fee', claimed: 12_000, paid: 7_200, reason: 'PROP-DEDUCT' },
      { desc: 'OT Charges', claimed: 13_000, paid: 7_800, reason: 'PROP-DEDUCT' },
      { desc: 'Pharmacy', claimed: 78_000, paid: 46_800, reason: 'PROP-DEDUCT' },
      { desc: 'Surgical Consumables', claimed: 20_000, paid: 12_000, reason: 'PROP-DEDUCT' },
      { desc: 'Drug Eluting Stent', claimed: 120_000, paid: 72_000, reason: 'PROP-DEDUCT' },
      { desc: 'Laboratory', claimed: 56_000, paid: 33_600, reason: 'PROP-DEDUCT' },
      { desc: 'Medical Records Charges', claimed: 7_000, paid: 0, reason: 'NON-PAYABLE ANNEXURE II' },
    ],
    claimLevel: [
      { desc: 'Deductible', amount: 10_000, reason: 'DEDUCTIBLE' },
      { desc: 'Co-pay @ 10%', amount: 23_480, reason: 'CO-PAY' },
      { desc: 'Other Deductions', amount: 3_000 },
    ],
  },
  {
    id: 'lawful',
    title: 'Every cut is fair',
    blurb: 'The insurer cut money, and the policy allows all of it. The honest answer is that there is nothing to dispute.',
    patient: 'Ravi Sample',
    reason: 'Dengue fever',
    policy: policy({}),
    admission: {
      admissionDate: '2026-07-04',
      dischargeDate: '2026-07-07',
      occupiedRoomCategory: 'SINGLE_PRIVATE',
      actualRoomRentPerDay: R(5_000),
      roomDays: 3,
      icuDays: 0,
      hospitalUsesDifferentialBilling: true,
    },
    wording: `${AME_NARROW} ${PROPORTION} ${NON_PAYABLE} ${CONTACT}`,
    lines: [
      { desc: 'Room Rent', claimed: 15_000, paid: 15_000 },
      { desc: 'Nursing Charges', claimed: 4_500, paid: 4_500 },
      { desc: 'Doctor Visit Charges', claimed: 6_000, paid: 6_000 },
      { desc: 'Pharmacy', claimed: 18_400, paid: 18_400 },
      { desc: 'Laboratory', claimed: 12_600, paid: 12_600 },
      { desc: 'Registration Fee', claimed: 500, paid: 0, reason: 'NON-PAYABLE ANNEXURE II' },
      { desc: 'Attendant Food', claimed: 900, paid: 0, reason: 'NON-PAYABLE ANNEXURE II' },
    ],
    claimLevel: [{ desc: 'Co-pay @ 10%', amount: 5_650, reason: 'CO-PAY' }],
  },
  {
    id: 'misprint',
    title: 'The bill does not add up',
    blurb: 'One line is printed as ₹1,400 but the total only works with ₹14,000. It stops and asks you to fix the line.',
    patient: 'Meera Sample',
    reason: 'Appendix operation',
    policy: policy({ ameDefinitionCategories: BROAD }),
    admission: {
      admissionDate: '2026-06-15',
      dischargeDate: '2026-06-17',
      occupiedRoomCategory: 'SINGLE_PRIVATE',
      actualRoomRentPerDay: R(4_000),
      roomDays: 2,
      icuDays: 0,
      hospitalUsesDifferentialBilling: true,
    },
    wording: `${AME_BROAD} ${PROPORTION} ${NON_PAYABLE} ${CONTACT}`,
    lines: [
      { desc: 'Room Rent', claimed: 8_000, paid: 8_000 },
      { desc: 'Surgeon Fee', claimed: 30_000, paid: 30_000 },
      { desc: 'Anaesthetist Fee', claimed: 9_000, paid: 9_000 },
      { desc: 'OT Charges', claimed: 14_000, paid: 14_000, printedAs: 1_400 },
      { desc: 'Pharmacy', claimed: 11_250, paid: 11_250 },
      { desc: 'Surgical Consumables', claimed: 6_400, paid: 0, reason: 'NON-PAYABLE ANNEXURE II' },
      { desc: 'Laboratory', claimed: 7_300, paid: 5_110, reason: 'PROP-DEDUCT' },
    ],
    claimLevel: [{ desc: 'Co-pay @ 10%', amount: 7_736, reason: 'CO-PAY' }],
  },
  {
    id: 'unclear',
    title: 'Lines it cannot place',
    blurb: 'Two descriptions are too vague to judge. It leaves them undecided until you say what they are.',
    patient: 'Kabir Sample',
    reason: 'Pneumonia',
    policy: policy({ riders: RIDER, copayPercent: null, sumInsured: R(300_000), sumInsuredRemaining: R(300_000) }),
    admission: {
      admissionDate: '2026-09-02',
      dischargeDate: '2026-09-05',
      occupiedRoomCategory: 'SHARED_TWIN',
      actualRoomRentPerDay: R(3_500),
      roomDays: 3,
      icuDays: 0,
      hospitalUsesDifferentialBilling: false,
    },
    wording: `${AME_NARROW} ${PROPORTION} ${NON_PAYABLE} ${CONTACT}`,
    lines: [
      { desc: 'Room Rent - Twin Sharing (3 days)', claimed: 10_500, paid: 10_500 },
      { desc: 'Nursing Charges', claimed: 3_600, paid: 3_600 },
      { desc: 'Doctor Visit Charges', claimed: 5_400, paid: 5_400 },
      { desc: 'Chest X-Ray', claimed: 1_800, paid: 1_800 },
      { desc: 'Laboratory', claimed: 8_250, paid: 8_250 },
      { desc: 'Pharmacy', claimed: 16_900, paid: 16_900 },
      { desc: 'Surgical Consumables', claimed: 4_300, paid: 0, reason: 'NON-PAYABLE ANNEXURE II' },
      { desc: 'Misc Ward Items', claimed: 2_150, paid: 0, reason: 'NOT ADMISSIBLE' },
    ],
    claimLevel: [],
  },
];

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/** The total the bill prints: the true one, even where a line above it is misprinted. */
export const billTotal = (s: SampleClaim): number => sum(s.lines.map((l) => l.claimed));
export const paidTotal = (s: SampleClaim): number =>
  sum(s.lines.map((l) => l.paid)) - sum(s.claimLevel.map((c) => c.amount));

export function sampleClaim(id: string): SampleClaim {
  const found = SAMPLES.find((s) => s.id === id);
  if (!found) throw new RangeError(`no sample claim called ${id}`);
  return found;
}

/** The same claim as an uploadable structured pack: what a perfect read of its documents would give. */
export function samplePack(s: SampleClaim): readonly PackFile[] {
  const file = (kind: DocumentKind, filename: string, value: unknown): PackFile => ({
    kind,
    filename,
    contentType: 'application/json',
    body: JSON.stringify(value, null, 2),
  });
  return [
    file('POLICY_SCHEDULE', 'policy-schedule.json', s.policy),
    file('POLICY_WORDING', 'policy-wording.json', { text: s.wording }),
    file('ITEMISED_BILL', 'itemised-bill.json', {
      admission: s.admission,
      rows: s.lines.map((l) => ({ description: l.desc, amountClaimed: R(l.printedAs ?? l.claimed), quantity: null })),
      printedTotal: R(billTotal(s)),
    }),
    file('DEDUCTION_SHEET', 'deduction-sheet.json', {
      rows: [
        ...s.lines.map((l) => ({
          description: l.desc,
          amountClaimed: R(l.claimed),
          amountPaid: R(l.paid),
          reason: l.reason ?? null,
        })),
        ...s.claimLevel.map((c) => ({
          description: c.desc,
          amountClaimed: R(c.amount),
          amountPaid: R(0),
          reason: c.reason ?? null,
        })),
      ],
      actualPaid: R(paidTotal(s)),
    }),
  ];
}
