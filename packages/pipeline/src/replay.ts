import type { Certificate, ReconstructInput, Rulepack, VerifyResult } from '@fc/contracts';
import { reconstruct } from '@fc/engine';
import { canonicalise, issueCertificate } from './certificate';

/**
 * Replay: run the engine again over the pinned input and compare. The caller
 * checks first that the rulepack in use is the one the certificate pins;
 * against any other, the comparison says nothing about the certificate.
 *
 * The whole certificate has to come out the same, not only its result hash.
 * The amounts printed beside the hash are copies, and a copy can be edited
 * while the hash is left alone.
 */
export function replay(
  input: ReconstructInput,
  certificate: Certificate,
  rulepack: Rulepack,
  now: string,
): Omit<VerifyResult, 'signatureValid'> {
  const started = performance.now();
  const again = issueCertificate(reconstruct({ input, rulepack, now }), certificate.issuedAt);
  return {
    match: canonicalise(again) === canonicalise({ ...certificate, signature: null }),
    storedHash: certificate.resultHash,
    recomputedHash: again.resultHash,
    recomputedInMs: Math.round((performance.now() - started) * 100) / 100,
  };
}
