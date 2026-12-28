import type { Block } from '@aws-sdk/client-textract';
import type { BBox, DocId, DocumentKind, ExtractedTable, QueryAnswer } from '@fc/contracts';
import { PipelineFailure, tableFromGrids, type Cell, type PageGrid, type ParsedDocument } from '@fc/pipeline';
import { required } from '../shared/config';
import { getJson, putJson } from '../store/documents';
import { rethrowCoded } from '../store/io';

/**
 * `ParseBlocks` (state 3b): Textract Blocks → one `ParsedDocument`, with the
 * bounding box of every cell and answer preserved (§12.2). Geometry is
 * captured here or lost forever: the provenance crop in the UI reads these
 * boxes, and nothing downstream can reconstruct them.
 *
 * The parse is deliberately conservative. A cell that does not read as money
 * is not a row; a query with no answer is `null`; a table with no money
 * column is `TEXTRACT_NO_TABLE_FOUND`. The engine turns every null into an
 * UNRESOLVED finding that names the missing document — which is the honest
 * outcome for a bad scan, and the opposite of guessing.
 *
 * The output stays in the raw bucket: it is text read off the document and
 * has not yet crossed the redaction gate.
 */
interface ParseInput {
  readonly caseId: string;
  readonly doc: { readonly kind: DocumentKind; readonly key: string; readonly contentType: string };
  readonly blocksKey: string;
}

export const handler = async (event: ParseInput): Promise<{ parsedKey: string }> => {
  try {
    const raw = required('RAW_BUCKET');
    const { blocks } = await getJson<{ blocks: Block[] }>(raw, event.blocksKey);
    const docId = `doc-${event.caseId.slice(-12)}-${event.doc.kind.toLowerCase()}` as DocId;
    const parsed = parseBlocks(blocks, event.doc.kind, docId);
    const parsedKey = await putJson(raw, `parsed/${event.caseId}/${event.doc.kind}.json`, parsed);
    return { parsedKey };
  } catch (e) {
    rethrowCoded(e);
  }
};

export { money, moneyLike } from '@fc/pipeline';

/* --------------------------------------------------------------- the parse */

export function parseBlocks(blocks: readonly Block[], kind: DocumentKind, docId: DocId): ParsedDocument {
  const byId = new Map<string, Block>();
  for (const b of blocks) if (b.Id) byId.set(b.Id, b);

  const lines = blocks.filter((b) => b.BlockType === 'LINE' && (b.Text ?? '').trim().length > 0);
  const text = lines.map((b) => b.Text!.trim()).join('\n');
  const pages = Math.max(1, ...blocks.map((b) => b.Page ?? 1));
  const answers = parseQueries(blocks, byId);

  let table: ExtractedTable | null = null;
  let meanConfidence = 0;
  if (kind === 'ITEMISED_BILL' || kind === 'DEDUCTION_SHEET') {
    const parsed = parseTables(blocks, byId, kind, docId);
    if (!parsed) {
      throw new PipelineFailure(
        'TEXTRACT_NO_TABLE_FOUND',
        `no table with an amount column was found in the ${kind.toLowerCase().replace('_', ' ')}`,
      );
    }
    table = parsed.table;
    meanConfidence = parsed.meanConfidence;
  } else if (kind === 'POLICY_SCHEDULE' && Object.keys(answers).length === 0 && text.length === 0) {
    throw new PipelineFailure('SCHEDULE_UNPARSEABLE', 'the policy schedule produced no readable text');
  }

  return { kind, docId, table, answers, text, pages, meanConfidence };
}

function bbox(block: Block): BBox {
  const g = block.Geometry?.BoundingBox;
  return {
    page: block.Page ?? 1,
    left: clamp(g?.Left ?? 0),
    top: clamp(g?.Top ?? 0),
    width: clamp(g?.Width ?? 0),
    height: clamp(g?.Height ?? 0),
  };
}

const clamp = (n: number): number => Math.min(1, Math.max(0, n));

function children(block: Block, byId: Map<string, Block>, type: 'CHILD' | 'ANSWER' = 'CHILD'): Block[] {
  const out: Block[] = [];
  for (const rel of block.Relationships ?? []) {
    if (rel.Type !== type) continue;
    for (const id of rel.Ids ?? []) {
      const child = byId.get(id);
      if (child) out.push(child);
    }
  }
  return out;
}

function cellText(cell: Block, byId: Map<string, Block>): string {
  return children(cell, byId)
    .filter((w) => w.BlockType === 'WORD' || w.BlockType === 'SELECTION_ELEMENT')
    .map((w) => (w.BlockType === 'SELECTION_ELEMENT' ? (w.SelectionStatus === 'SELECTED' ? '[x]' : '[ ]') : (w.Text ?? '')))
    .join(' ')
    .trim();
}

function parseQueries(blocks: readonly Block[], byId: Map<string, Block>): Record<string, QueryAnswer> {
  const out: Record<string, QueryAnswer> = {};
  for (const q of blocks) {
    if (q.BlockType !== 'QUERY' || !q.Query?.Alias) continue;
    const results = children(q, byId, 'ANSWER').filter((r) => r.BlockType === 'QUERY_RESULT');
    const best = results.sort((a, b) => (b.Confidence ?? 0) - (a.Confidence ?? 0))[0];
    out[q.Query.Alias] = best
      ? { alias: q.Query.Alias, text: best.Text ?? null, confidence: best.Confidence ?? 0, bbox: bbox(best) }
      : { alias: q.Query.Alias, text: null, confidence: 0, bbox: null };
  }
  return out;
}

/** The cells of every TABLE on the document, in page order; what they mean is `tableFromGrids`' business. */
function parseTables(
  blocks: readonly Block[],
  byId: Map<string, Block>,
  kind: DocumentKind,
  docId: DocId,
): { table: ExtractedTable; meanConfidence: number } | null {
  const grids: PageGrid[] = [];
  for (const t of blocks) {
    if (t.BlockType !== 'TABLE') continue;
    const grid = new Map<number, Map<number, Cell>>();
    for (const cell of children(t, byId)) {
      if (cell.BlockType !== 'CELL' || !cell.RowIndex || !cell.ColumnIndex) continue;
      const row = grid.get(cell.RowIndex) ?? new Map<number, Cell>();
      row.set(cell.ColumnIndex, { text: cellText(cell, byId), confidence: cell.Confidence ?? 0, bbox: bbox(cell) });
      grid.set(cell.RowIndex, row);
    }
    if (grid.size > 0) grids.push({ page: t.Page ?? 1, grid });
  }
  return tableFromGrids(grids, kind, docId);
}
