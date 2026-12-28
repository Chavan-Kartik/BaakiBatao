import type { DocumentKind } from '@fc/contracts';
import { assemble, structuredExtractor, type ParsedDocument, type StoredDocument } from '@fc/pipeline';
import { required } from '../shared/config';
import { getJson, putJson, S3DocumentStorage } from '../store/documents';
import { emit, loadCase, rethrowCoded, stageDeps } from '../store/io';

export { dateOf, roomCategoryOf } from '@fc/pipeline';

/**
 * `AssembleExtraction` (after the `Map`): the per-document results become
 * the one `ExtractedPack` the rest of the pipeline consumes — the same shape
 * the local structured extractor produces, so everything downstream of here
 * is the same code either way.
 *
 * A document that was uploaded as structured JSON never went to Textract and
 * is read by the structured extractor; a scanned one comes back as a
 * `ParsedDocument`. A pack may mix the two. Schedule fields that Textract
 * could not answer stay `null` — the engine's UNRESOLVED path is the honest
 * outcome, and a defaulted room-rent cap would be the exact confident-wrong
 * answer this system exists not to give.
 *
 * The pack is written to the raw bucket: it still carries unredacted text.
 */
export interface ExtractInput {
  readonly caseId: string;
  readonly documents: ReadonlyArray<{ kind: DocumentKind; source: 'structured' | 'textract'; parsedKey: string | null }>;
}

export const EXTRACTED_KEY = (caseId: string): string => `extracted/${caseId}.json`;

export const handler = async (event: ExtractInput): Promise<{ packKey: string }> => {
  const deps = stageDeps();
  try {
    const raw = required('RAW_BUCKET');
    const record = await loadCase(deps, event.caseId);
    const storage = new S3DocumentStorage(raw);

    const parsed = new Map<DocumentKind, ParsedDocument>();
    const structured: { doc: StoredDocument; bytes: Uint8Array }[] = [];
    for (const d of event.documents) {
      const stored = record.documents.find((s) => s.kind === d.kind);
      if (!stored) continue;
      if (d.source === 'textract' && d.parsedKey) parsed.set(d.kind, await getJson<ParsedDocument>(raw, d.parsedKey));
      else structured.push({ doc: stored, bytes: await storage.get(record.caseId, stored.key) });
    }

    const pack = parsed.size === 0 ? await structuredExtractor.extract(structured) : await assemble(parsed, structured);
    const packKey = await putJson(raw, EXTRACTED_KEY(event.caseId), pack);
    await emit(deps, event.caseId, 'PageExtracted', pack.detail);
    return { packKey };
  } catch (e) {
    rethrowCoded(e);
  }
};
