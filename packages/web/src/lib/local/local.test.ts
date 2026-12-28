import 'fake-indexeddb/auto';
import type { DocumentKind } from '@fc/contracts';
import { buildDemoPack, sampleClaim, samplePack } from '@fc/fixtures';
import { engineInput, readStructured, resultHash, sha256Of } from '@fc/pipeline';
import { buildLexicon, createNormaliser } from '@fc/normalise';
import { reconstruct } from '@fc/engine';
import { loadRulepackV1 } from '@fc/rulepack';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { certificateFile, deleteCase, deleteEverything, localApi, openDocument } from './api';
import { checkCertificate, forge, parseCertificateFile } from './certificate-file';
import { KEEP_MS } from './store';

type Pack = readonly { kind: DocumentKind; filename: string; contentType: string; body: string }[];

async function open(pack: Pack): Promise<string> {
  const { caseId, uploads } = await localApi.createCase({
    docs: pack.map(({ kind, filename, contentType }) => ({ kind, filename, contentType })),
  });
  for (const u of uploads) await localApi.upload(u, new Blob([pack.find((p) => p.kind === u.kind)!.body]));
  return caseId;
}

const settle = (caseId: string) =>
  new Promise<string>((done) => localApi.events(caseId, () => undefined, done)).then(() => localApi.getCase(caseId));

async function finished(pack: Pack): Promise<string> {
  const caseId = await open(pack);
  await localApi.submit(caseId);
  expect((await settle(caseId)).status).toBe('COMPLETE');
  return caseId;
}

afterEach(async () => {
  vi.useRealTimers();
  await deleteEverything();
});

describe('the case API in the browser', () => {
  it('gives the result the engine gives for the same pack', async () => {
    // `pipeline.test.ts` in @fc/api makes the same comparison, so the two editions agree.
    const caseId = await finished(buildDemoPack());
    const rulepack = loadRulepackV1();
    const pack = readStructured(
      buildDemoPack().map((p) => ({
        doc: { kind: p.kind, filename: p.filename, contentType: p.contentType, byteLength: p.body.length, sha256: sha256Of(p.body), key: p.kind },
        bytes: new TextEncoder().encode(p.body),
      })),
    );
    const input = engineInput(caseId, { ...pack, actualPaid: pack.actualPaid! }, rulepack, createNormaliser(buildLexicon(rulepack)));
    const direct = reconstruct({ input, rulepack, now: '2026-09-18T00:00:00.000Z' });
    expect((await localApi.certificate(caseId)).resultHash).toBe(resultHash(direct));
  });

  it('pauses, takes a correction once, and carries on', async () => {
    const caseId = await open(samplePack(sampleClaim('misprint')));
    await localApi.submit(caseId);
    const paused = await settle(caseId);
    expect(paused.status).toBe('AWAITING_CORRECTION');
    const line = paused.extractedBill!.rows.find((r) => r.rawDescription === 'OT Charges')!;
    const fix = {
      taskToken: paused.correctionTaskToken!,
      rows: [{ lineRef: line.lineRef, field: 'amountClaimed' as const, value: '1400000' }],
    };
    await localApi.corrections(caseId, fix);
    const done = await settle(caseId);
    expect([done.status, done.reconstruction!.expectedPayable]).toEqual(['COMPLETE', 7_159_500]);
    await expect(localApi.corrections(caseId, fix)).rejects.toThrow('changed since');
  });

  it('refuses a file that is not a document', async () => {
    const { uploads } = await localApi.createCase({
      docs: [{ kind: 'ITEMISED_BILL', filename: 'a.exe', contentType: 'application/pdf' }],
    });
    await expect(localApi.upload(uploads[0]!, new Blob(['MZ\u0000\u0001']))).rejects.toThrow('is not a PDF');
    await expect(localApi.upload(uploads[0]!, new Blob([]))).rejects.toThrow('empty file');
  });
});

describe('keeping and deleting', () => {
  it('deletes a case and its documents a day after it was opened', async () => {
    const caseId = await open(buildDemoPack());
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + KEEP_MS - 1_000 });
    expect(await localApi.listCases()).toHaveLength(1);
    vi.setSystemTime(Date.now() + 2_000);
    expect(await localApi.listCases()).toHaveLength(0);
    await expect(openDocument(caseId, 'ITEMISED_BILL')).rejects.toThrow('no such case');
  });

  it('deletes one case and leaves the others', async () => {
    const [a, b] = [await open(buildDemoPack()), await open(buildDemoPack())];
    await deleteCase(a);
    expect((await localApi.listCases()).map((c) => c.caseId)).toEqual([b]);
  });
});

describe('a certificate file', () => {
  it('holds up as issued, and fails with one paise changed', async () => {
    const issued = await certificateFile(await finished(samplePack(sampleClaim('overcut'))));
    // Through JSON, as a file would be.
    const file = parseCertificateFile(JSON.stringify(issued));
    expect(await checkCertificate(file)).toMatchObject({ reproduces: true, signed: true, ownKey: true });

    const { edited, recalculated } = forge(file);
    expect(await checkCertificate(edited)).toMatchObject({ reproduces: false });
    expect(await checkCertificate(recalculated)).toMatchObject({ reproduces: true, signed: false });
  });

  it('still checks after the key that signed it is gone, as somebody else’s', async () => {
    const file = await certificateFile(await finished(samplePack(sampleClaim('overcut'))));
    await deleteEverything();
    expect(await checkCertificate(file)).toMatchObject({ reproduces: true, signed: true, ownKey: false });
  });

  it('is refused if it is some other file', () => {
    expect(() => parseCertificateFile('hello')).toThrow('not a certificate');
    expect(() => parseCertificateFile('{"format":"baakibatao-certificate-1"}')).toThrow('part of it is missing');
  });
});
