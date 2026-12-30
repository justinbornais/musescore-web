import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{mjs,ts,tsx}'],
    testTimeout: 10_000,
  },
});
