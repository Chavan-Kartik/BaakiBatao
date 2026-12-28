import { runEval } from '@fc/eval';
import { reconstruct } from '@fc/engine';
import { buildLetter } from '@fc/pipeline';
import { describe, expect, it } from 'vitest';
import { FINDINGS } from '../screens/landing-findings';
import { readEntry, showEntry } from './amounts';
import { buildDemoCaseView } from './case';
import { letterBlocks, letterText } from './letter-text';
import { sameTerms, termsOf, withTerms } from './what-if';

const view = buildDemoCaseView();
const settle = (terms: ReturnType<typeof termsOf>) =>
  reconstruct({ input: withTerms(view.input, terms), rulepack: view.rulepack, now: '2026-09-18T00:00:00.000Z' });

describe('number boxes', () => {
  it.each([
    ['1,40,000', 14_000_000],
    ['₹ 1400.55', 140_055],
    ['1400/-', 140_000],
    ['0', 0],
    ['', null],
    ['12.345', 'invalid'],
    ['-5', 'invalid'],
    ['abc', 'invalid'],
    ['1.4.0', 'invalid'],
  ])('reads %j as %j', (text, value) => expect(readEntry(text, 'rupees')).toBe(value));

  it('shows what it would read back', () => {
    for (const p of [0, 5, 140_055, 14_000_000, 123_456_789]) expect(readEntry(showEntry(p, 'rupees'), 'rupees')).toBe(p);
  });

  it('keeps a percentage between 0 and 100', () => {
    expect([readEntry('10%', 'percent'), readEntry('101', 'percent')]).toEqual([10, 'invalid']);
  });
});

describe('what if', () => {
  const real = termsOf(view.input);

  it('changes nothing when no term is changed', () => {
    expect(sameTerms(real, { ...real })).toBe(true);
    expect(settle(real).expectedPayable).toBe(view.expectedPayable);
  });

  it('moves the answer the way the term should', () => {
    expect(settle({ ...real, copayPercent: 20 }).expectedPayable).toBeLessThan(view.expectedPayable);
    expect(settle({ ...real, roomRentCapPerDay: 1_000_000 as never }).expectedPayable).toBeGreaterThan(view.expectedPayable);
    expect(settle({ ...real, coverLeft: 10_000_000 as never }).expectedPayable).toBe(10_000_000);
    expect(settle({ ...real, consumablesRider: false }).expectedPayable).toBeLessThan(view.expectedPayable);
  });

  it('keeps every rupee accounted for', () => {
    for (const change of [{ copayPercent: null }, { coverLeft: 0 as never }, { differentialBilling: false }, { roomRentCapPerDay: null }]) {
      expect(settle({ ...real, ...change }).reconciliation.invariantHeld).toBe(true);
    }
  });
});

describe('the letter’s text', () => {
  it('carries every figure and rule it is built from', () => {
    const letter = buildLetter(view.input, view.result, view.rulepack);
    const text = letterText(letterBlocks(letter, { name: '', policyNumber: 'P-1', claimNumber: '' }, '1 January 2027'));
    for (const i of letter.items) expect(text).toContain(i.rule);
    expect(text).toContain('₹1,07,280');
    expect(text).toContain('policy P-1');
    expect(text).toContain('claim ____');
  });
});

describe('How it works', () => {
  it('quotes amounts the sample claim really has', () => {
    const found = (desc: string) => view.rows.find((r) => r.desc === desc)!.findings.map((f) => [f.clauseId, f.bucket, -f.amount / 100]);
    expect(found('Room Rent')).toEqual([['LIMIT.ROOM', 'CORRECTLY_APPLIED', 20_000]]);
    expect(found('Surgeon Fee')).toEqual([['PD.LIMIT', 'CORRECTLY_APPLIED', 14_000]]);
    expect(found('Pharmacy')).toEqual([['AME.EXCL.PHARMA', 'INCORRECTLY_APPLIED', 31_200]]);
    expect(view.result.reconciliation.byBucket.UNRESOLVED).toBe(-300_000);
    for (const [i, amount] of ['₹20,000', '₹14,000', '₹31,200', '₹3,000'].entries()) {
      expect(FINDINGS[i]!.quote).toContain(amount);
    }
  });
});

describe('the test lab', () => {
  it('gives the numbers in docs/evaluation.md', () => {
    const { summary } = runEval(200, 1000, 'clean');
    expect([summary.detected, summary.faults, summary.controlFalsePositiveRate]).toEqual([178, 178, 0]);
  });
});
