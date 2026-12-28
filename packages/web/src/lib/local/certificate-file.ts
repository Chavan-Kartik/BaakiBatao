import { Certificate, ReconstructInput, type Paise } from '@fc/contracts';
import { issueCertificate, replay } from '@fc/pipeline';
import { reconstruct } from '@fc/engine';
import { loadRulepackV1 } from '@fc/rulepack';
import { z } from 'zod';
import { isOwnKey, verifyWithJwk } from './sign';

export const CERTIFICATE_FORMAT = 'baakibatao-certificate-1';

/** A certificate with everything somebody else needs to check it: what went in, and the public key. */
const CertificateFile = z.object({
  format: z.literal(CERTIFICATE_FORMAT),
  certificate: Certificate,
  input: ReconstructInput,
  publicKey: z.record(z.string(), z.unknown()),
});
export type CertificateFile = z.infer<typeof CertificateFile>;

export interface Check {
  /** The engine, run again over the same input, gives this certificate. */
  readonly reproduces: boolean;
  /** The signature fits the result and the public key in the file. */
  readonly signed: boolean;
  /** The key is the one this browser holds. */
  readonly ownKey: boolean;
  readonly tookMs: number;
}

export function parseCertificateFile(text: string): CertificateFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('This is not a certificate file. It should be the .json file this site gives you.');
  }
  const parsed = CertificateFile.safeParse(json);
  if (!parsed.success) throw new Error('This is not a certificate file, or part of it is missing.');
  return parsed.data;
}

export async function checkCertificate({ certificate, input, publicKey }: CertificateFile): Promise<Check> {
  const rulepack = loadRulepackV1();
  if (certificate.pins.rulepackHash !== rulepack.hash) {
    throw new Error('This certificate was issued under a different version of the rules, so this site cannot check it.');
  }
  const again = replay(input, certificate, rulepack, certificate.issuedAt);
  return {
    reproduces: again.match,
    signed: await verifyWithJwk(certificate, publicKey as JsonWebKey),
    ownKey: await isOwnKey(certificate),
    tookMs: again.recomputedInMs,
  };
}

/**
 * One paise more on what the insurer paid, the way two people might do it:
 * one edits the figure, the other also works everything out again so that the
 * certificate agrees with itself. The first fails the recalculation. Only the
 * signature catches the second.
 */
export function forge(file: CertificateFile): { edited: CertificateFile; recalculated: CertificateFile } {
  const actualPaid = (file.certificate.actualPaid + 1) as Paise;
  const input = { ...file.input, actualPaid };
  const { signature, issuedAt } = file.certificate;
  const result = reconstruct({ input, rulepack: loadRulepackV1(), now: issuedAt });
  return {
    edited: { ...file, certificate: { ...file.certificate, actualPaid } },
    recalculated: { ...file, input, certificate: { ...issueCertificate(result, issuedAt), signature } },
  };
}
