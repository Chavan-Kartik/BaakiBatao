import type { PageWords } from '@fc/pipeline';
import { orUnavailable, ReaderUnavailable } from './unavailable';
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
  const { createWorker, OEM } = await orUnavailable(import('tesseract.js'));
  const base = `${import.meta.env.BASE_URL}vendor/ocr`;
  let report: (fraction: number) => void = () => undefined;

  // A worker whose script is missing never answers, so make sure of it first.
  const script = await orUnavailable(fetch(`${base}/worker.min.js`));
  if (!script.ok) throw new ReaderUnavailable();

  // If the language model fails to load, `createWorker` neither resolves nor rejects. It only calls the handler.
  let fail: (reason: unknown) => void = () => undefined;
  const failed = new Promise<never>((_, reject) => (fail = reject));
  const starting = createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: `${base}/worker.min.js`,
    corePath: `${base}/core`,
    langPath: `${base}/lang`,
    // A blob worker would need a looser security policy than the site has.
    workerBlobURL: false,
    cacheMethod: 'none',
    logger: (m) => {
      if (m.status === 'recognizing text') report(m.progress);
    },
    errorHandler: (e) => fail(e),
  });
  const worker = await orUnavailable(Promise.race([starting, failed]));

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
