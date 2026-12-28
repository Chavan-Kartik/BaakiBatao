import type { StepId } from '@fc/contracts';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CircleHelp,
  ChevronsUpDown,
  EyeOff,
  FileCheck,
  ShieldCheck,
  Timer,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { IntroLoader } from '../components/extras/intro-loader';
import { RegulatoryMarquee } from '../components/extras/marquee';
import { SiteFooter } from '../components/SiteFooter';
import { BRAND, BRAND_MARK, REPO } from '../lib/brand';
import { IN_BROWSER } from '../lib/edition';
import { STEP_LABEL } from '../lib/labels';
import { href } from '../lib/router';
import { FINDINGS } from './landing-findings';

/**
 * How it works. The front door of the server edition; in the browser edition
 * the sample claim opens first and this is one click away.
 *
 * Editorial, not dashboard: black-on-paper type set large, black panels
 * for anything that is evidence, and one accent (the product's own teal)
 * used as a small square rather than a wash. Every figure on the page comes
 * from `docs/evaluation.md`, and the worked amounts in the finding carousel are
 * the sample claim's own.
 *
 * Sections, top to bottom: nav, hero, proof cards, showcase, features,
 * findings carousel, pipeline + steps, security, built-on, closing CTA,
 * ticker, footer.
 */

const INK = 'bg-[#0b0b0b] text-[#fbfbf9]';
const PAPER = 'bg-[#fbfbf9] text-[#0b0b0b]';

const PILL_DARK =
  'inline-flex h-9 items-center rounded-full bg-[#0b0b0b] px-4.5 text-[12.5px] font-medium text-[#fbfbf9] transition-colors hover:bg-[#2a2a2a]';
const PILL_LIGHT =
  'inline-flex h-9 items-center rounded-full bg-[#e7e7e3] px-4.5 text-[12.5px] font-medium text-[#0b0b0b] transition-colors hover:bg-[#dcdcd7]';

/* ------------------------------------------------------------------ */
/* Content                                                             */
/* ------------------------------------------------------------------ */

/**
 * The four proof cards. The first two are the clean-profile row of
 * `docs/evaluation.md`; the last two are IRDAI Annual Report 2024-25,
 * Table I.29 — the regulator's own measure of the deduction phenomenon.
 */
const PROOF = [
  {
    figure: '100%',
    caption: 'Of the mistakes planted in 200 made-up claims were found, when the documents are read perfectly',
    art: 'ledger',
  },
  {
    figure: '0 paise',
    caption: 'Average error in the amount, on every planted mistake it found',
    art: 'grid',
  },
  {
    figure: '₹18,521 cr',
    caption: 'Disallowed under policy terms in FY2024-25, or 13.98% of everything claimed (IRDAI Annual Report, Table I.29)',
    art: 'boxed',
  },
  {
    figure: '22.7%',
    caption: 'Year-on-year growth in disallowed amounts, against 12.9% growth in amounts paid (same table)',
    art: 'bars',
  },
] as const;

const FEATURES = [
  {
    n: '/1',
    title: 'Upload the claim pack.',
    body: 'The bill, the deduction sheet, the schedule and the wording. Each one is read, you check what was read, and the lines must add up to the printed total before anything is judged.',
  },
  {
    n: '/2',
    title: 'Walk the waterfall.',
    body: 'Every rupee is placed by a versioned rulepack in the order the policy sets. A disputed line names the clause it breaks and the amount it recovers.',
  },
  {
    n: '/3',
    title: 'Verify the certificate.',
    body: 'The rulepack, the extraction and the result are tied together by SHA-256 and signed. Work it out again and you get the same paise. Change one paise and it fails.',
  },
] as const;

const STEP_ORDER = Object.keys(STEP_LABEL) as StepId[];

/** What each step of the waterfall turns on. Read against `STEP_LABEL`. */
const STEP_META: Record<StepId, string> = {
  ADMISSIBILITY: 'In force on admission · Waiting periods · PED clock · Exclusions',
  NORMALISATION_GATE: 'Free text → category · What cannot be placed is left undecided',
  NON_PAYABLE: 'Annexure lists · Consumables rider checked before anything is cut',
  CAPS_SUBLIMITS: 'Room rent · ICU · Disease and procedure limits · From your own schedule',
  PROPORTIONATE: 'Eligible AME only · Differential billing only · Never ICU',
  COPAY_DEDUCTIBLE: 'In the order this wording specifies · Not the same across insurers',
  SUM_INSURED: 'Expected against paid · Every rupee of difference lands in a bucket',
};

const PIPELINE_STATES = [
  'ValidatePack',
  'ClassifyDocuments',
  'ExtractDocuments',
  'AssembleExtraction',
  'RedactionGate',
  'ChecksumRows',
  'NeedsCorrection?',
  'AwaitHumanCorrection',
  'Normalise',
  'Reconstruct',
  'InvariantHeld?',
  'WriteProse',
  'IssueCertificate',
];

const CONTROLS = [
  { icon: EyeOff, label: 'Personal details masked' },
  { icon: Timer, label: 'Deleted after 24 hours' },
  { icon: FileCheck, label: 'Signed certificate' },
  { icon: ShieldCheck, label: 'Stops when unsure' },
];

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function Landing() {
  return (
    <div className={`flex min-h-dvh flex-col font-geist ${PAPER} tracking-[-0.01em]`}>
      {/* An entrance belongs on a front door. In the browser edition this is an inside page. */}
      {!IN_BROWSER && <IntroLoader />}
      <Nav />
      <main className="flex-1">
        <Hero />
        <Proof />
        <Showcase />
        <Features />
        <Findings />
        <Pipeline />
        <Security />
        <BuiltOn />
        <Closing />
      </main>
      <RegulatoryMarquee />
      <Footer />
      <SiteFooter />
    </div>
  );
}

/* ---- Nav ---------------------------------------------------------- */

function Nav() {
  return (
    <header className="relative z-10">
      <div className="mx-auto grid h-[68px] w-full max-w-[1400px] grid-cols-[1fr_auto_1fr] items-center gap-x-3 px-4 max-md:grid-cols-[1fr_auto] sm:px-6 lg:px-8">
        <a href="#/" className="text-[19px] font-bold tracking-[-0.05em]">
          {BRAND}
        </a>
        <nav className="hidden items-center gap-4 text-[13px] font-medium md:flex">
          {(['Product', 'Pipeline', 'Security'] as const).map((name) => (
            // Not links: the address after the # belongs to the router.
            <button
              key={name}
              type="button"
              onClick={() => document.getElementById(name.toLowerCase())?.scrollIntoView()}
              className="hover:opacity-60"
            >
              {name}
            </button>
          ))}
        </nav>
        <div className="flex items-center justify-end gap-2">
          <a href={href({ name: 'new' })} className={`${PILL_LIGHT} max-sm:hidden`}>
            Try it with documents
          </a>
          <a href={href({ name: 'demo' })} className={PILL_DARK}>
            See the sample claim
          </a>
        </div>
      </div>
    </header>
  );
}

/* ---- Hero --------------------------------------------------------- */

function Hero() {
  return (
    <section className="mx-auto w-full max-w-[1400px] px-4 pt-24 sm:px-6 lg:px-8 lg:pt-36">
      <h1 className="max-w-[1180px] text-[clamp(34px,5.6vw,80px)] font-semibold leading-[0.96] tracking-[-0.05em]">
        The insurer paid less than the policy allows. Here is the arithmetic.
      </h1>
      <p className="mt-16 max-w-[440px] text-[16px] font-medium leading-[1.25] tracking-[-0.02em] lg:mt-28">
        {BRAND} walks a hospital bill through the settlement waterfall the policy describes, line by
        line, and separates the deductions that hold up from the ones that do not.
      </p>
      <div className="mt-8 h-px w-full bg-[#0b0b0b]/25" />
    </section>
  );
}

/* ---- Proof cards -------------------------------------------------- */

function Proof() {
  return (
    <section className="mx-auto w-full max-w-[1400px] px-4 pt-10 sm:px-6 lg:px-8">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PROOF.map((p, i) => (
          <li key={p.figure} className={`relative flex aspect-[0.9] flex-col justify-between p-3 ${INK}`}>
            <p className="text-[clamp(32px,3vw,46px)] font-semibold leading-none tracking-[-0.04em]">
              {p.figure}
            </p>
            <div className="flex flex-1 items-center justify-center px-4">
              <ProofArt kind={p.art} />
            </div>
            <p className="max-w-[230px] text-[13px] font-medium leading-[1.2] tracking-[-0.02em]">{p.caption}</p>
            {i === 0 && <Square className="absolute bottom-3 right-3" />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProofArt({ kind }: { kind: (typeof PROOF)[number]['art'] }) {
  const stroke = 'rgba(251,251,249,0.85)';
  if (kind === 'ledger') {
    // A bill, every row with a mark against it.
    return (
      <svg viewBox="0 0 160 120" className="w-full max-w-[200px]" aria-hidden>
        <rect x="8" y="8" width="144" height="104" rx="6" fill="none" stroke={stroke} strokeWidth="1.5" />
        {[28, 44, 60, 76, 92].map((y, i) => (
          <g key={y}>
            <rect x="20" y={y - 3} width={[70, 54, 62, 46, 58][i]} height="6" rx="3" fill={stroke} opacity="0.6" />
            <rect x="104" y={y - 3} width="24" height="6" rx="3" fill={stroke} opacity="0.35" />
            <path d={`M134 ${y} l3 3 l6 -6`} fill="none" stroke="#0f766e" strokeWidth="2" strokeLinecap="round" />
          </g>
        ))}
      </svg>
    );
  }
  if (kind === 'grid') {
    // A grid of cells and one balanced circle: the invariant.
    const cells: React.ReactNode[] = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cx = c - 3.5;
        const cy = r - 3.5;
        const inside = cx * cx + cy * cy < 9;
        cells.push(
          <rect
            key={`${r}-${c}`}
            x={c * 18 + 2}
            y={r * 18 + 2}
            width="14"
            height="14"
            fill={inside ? '#0f766e' : 'none'}
            stroke={stroke}
            strokeWidth="1"
            opacity={inside ? 0.9 : 0.35}
          />,
        );
      }
    }
    return (
      <svg viewBox="0 0 146 146" className="w-full max-w-[150px]" aria-hidden>
        {cells}
      </svg>
    );
  }
  if (kind === 'boxed') {
    return (
      <div className="relative">
        <div className="border-[3px] border-[#fbfbf9] px-4 py-1.5 text-[29px] font-semibold leading-none tracking-[-0.03em]">
          I.29
        </div>
        <Square className="absolute -bottom-2 -right-3" />
      </div>
    );
  }
  // bars: the waterfall as a small chart.
  const bars = [100, 82, 74, 61, 48, 44, 40];
  return (
    <svg viewBox="0 0 160 110" className="w-full max-w-[200px]" aria-hidden>
      {bars.map((h, i) => (
        <rect
          key={i}
          x={8 + i * 21}
          y={105 - h}
          width="15"
          height={h}
          fill={i === bars.length - 1 ? '#0f766e' : stroke}
          opacity={i === bars.length - 1 ? 1 : 0.25 + i * 0.1}
        />
      ))}
      <line x1="4" y1="105" x2="156" y2="105" stroke={stroke} strokeWidth="1" />
    </svg>
  );
}

/* ---- Showcase ----------------------------------------------------- */

function Showcase() {
  return (
    <section id="product" className="mx-auto w-full max-w-[1400px] px-4 pt-36 sm:px-6 lg:px-8 lg:pt-48">
      <h2 className="text-center text-[clamp(28px,3.6vw,50px)] font-semibold leading-[1.02] tracking-[-0.045em]">
        A calculator, not an oracle.
      </h2>
      <p className="mx-auto mt-10 max-w-[640px] text-center text-[clamp(18px,2vw,27px)] font-medium leading-[1.15] tracking-[-0.03em]">
        No AI decides an amount. Rules written as code do, and each one names its source.
      </p>

      <div className="relative mt-20 overflow-hidden bg-[#0b0b0b]">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              'radial-gradient(60% 50% at 30% 20%, rgba(255,255,255,0.10), transparent 60%), radial-gradient(50% 40% at 80% 90%, rgba(15,118,110,0.35), transparent 60%)',
          }}
        />
        <div className="relative mx-auto my-16 w-[86%] max-w-[1060px] bg-[#fbfbf9] px-4 py-16 text-[#0b0b0b] sm:py-24 lg:my-28 lg:py-36">
          <IntakeMock />
        </div>
      </div>
    </section>
  );
}

function IntakeMock() {
  const files = [
    { name: 'Itemised bill.pdf', kind: 'Required', tone: 'bg-[#b42318]' },
    { name: 'Deduction sheet.pdf', kind: 'Required', tone: 'bg-[#b42318]' },
    { name: 'Policy schedule.pdf', kind: 'Required', tone: 'bg-[#0f766e]' },
    { name: 'Policy wording.pdf', kind: 'Required', tone: 'bg-[#0f766e]' },
    { name: 'Settlement letter.pdf', kind: 'Optional', tone: 'bg-[#374151]' },
  ];
  return (
    <div className="mx-auto max-w-[600px] rounded-[28px] border border-[#0b0b0b]/10 bg-white p-4 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.35)]">
      <div className="flex flex-wrap gap-2.5">
        {files.map((f) => (
          <div
            key={f.name}
            className="relative flex items-center gap-3 rounded-xl border border-[#0b0b0b]/10 px-2 py-2 pr-6"
          >
            <span className={`grid size-10 place-items-center rounded-lg ${f.tone} text-white`}>
              <FileGlyph />
            </span>
            <div className="leading-tight">
              <p className="text-[13px] font-medium">{f.name}</p>
              <p className="text-[12px] text-[#6b7280]">{f.kind}</p>
            </div>
            <span className="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-[#0b0b0b] text-[9px] text-white">
              ×
            </span>
          </div>
        ))}
      </div>
      <div className="mt-10 flex items-center justify-between">
        <span className="text-[22px] leading-none text-[#6b7280]">+</span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 text-[14px] text-[#374151]">
            Rulepack v1 <ChevronsUpDown className="size-3.5" />
          </span>
          <span className="grid size-10 place-items-center rounded-full bg-[#0b0b0b] text-white">
            <ArrowUp className="size-4" strokeWidth={2.25} />
          </span>
        </div>
      </div>
    </div>
  );
}

function FileGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </svg>
  );
}

/* ---- Features ----------------------------------------------------- */

function Features() {
  return (
    <section className="mx-auto w-full max-w-[1400px] px-4 pt-32 sm:px-6 lg:px-8 lg:pt-44">
      <Eyebrow className="justify-center">Features</Eyebrow>
      <h2 className="mx-auto mt-4 max-w-[680px] text-center text-[clamp(24px,2.7vw,37px)] font-semibold leading-[1.05] tracking-[-0.04em]">
        Upload the claim pack. Walk the waterfall. Verify the certificate.
      </h2>

      <ul className="mt-24 grid gap-2.5 lg:grid-cols-3">
        {FEATURES.map((f, i) => (
          <li key={f.n} className={`relative flex min-h-[500px] flex-col p-3 ${INK}`}>
            <Square className="absolute right-0 top-0" size={24} />
            <div className="flex items-start justify-between gap-6">
              <h3 className="max-w-[300px] text-[clamp(20px,1.7vw,25px)] font-semibold leading-[1.05] tracking-[-0.035em]">
                {f.title}
              </h3>
              <span className="mt-5 text-[26px] font-semibold leading-none tracking-[-0.04em]">{f.n}</span>
            </div>
            <div className="flex flex-1 items-center justify-center py-10">
              {i === 0 && <UploadMock />}
              {i === 1 && <FindingMock />}
              {i === 2 && <CertificateMock />}
            </div>
            <p className="max-w-[370px] text-[14.5px] font-medium leading-[1.25] tracking-[-0.02em]">{f.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function UploadMock() {
  return (
    <div className="w-[82%] max-w-[360px] rounded-[26px] bg-white p-4 text-[#0b0b0b]">
      <div className="grid grid-cols-2 gap-2">
        {['Itemised bill', 'Deduction sheet', 'Schedule', 'Wording'].map((n) => (
          <div key={n} className="flex items-center gap-2 rounded-lg border border-[#0b0b0b]/10 p-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-[#0b0b0b] text-white">
              <FileGlyph />
            </span>
            <span className="truncate text-[11px] font-medium">{n}.pdf</span>
          </div>
        ))}
      </div>
      <div className="mt-8 flex items-center justify-between">
        <span className="text-[18px] leading-none text-[#6b7280]">+</span>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#374151]">4 documents required</span>
          <span className="grid size-8 place-items-center rounded-full bg-[#0b0b0b] text-white">
            <ArrowUp className="size-3.5" strokeWidth={2.25} />
          </span>
        </div>
      </div>
    </div>
  );
}

function FindingMock() {
  return (
    <div className="relative w-[90%] max-w-[380px] text-[#0b0b0b]">
      <div className="rounded-xl bg-white p-4">
        <p className="text-[12px] font-semibold">5. Proportionate · AME.EXCL.PHARMA</p>
        <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-snug text-[#374151]">
          <Check className="mt-0.5 size-3 shrink-0 text-[#0f766e]" strokeWidth={3} />
          <span>
            <b className="font-semibold text-[#0b0b0b]">Finding:</b> the insurer cut ₹31,200 from the medicines.
            The rules allow no cut here.
          </span>
        </p>
        <p className="mt-1.5 text-[10.5px] leading-snug text-[#6b7280]">
          Evidence: medicines may not be counted among the charges cut in proportion to the room.
        </p>
        <div className="mt-3 space-y-1.5">
          {[0, 1, 2].map((r) => (
            <div key={r} className="grid grid-cols-[1fr_1.4fr_1fr] gap-2 rounded bg-[#f3f4f6] px-2 py-1.5">
              <span className="h-1.5 rounded bg-[#d1d5db]" />
              <span className="h-1.5 rounded bg-[#d1d5db]" />
              <span className="h-1.5 rounded bg-[#d1d5db]" />
            </div>
          ))}
        </div>
      </div>
      <div className="absolute -bottom-10 right-0 w-[66%] rounded-xl border border-[#0b0b0b]/10 bg-white p-3 shadow-[0_18px_40px_-20px_rgba(0,0,0,0.5)]">
        <p className="text-[10.5px] leading-snug text-[#374151]">
          Disputed on this line: <b className="font-semibold text-[#0b0b0b]">₹31,200.00</b>
        </p>
        <span className="mt-3 inline-flex h-6 items-center rounded-full bg-[#0b0b0b] px-2.5 text-[10px] font-medium text-white">
          Read the clause
        </span>
      </div>
    </div>
  );
}

function CertificateMock() {
  return (
    <div className="w-[92%] max-w-[380px] rounded-xl bg-white p-2 text-[#0b0b0b]">
      <div className="flex items-center gap-1.5 px-1 py-1">
        <span className="size-1.5 rounded-full bg-[#d1d5db]" />
        <span className="size-1.5 rounded-full bg-[#d1d5db]" />
        <span className="size-1.5 rounded-full bg-[#d1d5db]" />
        <span className="mx-auto rounded-full bg-[#f3f4f6] px-3 py-0.5 text-[9px] text-[#6b7280]">
          /cases/…/verify
        </span>
      </div>
      <div className="mt-1 rounded-lg border border-[#0b0b0b]/10 p-3">
        <p className="text-[11px] font-semibold">Certificate</p>
        <dl className="mt-2 space-y-1 text-[10px]">
          <div className="flex justify-between gap-3">
            <dt className="text-[#6b7280]">Rulepack</dt>
            <dd className="font-mono">v1 · 4081…104d</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#6b7280]">Result hash</dt>
            <dd className="font-mono">bc9b…1d81</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#6b7280]">Signature</dt>
            <dd className="font-mono">ECDSA_SHA_256</dd>
          </div>
        </dl>
        <div className="mt-3 flex items-center justify-between">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#ecfdf8] px-2 py-0.5 text-[9.5px] font-medium text-[#0f766e]">
            <span className="size-1.5 rounded-full bg-[#0f766e]" /> Checked again · signature fits
          </span>
          <span className="text-[9.5px] text-[#6b7280]">same paise</span>
        </div>
      </div>
    </div>
  );
}

/* ---- Findings carousel -------------------------------------------- */

function Findings() {
  const [i, setI] = useState(0);
  const f = FINDINGS[i] ?? FINDINGS[0];
  const prev = () => setI((n) => (n - 1 + FINDINGS.length) % FINDINGS.length);
  const next = () => setI((n) => (n + 1) % FINDINGS.length);

  return (
    <section className={`mt-32 lg:mt-44 ${INK}`}>
      <div className="relative mx-auto w-full max-w-[1440px] px-4 pb-0 pt-8 sm:px-6 lg:px-3">
        <div className="grid gap-10 lg:grid-cols-[220px_1fr_220px]">
          <div>
            <p className="text-[38px] font-semibold leading-none tracking-[-0.04em]">1</p>
            <p className="mt-6 max-w-[130px] text-[17px] font-medium leading-[1.05] tracking-[-0.03em]">
              How a dispute is named
            </p>
          </div>

          <div className="pt-4 lg:pt-32">
            <blockquote
              key={i}
              className="max-w-[800px] text-[clamp(18px,2vw,28px)] font-medium leading-[1.12] tracking-[-0.03em] animate-in fade-in duration-500"
            >
              {f.quote}
            </blockquote>

            <div className="mt-24 flex items-center gap-4">
              <div aria-hidden className="grid size-[100px] shrink-0 place-items-center bg-[#fbfbf9]/10 text-[#fbfbf9]">
                {f.who === 'Fair cut' ? (
                  <Check className="size-9" strokeWidth={2} />
                ) : f.who === 'Disputed' ? (
                  <X className="size-9" strokeWidth={2} />
                ) : (
                  <CircleHelp className="size-9" strokeWidth={2} />
                )}
              </div>
              <div>
                <p className="text-[16px] font-semibold tracking-[-0.02em]">{f.who}</p>
                <p className="text-[12px] text-[#fbfbf9]/70">{f.role}</p>
              </div>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={prev}
                  aria-label="Previous finding"
                  className="grid size-8 place-items-center rounded-full bg-[#fbfbf9] text-[#0b0b0b] hover:bg-white"
                >
                  <ArrowLeft className="size-3.5" strokeWidth={2.5} />
                </button>
                <button
                  type="button"
                  onClick={next}
                  aria-label="Next finding"
                  className="grid size-8 place-items-center rounded-full bg-[#fbfbf9] text-[#0b0b0b] hover:bg-white"
                >
                  <ArrowRight className="size-3.5" strokeWidth={2.5} />
                </button>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-[14px] font-semibold tracking-[-0.02em]">
                {FINDINGS.map((x, n) => (
                  <button
                    key={x.tab}
                    type="button"
                    onClick={() => setI(n)}
                    aria-pressed={n === i}
                    className={n === i ? 'text-[#fbfbf9]' : 'text-[#fbfbf9]/60 hover:text-[#fbfbf9]'}
                  >
                    {x.tab}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="hidden justify-end lg:flex">
            <div
              className="h-[156px] w-[196px]"
              style={{
                background:
                  'radial-gradient(70% 45% at 55% 60%, rgba(255,255,255,0.9), rgba(15,118,110,0.6) 30%, #0f766e 70%)',
              }}
            />
          </div>
        </div>

        <p className="mt-16 break-words text-[clamp(30px,5.6vw,84px)] font-bold leading-[0.9] tracking-[-0.05em]">{f.clause}</p>
        <p className="mt-3 pb-3 text-[12px] text-[#fbfbf9]/70">
          These are findings from the sample claim, which is made-up data.
        </p>
      </div>
    </section>
  );
}

/* ---- Pipeline + steps (the reference's careers block) ------------- */

function Pipeline() {
  return (
    <section id="pipeline" className="mx-auto w-full max-w-[1120px] px-4 pt-32 sm:px-6 lg:px-8 lg:pt-44">
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-4">
        <Eyebrow>Pipeline</Eyebrow>
        <h2 className="text-[clamp(24px,2.7vw,37px)] font-semibold leading-[1.05] tracking-[-0.04em]">
          Nothing is judged until the bill adds up.
        </h2>
        <p className="max-w-[68ch] text-[14.5px] leading-[1.45] text-[#0b0b0b]/75">
          {IN_BROWSER
            ? 'On this site every step runs in your browser. The same steps are also built for AWS, as a Step Functions state machine, and these are its states. The cloud version is not running now.'
            : 'These are the states of the Step Functions state machine that runs a case.'}
        </p>
      </div>

      <div className={`relative mt-12 overflow-hidden ${INK}`}>
        <Square className="absolute right-0 top-0" size={20} />
        <div className="grid gap-x-8 gap-y-2 px-6 py-16 sm:grid-cols-2 lg:grid-cols-3 lg:px-12 lg:py-24">
          {PIPELINE_STATES.map((s, n) => {
            const branch = s.endsWith('?');
            const last = n === PIPELINE_STATES.length - 1;
            return (
              <div key={s} className="flex items-center gap-3 py-2">
                <span className="w-7 shrink-0 font-mono text-[11px] tabular-nums text-[#fbfbf9]/60">
                  {String(n + 1).padStart(2, '0')}
                </span>
                <span
                  className={`text-[clamp(15px,1.5vw,20px)] font-semibold tracking-[-0.03em] ${
                    branch ? 'text-[#fbfbf9]/55' : last ? 'text-[#5eead4]' : ''
                  }`}
                >
                  {s}
                </span>
              </div>
            );
          })}
        </div>
        <div className="border-t border-[#fbfbf9]/15 px-6 py-4 text-[12px] text-[#fbfbf9]/75 lg:px-12">
          A wrong number stated confidently is worse than no number. A claim that cannot be settled says why, and is
          never settled approximately.
        </div>
      </div>

      <div className="mt-16">
        <Eyebrow accent>Steps</Eyebrow>
        <ol className="mt-4">
          {STEP_ORDER.map((id) => (
            <li
              key={id}
              className="group flex flex-col gap-1 border-b border-[#0b0b0b]/10 py-2 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
            >
              <span className="text-[clamp(20px,2vw,27px)] font-medium tracking-[-0.035em]">
                {STEP_LABEL[id]}
              </span>
              <span className="text-[11px] font-medium uppercase tracking-[0.02em] text-[#0b0b0b]/65 sm:max-w-[60%] sm:text-right">
                {STEP_META[id]}
              </span>
            </li>
          ))}
        </ol>
        <a href={href({ name: 'demo' })} className={`${PILL_DARK} mt-6`}>
          See the sample claim
        </a>
      </div>
    </section>
  );
}

/* ---- Security ----------------------------------------------------- */

function Security() {
  return (
    <section id="security" className="mx-auto w-full max-w-[1120px] px-4 pt-32 sm:px-6 lg:px-8 lg:pt-44">
      <Eyebrow accent>Security</Eyebrow>
      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_1fr]">
        <h2 className="max-w-[420px] text-[clamp(27px,3vw,40px)] font-semibold leading-[1.02] tracking-[-0.045em]">
          {IN_BROWSER ? 'Your papers stay on your device.' : 'Personal numbers are masked before a model.'}
        </h2>
        <div className="space-y-6 text-[14.5px] font-medium leading-[1.25] tracking-[-0.02em] lg:pt-2">
          <p>
            Built for the most personal documents a household owns, against a rule that has been public
            since June 2020 and that almost nobody has read.
          </p>
          {IN_BROWSER && (
            <p>
              On this site the documents are read, checked and stored in your browser. The page is blocked from sending
              data to any other site. Cases are deleted after a day, or when you say so.
            </p>
          )}
          <p>
            Aadhaar, PAN, GSTIN, phone and email are masked by their format. Names are not detected, so take care
            with what you share. No amount ever comes from an AI model.
          </p>
          <p>
            {IN_BROWSER ? 'The AWS design goes further: ' : ''}
            {IN_BROWSER ? 'an' : 'An'} encrypted store that empties itself after a day, Comprehend as a second check for
            personal details, and certificates signed by a KMS key that anyone can check offline.
          </p>
        </div>
      </div>

      <ul className="mt-24 grid grid-cols-2 gap-x-6 gap-y-12 sm:grid-cols-4">
        {CONTROLS.map(({ icon: Icon, label }) => (
          <li key={label} className="flex flex-col items-center gap-5 text-center">
            <Icon className="size-14" strokeWidth={1.25} />
            <span className="text-[12px] font-medium tracking-[-0.01em]">{label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---- Built on ----------------------------------------------------- */

function BuiltOn() {
  return (
    <section className={`mt-40 lg:mt-52 ${INK}`}>
      <div className="mx-auto flex w-full max-w-[1440px] flex-col px-3 pb-6 pt-3">
        <div className="flex flex-col items-start gap-1 lg:flex-row lg:gap-8">
          <p className="pt-2 text-[14.5px] font-medium">{IN_BROWSER ? 'The cloud version is designed for' : 'Built on'}</p>
          <p className="text-[clamp(36px,7vw,104px)] font-bold uppercase leading-[0.86] tracking-[-0.05em]">
            AWS Step Functions
            <br />
            Amazon Textract
          </p>
        </div>

        <div className="my-24 flex justify-center lg:my-40">
          <Square size={20} />
        </div>

        <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
          <p className="max-w-[520px] text-[14.5px] font-semibold leading-[1.2] tracking-[-0.02em]">
            We do not tell you your insurer cheated you. We tell you, line by line, which part of your
            deduction we can defend, which part we can challenge, and which part we honestly cannot
            judge.
          </p>
          <div className="text-left lg:text-right">
            <p className="text-[14.5px] font-medium">with</p>
            <p className="text-[clamp(30px,4.7vw,67px)] font-bold uppercase leading-[0.9] tracking-[-0.05em]">
              Comprehend
              <br />
              Bedrock
              <br />
              KMS
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---- Closing CTA -------------------------------------------------- */

function Closing() {
  return (
    <section className="mx-auto w-full max-w-[1400px] px-4 py-40 text-center sm:px-6 lg:px-8 lg:py-56">
      <h2 className="mx-auto max-w-[760px] text-[clamp(33px,4.7vw,65px)] font-semibold leading-[0.98] tracking-[-0.05em]">
        The arithmetic, not the adjective.
      </h2>
      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        <a href={href({ name: 'demo' })} className={PILL_DARK}>
          See the sample claim
        </a>
        <a href={href({ name: 'new' })} className={PILL_LIGHT}>
          Try it with documents
        </a>
      </div>
      <p className="mt-4 text-[12px] text-[#0b0b0b]/65">
        No account. The sample claim is made-up data, worked out in your browser.
      </p>
    </section>
  );
}

/* ---- Footer ------------------------------------------------------- */

function Footer() {
  const cols: { title: string; links: { label: string; to: string; external?: boolean }[] }[] = [
    {
      title: 'Try it',
      links: [
        { label: 'Sample claim', to: href({ name: 'demo' }) },
        { label: 'Add your own papers', to: href({ name: 'new' }) },
        { label: 'Test lab', to: href({ name: 'lab' }) },
      ],
    },
    {
      title: 'Look it up',
      links: [
        { label: 'The rules', to: href({ name: 'rules' }) },
        { label: 'Check a certificate', to: href({ name: 'check' }) },
      ],
    },
    {
      title: 'How it was built',
      links: [
        { label: 'Code on GitHub', to: REPO, external: true },
        { label: 'Test report', to: `${REPO}/blob/main/docs/evaluation.md`, external: true },
        { label: 'AWS design', to: `${REPO}/blob/main/docs/aws.md`, external: true },
        { label: 'Decisions', to: `${REPO}/tree/main/docs/decisions`, external: true },
      ],
    },
  ];

  return (
    <div className={INK}>
      <div className="mx-auto w-full max-w-[1440px] px-4 pb-6 pt-16 sm:px-6">
        <nav aria-label="More pages" className="grid gap-x-8 gap-y-10 sm:grid-cols-3 lg:max-w-[880px]">
          {cols.map((c) => (
            <div key={c.title}>
              <p className="text-[17px] font-semibold tracking-[-0.03em]">{c.title}</p>
              <ul className="mt-1.5 text-[13.5px] font-medium">
                {c.links.map((l) => (
                  <li key={l.label}>
                    <a
                      href={l.to}
                      target={l.external ? '_blank' : undefined}
                      rel={l.external ? 'noreferrer' : undefined}
                      className="inline-block py-1 hover:opacity-60"
                    >
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <svg viewBox="0 0 1000 112" className="mt-14 w-full" aria-label={BRAND} role="img">
          <text
            x="0"
            y="104"
            textLength="1000"
            lengthAdjust="spacingAndGlyphs"
            fontSize="134"
            fontWeight="700"
            letterSpacing="-5"
            fill="#fbfbf9"
            fontFamily="inherit"
          >
            {BRAND_MARK}
          </text>
        </svg>
      </div>
    </div>
  );
}

/* ---- Bits --------------------------------------------------------- */

function Eyebrow({
  children,
  accent = false,
  className = '',
}: {
  children: React.ReactNode;
  accent?: boolean;
  className?: string;
}) {
  return (
    <p className={`flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.04em] ${className}`}>
      <span className={`size-2 rounded-full ${accent ? 'bg-[#0f766e]' : 'bg-current'}`} />
      {children}
    </p>
  );
}

function Square({ className = '', size = 14 }: { className?: string; size?: number }) {
  return <span aria-hidden className={`block bg-[#0f766e] ${className}`} style={{ width: size, height: size }} />;
}
