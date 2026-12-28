import type { PageWords } from '@fc/pipeline';
import { ocrWords } from './words';

/**
 * Tesseract, for photos and scans. The worker, the engine and the English
 * model are all served from this site: the library's own defaults would fetch
 * them from a public CDN, and tell it that someone here is reading a document.
 */
export interface Ocr {
  read(image: HTMLCanvasElement, page: number, onProgress: (fraction: number) => void): Promise<PageWords>;
  close(): Promise<void>;
}

export async function startOcr(): Promise<Ocr> {
  const { createWorker, OEM } = await import('tesseract.js');
  const base = `${import.meta.env.BASE_URL}vendor/ocr`;
  let report: (fraction: number) => void = () => undefined;

  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: `${base}/worker.min.js`,
    corePath: `${base}/core`,
    langPath: `${base}/lang`,
    // A blob worker would need a looser security policy than the site has.
    workerBlobURL: false,
    cacheMethod: 'none',
    logger: (m) => {
      if (m.status === 'recognizing text') report(m.progress);
    },
  });

  return {
    async read(image, page, onProgress) {
      report = onProgress;
      const { data } = await worker.recognize(image, {}, { blocks: true });
      return ocrWords(data.blocks ?? [], image.width, image.height, page);
    },
    async close() {
      await worker.terminate();
    },
  };
}
