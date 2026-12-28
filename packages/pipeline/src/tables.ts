import type {
  BBox,
  DocId,
  DocumentKind,
  ExtractedRow,
  ExtractedTable,
  LineRef,
  Paise,
  QueryAnswer,
} from '@fc/contracts';

/**
 * What a table on a page means: which column is the amount, which row is a
 * line of the bill, which is the total. Two readers share it: Textract's cells
 * on AWS (`@fc/functions`), and in the browser the cells `layout.ts` builds
 * from a PDF's own text or from OCR.
 */

/** One document, read. */
export interface ParsedDocument {
  readonly kind: DocumentKind;
  readonly docId: DocId;
  /** Present for the bill and the deduction sheet. */
  readonly table: ExtractedTable | null;
  readonly answers: Readonly<Record<string, QueryAnswer>>;
  /** Every LINE block's text, in reading order — the wording, and the redaction gate's input. */
  readonly text: string;
  readonly pages: number;
  /** Mean OCR confidence over the cells that became rows, 0–100. */
  readonly meanConfidence: number;
}

export interface Cell {
  readonly text: string;
  readonly confidence: number;
  readonly bbox: BBox;
}

export type Grid = Map<number, Map<number, Cell>>;

export interface PageGrid {
  readonly page: number;
  readonly grid: Grid;
}

/**
 * The rows of every grid, concatenated in page order. Column roles are
 * inferred per table from what the cells contain as well as from headers,
 * because a hospital's header row says "Particulars", "Description", "Item"
 * or nothing at all.
 */
export function tableFromGrids(
  grids: readonly PageGrid[],
  kind: DocumentKind,
  docId: DocId,
): { table: ExtractedTable; meanConfidence: number } | null {
  const rows: ExtractedRow[] = [];
  const confidences: number[] = [];
  let printedTotal: Paise | null = null;
  let found = false;

  for (const { page, grid } of grids) {
    const columns = columnRoles(grid);
    if (columns.amount === null || columns.description === null) continue;
    found = true;

    for (const [rowIndex, cells] of [...grid.entries()].sort((a, b) => a[0] - b[0])) {
      const description = cells.get(columns.description)?.text ?? '';
      const amountCell = cells.get(columns.amount);
      const amount = amountCell ? money(amountCell.text) : null;
      if (amount === null) continue; // a header, a blank, a sub-heading
      if (isTotalRow(description) || description.length === 0) {
        // What was paid is not what was billed, though both close a table.
        if (/total|net|payable/i.test(description)) printedTotal = amount;
        continue;
      }
      const paidCell = columns.paid !== null ? cells.get(columns.paid) : undefined;
      const paid = paidCell ? money(paidCell.text) : null;
      const qtyCell = columns.quantity !== null ? cells.get(columns.quantity) : undefined;
      const qty = qtyCell ? integer(qtyCell.text) : null;
      const reasonCell = columns.reason !== null ? cells.get(columns.reason) : undefined;

      confidences.push(amountCell!.confidence);
      rows.push({
        lineRef: `${docId}:${page}:${rowIndex}` as LineRef,
        rawDescription: description,
        quantity: qty,
        amountClaimed: amount,
        amountPaid: kind === 'DEDUCTION_SHEET' ? paid : null,
        insurerReasonCode: reasonCell?.text || null,
        provenance: {
          docId,
          bbox: amountCell!.bbox,
          textractConfidence: Math.min(100, Math.max(0, amountCell!.confidence)),
          corrected: false,
        },
      });
    }
  }

  if (!found) return null;
  const meanConfidence = confidences.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : 0;
  return { table: { docId, rows, printedTotal }, meanConfidence };
}

const TOTAL_ROW = /\b(grand\s+)?total\b|net\s+(amount|payable)|amount\s+(payable|paid|settled|approved)/i;

/** "Total knee replacement" and "Total bilirubin" are things a hospital bills for, not sums. */
const TOTAL_AS_A_WORD =
  /\btotal\s+(knee|hip|shoulder|elbow|ankle|abdominal|laparoscopic|thyroidectomy|gastrectomy|colectomy|hysterectomy|parenteral|protein|cholesterol|bilirubin|iron|body|leu[ck]ocyte|wbc|rbc|count|ige|t3|t4|psa)\b/i;

const isTotalRow = (description: string): boolean =>
  TOTAL_ROW.test(description) && !TOTAL_AS_A_WORD.test(description);

export interface ColumnRoles {
  description: number | null;
  amount: number | null;
  paid: number | null;
  quantity: number | null;
  reason: number | null;
}

export const HEADER_ROLES: ReadonlyArray<[keyof ColumnRoles, RegExp]> = [
  ['paid', /\b(paid|approved|allowed|allowable|payable|settled|admissible)\b/i],
  ['amount', /\b(claimed|claim|billed|bill|charges?|charged|amount|amt|rate|total|rs|inr)\b|₹/i],
  ['quantity', /^(qty|quantity|nos?\.?|units?|days?)$/i],
  ['reason', /\b(reason|remarks?|code|deduction|deducted)\b/i],
  ['description', /\b(particulars?|description|items?|services?|head|details?)\b/i],
];

/**
 * Which column is which. The header row decides when there is one — a
 * hospital's header says "Particulars", "Qty", "Amount (Rs.)" — and what the
 * cells contain decides otherwise: the amount is a money column (the paid
 * figure on a deduction sheet is the rightmost, with the claimed one to its
 * left), the description the widest text column, the quantity a column of
 * small integers.
 */
export function columnRoles(grid: Grid): ColumnRoles {
  const columnIds = new Set<number>();
  for (const row of grid.values()) for (const c of row.keys()) columnIds.add(c);
  const stats = [...columnIds].sort((a, b) => a - b).map((col) => {
    let money = 0;
    let ints = 0;
    let texts = 0;
    let textLength = 0;
    for (const row of grid.values()) {
      const cell = row.get(col);
      if (!cell || cell.text.length === 0) continue;
      if (/^\d{1,2}$/.test(cell.text)) ints++;
      else if (moneyLike(cell.text)) money++;
      else {
        texts++;
        textLength += cell.text.length;
      }
    }
    return { col, money, ints, texts, textLength };
  });

  const roles: ColumnRoles = { description: null, amount: null, paid: null, quantity: null, reason: null };

  // The header row: the first row with no money in it.
  const header = [...grid.entries()]
    .sort((a, b) => a[0] - b[0])
    .find(([, cells]) => ![...cells.values()].some((c) => moneyLike(c.text) && !/^\d{1,2}$/.test(c.text)));
  if (header) {
    const amountCols: number[] = [];
    const mostlyMoney = (col: number): boolean => {
      const s = stats.find((x) => x.col === col);
      return s !== undefined && s.money > s.texts;
    };
    for (const [col, cell] of header[1]) {
      for (const [role, pattern] of HEADER_ROLES) {
        if (!pattern.test(cell.text)) continue;
        // "Deducted" over a column of figures is not the reason for them.
        if (role === 'reason' && mostlyMoney(col)) break;
        if (role === 'amount') amountCols.push(col);
        else if (roles[role] === null) roles[role] = col;
        break;
      }
    }
    // Several amount-ish headers ("Claimed", "Deducted"): the leftmost is the
    // claim. "Qty · Rate · Amount" is the exception: a unit rate is never the
    // line's amount while another column could be.
    const notRates = amountCols.filter((c) => !/\b(rate|mrp|unit\s+price)\b/i.test(header[1].get(c)!.text));
    if (amountCols.length > 0) roles.amount = (notRates[0] ?? amountCols[0])!;
  }

  const taken = new Set(Object.values(roles).filter((c): c is number => c !== null));
  const moneyCols = stats.filter((s) => s.money >= 2 && s.money >= s.texts && !taken.has(s.col)).map((s) => s.col);
  const textCols = stats.filter((s) => s.texts >= 2 && s.money < s.texts && !taken.has(s.col));

  if (roles.description === null) roles.description = textCols.sort((a, b) => b.textLength - a.textLength)[0]?.col ?? null;
  if (roles.amount === null && roles.paid === null) {
    roles.amount = moneyCols[0] ?? null;
    roles.paid = moneyCols.length >= 2 ? moneyCols[moneyCols.length - 1]! : null;
  } else if (roles.amount === null) {
    roles.amount = moneyCols.find((c) => c !== roles.paid) ?? roles.paid;
  } else if (roles.paid === null) {
    roles.paid = moneyCols.find((c) => c > roles.amount!) ?? null;
  }
  if (roles.quantity === null) {
    roles.quantity =
      stats.find((s) => s.ints >= 2 && s.money === 0 && ![roles.description, roles.amount, roles.paid].includes(s.col))?.col ?? null;
  }
  if (roles.reason === null && roles.description !== null) {
    roles.reason = textCols.find((s) => s.col > roles.description!)?.col ?? null;
  }
  return roles;
}

const MONEY = /^\(?[-−]?\s*(?:₹|rs\.?|inr)?\s*\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?\s*\)?$|^\(?[-−]?\s*(?:₹|rs\.?|inr)?\s*\d+(?:\.\d{1,2})?\s*\)?$/i;

export function moneyLike(text: string): boolean {
  return MONEY.test(text.trim());
}

/** "1,23,456.50" → 12345650 paise. Parentheses and a leading minus read as negative. */
export function money(text: string): Paise | null {
  const t = text.trim();
  if (!moneyLike(t)) return null;
  const negative = /^\(.*\)$/.test(t) || /^[-−]/.test(t);
  // Drop the currency prefix first, or the dot in "Rs." survives into the number.
  const digits = t.replace(/^\(?[-−]?\s*(?:₹|rs\.?|inr)?/i, '').replace(/[^\d.]/g, '');
  if (digits.length === 0) return null;
  const value = Math.round(Number(digits) * 100);
  if (!Number.isFinite(value)) return null;
  return (negative ? -value : value) as Paise;
}

function integer(text: string): number | null {
  return /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : null;
}
