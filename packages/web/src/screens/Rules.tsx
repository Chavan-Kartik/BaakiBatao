import type { ClauseDefinition } from '@fc/contracts';
import { loadRulepackV1 } from '@fc/rulepack';
import { ExternalLink } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { TextInput } from '../components/fields';
import { Card, Chip, Page } from '../components/primitives';
import { CLAUSE_EFFECT_LABEL, STEP_LABEL } from '../lib/labels';

/** Everything the engine is able to cite. If a rule is not on this page, no finding can rest on it. */
export function Rules() {
  const rulepack = useMemo(() => loadRulepackV1(), []);
  const [search, setSearch] = useState('');

  const clauses = Object.values(rulepack.clauses);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = clauses.filter((c) => {
    const text = `${c.clauseId} ${c.text} ${c.source} ${CLAUSE_EFFECT_LABEL[c.effect]}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const groups = [
    { title: 'From the regulator', clauses: shown.filter((c) => c.source !== 'POLICY_WORDING') },
    { title: 'From the policy itself', clauses: shown.filter((c) => c.source === 'POLICY_WORDING') },
  ].filter((g) => g.clauses.length > 0);

  return (
    <>
      <AppHeader
        title="The rules"
        subtitle={`All ${clauses.length} rules a finding can cite`}
        chips={<Chip tone="neutral">Version {rulepack.version}</Chip>}
      />
      <Page className="space-y-5">
        <Card className="p-4">
          <h2 className="text-[13px] font-semibold tracking-[-0.02em]">The order they are applied in</h2>
          <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-text-2">
            {rulepack.steps.map((s, i) => (
              <li key={s.id}>
                <span className="mr-1 tabular-nums text-text-3">{i + 1}.</span>
                {STEP_LABEL[s.id]}
              </li>
            ))}
          </ol>
          <p className="mt-2.5 text-[12px] leading-relaxed text-text-3">
            Order changes the answer. A co-pay taken before the room limit is not the same amount as one taken after it.
          </p>
        </Card>

        <TextInput
          type="search"
          aria-label="Search the rules"
          placeholder="Search, for example “ICU” or “pharmacy”"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div role="status" className="sr-only">
          {shown.length} rules shown
        </div>
        {groups.length === 0 && (
          <p className="py-8 text-center text-[13px] text-text-2">No rule mentions “{search}”.</p>
        )}
        {groups.map((g) => (
          <section key={g.title} className="space-y-2">
            <h2 className="px-1 text-[14px] font-semibold tracking-[-0.025em]">{g.title}</h2>
            <Card className="divide-y divide-border">
              {g.clauses.map((c) => (
                <ClauseRow key={c.clauseId} clause={c} />
              ))}
            </Card>
          </section>
        ))}
      </Page>
    </>
  );
}

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function ClauseRow({ clause: c }: { clause: ClauseDefinition }) {
  const official = c.citationUrl !== null && new URL(c.citationUrl).hostname.endsWith('irdai.gov.in');
  return (
    <article className="px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-mono text-[12px] font-semibold">{c.clauseId}</h3>
        <Chip tone="quiet">{CLAUSE_EFFECT_LABEL[c.effect]}</Chip>
      </div>
      <p className="mt-1.5 max-w-[75ch] text-[13.5px] leading-relaxed">{c.text}</p>
      <p className="mt-1.5 text-[12px] leading-relaxed text-text-3">
        {c.source === 'POLICY_WORDING' ? (
          'A general form of a term most policies carry. Your own policy sets the figure.'
        ) : (
          <>
            {c.source}
            {c.paragraph && `, ${/^\d/.test(c.paragraph) ? `paragraph ${c.paragraph}` : c.paragraph}`}
            {c.sourceDate && `, ${day(c.sourceDate)}`}.
            {c.appliesFrom && ` Applies from ${day(c.appliesFrom)}`}
            {c.appliesToExistingOnRenewalFrom &&
              `, and to older policies renewed from ${day(c.appliesToExistingOnRenewalFrom)}`}
            {c.appliesFrom && '. '}
            {c.citationUrl && (
              <a
                href={c.citationUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-text underline underline-offset-2"
              >
                {official ? 'Read it on the regulator’s site' : 'Read an unofficial copy'}
                <ExternalLink className="size-3" />
              </a>
            )}
          </>
        )}
      </p>
    </article>
  );
}
