import type { Paise, SubmitCorrectionsRequest } from '@fc/contracts';
import { matchDeductionSheet, normaliseDescription } from '@fc/engine';
import type { ExtractedState } from './types';

/**
 * A reviewer's edits, applied to what was extracted. Pure: the API and the
 * browser both call it, then store the result and resume the pipeline.
 *
 * The bill and the sheet are joined on description and amount, so an edit to a
 * bill line is applied to the sheet row it was matched to as well — otherwise
 * correcting a misread description would unpair the line from the insurer's
 * cut and move that cut into the residual.
 */
export function applyCorrections(
  extracted: ExtractedState,
  edits: SubmitCorrectionsRequest['rows'],
  matchTolerancePaise: Paise,
): ExtractedState {
  const matched = matchDeductionSheet(extracted.billTable, extracted.deductionTable, matchTolerancePaise).byLine;
  const sheetRenames = new Map<string, { rawDescription?: string; amountClaimed?: number }>();

  const rows = extracted.billTable.rows.map((row) => {
    let out = row;
    for (const edit of edits) {
      if (edit.lineRef !== row.lineRef) continue;
      if (edit.field === 'rawDescription') out = { ...out, rawDescription: edit.value };
      if (edit.field === 'amountClaimed') out = { ...out, amountClaimed: Math.round(Number(edit.value)) as typeof row.amountClaimed };
      out = { ...out, provenance: { ...out.provenance, corrected: true } };
    }
    if (out !== row && matched.has(row.lineRef)) {
      sheetRenames.set(`${normaliseDescription(row.rawDescription)}|${row.amountClaimed}`, {
        rawDescription: out.rawDescription,
        amountClaimed: out.amountClaimed,
      });
    }
    return out;
  });

  const sheetRows = extracted.deductionTable.rows.map((row) => {
    const key = `${normaliseDescription(row.rawDescription)}|${row.amountClaimed}`;
    const rename = sheetRenames.get(key);
    if (!rename) return row;
    sheetRenames.delete(key);
    return {
      ...row,
      rawDescription: rename.rawDescription ?? row.rawDescription,
      amountClaimed: (rename.amountClaimed ?? row.amountClaimed) as typeof row.amountClaimed,
      provenance: { ...row.provenance, corrected: true },
    };
  });

  return {
    ...extracted,
    billTable: { ...extracted.billTable, rows, printedTotal: null },
    deductionTable: { ...extracted.deductionTable, rows: sheetRows },
  };
}
