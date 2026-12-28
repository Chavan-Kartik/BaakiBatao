import { Loader, Play, Shuffle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { Card, Chip, ErrorNote, Page, Panel, PillButton } from '../components/primitives';
import { REPO } from '../lib/brand';
import type { LabRequest, LabResult, RunName } from '../lib/lab.worker';
import { cn } from '../lib/utils';

const CLAIMS = 200;
/** The seeds the published report uses, so the first run can be compared with it. */
const PUBLISHED_SEEDS = 1000;

const RUN_TEXT: Record<RunName, { title: string; note: string }> = {
  clean: { title: 'Documents read perfectly', note: 'Tests the rules and the arithmetic on their own.' },
  degraded: { title: 'Documents read badly', note: 'Words misspelt, digits wrong and rows lost, as a poor scan would do.' },
  tuned: { title: 'Read badly, looser matching', note: 'The same damage, accepting weaker matches between names.' },
};

const MISTAKE: Record<string, string> = {
  'AME.EXCL.PHARMA': 'Room-linked cut on medicines',
  'AME.EXCL.IMPLANT': 'Room-linked cut on implants',
  'AME.EXCL.DIAG': 'Room-linked cut on tests',
  'PD.ICU': 'Room-linked cut on ICU',
  'PD.DIFFBILL': 'Room-linked cut where every room costs the same',
  'PD.LIMIT': 'Room-linked cut larger than allowed',
};

const MISSED = {
  GATED: 'the item name was too damaged to place',
  UNMATCHED: 'the bill line could not be paired with the deduction sheet',
  ENGINE: 'the engine saw it and got it wrong',
} as const;

const pct = (x: number): string => `${(x * 100).toFixed(1).replace(/\.0$/, '')}%`;

/** The project's own test, run live: plant mistakes in made-up claims and count how many are found. */
export function TestLab() {
  const [seedBase, setSeedBase] = useState(PUBLISHED_SEEDS);
  const [results, setResults] = useState<Partial<Record<RunName, LabResult>>>({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(false);
  const worker = useRef<Worker | null>(null);

  // It takes about a second, so the page opens with the answer.
  useEffect(() => {
    run(PUBLISHED_SEEDS);
    return () => worker.current?.terminate();
  }, []);

  function run(seeds: number) {
    worker.current?.terminate();
    const w = new Worker(new URL('../lib/lab.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    setSeedBase(seeds);
    setResults({});
    setError(false);
    setRunning(true);
    w.onmessage = (e: MessageEvent<LabResult>) => {
      setResults((r) => ({ ...r, [e.data.name]: e.data }));
      if (e.data.name === 'tuned') {
        setRunning(false);
        w.terminate();
      }
    };
    w.onerror = () => {
      setRunning(false);
      setError(true);
    };
    w.postMessage({ claims: CLAIMS, seedBase: seeds } satisfies LabRequest);
  }

  const clean = results.clean?.summary;
  const degraded = results.degraded?.summary;
  const published = seedBase === PUBLISHED_SEEDS;

  return (
    <>
      <AppHeader
        title="Test lab"
        subtitle="Plant mistakes in made-up claims, then count how many are found"
        chips={<Chip tone="unresolved">Made-up data</Chip>}
      />
      <Page wide className="space-y-3">
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="max-w-[68ch] text-[13px] leading-relaxed text-text-2">
              This makes {CLAIMS} claims in your browser and adds unlawful cuts to some of them. The engine is not told
              where they are. It also has to leave the lawful cuts alone.
            </p>
            <div className="flex flex-wrap gap-2">
              <PillButton disabled={running} onClick={() => run(PUBLISHED_SEEDS)}>
                {running ? <Loader className="animate-spin" /> : <Play />}
                {running ? 'Running…' : `Run the ${CLAIMS} claims again`}
              </PillButton>
              {clean && (
                <PillButton
                  variant="outline"
                  disabled={running}
                  // Past the published seeds, so these are claims nobody has scored before.
                  onClick={() => run(2000 + Math.floor(Math.random() * 1_000_000))}
                >
                  <Shuffle />
                  Try {CLAIMS} other claims
                </PillButton>
              )}
            </div>
          </div>
        </Card>

        {error && <ErrorNote>The test could not run in this browser.</ErrorNote>}

        {(running || clean) && (
          <div role="status" className="grid gap-3 md:grid-cols-3">
            {(Object.keys(RUN_TEXT) as RunName[]).map((name) => (
              <RunCard key={name} name={name} result={results[name]} />
            ))}
          </div>
        )}

        {clean && (
          <p className="px-1 text-[12px] leading-relaxed text-text-2">
            {published ? (
              <>
                These are the claims in the{' '}
                <a
                  href={`${REPO}/blob/main/docs/evaluation.md`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-text underline underline-offset-2"
                >
                  published report
                </a>
                , so the numbers should match it.
              </>
            ) : (
              `These are new claims, numbered ${seedBase} to ${seedBase + CLAIMS - 1}. They are not in the published report.`
            )}{' '}
            All of it is made-up data. It shows the rules are applied correctly, not how well the tool does on real
            hospital bills.
          </p>
        )}

        {clean && degraded && (
          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Panel title="Found, by kind of mistake" subtitle="Planted mistakes that were caught under the right rule">
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="border-b border-border text-left text-[11.5px] text-text-3">
                      <th scope="col" className="px-3.5 py-2 font-medium">Mistake</th>
                      <th scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">Read perfectly</th>
                      <th scope="col" className="whitespace-nowrap px-3.5 py-2 text-right font-medium">Read badly</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {clean.perClause.map((c) => {
                      const bad = degraded.perClause.find((d) => d.clauseId === c.clauseId);
                      return (
                        <tr key={c.clauseId}>
                          <th scope="row" className="px-3.5 py-2 text-left font-normal">
                            {MISTAKE[c.clauseId] ?? c.clauseId}
                          </th>
                          <td className="px-3 py-2 text-right tabular-nums">{c.tp} of {c.tp + c.fn}</td>
                          <td className="px-3.5 py-2 text-right tabular-nums">{bad ? `${bad.tp} of ${bad.tp + bad.fn}` : '–'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel title="Why some were missed" subtitle="When the documents were read badly">
              <ul className="divide-y divide-border text-[12.5px]">
                {(Object.keys(MISSED) as (keyof typeof MISSED)[]).map((k) => (
                  <li key={k} className="flex items-baseline gap-3 px-3.5 py-2">
                    <span className="w-9 shrink-0 text-right font-semibold tabular-nums">{degraded.missesByReason[k]}</span>
                    <span className="text-text-2">{MISSED[k]}</span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-border px-3.5 py-2.5 text-[12px] leading-relaxed text-text-2">
                A line that cannot be read is left undecided and shown to you. This is why the site asks you to check what
                it read first.
              </p>
            </Panel>
          </div>
        )}
      </Page>
    </>
  );
}

function RunCard({ name, result }: { name: RunName; result: LabResult | undefined }) {
  const { title, note } = RUN_TEXT[name];
  const s = result?.summary;
  return (
    <Card className="p-4">
      <h2 className="text-[13px] font-semibold tracking-[-0.02em]">{title}</h2>
      <p className="mt-0.5 min-h-8 text-[12px] leading-snug text-text-3">{note}</p>
      {s ? (
        <>
          <p data-numeric className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em]">
            {s.detected} of {s.faults}
          </p>
          <p className="mt-1.5 text-[12.5px] text-text-2">
            planted mistakes found ({pct(s.faults === 0 ? 0 : s.detected / s.faults)})
          </p>
          <p className={cn('mt-2.5 text-[12.5px]', s.controlFalsePositiveRate === 0 ? 'text-brand' : 'text-disputed')}>
            {s.controlFalsePositiveRate === 0
              ? 'No lawful settlement was wrongly disputed.'
              : `${pct(s.controlFalsePositiveRate)} of lawful settlements were wrongly disputed.`}
          </p>
          <p className="mt-2.5 text-[11.5px] text-text-3">
            {s.packs} claims in {(result.tookMs / 1000).toFixed(2)} s
          </p>
        </>
      ) : (
        <p className="mt-4 flex items-center gap-2 text-[12.5px] text-text-3">
          <Loader className="size-3.5 animate-spin" />
          Working
        </p>
      )}
    </Card>
  );
}
