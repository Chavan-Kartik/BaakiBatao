import type { AdmissionFacts, DocId, DocumentKind, ExtractedTable, LineRef, Paise, PolicySchedule } from '@fc/contracts';
import { CreateCaseRequest, SubmitCorrectionsRequest } from '@fc/contracts';
import { buildLexicon, createNormaliser } from '@fc/normalise';
import {
  applyCorrections,
  assemble,
  ExtractionError,
  randomId,
  readWording,
  replay,
  resumeAfterCorrection,
  runPipeline,
  sha256Of,
  type CaseRecord,
  type ExtractedPack,
  type ParsedDocument,
  type PipelineDeps,
  type StoredDocument,
} from '@fc/pipeline';
import { loadRulepackV1 } from '@fc/rulepack';
import { ApiError, type Api } from '../api-contract';
import { DOCUMENT_LABEL } from '../labels';
import { readDocument, type OnProgress, type Reading } from '../read';
import { ReaderUnavailable } from '../read/unavailable';
import { fileTypeOf, isHeic } from '../read/file-type';
import { CERTIFICATE_FORMAT, type CertificateFile } from './certificate-file';
import { publicKeyJwk, signCertificate, verifySignature } from './sign';
import { BrowserCaseStore, BrowserFiles } from './store';

/**
 * The case API without a server. The routes in `@fc/api` and the functions
 * here do the same work with the same package: `@fc/pipeline` over a store.
 * The store is IndexedDB, the reader is pdf.js and Tesseract, and the signing
 * key belongs to this browser.
 */
const store = new BrowserCaseStore();
const files = new BrowserFiles();

const MAX_BYTES = 25 * 1024 * 1024;
const readingKey = (kind: DocumentKind): string => `read/${kind}`;
const CONFIRMED = 'confirmed';

/** What the person checked against their papers before anything was calculated. */
export interface Confirmed {
  readonly policy: PolicySchedule;
  readonly admission: AdmissionFacts;
  readonly actualPaid: Paise;
  /** The total printed on the bill. The lines are checked against it. */
  readonly printedTotal: Paise | null;
  /** Bill lines the reader missed. */
  readonly addedLines: readonly { readonly description: string; readonly amount: Paise }[];
}

let shared: Pick<PipelineDeps, 'rulepack' | 'normaliser'> | null = null;

function depsFor(caseId: string): PipelineDeps {
  if (!shared) {
    const rulepack = loadRulepackV1();
    shared = { rulepack, normaliser: createNormaliser(buildLexicon(rulepack)) };
  }
  return {
    ...shared,
    store,
    documents: files,
    now: () => new Date().toISOString(),
    sign: signCertificate,
    verifySignature,
    extractor: {
      name: 'browser',
      async extract(docs) {
        const pack = await extractSaved(caseId, docs);
        const confirmed = await files.find<Confirmed>(caseId, CONFIRMED);
        if (!confirmed) return pack;
        const { policy, admission, actualPaid, printedTotal, addedLines } = confirmed;
        const billTable = withLines({ ...pack.billTable, printedTotal }, addedLines);
        return { ...pack, policy, admission, actualPaid, billTable };
      },
    },
  };
}

/** Lines typed in by hand, marked as such. They have no place on the page to point at. */
function withLines(bill: ExtractedTable, added: Confirmed['addedLines']): ExtractedTable {
  const rows = added.map(({ description, amount }, i) => ({
    lineRef: `${bill.docId}:added:${i}` as LineRef,
    rawDescription: description,
    quantity: null,
    amountClaimed: amount,
    amountPaid: null,
    insurerReasonCode: null,
    provenance: {
      docId: bill.docId,
      bbox: { page: 1, left: 0, top: 0, width: 0, height: 0 },
      textractConfidence: 100,
      corrected: true,
    },
  }));
  return { ...bill, rows: [...bill.rows, ...rows] };
}

/** The pack, from what has already been read off its pages and from any JSON in it. */
async function extractSaved(
  caseId: string,
  docs: readonly { doc: StoredDocument; bytes: Uint8Array }[],
): Promise<ExtractedPack> {
  const parsed = new Map<DocumentKind, ParsedDocument>();
  const structured: { doc: StoredDocument; bytes: Uint8Array }[] = [];
  for (const d of docs) {
    if (isData(d.doc)) {
      structured.push(d);
      continue;
    }
    const reading = await files.find<Reading>(caseId, readingKey(d.doc.kind));
    if (!reading) {
      throw new ExtractionError('EXTRACTOR_UNAVAILABLE', `the ${DOCUMENT_LABEL[d.doc.kind].toLowerCase()} has not been read yet`);
    }
    parsed.set(d.doc.kind, reading.parsed);
  }
  return assemble(parsed, structured, 'browser');
}

const isData = (doc: Pick<StoredDocument, 'contentType'>): boolean => doc.contentType === 'application/json';

async function need(caseId: string): Promise<CaseRecord> {
  const record = await store.get(caseId);
  if (!record) throw new ApiError(404, 'There is no such case in this browser. Cases are deleted a day after they are opened.');
  return record;
}

export const localApi: Api = {
  async listCases() {
    return (await store.listByOwner()).map((r) => ({
      caseId: r.caseId as never,
      status: r.status,
      createdAt: r.createdAt,
      documents: r.documents.map((d) => d.kind),
    }));
  },

  async getCase(caseId) {
    const r = await need(caseId);
    return {
      caseId: r.caseId as never,
      status: r.status,
      extractedBill: r.extracted?.billTable ?? null,
      input: r.input,
      reconstruction: r.reconstruction,
      failure: r.failure,
      correctionTaskToken: r.correctionTaskToken,
    };
  },

  async createCase(body) {
    const parsed = CreateCaseRequest.safeParse(body);
    if (!parsed.success || parsed.data.docs.length === 0) throw new ApiError(400, 'A pack has at least one document.');
    const caseId = `case-${randomId()}`;
    const now = new Date().toISOString();
    await store.create({
      caseId,
      ownerId: 'this-browser',
      createdAt: now,
      updatedAt: now,
      status: 'AWAITING_UPLOAD',
      expected: parsed.data.docs,
      documents: [],
      events: [],
      extracted: null,
      input: null,
      reconstruction: null,
      certificate: null,
      failure: null,
      correctionTaskToken: null,
    });
    return {
      caseId: caseId as never,
      uploads: parsed.data.docs.map((d) => ({ kind: d.kind, url: `browser://${caseId}/${d.kind}`, fields: {} })),
    };
  },

  async upload({ url, kind }, file) {
    const caseId = url.split('/')[2]!;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const label = DOCUMENT_LABEL[kind].toLowerCase();
    if (bytes.length === 0) throw new ApiError(400, `The ${label} is an empty file.`);
    if (bytes.length > MAX_BYTES) throw new ApiError(413, `The ${label} is larger than 25 MB.`);
    const contentType = fileTypeOf(bytes);
    if (!contentType) {
      throw new ApiError(
        400,
        isHeic(bytes)
          ? `The ${label} is an iPhone HEIC photo, which browsers cannot open. Save it as a JPEG and add that.`
          : `The ${label} is not a PDF, a photo or a JSON file.`,
      );
    }
    await files.put(caseId, `raw/${kind}`, bytes);
    await store.update(caseId, (r) => ({
      ...r,
      documents: [
        ...r.documents.filter((d) => d.kind !== kind),
        {
          kind,
          filename: r.expected.find((e) => e.kind === kind)?.filename ?? kind,
          contentType,
          byteLength: bytes.length,
          sha256: sha256Of(bytes),
          key: `raw/${kind}`,
        },
      ],
    }));
  },

  async submit(caseId) {
    const record = await need(caseId);
    if (record.status !== 'AWAITING_UPLOAD') throw new ApiError(409, 'This case has already been submitted.');
    await store.update(caseId, (r) => ({
      ...r,
      status: 'VALIDATING',
      events: [
        ...r.events,
        {
          seq: r.events.length,
          at: new Date().toISOString(),
          kind: 'PackUploaded',
          detail: { documents: r.documents.map((d) => ({ kind: d.kind, sha256: d.sha256, bytes: d.byteLength })) },
        },
      ],
    }));
    void runPipeline(depsFor(caseId), caseId);
    return { status: 'VALIDATING' };
  },

  async corrections(caseId, body) {
    const record = await need(caseId);
    const correctable = record.status === 'AWAITING_CORRECTION' || record.status === 'COMPLETE';
    if (!correctable || !record.extracted || record.correctionTaskToken === null) {
      throw new ApiError(409, 'This case cannot take a correction right now.');
    }
    const parsed = SubmitCorrectionsRequest.safeParse(body);
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? 'That correction is not valid.');
    if (parsed.data.taskToken !== record.correctionTaskToken) {
      throw new ApiError(409, 'This case has changed since the page was opened. Reload and try again.');
    }
    const deps = depsFor(caseId);
    const extracted = applyCorrections(record.extracted, parsed.data.rows, deps.rulepack.rounding.matchTolerancePaise);
    await store.update(caseId, (r) => ({
      ...r,
      status: 'NORMALISING',
      extracted,
      correctionTaskToken: null,
      events: [
        ...r.events,
        { seq: r.events.length, at: deps.now(), kind: 'RowsCorrected', detail: { edits: parsed.data.rows.length } },
      ],
    }));
    void resumeAfterCorrection(deps, caseId);
    return { status: 'NORMALISING' };
  },

  async certificate(caseId) {
    const { certificate } = await need(caseId);
    if (!certificate) throw new ApiError(404, 'This case has no certificate yet.');
    return certificate;
  },

  async verify(caseId) {
    const { certificate, input } = await need(caseId);
    if (!certificate || !input) throw new ApiError(404, 'There is nothing to check yet.');
    const { rulepack, now } = depsFor(caseId);
    if (input.pins.rulepackHash !== rulepack.hash) {
      throw new ApiError(409, 'This certificate was issued under a different version of the rules, so it cannot be re-run here.');
    }
    return { ...replay(input, certificate, rulepack, now()), signatureValid: await verifySignature(certificate) };
  },

  events(caseId, onEvent, onStatus) {
    let sent = -1;
    let stopped = false;
    let queue = Promise.resolve();
    const stop = () => {
      stopped = true;
      unwatch();
    };
    const pump = () => {
      queue = queue.then(async () => {
        const record = stopped ? null : await store.get(caseId).catch(() => null);
        if (!record || stopped) return;
        for (const e of record.events) {
          if (e.seq <= sent) continue;
          sent = e.seq;
          onEvent(e);
        }
        if (['COMPLETE', 'FAILED', 'AWAITING_CORRECTION'].includes(record.status)) {
          stop();
          onStatus(record.status);
        }
      });
    };
    const unwatch = store.watch(caseId, pump);
    pump();
    return stop;
  },
};

/* ----------------------------------------- what only the browser edition has */

export interface PackDocument {
  readonly kind: DocumentKind;
  readonly filename: string;
  readonly contentType: string;
  /** Null for JSON, which needs no reading. */
  readonly reading: Reading | null;
  /** Why it could not be read. */
  readonly problem: string | null;
}

export interface PackReading {
  readonly docs: readonly PackDocument[];
  /** Null while a document is unreadable. */
  readonly pack: ExtractedPack | null;
}

/** Reads every page that has not been read yet, and keeps the result with the case. */
export async function readPack(caseId: string, onProgress: OnProgress): Promise<PackReading> {
  const record = await need(caseId);
  const docs: PackDocument[] = [];
  for (const doc of record.documents) {
    const { kind, filename, contentType } = doc;
    const about = { kind, filename, contentType };
    if (isData(doc)) {
      docs.push({ ...about, reading: null, problem: null });
      continue;
    }
    try {
      let reading = await files.find<Reading>(caseId, readingKey(kind));
      if (!reading) {
        const bytes = await files.get(caseId, doc.key);
        const docId = `doc-${doc.sha256.slice(7, 19)}` as DocId;
        reading = await readDocument(bytes, contentType as Exclude<ReturnType<typeof fileTypeOf>, null | 'application/json'>, kind, docId, onProgress);
        await files.put(caseId, readingKey(kind), reading);
      }
      docs.push({ ...about, reading, problem: null });
    } catch (e) {
      if (e instanceof ReaderUnavailable) throw e;
      docs.push({ ...about, reading: null, problem: e instanceof Error ? e.message : String(e) });
    }
  }
  if (docs.some((d) => d.problem !== null)) return { docs, pack: null };

  const saved = await Promise.all(record.documents.map(async (doc) => ({ doc, bytes: await files.get(caseId, doc.key) })));
  const pack = await extractSaved(caseId, saved);
  return { docs, pack: { ...pack, policy: withWording(pack.policy, docs, pack.wordingText) } };
}

/**
 * Adds what the wording's text suggests to a schedule that was read off a page.
 * A schedule that came as JSON states these itself and is left alone.
 */
function withWording(policy: PolicySchedule, docs: readonly PackDocument[], wording: string): PolicySchedule {
  if (!docs.some((d) => d.kind === 'POLICY_SCHEDULE' && d.reading)) return policy;
  return { ...policy, ...readWording(wording) };
}

/** Keeps what the person confirmed, then runs the pipeline over it. */
export async function confirmAndSubmit(caseId: string, confirmed: Confirmed): Promise<void> {
  await files.put(caseId, CONFIRMED, confirmed);
  await localApi.submit(caseId);
}

export interface SavedFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly filename: string;
}

/** One document's bytes, for the page preview. */
export async function openDocument(caseId: string, kind: DocumentKind): Promise<SavedFile | null> {
  const doc = (await need(caseId)).documents.find((d) => d.kind === kind);
  if (!doc) return null;
  return { bytes: await files.get(caseId, doc.key), contentType: doc.contentType, filename: doc.filename };
}

export const deleteCase = (caseId: string): Promise<void> => store.delete(caseId);
export const deleteEverything = (): Promise<void> => store.deleteEverything();

/** A certificate with everything somebody else needs to check it. */
export async function certificateFile(caseId: string): Promise<CertificateFile> {
  const { certificate, input } = await need(caseId);
  if (!certificate || !input) throw new ApiError(404, 'This case has no certificate yet.');
  return { format: CERTIFICATE_FORMAT, certificate, input, publicKey: { ...(await publicKeyJwk()) } };
}
