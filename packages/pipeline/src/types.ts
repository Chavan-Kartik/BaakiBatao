import type {
  AdmissionFacts,
  CaseEvent,
  CaseStatus,
  Certificate,
  DocumentKind,
  ExtractedTable,
  FailureCode,
  Paise,
  PolicySchedule,
  ReconstructInput,
  Reconstruction,
} from '@fc/contracts';

/** What extraction and redaction produced; the pipeline resumes from here after a correction. */
export interface ExtractedState {
  readonly billTable: ExtractedTable;
  readonly deductionTable: ExtractedTable;
  readonly policy: PolicySchedule;
  readonly admission: AdmissionFacts;
  readonly actualPaid: Paise;
  readonly wordingText: string;
}

/** One uploaded document, as recorded when its bytes arrived. */
export interface StoredDocument {
  readonly kind: DocumentKind;
  readonly filename: string;
  readonly contentType: string;
  readonly byteLength: number;
  readonly sha256: string;
  /** Storage key — a path under the case directory locally, an S3 key on AWS. */
  readonly key: string;
}

export interface CaseRecord {
  readonly caseId: string;
  readonly ownerId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly status: CaseStatus;
  /** What the client said it would upload; documents arrive against these slots. */
  readonly expected: readonly { kind: DocumentKind; filename: string; contentType: string }[];
  readonly documents: readonly StoredDocument[];
  readonly events: readonly CaseEvent[];
  readonly extracted: ExtractedState | null;
  readonly input: ReconstructInput | null;
  readonly reconstruction: Reconstruction | null;
  readonly certificate: Certificate | null;
  readonly failure: { code: FailureCode; message: string } | null;
  /** Set while status is AWAITING_CORRECTION; the token that resumes the pipeline. */
  readonly correctionTaskToken: string | null;
}

/**
 * Case persistence behind an interface, so the local filesystem and the
 * DynamoDB single table (IMPLEMENTATION.md §17) are two implementations of
 * one contract rather than two code paths. Events are append-only; state is
 * whatever the last write said it was.
 */
export interface CaseStore {
  create(record: CaseRecord): Promise<void>;
  get(caseId: string): Promise<CaseRecord | null>;
  listByOwner(ownerId: string): Promise<CaseRecord[]>;
  /** Read-modify-write under a per-case queue; `mutate` must be pure. */
  update(caseId: string, mutate: (r: CaseRecord) => CaseRecord): Promise<CaseRecord>;
}

/** Documents' bytes, separately from the record: raw uploads on S3 later, files now. */
export interface DocumentStorage {
  put(caseId: string, key: string, bytes: Uint8Array): Promise<void>;
  get(caseId: string, key: string): Promise<Uint8Array>;
}
