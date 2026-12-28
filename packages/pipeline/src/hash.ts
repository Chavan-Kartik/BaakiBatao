import type { Sha256 } from '@fc/contracts';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

/**
 * SHA-256 without `node:crypto`, and synchronous: Web Crypto only offers an
 * async digest, and a certificate is hashed in the middle of plain functions.
 * The digest is the same one Node produces, which `parity.test.ts` checks.
 */
export function sha256Of(data: string | Uint8Array): Sha256 {
  return `sha256:${bytesToHex(sha256(typeof data === 'string' ? utf8ToBytes(data) : data))}`;
}

/** A random id. `crypto` is a global in Node 22, in Lambda and in every browser. */
export const randomId = (): string => globalThis.crypto.randomUUID();
