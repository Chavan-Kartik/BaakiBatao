import type { Certificate, Paise } from '@fc/contracts';
import { billTotal, paidTotal, sampleClaim, samplePack } from '@fc/fixtures';
import { buildLexicon, createNormaliser } from '@fc/normalise';
import { loadRulepackV1 } from '@fc/rulepack';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  applyCorrections,
  buildLetter,
  readWording,
  replay,
  resumeAfterCorrection,
  runPipeline,
  sha256Of,
  structuredExtractor,
  type CaseRecord,
  type PipelineDeps,
} from './index';

/** The pipeline over a store that is a variable, so nothing but the pipeline is under test. */
const rulepack = loadRulepackV1();
const NOW = '2026-09-18T00:00:00.000Z';

function open(sample: string) {
  const pack = samplePack(sampleClaim(sample));
  let record: CaseRecord = {
    caseId: 'case-1',
    ownerId: 'me',
    createdAt: NOW,
    updatedAt: NOW,
    status: 'VALIDATING',
    expected: [],
    documents: pack.map((p) => ({
      kind: p.kind,
      filename: p.filename,
      contentType: p.contentType,
      byteLength: p.body.length,
      sha256: sha256Of(p.body),
      key: p.kind,
    })),
    events: [],
    extracted: null,
    input: null,
    reconstruction: null,
    certificate: null,
    failure: null,
    correctionTaskToken: null,
  };
  const deps: PipelineDeps = {
    store: {
      create: async () => undefined,
      get: async () => record,
      listByOwner: async () => [record],
      update: async (_id, change) => (record = change(record)),
    },
    documents: {
      put: async () => undefined,
      get: async (_id, key) => new TextEncoder().encode(pack.find((p) => p.kind === key)!.body),
    },
    extractor: structuredExtractor,
    rulepack,
    normaliser: createNormaliser(buildLexicon(rulepack)),
    now: () => NOW,
  };
  return { deps, run: () => runPipeline(deps, 'case-1'), now: () => record, set: (r: CaseRecord) => (record = r) };
}

const rupees = (paise: number): number => paise / 100;

describe('the pipeline over the sample claims', () => {
  it('disputes only the five cuts that break a rule', async () => {
    const c = open('overcut');
    await c.run();
    const { status, reconstruction: r } = c.now();
    expect(status).toBe('COMPLETE');
    expect(rupees(r!.billTotal)).toBe(billTotal(sampleClaim('overcut')));
    expect(rupees(r!.actualPaid)).toBe(paidTotal(sampleClaim('overcut')));
    expect(rupees(r!.expectedPayable)).toBe(318_600);
    const disputed = r!.findings.filter((f) => f.bucket === 'INCORRECTLY_APPLIED');
    expect(disputed.map((f) => [f.clauseId, rupees(-f.amount)])).toEqual([
      ['PD.ICU', 9_600],
      ['AME.EXCL.PHARMA', 31_200],
      ['AME.EXCL.PHARMA', 8_000],
      ['AME.EXCL.IMPLANT', 48_000],
      ['AME.EXCL.DIAG', 22_400],
    ]);
  });

  it('disputes nothing when every cut is allowed, and has no letter to write', async () => {
    const c = open('lawful');
    await c.run();
    const { input, reconstruction: r } = c.now();
    expect(r!.findings.length).toBeGreaterThan(0);
    expect(r!.findings.every((f) => f.bucket === 'CORRECTLY_APPLIED')).toBe(true);
    const letter = buildLetter(input!, r!, rulepack);
    expect([letter.items.length, letter.asked, letter.unexplained]).toEqual([0, 0, 0]);
  });

  it('stops at a bill that does not add up, and settles it once the line is corrected', async () => {
    const c = open('misprint');
    await c.run();
    expect(c.now().status).toBe('AWAITING_CORRECTION');
    expect(c.now().reconstruction).toBeNull();

    const extracted = c.now().extracted!;
    const line = extracted.billTable.rows.find((r) => r.rawDescription === 'OT Charges')!;
    expect(rupees(line.amountClaimed)).toBe(1_400);
    const fixed = applyCorrections(
      extracted,
      [{ lineRef: line.lineRef, field: 'amountClaimed', value: '1400000' }],
      rulepack.rounding.matchTolerancePaise,
    );
    c.set({ ...c.now(), extracted: fixed });
    await resumeAfterCorrection(c.deps, 'case-1');
    const r = c.now().reconstruction!;
    expect(c.now().status).toBe('COMPLETE');
    expect([rupees(r.expectedPayable), rupees(r.actualPaid)]).toEqual([71_595, 69_624]);
  });

  it('leaves a vague line undecided until somebody says what it is', async () => {
    const c = open('unclear');
    await c.run();
    const undecided = () => c.now().input!.normalisedLines.filter((l) => l.categoryId === null).map((l) => l.rawDescription);
    expect(undecided()).toEqual(['Room Rent - Twin Sharing (3 days)', 'Misc Ward Items']);

    const extracted = c.now().extracted!;
    const ref = (d: string) => extracted.billTable.rows.find((r) => r.rawDescription === d)!.lineRef;
    const fixed = applyCorrections(
      extracted,
      [
        { lineRef: ref('Room Rent - Twin Sharing (3 days)'), field: 'rawDescription', value: 'Room rent' },
        { lineRef: ref('Misc Ward Items'), field: 'rawDescription', value: 'Toiletries' },
      ],
      rulepack.rounding.matchTolerancePaise,
    );
    c.set({ ...c.now(), extracted: fixed });
    await resumeAfterCorrection(c.deps, 'case-1');
    expect(undecided()).toEqual([]);
    expect(c.now().reconstruction!.findings.some((f) => f.bucket === 'UNRESOLVED')).toBe(false);
  });
});

describe('replay', () => {
  it('fails if any printed figure was changed, even with the hash left alone', async () => {
    const c = open('overcut');
    await c.run();
    const { input, certificate } = c.now();
    const check = (over: Partial<Certificate>) => replay(input!, { ...certificate!, ...over }, rulepack, NOW).match;
    expect(check({})).toBe(true);
    for (const key of ['billTotal', 'actualPaid', 'expectedPayable'] as const) {
      expect(check({ [key]: (certificate![key] + 1) as Paise })).toBe(false);
    }
  });
});

describe('the letter', () => {
  it('asks for the disputed amount less the co-pay, and quotes each rule word for word', async () => {
    const c = open('overcut');
    await c.run();
    const letter = buildLetter(c.now().input!, c.now().reconstruction!, rulepack);
    expect([letter.disputed, letter.asked, letter.unexplained].map(rupees)).toEqual([119_200, 107_280, 3_000]);
    for (const i of letter.items) expect(i.rule).toBe(rulepack.clauses[i.clauseId]!.text);
  });
});

describe('small parts', () => {
  it('hashes as Node does', () => {
    for (const s of ['', 'abc', '₹1,400 — Asha', 'x'.repeat(10_000)]) {
      expect(sha256Of(s)).toBe(`sha256:${createHash('sha256').update(s).digest('hex')}`);
    }
  });

  it('suggests what a wording says, and never turns silence into "no"', () => {
    expect(readWording(sampleClaim('lawful').wording)).toEqual({
      hasProportionateDeductionClause: true,
      ameDefinitionCategories: ['SURGEON_FEE', 'ANAESTHETIST_FEE', 'OT_CHARGE', 'NURSING_CHARGE', 'DOCTOR_VISIT'],
    });
    expect(readWording('Room rent is payable up to the limit.').hasProportionateDeductionClause).toBeNull();
  });
});
