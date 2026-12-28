import type { Letter, LetterItem } from '@fc/pipeline';
import { inr } from './format';

/** What only the sender knows. Kept on the page, never stored. */
export interface Sender {
  readonly name: string;
  readonly policyNumber: string;
  readonly claimNumber: string;
}

export type Block =
  | { readonly kind: 'text' | 'strong' | 'quote'; readonly text: string }
  | { readonly kind: 'amounts'; readonly rows: readonly (readonly [string, string])[]; readonly total?: readonly [string, string] };

const text = (t: string): Block => ({ kind: 'text', text: t });

/**
 * The letter, block by block. The page and the copied text are both made from
 * this, so they cannot say different things.
 */
export function letterBlocks(letter: Letter, sender: Sender, date: string): Block[] {
  const blank = '____________________';
  const out: Block[] = [
    text(date),
    text(`To: The Claims Manager, ${letter.insurer === 'unknown' ? blank : letter.insurer}`),
    {
      kind: 'strong',
      text: `Request to reconsider the settlement of claim ${sender.claimNumber || blank}, policy ${sender.policyNumber || blank}`,
    },
    text('Dear Sir or Madam,'),
    text(
      `The hospital billed ${inr(letter.billTotal)}. You paid ${inr(letter.paid)} and withheld ${inr(letter.withheld)}. I have checked each deduction against the policy and the regulator's rules.`,
    ),
  ];

  if (letter.items.length > 0) {
    out.push(
      text(
        letter.items.length === 1
          ? 'I ask you to reconsider the deduction below. The rule it does not follow is quoted with it.'
          : `I ask you to reconsider the ${letter.items.length} deductions below. The rule each one does not follow is quoted with it.`,
      ),
    );
    for (const group of byRule(letter.items)) {
      out.push(
        { kind: 'amounts', rows: group.map((i) => [i.line, inr(i.amount)] as const) },
        { kind: 'quote', text: `“${group[0]!.rule}” (${group[0]!.source ?? 'the policy wording'})` },
      );
    }
    const rows: [string, string][] = [['These deductions together', inr(letter.disputed)]];
    if (letter.copayPercent) rows.push([`Less the ${letter.copayPercent}% co-pay I would owe on them`, `− ${inr(letter.disputed - letter.asked)}`]);
    out.push({ kind: 'amounts', rows, total: ['Amount I ask you to pay', inr(letter.asked)] });
  }

  if (letter.unexplained > 0) {
    out.push(
      text(
        `You also withheld ${inr(letter.unexplained)} without a stated reason. Please tell me which term of the policy it was withheld under.`,
      ),
    );
  }
  out.push(
    text(
      'Please reply in writing. If you do not agree with any point, please name the policy term or regulation you rely on.',
    ),
    text('Yours faithfully,'),
    text(sender.name || blank),
  );
  return out;
}

/** Lines cut against the same rule share one quotation. */
function byRule(items: readonly LetterItem[]): LetterItem[][] {
  const groups = new Map<string, LetterItem[]>();
  for (const i of items) groups.set(i.clauseId, [...(groups.get(i.clauseId) ?? []), i]);
  return [...groups.values()];
}

export function letterText(blocks: readonly Block[]): string {
  return blocks
    .map((b) => {
      if (b.kind !== 'amounts') return b.text;
      return [...b.rows, ...(b.total ? [b.total] : [])].map(([label, amount]) => `${label}: ${amount}`).join('\n');
    })
    .join('\n\n');
}
