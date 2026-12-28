import type { DocId, DocumentKind } from '@fc/contracts';
import { SAMPLES, samplePack } from '@fc/fixtures';
import { assemble, parsePages, readStructured, readWording, sha256Of, type PageWords, type ParsedDocument } from '@fc/pipeline';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createWorker, OEM } from 'tesseract.js';
import { describe, expect, it } from 'vitest';
import { SAMPLE_PACKS } from '../samples';
import { eraseRules } from './rules';
import { ocrWords, pdfPageWords } from './words';

/**
 * The sample PDFs a visitor can download, read back and compared with the data
 * they were drawn from. If the samples change without being redrawn, or the
 * reader loses a rupee, this fails.
 */
async function read(path: string, kind: DocumentKind): Promise<ParsedDocument> {
  const pdf = await getDocument({
    data: new Uint8Array(readFileSync(new URL(`../../../public/${path}`, import.meta.url))),
    verbosity: 0,
  }).promise;
  const pages: PageWords[] = [];
  for (let n = 1; n <= pdf.numPages; n++) pages.push(await pdfPageWords((await pdf.getPage(n)) as never, n));
  await pdf.loadingTask.destroy();
  return parsePages(pages, kind, `doc-${kind}` as DocId);
}

describe.each(SAMPLES.map((s) => [s.id, s] as const))('the "%s" PDFs', (id, sample) => {
  it('read back to the same figures, to the paise', async () => {
    const parsed = new Map<DocumentKind, ParsedDocument>();
    for (const f of SAMPLE_PACKS.find((p) => p.id === id)!.files) parsed.set(f.kind, await read(f.path, f.kind));
    const got = await assemble(parsed, [], 'test');
    const want = readStructured(
      samplePack(sample).map((p) => ({
        doc: { kind: p.kind, filename: p.filename, contentType: p.contentType, byteLength: p.body.length, sha256: sha256Of(p.body), key: p.kind },
        bytes: new TextEncoder().encode(p.body),
      })),
    );

    const bill = (t: typeof got.billTable) => [t.printedTotal, ...t.rows.map((r) => [r.rawDescription, r.amountClaimed])];
    const sheet = (t: typeof got.billTable) => t.rows.map((r) => [r.rawDescription, r.amountClaimed, r.amountPaid]);
    expect(bill(got.billTable)).toEqual(bill(want.billTable));
    expect(sheet(got.deductionTable)).toEqual(sheet(want.deductionTable));
    expect(got.actualPaid).toBe(want.actualPaid);
    expect(got.admission).toEqual(want.admission);

    // The two facts that live in the wording are suggested from it, and confirmed on the form.
    const { hasProportionateDeductionClause, ameDefinitionCategories } = readWording(got.wordingText);
    expect(hasProportionateDeductionClause).toBe(want.policy.hasProportionateDeductionClause);
    expect([...ameDefinitionCategories].sort()).toEqual([...want.policy.ameDefinitionCategories].sort());
    for (const k of ['sumInsured', 'sumInsuredRemaining', 'roomRentCapPerDay', 'icuCapPerDay', 'copayPercent', 'deductible', 'policyStartDate', 'productFiledOn', 'eligibleRoomCategory'] as const) {
      expect([k, got.policy[k]]).toEqual([k, want.policy[k]]);
    }
    expect(got.policy.riders.length).toBe(want.policy.riders.length);
  });
});

describe('the sample photos', () => {
  it('read to the same figures as the PDFs, ruled lines and all', async () => {
    const lang = join(dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
    const worker = await createWorker('eng', OEM.LSTM_ONLY, { langPath: lang, cacheMethod: 'none' });
    const table = async (name: string, kind: DocumentKind) => {
      const photo = await loadImage(fileURLToPath(new URL(`../../../public/samples/photo/${name}.jpg`, import.meta.url)));
      const canvas = createCanvas(photo.width, photo.height);
      const ink = canvas.getContext('2d');
      ink.drawImage(photo, 0, 0);
      const pixels = ink.getImageData(0, 0, photo.width, photo.height);
      eraseRules(pixels);
      ink.putImageData(pixels, 0, 0);
      const { data } = await worker.recognize(await canvas.encode('png'), {}, { blocks: true });
      return parsePages([ocrWords(data.blocks ?? [], photo.width, photo.height, 1)], kind, 'doc-photo' as DocId).table!;
    };
    try {
      const { lines, claimLevel } = SAMPLES.find((s) => s.id === 'overcut')!;
      const bill = await table('hospital-bill', 'ITEMISED_BILL');
      expect(bill.rows.map((r) => [r.rawDescription, r.amountClaimed / 100])).toEqual(lines.map((l) => [l.desc, l.claimed]));
      expect(bill.printedTotal).toBe(41_500_000);
      const sheet = await table('deduction-sheet', 'DEDUCTION_SHEET');
      expect(sheet.rows.map((r) => [r.amountClaimed / 100, r.amountPaid! / 100])).toEqual([
        ...lines.map((l) => [l.claimed, l.paid]),
        ...claimLevel.map((c) => [c.amount, 0]),
      ]);
    } finally {
      await worker.terminate();
    }
  }, 30_000);
});
