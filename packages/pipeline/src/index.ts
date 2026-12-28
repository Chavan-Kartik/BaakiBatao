/**
 * @fc/pipeline — from an uploaded pack to a certificate.
 *
 * Every side effect is injected (`PipelineDeps`), so one implementation runs in
 * three places: the local API over a filesystem, the Lambdas over DynamoDB and
 * S3, and the browser over IndexedDB. No Node built-ins and no AWS SDK;
 * `.dependency-cruiser.cjs` enforces that.
 */
export { runPipeline, resumeAfterCorrection, PipelineFailure, engineInput, extractionHash } from './run';
export type { PipelineDeps } from './run';
export { localRunner } from './runner';
export type { PipelineRunner } from './runner';
export { readStructured, structuredExtractor, textractExtractor, ExtractionError } from './extract';
export type { Extractor, ExtractedPack } from './extract';
export { redactPack, PII_FORMAT_PATTERNS } from './redact';
export type { RedactionResult } from './redact';
export { canonicalise, resultHash, issueCertificate } from './certificate';
export { sha256Of, randomId } from './hash';
export { StructuredBill, StructuredSheet, StructuredSchedule, StructuredWording, STRUCTURED_CONTENT_TYPE } from './structured';
export { applyCorrections } from './corrections';
export { replay } from './replay';
export { buildLetter, copayOn } from './letter';
export type { Letter, LetterItem } from './letter';
export { readWording } from './wording';
export type { WordingFacts } from './wording';
export { tableFromGrids, columnRoles, HEADER_ROLES, money, moneyLike } from './tables';
export type { Cell, ColumnRoles, Grid, PageGrid, ParsedDocument } from './tables';
export { answersFrom, parsePages, toGrids, toLines } from './layout';
export type { PageWords, Word } from './layout';
export {
  assemble,
  admissionFromAnswers,
  amountOf,
  dateOf,
  EMPTY_ADMISSION,
  roomCategoryOf,
  scheduleFromAnswers,
} from './assemble';
export type { CaseStore, DocumentStorage, CaseRecord, StoredDocument, ExtractedState } from './types';
