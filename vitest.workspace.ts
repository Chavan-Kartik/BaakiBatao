import { defineWorkspace } from 'vitest/config';

export default defineWorkspace([
  {
    test: {
      name: 'engine',
      root: './packages/engine',
      environment: 'node',
      include: ['src/**/*.test.ts', '__tests__/**/*.test.ts'],
    },
  },
  {
    test: {
      name: 'rulepack',
      root: './packages/rulepack',
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  },
  {
    test: {
      name: 'normalise',
      root: './packages/normalise',
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  },
  {
    test: {
      name: 'eval',
      root: './packages/eval',
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  },
  {
    test: {
      name: 'pipeline',
      root: './packages/pipeline',
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  },
  {
    test: {
      name: 'api',
      root: './packages/api',
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  },
  {
    test: {
      name: 'functions',
      root: './packages/functions',
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  },
  {
    // The browser edition's own code: its case API, and its reading of the sample PDFs.
    test: {
      name: 'web',
      root: './packages/web',
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  },
]);
