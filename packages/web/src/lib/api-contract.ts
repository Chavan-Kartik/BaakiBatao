import type {
  CaseEvent,
  CaseSummary,
  Certificate,
  CreateCaseRequest,
  CreateCaseResponse,
  GetCaseResponse,
  SubmitCorrectionsRequest,
  VerifyResult,
} from '@fc/contracts';

/**
 * The case API, as the screens see it. Two things implement it: the HTTP
 * client in `api.ts`, and `local/api.ts`, which runs the same pipeline in this
 * tab. The contracts package owns every shape, so a screen cannot tell which
 * one it was given.
 */
export interface Api {
  listCases(): Promise<CaseSummary[]>;
  getCase(caseId: string): Promise<GetCaseResponse>;
  createCase(body: CreateCaseRequest): Promise<CreateCaseResponse>;
  upload(target: CreateCaseResponse['uploads'][number], file: Blob): Promise<void>;
  submit(caseId: string): Promise<{ status: string }>;
  corrections(caseId: string, body: SubmitCorrectionsRequest): Promise<{ status: string }>;
  certificate(caseId: string): Promise<Certificate>;
  verify(caseId: string): Promise<VerifyResult>;
  /** Every event so far, then new ones, until the case reaches a terminal status. */
  events(caseId: string, onEvent: (e: CaseEvent) => void, onStatus: (status: string) => void): () => void;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
