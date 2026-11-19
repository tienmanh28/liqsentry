import { defineConfig, devices } from '@playwright/test';

// Browser E2E against the PRODUCTION build served by `vite preview` (build first: npm run e2e).
// Tests run serially: they share one local Anvil devstack started in the spec.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  retries: 0,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:5318', trace: 'retain-on-failure', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 5318 --strictPort',
    url: 'http://127.0.0.1:5318',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
