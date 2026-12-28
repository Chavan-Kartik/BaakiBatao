/**
 * Draws the sample claims in `@fc/fixtures` as documents under
 * `public/samples`, so a visitor can try the reader without owning a hospital
 * bill, and a test can check what was read against what was printed.
 *
 *   pnpm --filter @fc/web samples
 *
 * The files are committed. Run this again only when the sample data changes.
 */
import { createCanvas } from '@napi-rs/canvas';
import type { DocumentKind, RoomCategory } from '@fc/contracts';
import { SAMPLES, billTotal, paidTotal, type SampleClaim } from '@fc/fixtures';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(web, 'public', 'samples');

const PAGE = { width: 595, height: 842, margin: 48 };
const INK = rgb(0.1, 0.1, 0.1);
const FAINT = rgb(0.42, 0.42, 0.42);

/** The PDF base fonts have no rupee sign, and neither do many hospital printers. */
const rs = (rupees: number): string => rupees.toLocaleString('en-IN', { minimumFractionDigits: 2 });
const date = (iso: string | null): string => (iso ? iso.split('-').reverse().join('/') : '-');
const ROOM: Record<RoomCategory, string> = {
  GENERAL_WARD: 'General ward',
  SHARED_TWIN: 'Twin sharing',
  SINGLE_PRIVATE: 'Single private room',
  DELUXE: 'Deluxe room',
  SUITE: 'Suite',
  ICU: 'ICU',
};

interface Col {
  readonly head: string;
  /** Left edge, or right edge for a figure. */
  readonly x: number;
  readonly align?: 'right';
}

class Sheet {
  private y = PAGE.height - PAGE.margin;
  private constructor(
    private readonly page: PDFPage,
    private readonly regular: PDFFont,
    private readonly bold: PDFFont,
  ) {}

  static async on(doc: PDFDocument): Promise<Sheet> {
    const page = doc.addPage([PAGE.width, PAGE.height]);
    return new Sheet(page, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));
  }

  text(s: string, x: number, size = 10, opts: { bold?: boolean; right?: boolean; faint?: boolean } = {}): void {
    const font = opts.bold ? this.bold : this.regular;
    const at = opts.right ? x - font.widthOfTextAtSize(s, size) : x;
    this.page.drawText(s, { x: at, y: this.y, size, font, color: opts.faint ? FAINT : INK });
  }

  down(by: number): void {
    this.y -= by;
  }

  rule(): void {
    this.page.drawLine({
      start: { x: PAGE.margin, y: this.y + 11 },
      end: { x: PAGE.width - PAGE.margin, y: this.y + 11 },
      thickness: 0.6,
      color: FAINT,
    });
  }

  heading(from: string, title: string): void {
    this.text('SAMPLE - MADE-UP DATA - NOT A REAL DOCUMENT', PAGE.margin, 8.5, { bold: true, faint: true });
    this.down(26);
    this.text(from, PAGE.margin, 15, { bold: true });
    this.down(18);
    this.text(title, PAGE.margin, 11, { faint: true });
    this.down(28);
  }

  facts(rows: readonly (readonly [string, string])[]): void {
    for (const [label, value] of rows) {
      this.text(`${label}:`, PAGE.margin, 10, { faint: true });
      this.text(value, PAGE.margin + 190, 10);
      this.down(17);
    }
    this.down(14);
  }

  row(cols: readonly Col[], cells: readonly string[], bold = false): void {
    cells.forEach((cell, i) => {
      const col = cols[i]!;
      if (cell) this.text(cell, col.x, 10, { bold, right: col.align === 'right' });
    });
    this.down(19);
  }

  table(cols: readonly Col[], rows: readonly (readonly string[])[], total: readonly string[]): void {
    this.rule();
    this.row(cols, cols.map((c) => c.head), true);
    this.rule();
    for (const r of rows) this.row(cols, r);
    this.rule();
    this.row(cols, total, true);
    this.down(12);
  }

  paragraph(s: string, size = 10.5): void {
    let line = '';
    for (const word of s.split(' ')) {
      if (this.regular.widthOfTextAtSize(`${line} ${word}`, size) > PAGE.width - 2 * PAGE.margin) {
        this.text(line, PAGE.margin, size);
        this.down(16);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    this.text(line, PAGE.margin, size);
    this.down(26);
  }
}

const AT = { right: PAGE.width - PAGE.margin };

/** Hospitals do not agree on a bill layout, so the samples do not either. */
const BILL_COLUMNS: Record<string, { cols: Col[]; cells: (d: { i: number; desc: string; amount: string; day: string }) => string[]; total: (t: string) => string[] }> = {
  overcut: {
    cols: [
      { head: 'S.No', x: 48 },
      { head: 'Particulars', x: 90 },
      { head: 'Qty', x: 380, align: 'right' },
      { head: 'Amount (Rs.)', x: AT.right, align: 'right' },
    ],
    cells: (d) => [String(d.i), d.desc, '1', d.amount],
    total: (t) => ['', 'Grand Total', '', t],
  },
  lawful: {
    cols: [
      { head: 'Description', x: 48 },
      { head: 'Amount', x: AT.right, align: 'right' },
    ],
    cells: (d) => [d.desc, d.amount],
    total: (t) => ['Total', t],
  },
  misprint: {
    cols: [
      { head: 'Date', x: 48 },
      { head: 'Service', x: 130 },
      { head: 'Units', x: 330, align: 'right' },
      { head: 'Rate', x: 430, align: 'right' },
      { head: 'Amount', x: AT.right, align: 'right' },
    ],
    cells: (d) => [d.day, d.desc, '1', d.amount, d.amount],
    total: (t) => ['', '', '', 'Total', t],
  },
  unclear: {
    cols: [
      { head: 'Item', x: 48 },
      { head: 'Charges (Rs.)', x: AT.right, align: 'right' },
    ],
    cells: (d) => [d.desc, d.amount],
    total: (t) => ['Total bill amount', t],
  },
};

async function pdf(title: string, draw: (s: Sheet) => void): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${title} (sample, made-up data)`);
  // Fixed, so running this twice gives the same bytes.
  doc.setCreationDate(new Date('2026-01-01T00:00:00Z'));
  doc.setModificationDate(new Date('2026-01-01T00:00:00Z'));
  draw(await Sheet.on(doc));
  return doc.save();
}

const bill = (s: SampleClaim) =>
  pdf('Hospital bill', (p) => {
    const layout = BILL_COLUMNS[s.id]!;
    p.heading('Sample City Hospital', 'Final itemised bill');
    p.facts([
      ['Patient', s.patient],
      ['Treated for', s.reason],
      ['Date of admission', date(s.admission.admissionDate)],
      ['Date of discharge', date(s.admission.dischargeDate)],
      ['Room type', ROOM[s.admission.occupiedRoomCategory!]],
      ['Room rent per day', `Rs. ${rs(s.admission.actualRoomRentPerDay! / 100)}`],
      ['Room days', String(s.admission.roomDays)],
      ['ICU days', String(s.admission.icuDays)],
      ['Tariff differs by room category', s.admission.hospitalUsesDifferentialBilling ? 'Yes' : 'No'],
    ]);
    p.table(
      layout.cols,
      s.lines.map((l, i) =>
        layout.cells({ i: i + 1, desc: l.desc, amount: rs(l.printedAs ?? l.claimed), day: date(s.admission.admissionDate) }),
      ),
      layout.total(rs(billTotal(s))),
    );
  });

const sheet = (s: SampleClaim) =>
  pdf('Deduction sheet', (p) => {
    const cols: Col[] = [
      { head: 'Particulars', x: 48 },
      { head: 'Claimed (Rs.)', x: 310, align: 'right' },
      { head: 'Paid (Rs.)', x: 395, align: 'right' },
      { head: 'Reason', x: 415 },
    ];
    p.heading('Example Health Insurance', 'Claim settlement: deduction sheet');
    p.facts([
      ['Insured person', s.patient],
      ['Claim number', `SAMPLE-${s.id.toUpperCase()}`],
    ]);
    p.table(
      cols,
      [
        ...s.lines.map((l) => [l.desc, rs(l.claimed), rs(l.paid), l.reason ?? '']),
        ...s.claimLevel.map((c) => [c.desc, rs(c.amount), rs(0), c.reason ?? '']),
      ],
      ['', '', '', ''],
    );
    p.facts([['Amount paid to insured', `Rs. ${rs(paidTotal(s))}`]]);
  });

const schedule = (s: SampleClaim) =>
  pdf('Policy schedule', (p) => {
    const { policy: x } = s;
    const money = (n: number | null): string => (n === null ? 'Nil' : `Rs. ${rs(n / 100)}`);
    p.heading('Example Health Insurance', 'Policy schedule');
    p.facts([
      ['Insurer', x.insurerWordingId],
      ['Insured person', s.patient],
      ['Policy period', `${date(x.policyStartDate)} to ${date(x.policyEndDate)}`],
      ['Product filed on', date(x.productFiledOn)],
      ['Last renewed on', date(x.lastRenewedOn)],
      ['Sum insured', money(x.sumInsured)],
      ['Sum insured remaining', money(x.sumInsuredRemaining)],
      ['Room rent limit per day', money(x.roomRentCapPerDay)],
      ['ICU limit per day', money(x.icuCapPerDay)],
      ['Eligible room category', ROOM[x.eligibleRoomCategory!]],
      ['Co-payment', x.copayPercent === null ? 'Nil' : `${x.copayPercent}%`],
      ['Deductible', money(x.deductible)],
      ['Consumables cover (rider)', x.riders.length > 0 ? 'Yes' : 'No'],
    ]);
  });

const wording = (s: SampleClaim) =>
  pdf('Policy wording', (p) => {
    p.heading('Example Health Insurance', 'Policy wording (extract)');
    for (const sentence of s.wording.match(/[^.]+\.(?=\s|$)|\S+@\S+\s?/g) ?? [s.wording]) p.paragraph(sentence.trim());
  });

/** The same page as a phone would catch it: tilted, uneven light, grain, JPEG. */
async function photo(bytes: Uint8Array): Promise<Uint8Array> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: bytes.slice(),
    standardFontDataUrl: `${join(web, 'node_modules/pdfjs-dist/standard_fonts').replaceAll('\\', '/')}/`,
  }).promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 2.4 });
  const flat = createCanvas(viewport.width, viewport.height);
  await page.render({ canvas: flat as never, canvasContext: flat.getContext('2d') as never, viewport }).promise;

  const out = createCanvas(flat.width, flat.height);
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#d9d6cf';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((0.7 * Math.PI) / 180);
  ctx.scale(0.97, 0.97);
  ctx.drawImage(flat, -flat.width / 2, -flat.height / 2);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const light = ctx.createLinearGradient(0, 0, out.width, out.height);
  light.addColorStop(0, 'rgba(90,80,60,0.02)');
  light.addColorStop(1, 'rgba(90,80,60,0.20)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, out.width, out.height);

  const image = ctx.getImageData(0, 0, out.width, out.height);
  let seed = 7;
  const noise = (): number => {
    seed = (seed * 16_807) % 2_147_483_647;
    return (seed / 2_147_483_647 - 0.5) * 26;
  };
  for (let i = 0; i < image.data.length; i += 4) {
    const n = noise();
    for (let c = 0; c < 3; c++) image.data[i + c] = image.data[i + c]! + n;
  }
  ctx.putImageData(image, 0, 0);
  return new Uint8Array(await out.encode('jpeg', 62));
}

const FILES: readonly { kind: DocumentKind; name: string; draw: (s: SampleClaim) => Promise<Uint8Array> }[] = [
  { kind: 'POLICY_SCHEDULE', name: 'policy-schedule', draw: schedule },
  { kind: 'POLICY_WORDING', name: 'policy-wording', draw: wording },
  { kind: 'ITEMISED_BILL', name: 'hospital-bill', draw: bill },
  { kind: 'DEDUCTION_SHEET', name: 'deduction-sheet', draw: sheet },
];

for (const s of SAMPLES) {
  const dir = join(outDir, s.id);
  mkdirSync(dir, { recursive: true });
  for (const f of FILES) {
    const bytes = await f.draw(s);
    writeFileSync(join(dir, `${f.name}.pdf`), bytes);
    // The first claim also comes as photos of its two tables.
    if (s.id === 'overcut' && (f.kind === 'ITEMISED_BILL' || f.kind === 'DEDUCTION_SHEET')) {
      const photos = join(outDir, 'photo');
      mkdirSync(photos, { recursive: true });
      writeFileSync(join(photos, `${f.name}.jpg`), await photo(bytes));
    }
  }
  console.log(`${s.id}: bill ${rs(billTotal(s))}, paid ${rs(paidTotal(s))}`);
}
