/**
 * True only in the static demo build (`pnpm web:build:demo`).
 *
 * Vite replaces `import.meta.env.MODE` with a literal at build time, so the
 * branch not taken, and everything only it imports, is dropped. The demo
 * bundle therefore contains no API client at all, rather than one that is
 * present and merely not called.
 */
export const IS_DEMO = import.meta.env.MODE === 'demo';
