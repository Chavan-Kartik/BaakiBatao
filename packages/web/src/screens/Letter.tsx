import { buildLetter } from '@fc/pipeline';
import { ArrowLeft, Check, Copy, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { Field, TextInput } from '../components/fields';
import { Card, Chip, ErrorNote, Page, PillButton, PillLink } from '../components/primitives';
import { Skeleton } from '../components/ui/skeleton';
import { buildDemoCaseView, type CaseView } from '../lib/case';
import { inr } from '../lib/format';
import { letterBlocks, letterText, type Block, type Sender } from '../lib/letter-text';
import { href, type Route } from '../lib/router';
import { useCase } from '../lib/use-case';

export function SampleLetter() {
  const view = useMemo(() => buildDemoCaseView(), []);
  return <LetterPage view={view} back={{ name: 'demo' }} sample />;
}

export function CaseLetter({ caseId }: { caseId: string }) {
  const { data, view, error } = useCase(caseId);
  if (view) return <LetterPage view={view} back={{ name: 'case', caseId, tab: 'review' }} />;
  return (
    <>
      <AppHeader title="Letter" />
      <Page>
        {error ? (
          <ErrorNote>{error}</ErrorNote>
        ) : data ? (
          <Card className="px-5 py-8 text-center">
            <h2 className="text-[16px] font-semibold tracking-[-0.03em]">There is no result to write about yet.</h2>
            <PillLink href={href({ name: 'case', caseId, tab: 'pipeline' })} className="mt-4">
              See where this case is
            </PillLink>
          </Card>
        ) : (
          <Skeleton className="h-96 rounded-xl" />
        )}
      </Page>
    </>
  );
}

/**
 * The reconsideration letter. No model writes it: the sentences are fixed, the
 * figures are the engine's and the rules are quoted from the rulepack.
 */
function LetterPage({ view, back, sample = false }: { view: CaseView; back: Route; sample?: boolean }) {
  const [sender, setSender] = useState<Sender>({ name: '', policyNumber: '', claimNumber: '' });
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const letter = useMemo(() => buildLetter(view.input, view.result, view.rulepack), [view]);
  const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const blocks = letterBlocks(letter, sender, date);
  const nothing = letter.items.length === 0 && letter.unexplained === 0;

  async function copy() {
    const done = await navigator.clipboard.writeText(letterText(blocks)).then(
      () => 'yes' as const,
      () => 'failed' as const,
    );
    setCopied(done);
    window.setTimeout(() => setCopied(null), 2500);
  }

  const field = (key: keyof Sender, label: string) => (
    <Field label={label}>
      {(ids) => (
        <TextInput {...ids} value={sender[key]} onChange={(e) => setSender({ ...sender, [key]: e.target.value })} />
      )}
    </Field>
  );

  return (
    <>
      <AppHeader
        className="print:hidden"
        title="Reconsideration letter"
        subtitle="Exact figures and quoted rules, ready to check and send"
        chips={sample && <Chip tone="unresolved">Made-up data</Chip>}
        actions={
          <>
            <PillLink href={href(back)} variant="ghost" size="sm">
              <ArrowLeft />
              Back
            </PillLink>
            {!nothing && (
              <>
                <PillButton variant="outline" size="sm" onClick={copy}>
                  {copied === 'yes' ? <Check /> : <Copy />}
                  {copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Could not copy' : 'Copy the text'}
                </PillButton>
                <PillButton size="sm" onClick={() => window.print()}>
                  <Printer />
                  Print or save as PDF
                </PillButton>
              </>
            )}
          </>
        }
      />

      <Page className="space-y-3 print:max-w-none print:p-0">
        {nothing ? (
          <Card className="px-5 py-8 text-center">
            <h2 className="text-[16px] font-semibold tracking-[-0.03em]">There is nothing to ask for.</h2>
            <p className="mx-auto mt-2 max-w-[52ch] text-[13px] leading-relaxed text-text-2">
              {letter.leftOut > 0
                ? 'No cut on this claim breaks a rule we can quote. Some lines are still undecided, and settling those may change this.'
                : 'The insurer withheld money, and the policy allows every rupee of it. A letter disputing it would be wrong.'}
            </p>
          </Card>
        ) : (
          <>
            <Card className="p-4 print:hidden">
              <div className="grid gap-3 sm:grid-cols-3">
                {field('name', 'Your name')}
                {field('policyNumber', 'Policy number')}
                {field('claimNumber', 'Claim number')}
              </div>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-text-3">
                These stay on this page and are not saved. Read the letter against your own papers before you send it. It
                is not legal advice.
              </p>
            </Card>

            <article className="rounded-xl border border-border bg-surface px-5 py-7 text-[14px] leading-[1.6] text-text sm:px-10 sm:py-10 print:border-0 print:p-0 print:text-[11.5pt]">
              {sample && (
                <p className="mb-5 text-[11.5px] font-semibold text-unresolved">
                  SAMPLE. Every name and amount in this letter is made up.
                </p>
              )}
              <div className="max-w-[68ch] space-y-4">
                {blocks.map((b, i) => (
                  <LetterBlock key={i} block={b} />
                ))}
              </div>
            </article>

            {letter.leftOut > 0 && (
              <p className="px-1 text-[12px] leading-relaxed text-text-2 print:hidden">
                Left out: {letter.leftOut} {letter.leftOut === 1 ? 'line' : 'lines'} the engine could not decide. The
                letter only asks for what a rule supports.
              </p>
            )}
            <p className="px-1 text-[12px] leading-relaxed text-text-2 print:hidden">
              The letter asks for {inr(letter.asked)}
              {letter.copayPercent ? `, after the ${letter.copayPercent}% co-pay` : ''}. No AI wrote any of it.
            </p>
          </>
        )}
      </Page>
    </>
  );
}

function LetterBlock({ block }: { block: Block }) {
  switch (block.kind) {
    case 'text':
      return <p>{block.text}</p>;
    case 'strong':
      return <p className="font-semibold">{block.text}</p>;
    case 'quote':
      return <blockquote className="border-l-2 border-border-strong pl-3.5 text-text-2">{block.text}</blockquote>;
    case 'amounts':
      return (
        <table className="w-full">
          <tbody>
            {block.rows.map(([label, amount], i) => (
              <tr key={i} className="border-t border-border">
                <td className="py-1.5 pr-4">{label}</td>
                <td className="whitespace-nowrap py-1.5 text-right">{amount}</td>
              </tr>
            ))}
            {block.total && (
              <tr className="border-t border-text font-semibold">
                <td className="py-1.5 pr-4">{block.total[0]}</td>
                <td className="whitespace-nowrap py-1.5 text-right">{block.total[1]}</td>
              </tr>
            )}
          </tbody>
        </table>
      );
  }
}
