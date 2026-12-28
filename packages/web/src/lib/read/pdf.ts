import type { PDFDocumentProxy } from 'pdfjs-dist';
import { orUnavailable, ReaderUnavailable } from './unavailable';

/** pdf.js and its worker, fetched from this site the first time a PDF is opened. */
export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const [pdfjs, { default: worker }] = await orUnavailable(
    Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]),
  );
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const base = `${import.meta.env.BASE_URL}vendor/pdfjs/`;
  try {
    return await pdfjs.getDocument({
      // pdf.js takes ownership of the buffer it is given.
      data: bytes.slice(),
      standardFontDataUrl: `${base}standard_fonts/`,
      wasmUrl: `${base}wasm/`,
      // Errors only. What it warns about, it also recovers from.
      verbosity: 0,
    }).promise;
  } catch (e) {
    if (e instanceof Error && e.name === 'PasswordException') {
      throw new Error('This PDF is locked with a password. Save a copy without the password, then add that.');
    }
    // pdf.js reports a worker it could not load as a failure to open the file.
    if (e instanceof Error && e.message.includes('worker failed')) throw new ReaderUnavailable();
    throw new Error('This PDF is damaged, or is not really a PDF.');
  }
}

/** Draws one page, no larger than `maxSide` in either direction. */
export async function drawPdfPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  maxSide: number,
  canvas: HTMLCanvasElement = document.createElement('canvas'),
): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNumber);
  const natural = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: maxSide / Math.max(natural.width, natural.height) });
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}
