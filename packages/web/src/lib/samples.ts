import type { DocumentKind } from '@fc/contracts';
import { ApiError } from './api-contract';
import { SAMPLES } from '@fc/fixtures';

/**
 * The sample claims, as files a visitor can add in one click or download.
 * `scripts/build-samples.ts` draws them; `samples.test.ts` checks that reading
 * them back gives the figures they were drawn from.
 */
export interface SamplePack {
  readonly id: string;
  readonly title: string;
  readonly blurb: string;
  readonly files: readonly { readonly kind: DocumentKind; readonly path: string }[];
}

const NAME = {
  POLICY_SCHEDULE: 'policy-schedule',
  POLICY_WORDING: 'policy-wording',
  ITEMISED_BILL: 'hospital-bill',
  DEDUCTION_SHEET: 'deduction-sheet',
} as const satisfies Partial<Record<DocumentKind, string>>;

const KINDS = Object.keys(NAME) as (keyof typeof NAME)[];

export const SAMPLE_PACKS: readonly SamplePack[] = [
  ...SAMPLES.map((s) => ({
    id: s.id,
    title: s.title,
    blurb: s.blurb,
    files: KINDS.map((kind) => ({ kind, path: `samples/${s.id}/${NAME[kind]}.pdf` })),
  })),
  {
    id: 'photo',
    title: 'Photos instead of PDFs',
    blurb: 'The first claim again, with the bill and the deduction sheet as tilted, grainy photos. Reading them takes a few seconds.',
    files: KINDS.map((kind) => ({
      kind,
      path:
        kind === 'ITEMISED_BILL' || kind === 'DEDUCTION_SHEET'
          ? `samples/photo/${NAME[kind]}.jpg`
          : `samples/overcut/${NAME[kind]}.pdf`,
    })),
  },
];

export async function fetchSample(path: string): Promise<File> {
  const res = await fetch(`${import.meta.env.BASE_URL}${path}`).catch(() => null);
  const body = res?.ok ? await res.blob().catch(() => null) : null;
  if (!body) throw new ApiError(503, 'The sample could not be loaded. Check your connection and try again.');
  return new File([body], path.split('/').at(-1)!);
}

export function sampleFile(id: string, kind: DocumentKind): Promise<File> {
  const file = SAMPLE_PACKS.find((s) => s.id === id)?.files.find((f) => f.kind === kind);
  if (!file) throw new RangeError(`sample ${id} has no ${kind}`);
  return fetchSample(file.path);
}
