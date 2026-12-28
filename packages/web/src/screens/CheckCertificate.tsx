import { FileUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { CheckRows } from '../components/CertificateChecks';
import { Card, ErrorNote, Page, PillButton } from '../components/primitives';
import { inr } from '../lib/format';
import { checkCertificate, parseCertificateFile, type CertificateFile, type Check } from '../lib/local/certificate-file';

/** For whoever was handed a certificate: does it hold up, without trusting the person who sent it? */
export function CheckCertificate() {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<{ name: string; file: CertificateFile; check: Check } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function open(f: File | undefined) {
    if (!f) return;
    setResult(null);
    setProblem(null);
    try {
      const file = parseCertificateFile(await f.text());
      setResult({ name: f.name, file, check: await checkCertificate(file) });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'This file could not be checked.');
    }
  }

  const good = result?.check.reproduces && result.check.signed;

  return (
    <>
      <AppHeader title="Check a certificate" subtitle="Test one that somebody sent you" />
      <Page className="space-y-3">
        <Card>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void open(e.dataTransfer.files[0]);
            }}
            className="px-5 py-8 text-center"
          >
            <p className="mx-auto max-w-[52ch] text-[13px] leading-relaxed text-text-2">
              Every finished case can be downloaded as a certificate. Add one here and this page works the whole claim out
              again from what is inside the file, then checks the signature.
            </p>
            <PillButton size="lg" className="mt-4" onClick={() => input.current?.click()}>
              <FileUp />
              Choose a certificate file
            </PillButton>
            <p className="mt-2.5 text-[12px] text-text-3">It is checked on this device and not kept.</p>
            <input
              ref={input}
              type="file"
              accept=".json,application/json"
              aria-label="Certificate file"
              className="hidden"
              onChange={(e) => {
                void open(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
        </Card>

        {problem && <ErrorNote>{problem}</ErrorNote>}

        {result && (
          <Card className={good ? 'overflow-hidden border-brand/30' : 'overflow-hidden border-disputed/30'}>
            <div role="status" className="p-4">
              <h2 className={`text-[15px] font-semibold tracking-[-0.025em] ${good ? 'text-brand' : 'text-disputed'}`}>
                {good ? 'This certificate holds up' : 'Do not rely on this certificate'}
              </h2>
              <p className="mb-3 mt-0.5 text-[12px] text-text-3">
                {result.name}, issued {new Date(result.file.certificate.issuedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
              <CheckRows check={result.check} />
              <p className="mt-3 text-[12.5px] leading-relaxed text-text-2">
                {result.check.ownKey
                  ? 'It was issued by this browser.'
                  : 'It was issued by a different browser. The signature shows the file has not changed since then. It cannot show who made it, or that the papers behind it were real.'}
              </p>
            </div>
            <dl className="grid gap-px border-t border-border bg-border sm:grid-cols-3">
              <Fact label="Hospital billed" value={result.file.certificate.billTotal} />
              <Fact label="The policy owed" value={result.file.certificate.expectedPayable} />
              <Fact label="The insurer paid" value={result.file.certificate.actualPaid} />
            </dl>
          </Card>
        )}
      </Page>
    </>
  );
}

function Fact({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-surface px-4 py-3">
      <dt className="text-[11.5px] text-text-3">{label}</dt>
      <dd data-numeric className="mt-0.5 text-[16px] font-medium">
        {inr(value)}
      </dd>
    </div>
  );
}
