/**
 * @fc/api — sign-in, cases, uploads, the pipeline runner, events, certificates.
 * `main.ts` serves it; everything else is importable for tests and for the
 * Lambda that runs the same app on AWS (`@fc/functions`).
 */
export { createServer, createApp } from './server';
export type { AppParts } from './server';
export { createAuth, migrateAuth } from './auth';
export type { Auth, Session, AuthOverrides } from './auth';
export { loadEnv, readCognito } from './env';
export type { Env, CognitoConfig } from './env';
/** The pipeline itself lives in `@fc/pipeline`, shared with the Lambdas and the browser. */
export * from '@fc/pipeline';
export { FsCaseStore, FsDocumentStorage } from './store/case-store';
export type { CaseRouteOptions } from './routes/cases';
