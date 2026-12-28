/**
 * Which of the two editions this bundle is.
 *
 * The server edition (`pnpm web:build`) talks to the case API. The browser
 * edition (`pnpm web:build:demo`) runs the same pipeline on the visitor's own
 * device, with IndexedDB for storage, so it can be hosted as static files.
 *
 * Vite replaces `import.meta.env.MODE` with a literal at build time, so the
 * branch not taken, and everything only it imports, is dropped.
 */
export const IN_BROWSER = import.meta.env.MODE === 'demo';
