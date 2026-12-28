import { DEFAULT_DEGRADE, runEval, type EvalSummary } from '@fc/eval';

/** The three ways the made-up claims are scored. Same claims, same faults, each time. */
export const RUNS = ['clean', 'degraded', 'tuned'] as const;
export type RunName = (typeof RUNS)[number];

export interface LabRequest {
  readonly claims: number;
  readonly seedBase: number;
}
export interface LabResult {
  readonly name: RunName;
  readonly summary: EvalSummary;
  readonly tookMs: number;
}

/** The threshold `docs/evaluation.md` settles on for badly read text. */
export const TUNED_THRESHOLD = 0.52;

const run = (name: RunName, { claims, seedBase }: LabRequest) =>
  name === 'clean'
    ? runEval(claims, seedBase, 'clean')
    : runEval(
        claims,
        seedBase,
        'degraded',
        name === 'tuned' ? { ...DEFAULT_DEGRADE, fuzzyThreshold: TUNED_THRESHOLD } : DEFAULT_DEGRADE,
      );

self.onmessage = (e: MessageEvent<LabRequest>) => {
  for (const name of RUNS) {
    const started = performance.now();
    const { summary } = run(name, e.data);
    self.postMessage({ name, summary, tookMs: performance.now() - started } satisfies LabResult);
  }
};
