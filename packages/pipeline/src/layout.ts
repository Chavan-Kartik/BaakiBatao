import type { BBox, DocId, DocumentKind, QueryAnswer } from '@fc/contracts';
import { ExtractionError } from './extract';
import { HEADER_ROLES, moneyLike, tableFromGrids, type Cell, type Grid, type PageGrid, type ParsedDocument } from './tables';

/**
 * Words on a page → the same `ParsedDocument` Textract's blocks become.
 *
 * On AWS, Textract returns tables and answered questions. A browser has
 * neither: it has the text runs a PDF draws, or the words OCR found, each with
 * a position. This file rebuilds rows, columns and "label: value" pairs from
 * those positions, then hands the cells to the same `tableFromGrids`.
 *
 * It is heuristic, so it follows the rule the rest of the pipeline does: what
 * it cannot place stays absent. The bill's own printed total then catches a
 * missed or misread row, and a person confirms the policy terms before
 * anything is calculated.
 */
export interface Word {
  readonly text: string;
  /** Top-left origin, in whatever unit the page is measured in. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** 0–100. Text read straight from a PDF is 100. */
  readonly confidence: number;
}

export interface PageWords {
  readonly page: number;
  readonly width: number;
  readonly height: number;
  readonly words: readonly Word[];
}

/** Words that sit together, separated from the next cell by a column gap. */
type Piece = Word;

interface Line {
  readonly pieces: readonly Piece[];
  readonly y: number;
  readonly h: number;
}

const right = (w: Word): number => w.x + w.w;
const middle = (w: Word): number => w.y + w.h / 2;

/* ------------------------------------------------------------------ lines */

/**
 * Words into lines, left to right: a word joins the line whose nearest word to
 * its left is level with it, once the tilt of the page is taken out.
 */
export function toLines(page: PageWords): Line[] {
  const open: Word[][] = [];
  const words = page.words.filter((w) => w.text.trim().length > 0).sort((a, b) => a.x - b.x);
  const slope = tilt(words);
  const level = (w: Word): number => middle(w) - slope * w.x;
  for (const word of words) {
    let best: Word[] | null = null;
    let bestGap = Infinity;
    for (const line of open) {
      const last = line[line.length - 1]!;
      const gap = Math.abs(level(last) - level(word));
      if (gap < bestGap && gap <= 0.5 * Math.min(last.h, word.h)) {
        best = line;
        bestGap = gap;
      }
    }
    if (best) best.push(word);
    else open.push([word]);
  }
  return open
    .map((line) => ({
      pieces: joinPieces(line),
      y: line.reduce((s, w) => s + level(w), 0) / line.length,
      h: median(line.map((w) => w.h)),
    }))
    .sort((a, b) => a.y - b.y);
}

/**
 * How far a photographed page leans, as a slope. The right angle is the one at
 * which the most words share a level. Text a PDF draws has no lean, so only
 * words that came from OCR are measured.
 */
function tilt(words: readonly Word[]): number {
  if (words.length < 8 || words.every((w) => w.confidence === 100)) return 0;
  const close = 0.15 * median(words.map((w) => w.h));
  let best = 0;
  let bestScore = -1;
  for (let step = 0; step <= 60; step++) {
    // 0, +0.1°, −0.1°, +0.2° …, so a tie goes to the straighter page.
    const degrees = Math.ceil(step / 2) * 0.1 * (step % 2 ? 1 : -1);
    const slope = Math.tan((degrees * Math.PI) / 180);
    const levels = words.map((w) => middle(w) - slope * w.x).sort((a, b) => a - b);
    const score = levels.filter((y, i) => i > 0 && y - levels[i - 1]! < close).length;
    if (score > bestScore) {
      best = slope;
      bestScore = score;
    }
  }
  return best;
}

function joinPieces(words: readonly Word[]): Piece[] {
  const out: Piece[] = [];
  for (const w of words) {
    const last = out[out.length - 1];
    const gap = last ? w.x - right(last) : Infinity;
    const em = Math.max(w.h, last?.h ?? 0);
    if (last && gap < em) {
      const text = gap > 0.12 * em ? `${last.text} ${w.text}` : `${last.text}${w.text}`;
      const x = Math.min(last.x, w.x);
      const y = Math.min(last.y, w.y);
      out[out.length - 1] = {
        text: text.replace(/\s+/g, ' ').trim(),
        x,
        y,
        w: Math.max(right(last), right(w)) - x,
        h: Math.max(last.y + last.h, w.y + w.h) - y,
        confidence: Math.min(last.confidence, w.confidence),
      };
    } else {
      out.push({ ...w, text: w.text.trim() });
    }
  }
  return out;
}

const lineText = (line: Line): string => line.pieces.map((p) => p.text).join('  ');

/* ----------------------------------------------------------------- tables */

interface Column {
  left: number;
  right: number;
}

const hasMoney = (line: Line): boolean => line.pieces.some((p) => moneyLike(p.text) && !/^\d{1,2}$/.test(p.text));

/** A line that names at least two columns, one of them an amount, and holds no amount itself. */
function isHeader(line: Line): boolean {
  if (line.pieces.length < 2 || hasMoney(line)) return false;
  const roles = new Set<string>();
  for (const p of line.pieces) {
    const role = HEADER_ROLES.find(([, pattern]) => pattern.test(p.text))?.[0];
    if (role) roles.add(role);
  }
  return roles.size >= 2 && (roles.has('amount') || roles.has('paid'));
}

const TOTAL_LINE = /\btotal\b|net\s+(amount|payable)|amount\s+(payable|paid|settled|approved)/i;

/**
 * The table on each page, as a grid of cells.
 *
 * A header line opens it. It closes at a wide vertical gap, or at the first
 * line without an amount once a total has been printed. A page with no header
 * continues the table before it, unless that table already printed its total.
 * A document with no header anywhere is read as one table of every line that
 * pairs a description with an amount.
 */
export function toGrids(pages: readonly PageWords[]): PageGrid[] {
  const perPage = pages.map((p) => ({ page: p, lines: toLines(p) }));
  const anyHeader = perPage.some((p) => p.lines.some(isHeader));
  const out: PageGrid[] = [];
  let columns: Column[] | null = null;
  let open = !anyHeader;

  for (const { page, lines } of perPage) {
    const at = lines.findIndex(isHeader);
    if (at < 0 && !open) continue;
    const start = at < 0 ? 0 : at;
    const body = tableBody(lines.slice(start), at >= 0);
    if (body.lines.length === 0) continue;

    const measured = measureColumns(body.lines.filter(hasMoney), page);
    // A continuation page may hold two rows, too few to measure by itself.
    if (at >= 0 || columns === null || measured.length > columns.length) columns = measured;
    if (columns.length < 2) continue;

    const grid: Grid = new Map();
    body.lines.forEach((line, i) => {
      const row = new Map<number, Cell>();
      for (const piece of line.pieces) {
        const col = nearestColumn(piece, columns!) + 1;
        const before = row.get(col);
        const box = bboxOf(piece, page);
        row.set(
          col,
          before
            ? {
                text: `${before.text} ${piece.text}`,
                confidence: Math.min(before.confidence, piece.confidence),
                bbox: union(before.bbox, box),
              }
            : { text: piece.text, confidence: piece.confidence, bbox: box },
        );
      }
      grid.set(start + i + 1, row);
    });
    labelLooseTotals(grid);
    out.push({ page: page.page, grid });
    open = !body.closed;
  }
  return out;
}

function tableBody(lines: readonly Line[], headed: boolean): { lines: Line[]; closed: boolean } {
  const pitch = median(
    lines
      .filter(hasMoney)
      .map((l, i, all) => (i === 0 ? 0 : l.y - all[i - 1]!.y))
      .filter((d) => d > 0),
  );
  const out: Line[] = [];
  let totalled = false;
  let rows = 0;
  for (const line of lines) {
    if (headed && out.length === 0) {
      out.push(line);
      continue;
    }
    const last = out[out.length - 1];
    if (rows > 1 && last && pitch > 0 && line.y - last.y > 3 * pitch) return { lines: out, closed: totalled };
    if (totalled && !hasMoney(line)) return { lines: out, closed: true };
    if (!hasMoney(line)) {
      // A second header row, a section heading, or the rest of a long
      // description. Only the header's is needed, to name its columns.
      if (headed && rows === 0 && line.pieces.length > 1) out.push(line);
      continue;
    }
    if (line.pieces.length < 2 && !TOTAL_LINE.test(lineText(line))) continue;
    out.push(line);
    rows++;
    if (TOTAL_LINE.test(lineText(line)) && !/sub\s*-?\s*total/i.test(lineText(line))) totalled = true;
  }
  return { lines: out, closed: totalled };
}

/**
 * The physical columns: where the cells of the rows sit, merged wherever they
 * overlap. Left-aligned words and right-aligned figures both stack up under
 * themselves, so this does not depend on how the header happens to be aligned.
 */
function measureColumns(rows: readonly Line[], page: PageWords): Column[] {
  // A total's label is often printed beside the amount, not under the
  // descriptions, and would glue two columns together.
  const spans = rows
    .filter((l) => !TOTAL_LINE.test(lineText(l)))
    .flatMap((l) => l.pieces.map((p) => ({ left: p.x, right: right(p) })))
    .sort((a, b) => a.left - b.left);
  const slack = page.width * 0.004;
  const out: Column[] = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && s.left <= last.right - slack) last.right = Math.max(last.right, s.right);
    else out.push({ ...s });
  }
  return out;
}

function nearestColumn(piece: Piece, columns: readonly Column[]): number {
  let best = 0;
  let bestScore = -Infinity;
  columns.forEach((c, i) => {
    const overlap = Math.min(right(piece), c.right) - Math.max(piece.x, c.left);
    // Positive when they overlap, the negative of the distance when they do not.
    if (overlap > bestScore) {
      best = i;
      bestScore = overlap;
    }
  });
  return best;
}

/** "Total" printed beside the amount belongs in the description column, so the row can be recognised. */
function labelLooseTotals(grid: Grid): void {
  const widest = new Map<number, number>();
  for (const row of grid.values()) {
    for (const [col, cell] of row) {
      if (moneyLike(cell.text)) continue;
      widest.set(col, (widest.get(col) ?? 0) + cell.text.length);
    }
  }
  const description = [...widest.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (description === undefined) return;
  for (const row of grid.values()) {
    if (row.has(description)) continue;
    const label = [...row.entries()].find(([, c]) => TOTAL_LINE.test(c.text) && !moneyLike(c.text));
    if (!label) continue;
    row.delete(label[0]);
    row.set(description, label[1]);
  }
}

function bboxOf(p: Piece, page: PageWords): BBox {
  const clamp = (n: number): number => Math.min(1, Math.max(0, n));
  return {
    page: page.page,
    left: clamp(p.x / page.width),
    top: clamp(p.y / page.height),
    width: clamp(p.w / page.width),
    height: clamp(p.h / page.height),
  };
}

function union(a: BBox, b: BBox): BBox {
  const left = Math.min(a.left, b.left);
  const top = Math.min(a.top, b.top);
  return {
    page: a.page,
    left,
    top,
    width: Math.max(a.left + a.width, b.left + b.width) - left,
    height: Math.max(a.top + a.height, b.top + b.height) - top,
  };
}

function median(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

/* --------------------------------------------------------- label and value */

const AMOUNT = /(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:lakhs?|lacs?|crores?|cr)\b)?/i;
const PERCENT = /\d+(?:\.\d+)?\s*%/;
const DATE =
  /\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{1,2}\s+[A-Za-z]{3,9}[,.]?\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}/;
const COUNT = /\b\d{1,3}\b/;
const YES_NO = /\b(yes|no|not applicable|included|opted|not opted|none|nil)\b/i;
const ANYTHING = /\S.*/;

interface Question {
  readonly alias: string;
  readonly label: RegExp;
  readonly not?: RegExp;
  readonly value: RegExp;
}

/**
 * The questions `start-textract` asks of each document, as the labels that
 * print them, plus the few facts the engine needs that Textract is not asked.
 * The first line that both names the label and holds a value of the right
 * shape answers it.
 */
const QUESTIONS: Partial<Record<DocumentKind, readonly Question[]>> = {
  POLICY_SCHEDULE: [
    { alias: 'INSURER', label: /\b(name of (the )?insurer|insurer|insurance company)\b/i, value: ANYTHING },
    { alias: 'SUM_INSURED', label: /\bsum insured\b/i, not: /%|percent|remaining|balance|available/i, value: AMOUNT },
    { alias: 'SUM_INSURED_LEFT', label: /\b(sum insured (remaining|balance|available)|(remaining|balance|available) sum insured)\b/i, value: AMOUNT },
    { alias: 'ROOM_RENT_CAP_PERCENT', label: /\broom rent\b/i, value: PERCENT },
    { alias: 'ROOM_RENT_CAP_PER_DAY', label: /\broom rent\b/i, not: /%/, value: AMOUNT },
    { alias: 'ICU_CAP_PER_DAY', label: /\bicu\b/i, not: /%/, value: AMOUNT },
    { alias: 'ELIGIBLE_ROOM', label: /\b((eligible|entitled) room( category| type)?|room (category|type|eligibility))\b/i, value: ANYTHING },
    { alias: 'COPAY_PERCENT', label: /\bco-?\s?pay(ment)?\b/i, value: PERCENT },
    { alias: 'DEDUCTIBLE', label: /\bdeductible\b/i, value: AMOUNT },
    { alias: 'POLICY_START', label: /\b(policy (start|inception|commencement)|(start|inception|commencement) date|policy period|period of insurance|valid from)\b/i, value: DATE },
    { alias: 'POLICY_END', label: /\b(policy (end|expiry)|(end|expiry) date|valid (till|until|to))\b/i, value: DATE },
    { alias: 'PRODUCT_FILED', label: /\bproduct (filed|filing|approved|approval|launched)\b/i, value: DATE },
    { alias: 'LAST_RENEWED', label: /\b(last )?(renewed|renewal)\b/i, value: DATE },
    { alias: 'CONSUMABLES_RIDER', label: /\bconsumables?\b.*\b(cover|rider|benefit)\b|\b(cover|rider)\b.*\bconsumables?\b/i, value: YES_NO },
  ],
  ITEMISED_BILL: [
    { alias: 'ADMISSION_DATE', label: /\b(date of admission|admission date|admitted( on)?|doa)\b/i, value: DATE },
    { alias: 'DISCHARGE_DATE', label: /\b(date of discharge|discharge date|discharged( on)?|dod)\b/i, value: DATE },
    { alias: 'ROOM_TYPE', label: /\b(room (type|category|occupied)|type of room|ward( type)?)\b/i, value: ANYTHING },
    { alias: 'ROOM_RENT_PER_DAY', label: /\broom (rent|rate|charges?)( charged)? per day\b|\bper day room (rent|rate)\b/i, value: AMOUNT },
    { alias: 'ROOM_DAYS', label: /\b(room days|days in room|non-?icu days)\b/i, value: COUNT },
    { alias: 'ICU_DAYS', label: /\b(icu days|days in icu)\b/i, value: COUNT },
    { alias: 'DIFFERENTIAL_BILLING', label: /\b(rates?|tariff|charges|billing)\b.*\b(vary|varies|differ|differs|different|differential)\b.*\broom\b|\bdifferential billing\b/i, value: YES_NO },
  ],
  DEDUCTION_SHEET: [
    { alias: 'AMOUNT_PAID', label: /\b((amount|total) (paid|settled|approved)|(paid|settled|approved|settlement) amount|net paid)\b/i, value: AMOUNT },
  ],
  SETTLEMENT_LETTER: [
    { alias: 'AMOUNT_PAID', label: /\b((amount|total) (paid|settled|approved)|(paid|settled|approved|settlement) amount|net paid)\b/i, value: AMOUNT },
  ],
};

export function answersFrom(pages: readonly PageWords[], kind: DocumentKind): Record<string, QueryAnswer> {
  const lines = pages.flatMap((page) => toLines(page).map((line) => ({ page, line })));
  const out: Record<string, QueryAnswer> = {};

  for (const q of QUESTIONS[kind] ?? []) {
    out[q.alias] = { alias: q.alias, text: null, confidence: 0, bbox: null };
    for (const { page, line } of lines) {
      const text = lineText(line);
      const label = q.label.exec(text);
      if (!label || q.not?.test(text)) continue;
      const after = text.slice(label.index + label[0].length).replace(/^[\s:.\-–—|]+/, '');
      const value = q.value.exec(after);
      if (!value) continue;
      const answered = value[0].trim();
      out[q.alias] = {
        alias: q.alias,
        text: q.value === ANYTHING ? firstField(answered) : answered,
        confidence: Math.min(...line.pieces.map((p) => p.confidence)),
        bbox: line.pieces.map((p) => bboxOf(p, page)).reduce(union),
      };
      break;
    }
  }

  // "Policy period: 01/04/2026 to 31/03/2027" answers two questions in one line.
  if (kind === 'POLICY_SCHEDULE' && out['POLICY_END']?.text === null) {
    for (const { page, line } of lines) {
      const text = lineText(line);
      if (!/\b(policy period|period of insurance|valid from)\b/i.test(text)) continue;
      const dates = text.match(new RegExp(DATE.source, 'g'));
      if (!dates || dates.length < 2) continue;
      out['POLICY_END'] = {
        alias: 'POLICY_END',
        text: dates[1]!,
        confidence: Math.min(...line.pieces.map((p) => p.confidence)),
        bbox: line.pieces.map((p) => bboxOf(p, page)).reduce(union),
      };
      break;
    }
  }
  return out;
}

/** The value itself, without whatever the next column on the same line says. */
const firstField = (text: string): string => text.split(/ {2,}/)[0]!.trim();

/* --------------------------------------------------------------- document */

/** One document's words, read as the kind the person said it was. */
export function parsePages(pages: readonly PageWords[], kind: DocumentKind, docId: DocId): ParsedDocument {
  const words = pages.reduce((n, p) => n + p.words.length, 0);
  const text = pages.flatMap((p) => toLines(p).map((l) => l.pieces.map((x) => x.text).join(' '))).join('\n');
  const answers = answersFrom(pages, kind);

  if (kind !== 'ITEMISED_BILL' && kind !== 'DEDUCTION_SHEET') {
    if (kind === 'POLICY_SCHEDULE' && words === 0) {
      throw new ExtractionError('SCHEDULE_UNPARSEABLE', 'the policy schedule produced no readable text');
    }
    return { kind, docId, table: null, answers, text, pages: pages.length, meanConfidence: 0 };
  }

  const parsed = tableFromGrids(toGrids(pages), kind, docId);
  if (!parsed || parsed.table.rows.length === 0) {
    throw new ExtractionError(
      'TEXTRACT_NO_TABLE_FOUND',
      `no table with an amount column was found in the ${kind === 'ITEMISED_BILL' ? 'itemised bill' : 'deduction sheet'}`,
    );
  }
  return { kind, docId, table: parsed.table, answers, text, pages: pages.length, meanConfidence: parsed.meanConfidence };
}
