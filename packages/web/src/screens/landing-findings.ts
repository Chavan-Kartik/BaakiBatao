/**
 * Four findings from the sample claim, one per tab: two cuts that hold up, one
 * that does not, and one nobody can judge. `lib.test.ts` checks every
 * figure here against what the engine finds.
 */
export const FINDINGS = [
  {
    tab: 'ROOM RENT',
    clause: 'LIMIT.ROOM',
    quote:
      '“The policy pays up to ₹6,000 a day for a room. The hospital charged ₹10,000, for five days. The insurer held back ₹20,000, which is exactly the difference. This cut is fair.”',
    who: 'Fair cut',
    role: 'Step 4 of 7, caps and sub-limits',
  },
  {
    tab: 'SURGEON',
    clause: 'PD.LIMIT',
    quote:
      '“The room cost more than the limit, and this policy counts the surgeon’s fee among the charges that may be cut in the same proportion. ₹35,000 was cut by 40%, which is ₹14,000. This cut is fair too.”',
    who: 'Fair cut',
    role: 'Step 5 of 7, proportionate deductions',
  },
  {
    tab: 'PHARMACY',
    clause: 'AME.EXCL.PHARMA',
    quote:
      '“Medicines were cut by the same 40%. The regulator’s June 2020 circular says medicines may not be counted among those charges, so no proportion applies to them. The whole ₹31,200 is disputed.”',
    who: 'Disputed',
    role: 'Step 5 of 7, proportionate deductions',
  },
  {
    tab: 'UNDECIDED',
    clause: 'UNRESOLVED',
    quote:
      '“₹3,000 was held back with no reason given anywhere in the papers. It is not called fair and it is not called unfair. The letter asks the insurer which term it was held back under.”',
    who: 'Undecided',
    role: 'No rule fits, so no opinion',
  },
] as const;
