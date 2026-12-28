import type { BBox, DocId, DocumentKind, ReconstructInput } from '@fc/contracts';
import { OPENING_SAMPLE } from './case';
import { IN_BROWSER } from './edition';
import { openDocument } from './local/api';
import { readDocument } from './read';
import { sampleFile } from './samples';

/** A document as it was added, and where each row of its table sits on the page. */
export interface Paper {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly filename: string;
  readonly boxes: readonly BBox[];
}

export type PaperKind = Extract<DocumentKind, 'ITEMISED_BILL' | 'DEDUCTION_SHEET'>;
export type PaperSource = (kind: PaperKind) => Promise<Paper | null>;

/**
 * The papers of a case kept in this browser. The server edition has no route
 * that hands an upload back, so there it is undefined and no preview is offered.
 */
export function casePaper(caseId: string, tables: Pick<ReconstructInput, 'billTable' | 'deductionTable'>): PaperSource | undefined {
  if (!IN_BROWSER) return undefined;
  return async (kind) => {
    const file = await openDocument(caseId, kind);
    if (!file) return null;
    const table = kind === 'ITEMISED_BILL' ? tables.billTable : tables.deductionTable;
    return { ...file, boxes: table.rows.map((r) => r.provenance.bbox) };
  };
}

/**
 * The opening claim's papers. It is settled from data so the page opens at
 * once; its PDFs, drawn from that same data, are fetched and read only when
 * someone asks to see them.
 */
export const samplePaper: PaperSource | undefined = IN_BROWSER
  ? async (kind) => {
      const file = await sampleFile(OPENING_SAMPLE, kind);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { parsed } = await readDocument(bytes, 'application/pdf', kind, 'doc-sample' as DocId, () => undefined);
      return {
        bytes,
        contentType: 'application/pdf',
        filename: file.name,
        boxes: parsed.table?.rows.map((r) => r.provenance.bbox) ?? [],
      };
    }
  : undefined;
