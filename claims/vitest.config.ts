import { defineConfig } from 'vitest/config';

// Unit tests for pure domain logic (transition table, guards, reducers). Matches
// only `*.test.ts` so Playwright's e2e `*.spec.ts` files are NOT picked up here.
export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    environment: 'node',
  },
});
