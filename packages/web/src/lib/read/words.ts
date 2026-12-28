import type { PageWords, Word } from '@fc/pipeline';
import type { PDFPageProxy } from 'pdfjs-dist';

/** `m1` then `m2`, as PDF writes its 2×3 matrices. */
function multiply(m1: readonly number[], m2: readonly number[]): number[] {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = m1;
  const [p = 1, q = 0, r = 0, s = 1, t = 0, u = 0] = m2;
  return [a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * t + c * u + e, b * t + d * u + f];
}

/** The text a PDF page draws, with where it draws it. Works in the browser and in Node alike. */
export async function pdfPageWords(page: PDFPageProxy, pageNumber: number): Promise<PageWords> {
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const words: Word[] = [];

  for (const item of content.items) {
    if (!('str' in item) || item.str.trim().length === 0) continue;
    const [a = 0, b = 0, , , x = 0, baseline = 0] = multiply(viewport.transform, item.transform as number[]);
    // Slanted or sideways text is a watermark or a stamp, not a cell.
    if (a <= 0 || Math.abs(b) > 0.05 * a) continue;
    const h = Math.hypot(item.transform[2] as number, item.transform[3] as number) || item.height;

    // Some generators draw a whole row as one string padded with spaces. The
    // padding is the column gap, so it is split there and placed in proportion.
    const perChar = item.width / item.str.length;
    for (const part of item.str.matchAll(/\S+(?: \S+)*/g)) {
      words.push({
        text: part[0],
        x: x + part.index * perChar,
        y: baseline - 0.8 * h,
        w: part[0].length * perChar,
        h,
        confidence: 100,
      });
    }
  }
  return { page: pageNumber, width: viewport.width, height: viewport.height, words };
}

/** Too little text to be a printed page: a scan, with at most a stamp or a page number on top. */
export const looksScanned = (page: PageWords): boolean =>
  page.words.reduce((n, w) => n + w.text.length, 0) < 40;

/** The parts of Tesseract's result this needs, so the file does not have to load Tesseract. */
export interface OcrBlock {
  readonly paragraphs: readonly {
    readonly lines: readonly {
      readonly words: readonly {
        readonly text: string;
        readonly confidence: number;
        readonly bbox: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
      }[];
    }[];
  }[];
}

/** Below this, a "word" on a photo is usually a fold, a stamp or a table rule. */
const MIN_WORD_CONFIDENCE = 25;

export function ocrWords(blocks: readonly OcrBlock[], width: number, height: number, pageNumber: number): PageWords {
  const words: Word[] = [];
  for (const block of blocks)
    for (const paragraph of block.paragraphs)
      for (const line of paragraph.lines)
        for (const w of line.words) {
          const text = w.text.replace(/^[|_[\]{}~—]+|[|_[\]{}~—]+$/g, '');
          if (!/[A-Za-z0-9₹]/.test(text) || w.confidence < MIN_WORD_CONFIDENCE) continue;
          const { x0, y0, x1, y1 } = w.bbox;
          words.push({ text, x: x0, y: y0, w: x1 - x0, h: y1 - y0, confidence: w.confidence });
        }
  return { page: pageNumber, width, height, words };
}
