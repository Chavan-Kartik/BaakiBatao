import type { DocId, DocumentKind } from '@fc/contracts';
import { ExtractionError, parsePages, type PageWords, type ParsedDocument } from '@fc/pipeline';
import { DOCUMENT_LABEL } from '../labels';
import type { FileType } from './file-type';
import { startOcr, type Ocr } from './ocr';
import { drawPdfPage, openPdf } from './pdf';
import { eraseRules } from './rules';
import { looksScanned, pdfPageWords } from './words';

/** One document, read on this device. */
export interface Reading {
  readonly parsed: ParsedDocument;
  /** `text` is exact: the PDF carries its own characters. `photo` is recognised, and can be wrong. */
  readonly method: 'text' | 'photo';
  /** Something the reader left out, in words for the person who added the file. */
  readonly note: string | null;
}

export type OnProgress = (message: string, fraction: number | null) => void;

/** Recognising a page takes seconds, so a long scan stops here rather than running for minutes. */
const MAX_OCR_PAGES = 12;
/** Long side of the image given to OCR: about 230 dpi on A4. More costs time and memory without reading better. */
const OCR_SIDE = 2600;

export async function readDocument(
  bytes: Uint8Array,
  type: Exclude<FileType, 'application/json'>,
  kind: DocumentKind,
  docId: DocId,
  onProgress: OnProgress,
): Promise<Reading> {
  const label = DOCUMENT_LABEL[kind].toLowerCase();
  let ocr: Ocr | null = null;
  let recognised = 0;

  const recognise = async (image: HTMLCanvasElement, page: number, pages: number): Promise<PageWords> => {
    const where = pages > 1 ? `the ${label}, page ${page} of ${pages}` : `the ${label}`;
    if (!ocr) onProgress('Loading the photo reader', null);
    ocr ??= await startOcr();
    onProgress(`Reading ${where}`, 0);
    recognised++;
    const ink = image.getContext('2d')!;
    const pixels = ink.getImageData(0, 0, image.width, image.height);
    eraseRules(pixels);
    ink.putImageData(pixels, 0, 0);
    return ocr.read(image, page, (f) => onProgress(`Reading ${where}`, f));
  };

  try {
    const pages: PageWords[] = [];
    let skipped = 0;

    if (type === 'application/pdf') {
      onProgress(`Opening the ${label}`, null);
      const pdf = await openPdf(bytes);
      try {
        for (let n = 1; n <= pdf.numPages; n++) {
          onProgress(`Reading the ${label}`, n / pdf.numPages);
          const words = await pdfPageWords(await pdf.getPage(n), n);
          if (!looksScanned(words)) pages.push(words);
          else if (recognised < MAX_OCR_PAGES) pages.push(await recognise(await drawPdfPage(pdf, n, OCR_SIDE), n, pdf.numPages));
          else skipped++;
        }
      } finally {
        await pdf.loadingTask.destroy();
      }
    } else {
      pages.push(await recognise(await drawImage(bytes, type, OCR_SIDE), 1, 1));
    }

    if (pages.every((p) => p.words.length === 0)) {
      throw new ExtractionError(
        kind === 'POLICY_SCHEDULE' ? 'SCHEDULE_UNPARSEABLE' : 'TEXTRACT_LOW_CONFIDENCE',
        `no words could be read in the ${label}. A straight, well-lit photo or the original PDF works best`,
      );
    }
    return {
      parsed: parsePages(pages, kind, docId),
      method: recognised > 0 ? 'photo' : 'text',
      note:
        skipped > 0
          ? `Only the first ${MAX_OCR_PAGES} scanned pages of the ${label} were read; ${skipped} were left out.`
          : null,
    };
  } finally {
    // `ocr` is assigned inside a closure, which the compiler cannot follow.
    await (ocr as Ocr | null)?.close();
  }
}

/** A photo, turned the way the camera was held and scaled down to `maxSide`. */
export async function drawImage(
  bytes: Uint8Array,
  type: string,
  maxSide: number,
  canvas: HTMLCanvasElement = document.createElement('canvas'),
): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(new Blob([bytes.slice()], { type }), { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('This image could not be opened.');
  });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}
