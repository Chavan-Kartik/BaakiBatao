import { Check as Tick, FlaskConical, X } from 'lucide-react';
import { useState } from 'react';
import { inr } from '../lib/format';
import { checkCertificate, forge, type CertificateFile, type Check } from '../lib/local/certificate-file';
import { cn } from '../lib/utils';
import { Card, PillButton } from './primitives';

/** The two questions a certificate answers, and whether this one passes. */
export function CheckRows({ check }: { check: Check }) {
  return (
    <ul className="space-y-1.5">
      <Row ok={check.reproduces}>
        {check.reproduces
          ? 'Working it out again gives the same figures.'
          : 'Working it out again gives different figures.'}
      </Row>
      <Row ok={check.signed}>
        {check.signed ? 'The signature fits.' : 'The signature does not fit.'}
      </Row>
    </ul>
  );
}

function Row({ ok, children }: { ok: boolean; children: string }) {
  return (
    <li className={cn('flex items-start gap-2 text-[13px]', ok ? 'text-brand' : 'text-disputed')}>
      <span
        aria-hidden
        className={cn('mt-0.5 grid size-4 shrink-0 place-items-center rounded-full text-white', ok ? 'bg-brand' : 'bg-disputed')}
      >
        {ok ? <Tick className="size-2.5" strokeWidth={4} /> : <X className="size-2.5" strokeWidth={4} />}
      </span>
      {children}
    </li>
  );
}

/** Shows the check failing, which is the only way to see that it can. */
export function TamperTest({ file }: { file: CertificateFile }) {
  const [results, setResults] = useState<{ edited: Check; recalculated: Check } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function run() {
    try {
      const { edited, recalculated } = forge(file);
      setResults({ edited: await checkCertificate(edited), recalculated: await checkCertificate(recalculated) });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The test could not be run.');
    }
  }

  const paid = file.certificate.actualPaid;
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-[58ch]">
          <h2 className="flex items-center gap-1.5 text-[13px] font-semibold tracking-[-0.02em]">
            <FlaskConical className="size-3.5 text-brand" />
            Would it notice a change?
          </h2>
          <p className="mt-1 text-[12.5px] leading-relaxed text-text-2">
            Make a copy where the insurer paid one paise more, then check the copy. Your certificate is not touched.
          </p>
        </div>
        <PillButton variant="outline" onClick={run}>
          Change one paise
        </PillButton>
      </div>
      {problem && <p className="mt-3 text-[12.5px] text-disputed">{problem}</p>}
      {results && (
        <div role="status" className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 text-[12.5px] font-medium">
              Only the figure edited: {inr(paid)} → {inr(paid + 1)}
            </h3>
            <CheckRows check={results.edited} />
          </div>
          <div>
            <h3 className="mb-2 text-[12.5px] font-medium">Edited, and everything worked out again to match</h3>
            <CheckRows check={results.recalculated} />
          </div>
          <p className="text-[12.5px] leading-relaxed text-text-2 sm:col-span-2">
            Both copies fail. The recalculation catches a careless change, and the signature catches a careful one.
          </p>
        </div>
      )}
    </Card>
  );
}
