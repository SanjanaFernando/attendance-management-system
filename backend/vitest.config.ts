import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/global-setup.ts'],
    restoreMocks: true,
    // DB-backed tests are slower than pure unit tests; the first run may also download mongod.
    testTimeout: 15_000,
    hookTimeout: 60_000,
  },
});
