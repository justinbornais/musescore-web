import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 120000,
  expect: { timeout: 45000 },
  use: {
    baseURL: process.env.MUSESCORE_TEST_URL ?? 'http://127.0.0.1:4173',
    acceptDownloads: true,
    trace: 'off',
  },
  webServer: process.env.MUSESCORE_TEST_URL
    ? undefined
    : {
        command: 'npx vite preview --host 127.0.0.1 --port 4173',
        url: 'http://127.0.0.1:4173',
        reuseExistingServer: false,
      },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    ...(process.platform === 'win32'
      ? [{ name: 'edge', use: { browserName: 'chromium' as const, channel: 'msedge' } }]
      : []),
  ],
});
