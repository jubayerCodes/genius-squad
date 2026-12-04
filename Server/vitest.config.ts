import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts', 'tests/ops/**/*.test.ts'],
    clearMocks: true,
    restoreMocks: true,
  },
});
