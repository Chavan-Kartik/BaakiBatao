import type { Certificate } from '@fc/contracts';
import { sha256Of } from '@fc/pipeline';
import { savedKey, saveKey } from './store';

/**
 * Certificates signed by this browser: ECDSA P-256 over the result hash, the
 * same message `kms-sign.ts` signs on AWS. The private key is generated here,
 * marked non-extractable and never leaves the device.
 *
 * What that proves is limited, and the screens say so: the certificate has not
 * changed since the browser holding this key issued it. It does not say who
 * was sitting at that browser.
 */
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGNING = { name: 'ECDSA', hash: 'SHA-256' } as const;

async function keyPair(): Promise<CryptoKeyPair> {
  return (await savedKey()) ?? saveKey(await crypto.subtle.generateKey(ALGORITHM, false, ['sign', 'verify']));
}

/** Names a public key by its own fingerprint, so an id cannot be claimed for another key. */
async function keyId(publicKey: CryptoKey): Promise<string> {
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', publicKey));
  return `browser:${sha256Of(spki).slice(7, 23)}`;
}

export async function signCertificate(certificate: Certificate): Promise<Certificate['signature']> {
  const pair = await keyPair();
  const signed = await crypto.subtle.sign(SIGNING, pair.privateKey, message(certificate));
  return { alg: 'ECDSA_SHA_256', keyId: await keyId(pair.publicKey), value: toBase64(new Uint8Array(signed)) };
}

export async function publicKeyJwk(): Promise<JsonWebKey> {
  return crypto.subtle.exportKey('jwk', (await keyPair()).publicKey);
}

/** Checks a certificate against this browser's own key. */
export async function verifySignature(certificate: Certificate): Promise<boolean | null> {
  if (!certificate.signature) return null;
  return checkWith((await keyPair()).publicKey, certificate);
}

/** Checks a certificate against the public key that came with it. */
export async function verifyWithJwk(certificate: Certificate, jwk: JsonWebKey): Promise<boolean> {
  try {
    return await checkWith(await crypto.subtle.importKey('jwk', jwk, ALGORITHM, true, ['verify']), certificate);
  } catch {
    // Not a usable key, or not base64: either way, nothing was proved.
    return false;
  }
}

/** Whether a certificate names the key this browser holds. */
export async function isOwnKey(certificate: Certificate): Promise<boolean> {
  const pair = await savedKey();
  return pair !== undefined && certificate.signature?.keyId === (await keyId(pair.publicKey));
}

async function checkWith(publicKey: CryptoKey, certificate: Certificate): Promise<boolean> {
  const { signature } = certificate;
  if (!signature || signature.keyId !== (await keyId(publicKey))) return false;
  return crypto.subtle.verify(SIGNING, publicKey, fromBase64(signature.value), message(certificate));
}

const message = (c: Certificate) => new TextEncoder().encode(c.resultHash);
const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
